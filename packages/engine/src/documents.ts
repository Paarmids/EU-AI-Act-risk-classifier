// Which documents apply to a system, and how complete each one is.
// Applicability comes only from the engine result and the catalog, never from model output.
import inputsJson from '../../catalog/generated/inputs.json' with { type: 'json' };
import documentsJson from '../../catalog/generated/documents.json' with { type: 'json' };
import { parse, evaluate, type Expr } from '../../catalog/src/expr.ts';
import type { Answers, DocumentId, InputId } from '../../catalog/src/generated/types.ts';
import type { ResolvedDocument, ResolvedInput } from '../../catalog/src/load.ts';
import type { Result } from './engine.ts';

export const DOCUMENTS = documentsJson.documents as ResolvedDocument[];
export const INPUTS = inputsJson.inputs as ResolvedInput[];

const exprCache = new Map<string, Expr>();
const compiled = (src: string) => {
  let e = exprCache.get(src);
  if (!e) { e = parse(src); exprCache.set(src, e); }
  return e;
};

/** The result fields expressions may read, under the names RESULT_FIELDS uses. */
function resultContext(r: Result) {
  return { tier: r.tier, high_risk_route: r.high_risk_route, art63_exempt: r.art63_exempt, gpai: r.gpai };
}

export interface ApplicableDocument {
  id: DocumentId;
  title: string;
  wave: ResolvedDocument['wave'];
  /** Why it applies: the obligation ref that triggers it, or its applies_when expression. */
  because: string;
}

/**
 * Documents that apply to a classified system, in catalog order. Prohibited and
 * out-of-scope systems only get the documents that always apply (the classification
 * report and the inventory entry): nothing that would help put them into use.
 */
export function applicableDocuments(answers: Answers, result: Result, opts: { waves?: ResolvedDocument['wave'][] } = {}): ApplicableDocument[] {
  const waves = opts.waves ?? ['A', 'B', 'C'];
  const refs = new Set(result.obligations.map(o => o.ref));
  const blocked = result.tier === 'prohibited' || result.tier === 'out_of_scope';
  const ctx = { answers: answers as Record<string, unknown>, roles: result.roles, result: resultContext(result) };
  const out: ApplicableDocument[] = [];
  for (const d of DOCUMENTS) {
    if (!waves.includes(d.wave)) continue;
    let because: string | null = null;
    if (d.triggered_by) {
      const hit = d.triggered_by.find(r => refs.has(r));
      if (hit) because = hit;
    } else if (d.applies_when && evaluate(compiled(d.applies_when), ctx)) {
      because = d.applies_when;
    }
    if (because === null) continue;
    if (blocked && d.applies_when !== 'always') continue;
    out.push({ id: d.id as DocumentId, title: d.title, wave: d.wave, because });
  }
  return out;
}

export interface Completeness {
  id: DocumentId;
  /** Required inputs that are currently asked (their ask_when holds). */
  required: InputId[];
  filled: InputId[];
  missing: InputId[];
  /** filled / required, 1 when nothing is required. */
  ratio: number;
}

const inputById = new Map(INPUTS.map(i => [i.id, i]));

/** Whether an input is asked, given the answers so far. */
export function isAsked(id: string, answers: Answers, result?: Result): boolean {
  const i = inputById.get(id);
  if (!i) throw new Error(`Unknown input ${id}`);
  if (!i.ask_when) return true;
  return evaluate(compiled(i.ask_when), { answers: answers as Record<string, unknown>, roles: result?.roles, result: result && resultContext(result) });
}

/** Answered means present and not empty. `false` and `0` are answers. */
export function isAnswered(v: unknown): boolean {
  if (v === undefined || v === null || v === '') return false;
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

export function completeness(documentId: DocumentId, answers: Answers, result?: Result): Completeness {
  const d = DOCUMENTS.find(x => x.id === documentId);
  if (!d) throw new Error(`Unknown document ${documentId}`);
  const required = d.inputs.required.filter(id => isAsked(id, answers, result)) as InputId[];
  const values = answers as Record<string, unknown>;
  const filled = required.filter(id => isAnswered(values[id]));
  const missing = required.filter(id => !isAnswered(values[id]));
  return { id: d.id as DocumentId, required, filled, missing, ratio: required.length ? filled.length / required.length : 1 };
}
