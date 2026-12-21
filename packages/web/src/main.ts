// The Cited workspace UI. Plain DOM, no framework. All decisions come from the model
// (questions.ts, workspace.ts), which comes from the engine and the catalog.
import { plan, unansweredClassifierInputs, GROUPS, INPUT_BY_ID, type Plan, type Stage } from './model/questions.ts';
import { activeSystem, addSystem, emptyWorkspace, importV1Json, markReviewed, mergedAnswers, recordIssued, removeSystem, selectSystem, setAnswer, setDraft, type SystemRecord, type Workspace } from './model/workspace.ts';
import { normaliseServiceUrl, requestDraft, requestPrefill, SETTINGS_KEY, type PrefillResponse, type PrefillSource } from './model/prefill.ts';
import { indexedDbStore, memoryStore, type Store } from './model/storage.ts';
import { optionText, COUNTRIES } from '../../docgen/src/labels.ts';
import { PRESETS } from './model/presets.ts';
import { fmt } from '../../engine/src/engine.ts';
import { hasTemplate, renderDocument, draftableSections, formatValue, toHtml, toMarkdown, toDocx, inventoryCsv, inventoryMarkdown, makeBaseline, diffSystem, issueDocument, reviewDocument, type RenderedDocument, type Change } from '../../docgen/src/index.ts';
import type { Answers, InputId, Wave } from '../../catalog/src/generated/types.ts';
import type { ResolvedInput } from '../../catalog/src/load.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const pad = (n: number) => String(n).padStart(2, '0');
const d = new Date();
const TODAY = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

let store: Store;
let ws: Workspace = emptyWorkspace();
let waves: Wave[] = ['A'];
let current: Plan | null = null;
let formKey = '';
let saveTimer: ReturnType<typeof setTimeout> | undefined;

// ---- persistence ------------------------------------------------------------
function commit(next: Workspace, opts: { form?: boolean } = {}) {
  ws = next;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { store.save(ws).catch(() => status('Could not save to this browser\u2019s storage.')); }, 250);
  render(opts.form ?? false);
}
const status = (msg: string) => { $('status').textContent = msg; };

// ---- widgets ------------------------------------------------------------------
const BLANK = '<option value="">Not answered</option>';

function widget(i: ResolvedInput, value: unknown): string {
  const id = i.id;
  const name = `in-${id}`;
  switch (i.type) {
    case 'boolean':
      return `<select id="${name}" data-input="${id}" data-kind="boolean">${BLANK}<option value="true"${value === true ? ' selected' : ''}>Yes</option><option value="false"${value === false ? ' selected' : ''}>No</option></select>`;
    case 'enum':
      return `<select id="${name}" data-input="${id}" data-kind="enum">${BLANK}${(i.options ?? []).map(o => `<option value="${esc(o)}"${value === o ? ' selected' : ''}>${esc(optionText(i.options_from, o).label)}</option>`).join('')}</select>`;
    case 'multi_enum': {
      const chosen = Array.isArray(value) ? value : [];
      return `<div class="checks" data-input="${id}" data-kind="multi_enum">${(i.options ?? []).map(o => {
        const t = optionText(i.options_from, o);
        return `<label class="opt"><input type="checkbox" value="${esc(o)}"${chosen.includes(o) ? ' checked' : ''}><span>${esc(t.label)}${t.ref ? ` <span class="ref">${esc(t.ref)}</span>` : ''}</span></label>`;
      }).join('')}</div>`;
    }
    case 'longtext': case 'file_or_text':
      return `<textarea id="${name}" data-input="${id}" data-kind="text" rows="3">${esc(value)}</textarea>`;
    case 'number':
      return `<input id="${name}" type="number" data-input="${id}" data-kind="number" value="${esc(value)}"${i.unit ? ` aria-describedby="${name}-unit"` : ''}>${i.unit ? ` <span id="${name}-unit" class="unit">${esc(i.unit)}</span>` : ''}`;
    case 'country':
      return `<input id="${name}" list="countries" data-input="${id}" data-kind="text" value="${esc(value)}">`;
    case 'multi_country':
      return `<input id="${name}" data-input="${id}" data-kind="csv" value="${esc(Array.isArray(value) ? value.join(', ') : '')}" placeholder="e.g. Netherlands, Germany">`;
    case 'list':
      if (!i.fields) return `<textarea id="${name}" data-input="${id}" data-kind="lines" rows="3" placeholder="One per line">${esc(Array.isArray(value) ? value.join('\n') : '')}</textarea>`;
      return rows(i, Array.isArray(value) ? value : []);
    case 'integration':
      return `<p class="hint">Connecting training runs is not available yet.</p>`;
    default:
      return `<input id="${name}" data-input="${id}" data-kind="text" value="${esc(value)}">`;
  }
}

function rows(i: ResolvedInput, value: Record<string, string>[]): string {
  const fields = i.fields!;
  const cell = (f: string, v: string | undefined, r: number) => {
    const opts = i.enums?.[f];
    const label = `${f.replace(/_/g, ' ')}, row ${r + 1}`;
    return opts
      ? `<select data-field="${f}" aria-label="${esc(label)}">${BLANK}${opts.map(o => `<option${v === o ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`
      : `<input data-field="${f}" value="${esc(v)}" aria-label="${esc(label)}">`;
  };
  return `<div class="rows" data-input="${i.id}" data-kind="rows">
    <table><thead><tr>${fields.map(f => `<th>${esc(f.replace(/_/g, ' '))}</th>`).join('')}<th></th></tr></thead>
    <tbody>${value.map((row, r) => `<tr>${fields.map(f => `<td>${cell(f, row[f], r)}</td>`).join('')}<td><button type="button" class="link" data-remove-row="${r}">Remove</button></td></tr>`).join('')}</tbody></table>
    <button type="button" class="link" data-add-row>Add a row</button></div>`;
}

function readWidget(el: HTMLElement): unknown {
  const kind = el.dataset.kind;
  if (kind === 'boolean') { const v = (el as HTMLSelectElement).value; return v === '' ? undefined : v === 'true'; }
  if (kind === 'enum') return (el as HTMLSelectElement).value || undefined;
  if (kind === 'number') { const v = (el as HTMLInputElement).value; return v === '' ? undefined : Number(v); }
  if (kind === 'multi_enum') return [...el.querySelectorAll<HTMLInputElement>('input:checked')].map(x => x.value);
  if (kind === 'csv') return (el as HTMLInputElement).value.split(',').map(s => s.trim()).filter(Boolean);
  if (kind === 'lines') return (el as HTMLTextAreaElement).value.split('\n').map(s => s.trim()).filter(Boolean);
  if (kind === 'rows') {
    return [...el.querySelectorAll('tbody tr')].map(tr => Object.fromEntries(
      [...tr.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-field]')].filter(x => x.value !== '').map(x => [x.dataset.field!, x.value])));
  }
  return (el as HTMLInputElement).value;
}

// ---- rendering --------------------------------------------------------------
/** Only the legal sources are shown to users; competitor references stay in the catalog. */
const LEGAL = /^(Art\.|Annex|Reg\.|GDPR|AI Act|Commission)/;
const legal = (sources: string[]) => {
  const l = sources.filter(x => LEGAL.test(x));
  return l.length ? `<small class="src">Legal basis: ${esc(l.join(', '))}</small>` : '';
};
const STAGES: Stage[] = ['classify', 'documents', 'optional'];

function renderForm(p: Plan, a: Answers) {
  const values = a as Record<string, unknown>;
  const focused = document.activeElement as HTMLElement | null;
  const focusId = focused?.id, focusInput = focused?.closest<HTMLElement>('[data-input]')?.dataset.input;
  for (const stage of STAGES) {
    const qs = p.questions.filter(q => q.stage === stage);
    let html = '', lastGroup = '';
    for (const q of qs) {
      const i = INPUT_BY_ID.get(q.id)!;
      if (q.group !== lastGroup) { html += `<h4 class="group">${esc(GROUPS.find(g => g.id === q.group)?.label)}</h4>`; lastGroup = q.group; }
      const shared = i.scope === 'org' ? '<span class="shared" title="Answered once for the whole organisation">Shared by all systems</span>' : '';
      const labelFor = ['multi_enum', 'list', 'integration'].includes(i.type) && !(i.type === 'list' && !i.fields) ? '' : ` for="in-${esc(q.id)}"`;
      html += `<div class="q" id="q-${esc(q.id)}"><label class="qlabel"${labelFor}>${esc(i.label)} ${shared}</label>${widget(i, values[q.id])}${legal(i.sources)}</div>`;
    }
    const sec = $(`stage-${stage}`);
    sec.querySelector('.qs')!.innerHTML = html || '<p class="hint">Nothing to answer here for this system.</p>';
    $(`count-${stage}`).textContent = `${qs.length} question${qs.length === 1 ? '' : 's'}`;
  }
  if (focusId && document.getElementById(focusId)) document.getElementById(focusId)!.focus();
  else if (focusInput) document.querySelector<HTMLElement>(`[data-input="${CSS.escape(focusInput)}"] input, [data-input="${CSS.escape(focusInput)}"]`)?.focus();
}

function meter(ratio: number) {
  const pct = Math.round(ratio * 100);
  return `<span class="meter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Complete"><span style="width:${pct}%"></span></span><span class="pct">${pct}%</span>`;
}

const items = (cs: Change[]) => cs.map(c => `<li>${esc(c.text)}</li>`).join('');
/** A list of changes; past `max`, the rest fold away so the first ones (tier first) stay readable. */
const changeList = (cs: Change[], max = Infinity) => cs.length <= max
  ? `<ul>${items(cs)}</ul>`
  : `<ul>${items(cs.slice(0, max - 1))}</ul><details class="more"><summary>${cs.length - max + 1} more</summary><ul>${items(cs.slice(max - 1))}</ul></details>`;

/** What changed since the user last reviewed this system: law and rules first, then their own answers. */
function trackingPanel(s: SystemRecord, a: Answers): string {
  const button = '<button type="button" class="link" data-review>Mark as reviewed</button>';
  if (!s.reviewed) return `<p class="track">Not reviewed yet. ${button} to be told when a change in the law or in your answers changes this result.</p>`;
  const c = diffSystem(s.reviewed, a, TODAY);
  const versions = [c.rules && `rules ${c.rules.from} to ${c.rules.to}`, c.catalog && `questions ${c.catalog.from} to ${c.catalog.to}`].filter(Boolean).join(', ');
  if (!c.any) {
    return `<p class="track ok" id="tracking">Reviewed on ${esc(fmt(c.reviewed_on))}. ${versions ? `Updated since (${esc(versions)}), with no change for this system. ${button}` : 'The classification, obligations and documents are unchanged since.'}</p>`;
  }
  return `<section class="banner" id="tracking" role="status" aria-label="Changes since your review">
    <strong>Changes since you reviewed this system on ${esc(fmt(c.reviewed_on))}</strong>
    ${c.law.length ? `<h4>From the law or the rules${versions ? ` (${esc(versions)})` : ''}</h4>${changeList(c.law, 5)}` : ''}
    ${c.answers.length ? `<h4>From your answers (${c.changed_inputs.length} changed)</h4>${changeList(c.answers, 5)}` : ''}
    ${c.invalid.length ? `<h4>Answers to check</h4>${changeList(c.invalid)}` : ''}
    <p>${button}</p>
  </section>`;
}

/** The issued status of a document, if it was ever issued. */
function issuedBadge(s: SystemRecord, docId: string, a: Answers): string {
  const issued = s.issued?.[docId];
  if (!issued) return '';
  const r = reviewDocument(issued, a, s.drafts?.[docId]);
  if (!r.needs_review) return `<small class="issued">Issued ${esc(fmt(issued.issued_on))}</small>`;
  return `<details class="needs"><summary>Issued ${esc(fmt(issued.issued_on))}, needs review</summary>${changeList(r.changes)}</details>`;
}

function renderResult(p: Plan, a: Answers) {
  const r = p.result;
  const sys = activeSystem(ws)!;
  const missingClassifier = unansweredClassifierInputs(a, p);
  const label = (id: string) => INPUT_BY_ID.get(id as InputId)?.label ?? id;
  const waveName: Record<string, string> = { A: 'Deployer and SME documents', B: 'Provider pack', C: 'GPAI model documents' };
  const docsByWave = (['A', 'B', 'C'] as const).map(w => [w, p.documents.filter(d => d.wave === w)] as const).filter(([, ds]) => ds.length);
  $('result').innerHTML = `
    <div class="tier t-${r.tier}"><span>${esc(r.tier_name)}</span>${r.art63_exempt ? '<em>Art. 6(3) exemption claimed</em>' : ''}${r.gpai !== 'none' ? '<em>GPAI model obligations</em>' : ''}</div>
    ${trackingPanel(sys, a)}
    ${missingClassifier.length ? `<p class="assume">${missingClassifier.length} classification question${missingClassifier.length === 1 ? ' is' : 's are'} still unanswered, so this result assumes the usual answer. <a href="#q-${esc(missingClassifier[0])}" data-jump="${esc(missingClassifier[0])}">Go to the first one</a></p>` : ''}
    <h3>Documents</h3>
    ${docsByWave.map(([w, ds]) => `<h4>${esc(waveName[w])}</h4><ul class="docs">${ds.map(doc => {
      const c = p.completeness.get(doc.id)!;
      const tools = hasTemplate(doc.id) ? `<div class="dtools"><button type="button" class="link" data-preview="${esc(doc.id)}">Preview</button><button type="button" class="link" data-download="${esc(doc.id)}" data-format="md">Markdown</button><button type="button" class="link" data-download="${esc(doc.id)}" data-format="docx">Word</button></div>` : '<small class="soon">Template coming in a later release</small>';
      return `<li><div class="drow"><strong>${esc(doc.title)}</strong>${meter(c.ratio)}</div>${tools}${issuedBadge(sys, doc.id, a)}<small class="because">${doc.because === 'always' ? 'Needed for every system' : doc.because.startsWith('Art.') ? 'Required by ' + esc(doc.because) : 'Applies because of your answers'}</small>${c.missing.length ? `<details><summary>${c.missing.length} missing</summary><ul class="missing">${c.missing.map(id => `<li><a href="#q-${esc(id)}" data-jump="${esc(id)}">${esc(label(id))}</a></li>`).join('')}</ul></details>` : ''}</li>`;
    }).join('')}</ul>`).join('')}
    <h3>Why</h3>
    <ul class="why">${(r.reasons.length ? r.reasons : [{ text: 'None of the prohibited, high-risk or transparency triggers apply.', ref: 'Art. 95' }]).map(x => `<li>${esc(x.text)} <span class="ref">${esc(x.ref)}</span></li>`).join('')}</ul>
    <details class="obl"><summary><h3>${r.obligations.length} obligation${r.obligations.length === 1 ? '' : 's'}</h3></summary>
    <ul>${r.obligations.map(o => `<li><strong>${esc(o.title)}</strong> <span class="ref">${esc(o.ref)}</span> <span class="st ${o.status.applies ? 'now' : 'later'}">${esc(o.status.label)}</span><br><small>${esc(o.who)}</small></li>`).join('')}</ul></details>
    ${r.notes.length ? `<details><summary><h3>${r.notes.length} note${r.notes.length === 1 ? '' : 's'}</h3></summary><ul>${r.notes.map(n => `<li>${esc(n.text)} <span class="ref">${esc(n.ref)}</span></li>`).join('')}</ul></details>` : ''}
    <p class="fine">Law reviewed ${esc(fmt(r.law_reviewed))}, rules ${esc(r.rules_version)}. A screening aid, not legal advice.</p>`;
}

function renderSidebar() {
  $('systemList').innerHTML = ws.systems.map(s => {
    const a = mergedAnswers(ws, s.id);
    const t = plan(a, { today: TODAY, waves }).result;
    return `<li><button type="button" data-select="${esc(s.id)}" aria-current="${s.id === ws.activeId}"><span>${esc((a as Record<string, unknown>)['sys.name'] || 'Untitled system')}</span><small class="badge t-${t.tier}">${esc(t.tier_short)}</small></button></li>`;
  }).join('');
}

function render(forceForm: boolean) {
  const s = activeSystem(ws);
  $('empty').hidden = !!s;
  $('form').hidden = !s;
  $('result').hidden = !s;
  renderSidebar();
  if (!s) { current = null; formKey = ''; return; }
  const a = mergedAnswers(ws, s.id);
  current = plan(a, { today: TODAY, waves });
  $('sysTitle').textContent = String((a as Record<string, unknown>)['sys.name'] || 'Untitled system');
  const key = s.id + '|' + current.questions.map(q => q.stage + q.id).join(',');
  if (forceForm || key !== formKey) { renderForm(current, a); formKey = key; }
  renderResult(current, a);
}

// ---- events -------------------------------------------------------------------
function onFormChange(e: Event) {
  const s = activeSystem(ws);
  if (!s) return;
  const t = e.target as HTMLElement;
  const host = t.closest<HTMLElement>('[data-input]');
  if (!host) return;
  // Typing in a text field updates the result as you go; lists and choices on change.
  commit(setAnswer(ws, s.id, host.dataset.input as InputId, readWidget(host)));
}

function jumpTo(id: string) {
  const q = document.getElementById(`q-${id}`);
  if (!q) return;
  const opt = q.closest('details');
  if (opt && !opt.open) opt.open = true;
  q.scrollIntoView({ behavior: 'smooth', block: 'center' });
  q.querySelector<HTMLElement>('input, select, textarea')?.focus({ preventScroll: true });
  q.classList.add('flash');
  setTimeout(() => q.classList.remove('flash'), 1200);
}

// ---- documents ----------------------------------------------------------------------
function download(name: string, data: BlobPart, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const slug = (s: unknown) => String(s || 'system').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'system';

let showIssued = false;
function currentDocument(id: string): RenderedDocument | null {
  const s = activeSystem(ws);
  if (!s || !current) return null;
  if (showIssued && s.issued?.[id]) return s.issued[id].rendered;
  return renderDocument(id, mergedAnswers(ws, s.id), current.result, TODAY, s.drafts?.[id]);
}

async function downloadDocument(id: string, format: 'md' | 'docx') {
  const doc = currentDocument(id);
  if (!doc) return;
  const s = activeSystem(ws)!;
  const date = showIssued && s.issued?.[id] ? s.issued[id].issued_on : TODAY;
  const name = `${slug((mergedAnswers(ws, s.id) as Record<string, unknown>)['sys.name'])}-${id}-${date}${showIssued ? '-issued' : ''}.${format}`;
  if (format === 'md') return download(name, toMarkdown(doc), 'text/markdown');
  status('Preparing the Word file\u2026');
  try {
    download(name, (await toDocx(doc)) as BlobPart, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    status('Word file ready.');
  } catch {
    status('Could not create the Word file. Download the Markdown version instead.');
  }
}

let previewId = '';
function preview(id: string) {
  const s = activeSystem(ws);
  const issued = s?.issued?.[id];
  if (previewId !== id || !issued) showIssued = false;
  const doc = currentDocument(id);
  if (!doc || !s) return;
  previewId = id;
  $('docTitle').textContent = doc.title + (showIssued ? ' (issued version)' : '');
  $('docMissing').textContent = showIssued
    ? `This is the copy recorded as issued on ${fmt(issued!.issued_on)}. It does not change when the law, the template or your answers do.`
    : doc.meta.missing.length ? `${doc.meta.missing.length} answer${doc.meta.missing.length === 1 ? ' is' : 's are'} still missing and marked in the text.` : 'Every answer this document needs is filled in.';
  $('docBody').innerHTML = toHtml(doc);
  $('docIssued').hidden = !issued;
  if (issued) {
    const r = reviewDocument(issued, mergedAnswers(ws, s.id), s.drafts?.[id]);
    $('docIssuedText').textContent = `Issued ${fmt(issued.issued_on)}${r.needs_review ? `; needs review: ${r.changes.map(c => c.text).join(' ')}` : '; still up to date.'}`;
    $('docToggleIssued').textContent = showIssued ? 'Show the current version' : 'Show the issued version';
  }
  $('docIssue').hidden = showIssued;
  $('docDraft').hidden = showIssued || !serviceUrl || !draftableSections(id).length;
  $('docUndraft').hidden = showIssued || !doc.meta.ai_drafted.length;
  const dlg = $<HTMLDialogElement>('docDialog');
  if (!dlg.open) dlg.showModal();
}

function issueCurrentDocument() {
  const s = activeSystem(ws);
  if (!s || !current || showIssued) return;
  const a = mergedAnswers(ws, s.id);
  const replacing = !!s.issued?.[previewId];
  commit(recordIssued(ws, s.id, previewId, issueDocument(previewId, a, current.result, TODAY, s.drafts?.[previewId])));
  status(replacing ? 'Issued copy replaced with this version.' : 'Recorded as issued. You will be told if it needs review.');
  preview(previewId);
}

// ---- AI pre-fill and drafting (optional) -------------------------------------------
let serviceUrl: string | null = null;
function loadSettings() {
  try { serviceUrl = normaliseServiceUrl(localStorage.getItem(SETTINGS_KEY) ?? ''); } catch { serviceUrl = null; }
  $<HTMLInputElement>('aiUrl').value = serviceUrl ?? '';
  showSettings();
}
function showSettings() {
  $('aiState').textContent = serviceUrl ? `On: ${new URL(serviceUrl).host}` : 'Off';
  $('openPrefill').hidden = !serviceUrl;
}

let pending: PrefillResponse | null = null;
let prefillAbort: AbortController | null = null;

function openPrefill() {
  pending = null;
  $<HTMLTextAreaElement>('prefillText').value = '';
  $<HTMLInputElement>('prefillFile').value = '';
  $('prefillError').textContent = '';
  $('prefillAsk').hidden = false;
  $('prefillResults').hidden = true;
  $('prefillPrivacy').textContent = `Sends the text or file to ${new URL(serviceUrl!).host}, which passes it to Anthropic's Claude API. Leave out personal data the system description does not need.`;
  $<HTMLDialogElement>('prefillDialog').showModal();
}

async function fileSource(f: File): Promise<PrefillSource> {
  const type = f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : f.name.toLowerCase().endsWith('.md') ? 'text/markdown' : 'text/plain';
  if (f.size > 10 * 1024 * 1024) throw new Error('The file is larger than 10 MB.');
  const bytes = new Uint8Array(await f.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { file: { name: f.name.slice(0, 200), media_type: type, data_base64: btoa(bin) } };
}

async function sendPrefill() {
  const file = $<HTMLInputElement>('prefillFile').files?.[0];
  const text = $<HTMLTextAreaElement>('prefillText').value;
  if (!file && !text.trim()) { $('prefillError').textContent = 'Paste a description or choose a file first.'; return; }
  $('prefillError').textContent = '';
  const btn = $<HTMLButtonElement>('prefillSend');
  btn.disabled = true; btn.textContent = 'Reading\u2026';
  prefillAbort = new AbortController();
  try {
    pending = await requestPrefill(serviceUrl!, file ? await fileSource(file) : { text }, prefillAbort.signal);
    showProposals();
  } catch (err) {
    if ((err as Error).name !== 'AbortError') $('prefillError').textContent = (err as Error).message;
  } finally {
    btn.disabled = false; btn.textContent = 'Propose answers';
  }
}

function showProposals() {
  const s = activeSystem(ws);
  if (!s || !pending) return;
  const a = mergedAnswers(ws, s.id) as Record<string, unknown>;
  const label = (id: string) => INPUT_BY_ID.get(id as InputId)?.label ?? id;
  const shown = (id: string, v: unknown) => formatValue(INPUT_BY_ID.get(id as InputId)!, v) ?? '';
  $('prefillAsk').hidden = true;
  $('prefillResults').hidden = false;
  $('prefillSummary').textContent = pending.proposals.length
    ? `${pending.proposals.length} proposed answer${pending.proposals.length === 1 ? '' : 's'} from ${pending.model || 'the model'}. Tick the ones to apply. High-confidence answers to unanswered questions are ticked; answers that would replace yours are not. Nothing changes until you click Apply.`
    : 'The service found nothing in the text that answers a question.';
  $('proposalList').innerHTML = pending.proposals.map((p, n) => {
    const cur = a[p.input_id];
    const same = JSON.stringify(cur) === JSON.stringify(p.value);
    return `<li><label><input type="checkbox" data-proposal="${n}"${p.confidence === 'high' && cur === undefined ? ' checked' : ''}${same ? ' disabled' : ''}>
      <span><strong>${esc(label(p.input_id))}</strong>: ${esc(shown(p.input_id, p.value))} <small class="conf c-${p.confidence}">${p.confidence} confidence</small>
      ${p.quote ? `<blockquote>${esc(p.quote)}</blockquote>` : ''}
      ${same ? '<small>Already your answer.</small>' : cur !== undefined ? `<small>Replaces: ${esc(shown(p.input_id, cur))}</small>` : ''}
      ${p.quote_verified === null ? '<small>Quote not checked against the file.</small>' : ''}</span></label></li>`;
  }).join('');
  $('prefillApply').hidden = !pending.proposals.length;
}

function applyProposals() {
  const s = activeSystem(ws);
  if (!s || !pending) return;
  const chosen = [...document.querySelectorAll<HTMLInputElement>('#proposalList input[data-proposal]:checked')].map(x => pending!.proposals[Number(x.dataset.proposal)]);
  let next = ws;
  for (const p of chosen) next = setAnswer(next, s.id, p.input_id, p.value);
  $<HTMLDialogElement>('prefillDialog').close();
  commit(next, { form: true });
  status(chosen.length ? `Applied ${chosen.length} proposed answer${chosen.length === 1 ? '' : 's'}. Check them in the form.` : 'No proposals applied.');
}

async function draftCurrentDocument() {
  const s = activeSystem(ws);
  if (!s || !serviceUrl || !previewId) return;
  const id = previewId;
  const btn = $<HTMLButtonElement>('docDraft');
  btn.disabled = true;
  const sections = draftableSections(id);
  try {
    for (const [n, section] of sections.entries()) {
      btn.textContent = `Drafting ${n + 1} of ${sections.length}\u2026`;
      const r = await requestDraft(serviceUrl, id, section, mergedAnswers(ws, s.id));
      commit(setDraft(ws, s.id, id, section, { ...r, drafted_on: TODAY }));
    }
    status('AI drafts added. They are marked in the document; check every statement.');
  } catch (err) {
    status((err as Error).message);
  } finally {
    btn.disabled = false; btn.textContent = 'Draft with AI';
    preview(id);
  }
}

function removeDrafts() {
  const s = activeSystem(ws);
  if (!s || !previewId) return;
  let next = ws;
  for (const section of draftableSections(previewId)) next = setDraft(next, s.id, previewId, section, null);
  commit(next);
  preview(previewId);
  status('AI drafts removed.');
}

function wire() {
  const form = $('form');
  form.addEventListener('input', onFormChange);
  form.addEventListener('change', onFormChange);
  form.addEventListener('submit', e => e.preventDefault());
  form.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const host = t.closest<HTMLElement>('[data-kind="rows"]');
    const s = activeSystem(ws);
    if (!host || !s) return;
    const id = host.dataset.input as InputId;
    const value = readWidget(host) as Record<string, string>[];
    if (t.matches('[data-add-row]')) commit(setAnswer(ws, s.id, id, [...value, {}]), { form: true });
    else if (t.dataset.removeRow !== undefined) commit(setAnswer(ws, s.id, id, value.filter((_, i) => i !== Number(t.dataset.removeRow))), { form: true });
  });
  document.addEventListener('click', e => {
    const t = e.target as HTMLElement;
    const j = t.closest<HTMLElement>('[data-jump]');
    if (j) { e.preventDefault(); jumpTo(j.dataset.jump!); return; }
    if (t.closest('[data-review]')) {
      const s = activeSystem(ws);
      if (s) { commit(markReviewed(ws, s.id, makeBaseline(mergedAnswers(ws, s.id), TODAY))); status('Marked as reviewed.'); }
      return;
    }
    const p = t.closest<HTMLElement>('[data-preview]');
    if (p) { preview(p.dataset.preview!); return; }
    const dl = t.closest<HTMLElement>('[data-download]');
    if (dl) downloadDocument(dl.dataset.download!, dl.dataset.format as 'md' | 'docx');
  });
  $('systemList').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-select]');
    if (b) commit(selectSystem(ws, b.dataset.select!), { form: true });
  });
  $('newSystem').addEventListener('click', () => { commit(addSystem(ws).ws, { form: true }); status('New system added.'); $('in-sys.name')?.focus(); });
  const ex = $<HTMLSelectElement>('examples');
  ex.insertAdjacentHTML('beforeend', PRESETS.map((p, i) => `<option value="${i}">${esc(p.label)}</option>`).join(''));
  ex.addEventListener('change', () => {
    if (ex.value === '') return;
    const p = PRESETS[Number(ex.value)];
    const r = addSystem(ws, p.answers);
    commit(r.ws, { form: true });
    status(`Added the example \u201c${p.label}\u201d.` + (r.conflicts.length ? ` Kept your organisation\u2019s answers for: ${r.conflicts.map(id => INPUT_BY_ID.get(id)?.label).join(', ')}.` : ''));
    ex.value = '';
  });
  $('deleteSystem').addEventListener('click', () => {
    const s = activeSystem(ws);
    if (s && confirm('Delete this system and its answers? Organisation answers are kept.')) { commit(removeSystem(ws, s.id), { form: true }); status('System deleted.'); }
  });
  for (const w of ['B', 'C'] as const) {
    $<HTMLInputElement>(`wave${w}`).addEventListener('change', e => {
      waves = (e.target as HTMLInputElement).checked ? [...waves, w] : waves.filter(x => x !== w);
      render(false);
    });
  }
  $('exportWs').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(ws, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `cited-workspace-${TODAY}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  const inventory = () => ws.systems.map(x => {
    const answers = mergedAnswers(ws, x.id);
    return { answers, result: plan(answers, { today: TODAY, waves }).result };
  });
  $('exportCsv').addEventListener('click', () => download(`cited-ai-inventory-${TODAY}.csv`, '\uFEFF' + inventoryCsv(inventory()), 'text/csv'));
  $('exportInvMd').addEventListener('click', () => download(`cited-ai-inventory-${TODAY}.md`, inventoryMarkdown(inventory(), fmt(TODAY)), 'text/markdown'));
  $('aiSave').addEventListener('click', () => {
    const raw = $<HTMLInputElement>('aiUrl').value;
    const url = normaliseServiceUrl(raw);
    if (raw.trim() && !url) { $('aiState').textContent = 'Use an https address (or http://localhost for a service on this computer).'; return; }
    serviceUrl = url;
    try { if (url) localStorage.setItem(SETTINGS_KEY, url); else localStorage.removeItem(SETTINGS_KEY); } catch { /* settings last for this visit */ }
    showSettings();
    status(url ? 'AI pre-fill is on.' : 'AI pre-fill is off.');
  });
  $('openPrefill').addEventListener('click', openPrefill);
  $('prefillSend').addEventListener('click', sendPrefill);
  $('prefillApply').addEventListener('click', applyProposals);
  $('prefillClose').addEventListener('click', () => { prefillAbort?.abort(); $<HTMLDialogElement>('prefillDialog').close(); });
  $('docDraft').addEventListener('click', draftCurrentDocument);
  $('docUndraft').addEventListener('click', removeDrafts);
  $('docIssue').addEventListener('click', issueCurrentDocument);
  $('docToggleIssued').addEventListener('click', () => { showIssued = !showIssued; preview(previewId); });
  const docDlg = $<HTMLDialogElement>('docDialog');
  $('docClose').addEventListener('click', () => docDlg.close());
  docDlg.addEventListener('close', () => { showIssued = false; });
  $('docMd').addEventListener('click', () => downloadDocument(previewId, 'md'));
  $('docDocx').addEventListener('click', () => downloadDocument(previewId, 'docx'));
  const dlg = $<HTMLDialogElement>('importDialog');
  $('openImport').addEventListener('click', () => { $('importError').textContent = ''; $<HTMLTextAreaElement>('importText').value = ''; dlg.showModal(); });
  $<HTMLInputElement>('importFile').addEventListener('change', async e => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) $<HTMLTextAreaElement>('importText').value = await f.text();
  });
  $('doImport').addEventListener('click', () => {
    try {
      const r = importV1Json(ws, $<HTMLTextAreaElement>('importText').value);
      dlg.close();
      commit(r.ws, { form: true });
      status('Imported.' + (r.conflicts.length ? ` Kept your organisation\u2019s answers for: ${r.conflicts.map(id => INPUT_BY_ID.get(id)?.label).join(', ')}.` : ''));
    } catch (err) {
      $('importError').textContent = (err as Error).message;
    }
  });
}

async function start() {
  document.body.insertAdjacentHTML('beforeend', `<datalist id="countries">${COUNTRIES.map(c => `<option value="${c}">`).join('')}</datalist>`);
  try { store = indexedDbStore(); ws = await store.load(); }
  catch { store = memoryStore(); status('This browser does not allow saving here; your answers last until you close the tab.'); }
  wire();
  loadSettings();
  render(true);
}

start();
