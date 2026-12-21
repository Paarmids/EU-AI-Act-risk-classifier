// A workspace: one organisation, many AI systems. Organisation-scoped answers are
// stored once and shared by every system; system-scoped answers belong to one system.
// All functions are pure and return a new workspace.
import { fromV1, type V1Answers } from '../../../engine/src/v1-adapter.ts';
import { V1_KEYS } from '../../../engine/src/v1-adapter.ts';
import type { Answers, InputId } from '../../../catalog/src/generated/types.ts';
import { INPUT_BY_ID } from './questions.ts';
import type { SectionDraft } from '../../../docgen/src/render.ts';
import type { IssuedDocument, SystemBaseline } from '../../../docgen/src/changes.ts';

export const WORKSPACE_SCHEMA = 1;

export interface SystemRecord {
  id: string;
  /** System-scoped answers only. */
  answers: Answers;
  created: string;
  updated: string;
  /** AI drafts of document sections, by document id, then section id. Optional: older workspaces have none. */
  drafts?: Record<string, Record<string, SectionDraft>>;
  /** What the user last reviewed, to report what changed since. Optional: older workspaces have none. */
  reviewed?: SystemBaseline;
  /** The last issued copy of each document, by document id. Its text is never changed. */
  issued?: Record<string, IssuedDocument>;
}

export interface Workspace {
  schema: typeof WORKSPACE_SCHEMA;
  /** Organisation-scoped answers, shared by every system. */
  org: Answers;
  systems: SystemRecord[];
  activeId: string | null;
}

export const emptyWorkspace = (): Workspace => ({ schema: WORKSPACE_SCHEMA, org: {}, systems: [], activeId: null });

const now = () => new Date().toISOString();
const newId = () => (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2));

export const scopeOf = (id: string) => {
  const i = INPUT_BY_ID.get(id as InputId);
  if (!i) throw new Error(`Unknown input ${id}`);
  return i.scope;
};

/** The answers the engine sees for one system: organisation answers plus its own. */
export function mergedAnswers(ws: Workspace, systemId: string): Answers {
  const s = ws.systems.find(x => x.id === systemId);
  if (!s) throw new Error(`No system ${systemId}`);
  return { ...ws.org, ...s.answers };
}

export const activeSystem = (ws: Workspace) => ws.systems.find(s => s.id === ws.activeId) ?? null;

/** Splits answers by scope. Unknown keys are dropped and reported. */
export function splitByScope(a: Answers): { org: Answers; system: Answers; unknown: string[] } {
  const org: Record<string, unknown> = {}, system: Record<string, unknown> = {}, unknown: string[] = [];
  for (const [k, v] of Object.entries(a)) {
    if (!INPUT_BY_ID.has(k as InputId)) { unknown.push(k); continue; }
    (scopeOf(k) === 'org' ? org : system)[k] = v;
  }
  return { org: org as Answers, system: system as Answers, unknown };
}

export interface AddResult { ws: Workspace; id: string; conflicts: InputId[]; unknown: string[] }

/**
 * Adds a system. Organisation answers it carries fill in what the workspace has not
 * answered yet; where the workspace already has a different answer, the workspace
 * answer is kept and the input is reported as a conflict.
 */
export function addSystem(ws: Workspace, answers: Answers = {}): AddResult {
  const { org, system, unknown } = splitByScope(answers);
  const current = ws.org as Record<string, unknown>;
  const nextOrg: Record<string, unknown> = { ...current };
  const conflicts: InputId[] = [];
  for (const [k, v] of Object.entries(org)) {
    if (current[k] === undefined) nextOrg[k] = v;
    else if (JSON.stringify(current[k]) !== JSON.stringify(v)) conflicts.push(k as InputId);
  }
  const t = now();
  const rec: SystemRecord = { id: newId(), answers: system, created: t, updated: t };
  return { ws: { ...ws, org: nextOrg as Answers, systems: [...ws.systems, rec], activeId: rec.id }, id: rec.id, conflicts, unknown };
}

/** Sets or clears (value undefined) one answer, in the organisation or the system by scope. */
export function setAnswer(ws: Workspace, systemId: string, id: InputId, value: unknown): Workspace {
  const clear = value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
  const put = (a: Answers) => {
    const copy: Record<string, unknown> = { ...a };
    if (clear) delete copy[id]; else copy[id] = value;
    return copy as Answers;
  };
  if (scopeOf(id) === 'org') return { ...ws, org: put(ws.org) };
  return {
    ...ws,
    systems: ws.systems.map(s => (s.id === systemId ? { ...s, answers: put(s.answers), updated: now() } : s)),
  };
}

/** Stores (or, with null, removes) the AI draft of one section of one document. */
export function setDraft(ws: Workspace, systemId: string, documentId: string, sectionId: string, draft: SectionDraft | null): Workspace {
  return {
    ...ws,
    systems: ws.systems.map(s => {
      if (s.id !== systemId) return s;
      const doc = { ...(s.drafts?.[documentId] ?? {}) };
      if (draft) doc[sectionId] = draft; else delete doc[sectionId];
      const drafts = { ...(s.drafts ?? {}), [documentId]: doc };
      if (!Object.keys(doc).length) delete drafts[documentId];
      return { ...s, drafts, updated: now() };
    }),
  };
}

/** Records what the user has reviewed for a system (from makeBaseline). */
export function markReviewed(ws: Workspace, systemId: string, baseline: SystemBaseline): Workspace {
  return { ...ws, systems: ws.systems.map(s => (s.id === systemId ? { ...s, reviewed: baseline } : s)) };
}

/** Stores (or, with null, removes) the issued copy of a document. A new issue replaces the last one. */
export function recordIssued(ws: Workspace, systemId: string, documentId: string, issued: IssuedDocument | null): Workspace {
  return {
    ...ws,
    systems: ws.systems.map(s => {
      if (s.id !== systemId) return s;
      const all = { ...(s.issued ?? {}) };
      if (issued) all[documentId] = issued; else delete all[documentId];
      return { ...s, issued: all };
    }),
  };
}

export function removeSystem(ws: Workspace, systemId: string): Workspace {
  const systems = ws.systems.filter(s => s.id !== systemId);
  return { ...ws, systems, activeId: ws.activeId === systemId ? (systems[0]?.id ?? null) : ws.activeId };
}

export const selectSystem = (ws: Workspace, systemId: string): Workspace => ({ ...ws, activeId: systemId });

/**
 * Imports a JSON export of the free classifier ({ answers, result }) or bare v1
 * answers. Throws with a readable message if it is not one.
 */
export function importV1Json(ws: Workspace, text: string): AddResult {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error('This is not valid JSON.'); }
  const answers = (data && typeof data === 'object' && 'answers' in data ? (data as { answers: unknown }).answers : data) as Record<string, unknown>;
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) throw new Error('Expected the JSON export of the classifier: an object with "answers".');
  const known = Object.keys(answers).filter(k => k in V1_KEYS);
  if (!known.length) throw new Error('No classifier answers found in this JSON.');
  const ignored = Object.keys(answers).filter(k => !(k in V1_KEYS));
  const res = addSystem(ws, fromV1(answers as V1Answers));
  return { ...res, unknown: [...res.unknown, ...ignored] };
}

/** Basic shape check for data read back from storage or a workspace file. */
export function isWorkspace(x: unknown): x is Workspace {
  if (!x || typeof x !== 'object') return false;
  const w = x as Workspace;
  return w.schema === WORKSPACE_SCHEMA && typeof w.org === 'object' && Array.isArray(w.systems) && w.systems.every(s => typeof s.id === 'string' && typeof s.answers === 'object');
}
