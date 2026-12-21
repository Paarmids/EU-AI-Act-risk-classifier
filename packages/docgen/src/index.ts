import templatesJson from '../generated/templates.json' with { type: 'json' };
import type { Answers } from '../../catalog/src/generated/types.ts';
import type { Result } from '../../engine/src/engine.ts';
import { render, type SectionDraft } from './render.ts';
import type { CompiledTemplate } from './template.ts';

export const TEMPLATES = templatesJson.templates as CompiledTemplate[];
const BY_ID = new Map(TEMPLATES.map(t => [t.id, t]));

export const hasTemplate = (id: string) => BY_ID.has(id);

/** Renders the document `id` for one system. Throws if there is no template for it. */
export function renderDocument(id: string, answers: Answers, result: Result, today: string, drafts?: Record<string, SectionDraft>) {
  const t = BY_ID.get(id);
  if (!t) throw new Error(`No template for "${id}"`);
  return render(t, { answers, result, today, drafts });
}

/** The sections of a document that can be drafted, with their headings. */
export function draftableSections(id: string): string[] {
  return BY_ID.get(id)?.sections.filter(s => s.kind === 'drafted').map(s => s.id) ?? [];
}

export { render, formatValue, sourceFor, unknownRefs } from './render.ts';
export type { SectionDraft, RenderContext } from './render.ts';
export { toMarkdown, toHtml, documentText, plain } from './blocks.ts';
export type { Block, Inline, RenderedDocument, SourceRef } from './blocks.ts';
export { toDocx } from './docx.ts';
export { inventoryCsv, inventoryMarkdown } from './inventory.ts';
export type { InventoryEntry } from './inventory.ts';
export type { CompiledTemplate, Section, SectionKind } from './template.ts';
export { makeBaseline, diffSystem, diffResults, snapshotResult, issueDocument, reviewDocument, CURRENT } from './changes.ts';
export type { SystemBaseline, SystemChanges, IssuedDocument, DocumentReview, Change, TrackEnv } from './changes.ts';
