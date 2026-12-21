// Decides which questions to show for a system, in which order, and in which stage.
// Generated entirely from the catalog: an input is shown only if the engine or an
// applicable document needs it, and only while its ask_when holds.
import { classify, type Result } from '../../../engine/src/engine.ts';
import { applicableDocuments, completeness, isAsked, DOCUMENTS, INPUTS, type ApplicableDocument, type Completeness } from '../../../engine/src/documents.ts';
import groupsJson from '../../../catalog/generated/inputs.json' with { type: 'json' };
import type { Answers, DocumentId, InputId, Wave } from '../../../catalog/src/generated/types.ts';

export const GROUPS = groupsJson.groups as { id: string; label: string; scope: 'org' | 'system' }[];
export const INPUT_BY_ID = new Map(INPUTS.map(i => [i.id as InputId, i]));

/** Asked first, before any classification question: every document needs a name. */
const ALWAYS_FIRST: InputId[] = ['sys.name'];

export type Stage = 'classify' | 'documents' | 'optional';

export interface Question { id: InputId; stage: Stage; group: string; scope: 'org' | 'system' }

export interface Plan {
  result: Result;
  documents: ApplicableDocument[];
  completeness: Map<DocumentId, Completeness>;
  /** Every question to show, in display order. */
  questions: Question[];
  /** Ids per stage, for counting. */
  byStage: Record<Stage, InputId[]>;
}

/** Catalog order: by group order, then by input order within the catalog. */
const ORDER = new Map<string, number>(INPUTS.map((i, n) => [i.id, GROUPS.findIndex(g => g.id === i.group) * 1000 + n]));
const byCatalogOrder = (a: string, b: string) => (ORDER.get(a) ?? 0) - (ORDER.get(b) ?? 0);

export function plan(answers: Answers, opts: { today?: string; waves?: Wave[] } = {}): Plan {
  const waves = (opts.waves ?? ['A']).filter((w): w is 'A' | 'B' | 'C' => w !== 'later');
  const result = classify(answers, opts.today);
  const documents = applicableDocuments(answers, result, { waves });
  const asked = (id: string) => isAsked(id, answers, result);

  const classifyIds = [...ALWAYS_FIRST, ...INPUTS.filter(i => i.classifier).map(i => i.id as InputId).sort(byCatalogOrder)].filter(asked);
  const seen = new Set<string>(classifyIds);
  const docIds: InputId[] = [];
  const optionalIds: InputId[] = [];
  for (const d of documents) {
    const doc = DOCUMENTS.find(x => x.id === d.id)!;
    for (const id of doc.inputs.required) if (!seen.has(id) && asked(id)) { seen.add(id); docIds.push(id as InputId); }
  }
  for (const d of documents) {
    const doc = DOCUMENTS.find(x => x.id === d.id)!;
    for (const id of doc.inputs.optional) if (!seen.has(id) && asked(id)) { seen.add(id); optionalIds.push(id as InputId); }
  }
  docIds.sort(byCatalogOrder);
  optionalIds.sort(byCatalogOrder);

  const q = (stage: Stage) => (id: InputId): Question => {
    const i = INPUT_BY_ID.get(id)!;
    return { id, stage, group: i.group, scope: i.scope };
  };
  return {
    result,
    documents,
    completeness: new Map(documents.map(d => [d.id, completeness(d.id, answers, result)])),
    questions: [...classifyIds.map(q('classify')), ...docIds.map(q('documents')), ...optionalIds.map(q('optional'))],
    byStage: { classify: classifyIds, documents: docIds, optional: optionalIds },
  };
}

/** Classifier questions still unanswered, for the "assuming defaults" notice. */
export function unansweredClassifierInputs(answers: Answers, p: Plan): InputId[] {
  const v = answers as Record<string, unknown>;
  return p.byStage.classify.filter(id => id !== 'sys.name' && (v[id] === undefined || v[id] === null));
}
