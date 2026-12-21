// Change tracking. Pure: no file system, so the web app can use it.
//
// Two kinds of snapshot are kept with a system:
//
//   SystemBaseline   what the user last reviewed: the answers, and the classification,
//                    obligations (with dates) and documents they gave, with the rules
//                    and catalog versions.
//   IssuedDocument   a document as it was issued: its rendered text, which is never
//                    changed, plus the template and catalog details it was built from.
//
// diffSystem() splits what changed since the review into changes caused by the law or the
// rules (the old answers classified again today) and changes caused by the user's answers.
// reviewDocument() says whether an issued document needs review, and why.
import { classify, fmt, RULES, type Result, type Tier, type HighRiskRoute, type GpaiStatus } from '../../engine/src/engine.ts';
import { applicableDocuments, DOCUMENTS, INPUTS, isAnswered } from '../../engine/src/documents.ts';
import { CATALOG_VERSION } from '../../catalog/src/generated/types.ts';
import type { Answers, Role } from '../../catalog/src/generated/types.ts';
import type { ResolvedDocument, ResolvedInput } from '../../catalog/src/load.ts';
import type { CompiledTemplate, SectionKind } from './template.ts';
import type { RenderedDocument } from './blocks.ts';
import { toMarkdown } from './blocks.ts';
import { render, type SectionDraft } from './render.ts';
import templatesJson from '../generated/templates.json' with { type: 'json' };

/** The catalog and templates to compare against. Defaults to the current build; tests swap in others. */
export interface TrackEnv {
  templates: CompiledTemplate[];
  documents: ResolvedDocument[];
  inputs: ResolvedInput[];
  catalog_version: string;
  rules_version: string;
}

export const CURRENT: TrackEnv = {
  templates: templatesJson.templates as CompiledTemplate[],
  documents: DOCUMENTS,
  inputs: INPUTS,
  catalog_version: CATALOG_VERSION,
  rules_version: RULES.rules_version,
};

const ALL_WAVES: ResolvedDocument['wave'][] = ['A', 'B', 'C'];

// ---- system ---------------------------------------------------------------------------

export interface ObligationSnap { ref: string; title: string; who: string; from: string | null }

export interface ResultSnapshot {
  tier: Tier;
  tier_name: string;
  high_risk_route: HighRiskRoute;
  art63_exempt: boolean;
  gpai: GpaiStatus;
  roles: Role[];
  obligations: ObligationSnap[];
  /** Applicable document ids, every wave. */
  documents: string[];
}

export interface SystemBaseline {
  reviewed_on: string;
  rules_version: string;
  catalog_version: string;
  law_reviewed: string;
  /** All answers the engine saw: organisation and system. */
  answers: Answers;
  result: ResultSnapshot;
}

export function snapshotResult(answers: Answers, result: Result): ResultSnapshot {
  return {
    tier: result.tier,
    tier_name: result.tier_name,
    high_risk_route: result.high_risk_route,
    art63_exempt: result.art63_exempt,
    gpai: result.gpai,
    roles: [...result.roles],
    obligations: result.obligations.map(o => ({ ref: o.ref, title: o.title, who: o.who, from: o.status.from ?? null })),
    documents: applicableDocuments(answers, result, { waves: ALL_WAVES }).map(d => d.id),
  };
}

export function makeBaseline(answers: Answers, today: string): SystemBaseline {
  const result = classify(answers, today);
  return {
    reviewed_on: today,
    rules_version: result.rules_version,
    catalog_version: CATALOG_VERSION,
    law_reviewed: result.law_reviewed,
    answers: structuredClone(answers),
    result: snapshotResult(answers, result),
  };
}

export type ChangeKind =
  | 'tier' | 'route' | 'exemption' | 'gpai' | 'roles'
  | 'obligation_added' | 'obligation_removed' | 'obligation_date'
  | 'document_added' | 'document_removed'
  | 'answer_changed' | 'answer_invalid'
  | 'template_missing' | 'structure' | 'template_version' | 'section_added' | 'section_removed' | 'section_changed'
  | 'new_question' | 'question_dropped' | 'text';

export interface Change { kind: ChangeKind; text: string; ref?: string; id?: string }

const docTitle = (id: string, env: TrackEnv) => env.documents.find(d => d.id === id)?.title ?? DOCUMENTS.find(d => d.id === id)?.title ?? id;
const inputLabel = (id: string, env: TrackEnv) => env.inputs.find(i => i.id === id)?.label ?? id;
const when = (from: string | null) => (from ? `applies from ${fmt(from)}` : 'applies with no start date');
const key = (o: ObligationSnap) => `${o.ref}\u0000${o.who}`;
const ROUTES: Record<HighRiskRoute, string> = { none: 'none', annex_i_a: 'Annex I, Section A', annex_i_b: 'Annex I, Section B', annex_iii: 'Annex III' };

/** What differs between two result snapshots, in a fixed order: tier first, then obligations, then documents. */
export function diffResults(before: ResultSnapshot, after: ResultSnapshot, env: TrackEnv = CURRENT): Change[] {
  const out: Change[] = [];
  if (before.tier !== after.tier) out.push({ kind: 'tier', text: `Classification changed from ${before.tier_name} to ${after.tier_name}.` });
  else {
    if (before.high_risk_route !== after.high_risk_route) out.push({ kind: 'route', text: `High-risk route changed from ${ROUTES[before.high_risk_route]} to ${ROUTES[after.high_risk_route]}.` });
    if (before.art63_exempt !== after.art63_exempt) out.push({ kind: 'exemption', text: after.art63_exempt ? 'The Art. 6(3) exemption now applies.' : 'The Art. 6(3) exemption no longer applies.', ref: 'Art. 6(3)' });
  }
  if (before.gpai !== after.gpai) out.push({ kind: 'gpai', text: `GPAI model status changed from ${before.gpai} to ${after.gpai}.` });
  if ([...before.roles].sort().join() !== [...after.roles].sort().join()) out.push({ kind: 'roles', text: `Roles changed from ${before.roles.join(', ') || 'none'} to ${after.roles.join(', ') || 'none'}.` });

  const old = new Map(before.obligations.map(o => [key(o), o]));
  const now = new Map(after.obligations.map(o => [key(o), o]));
  for (const [k, o] of now) {
    const was = old.get(k);
    if (!was) out.push({ kind: 'obligation_added', text: `New obligation: ${o.title} (${o.ref}, ${o.who}), ${when(o.from)}.`, ref: o.ref });
    else if (was.from !== o.from) out.push({ kind: 'obligation_date', text: `${o.ref} (${o.title}, ${o.who}) now ${when(o.from)}, was ${was.from ? fmt(was.from) : 'no start date'}.`, ref: o.ref });
  }
  for (const [k, o] of old) if (!now.has(k)) out.push({ kind: 'obligation_removed', text: `No longer an obligation: ${o.title} (${o.ref}, ${o.who}).`, ref: o.ref });

  for (const id of after.documents) if (!before.documents.includes(id)) out.push({ kind: 'document_added', text: `New document needed: ${docTitle(id, env)}.`, id });
  for (const id of before.documents) if (!after.documents.includes(id)) out.push({ kind: 'document_removed', text: `No longer needed: ${docTitle(id, env)}.`, id });
  return out;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Inputs whose answers differ, in catalog order, then any the catalog no longer has. */
export function changedInputs(before: Answers, after: Answers, env: TrackEnv = CURRENT): string[] {
  const b = before as Record<string, unknown>, a = after as Record<string, unknown>;
  const ids = new Set([...Object.keys(b), ...Object.keys(a)]);
  const order = env.inputs.map(i => i.id as string);
  return [...ids].filter(id => !same(b[id], a[id])).sort((x, y) => (order.indexOf(x) + 1 || 1e9) - (order.indexOf(y) + 1 || 1e9));
}

/** Answers that the current catalog no longer accepts: removed inputs, or options that no longer exist. */
export function invalidAnswers(answers: Answers, env: TrackEnv = CURRENT): Change[] {
  const out: Change[] = [];
  for (const [id, v] of Object.entries(answers as Record<string, unknown>)) {
    const i = env.inputs.find(x => x.id === id);
    if (!i) { out.push({ kind: 'answer_invalid', text: `The question "${id}" was removed from the catalog; its answer is no longer used.`, id }); continue; }
    if (!i.options || !isAnswered(v)) continue;
    const ids = new Set(i.options);
    const bad = (Array.isArray(v) ? v : [v]).filter(x => typeof x === 'string' && !ids.has(x));
    if (bad.length) out.push({ kind: 'answer_invalid', text: `"${i.label}": ${bad.join(', ')} is no longer an option. Answer it again.`, id });
  }
  return out;
}

export interface SystemChanges {
  reviewed_on: string;
  /** Changes caused by the law, the rules or the catalog: the reviewed answers, classified again today. */
  law: Change[];
  /** Changes caused by the user's answers since the review. */
  answers: Change[];
  changed_inputs: string[];
  /** Answers the current catalog no longer accepts. */
  invalid: Change[];
  rules: { from: string; to: string } | null;
  catalog: { from: string; to: string } | null;
  /** True when anything above needs the user's attention. */
  any: boolean;
}

export function diffSystem(baseline: SystemBaseline, answers: Answers, today: string, env: TrackEnv = CURRENT): SystemChanges {
  const reclassified = snapshotResult(baseline.answers, classify(baseline.answers, today));
  const current = snapshotResult(answers, classify(answers, today));
  const law = diffResults(baseline.result, reclassified, env);
  const mine = diffResults(reclassified, current, env);
  const changed = changedInputs(baseline.answers, answers, env);
  const invalid = invalidAnswers(answers, env);
  const rules = baseline.rules_version !== env.rules_version ? { from: baseline.rules_version, to: env.rules_version } : null;
  const catalog = baseline.catalog_version !== env.catalog_version ? { from: baseline.catalog_version, to: env.catalog_version } : null;
  return { reviewed_on: baseline.reviewed_on, law, answers: mine, changed_inputs: changed, invalid, rules, catalog, any: !!(law.length || mine.length || invalid.length) };
}

// ---- documents --------------------------------------------------------------------------

export interface SectionSnap { id: string; kind: SectionKind; heading: string; hash: string }

export interface IssuedDocument {
  document_id: string;
  title: string;
  issued_on: string;
  rules_version: string;
  catalog_version: string;
  template_version: string;
  structure_version: string | null;
  sections: SectionSnap[];
  /** The catalog's required inputs for this document when it was issued. */
  required: string[];
  /** All answers the document was built from. */
  answers: Answers;
  /** The classification it was issued with. */
  result: ResultSnapshot;
  drafts?: Record<string, SectionDraft>;
  /** The document as issued. Never changed afterwards. */
  rendered: RenderedDocument;
}

/** FNV-1a, 32 bits, as hex. Enough to notice that a section's source changed. */
export function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

const headingOf = (body: string, id: string) => /^#{1,6}\s+(.+)$/m.exec(body)?.[1].trim() ?? id;

export function sectionsOf(t: CompiledTemplate): SectionSnap[] {
  return t.sections.map(s => ({ id: s.id, kind: s.kind, heading: headingOf(s.body, s.id), hash: hash(s.kind + '\n' + s.body) }));
}

const findTemplate = (id: string, env: TrackEnv) => env.templates.find(t => t.id === id);
const docInputs = (d: ResolvedDocument | undefined) => [...(d?.inputs?.required ?? []), ...(d?.inputs?.optional ?? [])];

/** Records a document as issued. `result` must be the classification for `answers` on `today`. */
export function issueDocument(id: string, answers: Answers, result: Result, today: string, drafts?: Record<string, SectionDraft>, env: TrackEnv = CURRENT): IssuedDocument {
  const t = findTemplate(id, env);
  if (!t) throw new Error(`No template for "${id}"`);
  const d = env.documents.find(x => x.id === id);
  return {
    document_id: id,
    title: t.title,
    issued_on: today,
    rules_version: result.rules_version,
    catalog_version: env.catalog_version,
    template_version: t.template_version,
    structure_version: t.structure_version ?? null,
    sections: sectionsOf(t),
    required: [...(d?.inputs?.required ?? [])],
    answers: structuredClone(answers),
    result: snapshotResult(answers, result),
    drafts: drafts ? structuredClone(drafts) : undefined,
    rendered: structuredClone(render(t, { answers, result, today, drafts })),
  };
}

export interface DocumentReview { needs_review: boolean; changes: Change[] }

/**
 * Whether an issued document needs review, comparing it with what the current template,
 * catalog, rules and answers would give. The issued text is not touched.
 */
export function reviewDocument(issued: IssuedDocument, answers: Answers, drafts: Record<string, SectionDraft> | undefined, env: TrackEnv = CURRENT): DocumentReview {
  const changes: Change[] = [];
  const t = findTemplate(issued.document_id, env);
  if (!t) return { needs_review: true, changes: [{ kind: 'template_missing', text: 'This document no longer has a template.' }] };
  const d = env.documents.find(x => x.id === issued.document_id);

  const structure = t.structure_version ?? null;
  if (structure !== issued.structure_version) {
    changes.push({ kind: 'structure', text: `The official structure changed from ${issued.structure_version ?? 'none'} to ${structure ?? 'none'}.` });
  }
  if (t.template_version !== issued.template_version) {
    changes.push({ kind: 'template_version', text: `Template updated from version ${issued.template_version} to ${t.template_version}.` });
  }
  const now = sectionsOf(t);
  const was = new Map(issued.sections.map(s => [s.id, s]));
  for (const s of now) {
    const old = was.get(s.id);
    if (!old) changes.push({ kind: 'section_added', text: `New section: ${s.heading}.`, id: s.id });
    else if (old.hash !== s.hash) changes.push({ kind: 'section_changed', text: `Section changed: ${s.heading}.`, id: s.id });
  }
  for (const s of issued.sections) if (!now.some(x => x.id === s.id)) changes.push({ kind: 'section_removed', text: `Section removed: ${s.heading}.`, id: s.id });

  const required = d?.inputs?.required ?? [];
  const added = required.filter(id => !issued.required.includes(id));
  if (added.length) changes.push({ kind: 'new_question', text: `${added.length} new question${added.length === 1 ? '' : 's'}: ${added.map(id => inputLabel(id, env)).join('; ')}.` });
  const dropped = issued.required.filter(id => !required.includes(id));
  if (dropped.length) changes.push({ kind: 'question_dropped', text: `No longer asked: ${dropped.map(id => inputLabel(id, env)).join('; ')}.` });

  const relevant = new Set([...docInputs(d), ...issued.required]);
  const result1 = classify(answers, issued.issued_on);
  if (t.uses_result) {
    // Documents that print the classification also change when the result does, whether
    // the law or the answers moved it.
    for (const c of diffResults(issued.result, snapshotResult(answers, result1), env)) {
      if (!c.kind.startsWith('document_')) changes.push(c);
    }
  }
  const answerChanges = changedInputs(issued.answers, answers, env).filter(id => relevant.has(id));
  if (answerChanges.length) changes.push({ kind: 'answer_changed', text: `Answers changed since it was issued: ${answerChanges.map(id => inputLabel(id, env)).join('; ')}.` });

  // Catch-all: regenerate it as of the issue date and compare the text.
  if (!changes.length) {
    const again = render(t, { answers, result: result1, today: issued.issued_on, drafts });
    if (toMarkdown(again) !== toMarkdown(issued.rendered)) {
      changes.push({ kind: 'text', text: issued.rules_version !== env.rules_version
        ? `The rules changed (${issued.rules_version} to ${env.rules_version}) and the text would now read differently.`
        : 'Generating it again would give different text.' });
    }
  }
  return { needs_review: changes.length > 0, changes };
}
