// What the MCP tools do, as pure functions: the same engine, catalog and templates as the
// web app, with no protocol code, so they can be tested directly.
import { classify, fmt, RULES, type Result } from '../../engine/src/engine.ts';
import { applicableDocuments, completeness, DOCUMENTS, INPUTS } from '../../engine/src/documents.ts';
import { plan, unansweredClassifierInputs, GROUPS, INPUT_BY_ID } from '../../web/src/model/questions.ts';
import { checkValue } from '../../web/src/model/prefill.ts';
import { optionText, enumText } from '../../docgen/src/labels.ts';
import { hasTemplate, renderDocument, toMarkdown } from '../../docgen/src/index.ts';
import { CATALOG_VERSION } from '../../catalog/src/generated/types.ts';
import type { Answers, DocumentId, InputId, Wave } from '../../catalog/src/generated/types.ts';

export class ToolError extends Error {}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Today in the local time zone, as YYYY-MM-DD. */
export function localToday(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function checkDate(today: string | undefined): string {
  if (today === undefined) return localToday();
  if (!DATE.test(today) || Number.isNaN(Date.parse(today))) throw new ToolError(`"today" must be a date written YYYY-MM-DD, got "${today}".`);
  return today;
}

const describeType = (id: string) => {
  const i = INPUT_BY_ID.get(id as InputId)!;
  switch (i.type) {
    case 'boolean': return 'true or false';
    case 'number': return 'a number';
    case 'enum': return `one of: ${(i.options ?? []).join(', ')}`;
    case 'multi_enum': return `a list of: ${(i.options ?? []).join(', ')}; [] means none of them apply`;
    case 'multi_country': return 'a non-empty list of country names';
    case 'list': return i.fields
      ? `a non-empty list of objects with string fields ${i.fields.join(', ')}${i.enums ? ` (${Object.entries(i.enums).map(([f, v]) => `${f}: ${v.join('/')}`).join('; ')})` : ''}`
      : 'a non-empty list of strings';
    case 'integration': return 'nothing: this input cannot be answered here';
    default: return 'a non-empty string';
  }
};

/**
 * Checks answers against the catalog. Unknown ids and values of the wrong type are errors,
 * listed together so they can all be fixed at once. null or an empty value means "not answered",
 * except that [] for a multiple-choice input means "none of these apply", which is an answer.
 */
export function validateAnswers(raw: Record<string, unknown> | undefined): Answers {
  const out: Record<string, unknown> = {};
  const errors: string[] = [];
  for (const [id, v] of Object.entries(raw ?? {})) {
    const i = INPUT_BY_ID.get(id as InputId);
    if (!i) { errors.push(`"${id}" is not a catalog input. Use the ids that get_missing_inputs returns.`); continue; }
    if (i.type === 'multi_enum' && Array.isArray(v) && v.length === 0) { out[id] = []; continue; }
    if (v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) continue;
    const ok = checkValue(i, v);
    if (ok === null) errors.push(`"${id}" must be ${describeType(id)}; got ${JSON.stringify(v)}.`);
    else out[id] = ok;
  }
  if (errors.length) throw new ToolError(`Some answers are not valid:\n- ${errors.join('\n- ')}`);
  return out as Answers;
}

const WAVES = ['A', 'B', 'C'] as const;
const checkWaves = (w: string[] | undefined): Wave[] => {
  const waves = w?.length ? w : ['A'];
  const bad = waves.filter(x => !(WAVES as readonly string[]).includes(x));
  if (bad.length) throw new ToolError(`waves must be A, B or C; got ${bad.join(', ')}.`);
  return waves as Wave[];
};

const versions = (r: Result) => ({ rules_version: r.rules_version, law_reviewed: r.law_reviewed, catalog_version: CATALOG_VERSION });
const DISCLAIMER = 'A screening aid, not legal advice. Borderline cases need a lawyer.';

// ---- classify_ai_system ------------------------------------------------------------------

export function classifySystem(args: { answers?: Record<string, unknown>; today?: string }) {
  const answers = validateAnswers(args.answers);
  const today = checkDate(args.today);
  const r = classify(answers, today);
  const p = plan(answers, { today });
  const assumed = unansweredClassifierInputs(answers, p);
  return {
    tier: r.tier,
    tier_name: r.tier_name,
    high_risk_route: r.high_risk_route,
    art63_exempt: r.art63_exempt,
    gpai: r.gpai,
    roles: r.roles,
    reasons: r.reasons,
    obligations: r.obligations.map(o => ({ title: o.title, ref: o.ref, who: o.who, applies: o.status.applies, applies_from: o.status.from ?? null, status: o.status.label, detail: o.detail })),
    notes: r.notes,
    unanswered_classification_inputs: assumed,
    assumption: assumed.length
      ? `${assumed.length} classification question${assumed.length === 1 ? ' is' : 's are'} unanswered, so this result assumes the usual answer for each (for example, no prohibited practice and no Annex III use case). Ask them before relying on it.`
      : null,
    as_of: today,
    ...versions(r),
    disclaimer: DISCLAIMER,
  };
}

// ---- list_applicable_documents ------------------------------------------------------------

const docLabel = (id: string) => INPUT_BY_ID.get(id as InputId)?.label ?? id;

export function listDocuments(args: { answers?: Record<string, unknown>; waves?: string[]; today?: string }) {
  const answers = validateAnswers(args.answers);
  const today = checkDate(args.today);
  const waves = checkWaves(args.waves);
  const r = classify(answers, today);
  return {
    tier_name: r.tier_name,
    documents: applicableDocuments(answers, r, { waves }).map(d => {
      // Same rule as get_missing_inputs: an input is answered when it is present, so [] for
      // a multiple-choice input ("none apply") counts.
      const c = completeness(d.id, answers, r);
      const missing = c.required.filter(id => !(id in (answers as Record<string, unknown>)));
      const ratio = c.required.length ? (c.required.length - missing.length) / c.required.length : 1;
      const doc = DOCUMENTS.find(x => x.id === d.id)!;
      return {
        id: d.id,
        title: d.title,
        wave: d.wave,
        why: d.because === 'always' ? 'Needed for every system' : d.because.startsWith('Art.') ? `Required by ${d.because}` : 'Applies because of the answers',
        legal_basis: doc.legal_basis,
        complete_percent: Math.round(ratio * 100),
        missing: missing.map(id => ({ id, label: docLabel(id) })),
        can_render: hasTemplate(d.id),
      };
    }),
    waves,
    as_of: today,
    ...versions(r),
  };
}

// ---- get_missing_inputs -------------------------------------------------------------------

export function describeInput(id: InputId) {
  const i = INPUT_BY_ID.get(id)!;
  return {
    id,
    label: i.label,
    type: i.type,
    expects: describeType(id),
    options: i.options?.map(o => ({ id: o, ...optionText(i.options_from, o) })),
    fields: i.fields,
    field_options: i.enums ? Object.fromEntries(Object.entries(i.enums).map(([f, vs]) => [f, vs.map(v => ({ id: v, label: enumText(v) }))])) : undefined,
    unit: i.unit,
    group: GROUPS.find(g => g.id === i.group)?.label ?? i.group,
    scope: i.scope,
    legal_basis: i.sources,
  };
}

export function missingInputs(args: { answers?: Record<string, unknown>; document_id?: string; waves?: string[]; include_optional?: boolean; limit?: number; today?: string }) {
  const answers = validateAnswers(args.answers);
  const today = checkDate(args.today);
  const waves = checkWaves(args.waves);
  const a = answers as Record<string, unknown>;
  const p = plan(answers, { today, waves });
  const neededBy = new Map<string, string[]>();
  for (const d of p.documents) for (const id of DOCUMENTS.find(x => x.id === d.id)!.inputs.required) neededBy.set(id, [...(neededBy.get(id) ?? []), d.title]);

  let questions = p.questions.filter(q => q.stage !== 'optional' || args.include_optional);
  if (args.document_id) {
    const doc = DOCUMENTS.find(d => d.id === args.document_id);
    if (!doc) throw new ToolError(`"${args.document_id}" is not a catalog document. list_applicable_documents gives the ids.`);
    const wanted = new Set([...doc.inputs.required, ...(args.include_optional ? doc.inputs.optional : [])]);
    questions = questions.filter(q => wanted.has(q.id));
  }
  // After validation, an input is answered exactly when its id is present ([] included).
  const open = questions.filter(q => !(q.id in a));
  const limit = Math.max(1, Math.min(args.limit ?? 10, 50));
  return {
    remaining: open.length,
    next: open.slice(0, limit).map(q => ({
      ...describeInput(q.id),
      stage: q.stage,
      needed_for: q.stage === 'classify' ? ['the classification'] : (neededBy.get(q.id) ?? ['optional detail']),
    })),
    note: open.length
      ? 'Ask these in plain words, in this order. Answers to earlier questions can add or remove later ones, so call this again after each batch. Do not guess answers the user has not given.'
      : 'Nothing left to ask for the classification and the applicable documents.',
    as_of: today,
  };
}

// ---- render_document ----------------------------------------------------------------------

export function renderDoc(args: { document_id: string; answers?: Record<string, unknown>; today?: string }) {
  const answers = validateAnswers(args.answers);
  const today = checkDate(args.today);
  const doc = DOCUMENTS.find(d => d.id === args.document_id);
  if (!doc) throw new ToolError(`"${args.document_id}" is not a catalog document. list_applicable_documents gives the ids.`);
  if (!hasTemplate(doc.id)) throw new ToolError(`"${doc.title}" has no template yet. Templates exist for the deployer and SME documents (wave A).`);
  const r = classify(answers, today);
  const applies = applicableDocuments(answers, r, { waves: ['A', 'B', 'C'] }).some(d => d.id === doc.id);
  const rendered = renderDocument(doc.id, answers, r, today);
  return {
    document_id: doc.id,
    title: rendered.title,
    applies,
    warning: applies ? null : `This document does not apply to the system as answered (${r.tier_name}). It was rendered anyway.`,
    missing: rendered.meta.missing.map(id => ({ id, label: docLabel(id) })),
    markdown: toMarkdown(rendered),
    as_of: today,
    generated_on: fmt(today),
    rules_version: RULES.rules_version,
  };
}

/** Every document with a template, for the server instructions and the tool descriptions. */
export const RENDERABLE = DOCUMENTS.filter(d => hasTemplate(d.id)).map(d => d.id as DocumentId);
export const INPUT_COUNT = INPUTS.length;
