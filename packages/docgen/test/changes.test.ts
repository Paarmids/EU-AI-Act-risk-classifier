import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { classify } from '../../engine/src/engine.ts';
import type { Answers } from '../../catalog/src/generated/types.ts';
import { PRESETS } from '../../web/src/model/presets.ts';
import { readTemplate, TEMPLATES_DIR } from '../src/build.ts';
import { toMarkdown } from '../src/blocks.ts';
import { CURRENT, diffResults, diffSystem, hash, issueDocument, makeBaseline, reviewDocument, snapshotResult, type TrackEnv } from '../src/changes.ts';
import { COMPLETE } from './fixtures.ts';

const CV = PRESETS[0].answers as Answers;
const TODAY = '2026-12-21';
const LATER = '2027-03-01';
const set = (a: Answers, k: string, v: unknown) => ({ ...a, [k]: v }) as Answers;

describe('system baselines', () => {
  test('nothing changed: no changes, on the same day or later', () => {
    const b = makeBaseline(CV, TODAY);
    expect(b.result.tier).toBe('high_risk');
    expect(b.result.documents).toContain('classification_report');
    for (const day of [TODAY, LATER]) {
      const c = diffSystem(b, CV, day);
      expect(c.any).toBe(false);
      expect([c.law, c.answers, c.changed_inputs, c.invalid]).toEqual([[], [], [], []]);
      expect(c.rules).toBeNull();
    }
  });

  test('the baseline is a copy: later edits to the answers do not change it', () => {
    const a = structuredClone(CV) as Record<string, unknown>;
    const b = makeBaseline(a as Answers, TODAY);
    (a['hr.annex_iii'] as string[]).push('education_access');
    expect(b.answers['hr.annex_iii']).toEqual(['emp_recruit']);
  });

  test('a rules update that moves a date is reported as a law change, with old and new dates', () => {
    // A baseline taken under older rules, where Art. 9 applied from 2 Aug 2026.
    const b = makeBaseline(CV, TODAY);
    b.rules_version = '0.9.0';
    b.result.obligations = b.result.obligations.map(o => (o.ref === 'Art. 9' ? { ...o, from: '2026-08-02' } : o));
    const c = diffSystem(b, CV, TODAY);
    expect(c.rules).toEqual({ from: '0.9.0', to: CURRENT.rules_version });
    expect(c.law).toEqual([{ kind: 'obligation_date', ref: 'Art. 9', text: 'Art. 9 (Risk management system across the whole lifecycle, Provider) now applies from 2 Dec 2027, was 2 Aug 2026.' }]);
    expect(c.answers).toEqual([]);
    expect(c.any).toBe(true);
  });

  test('a rules update that changes the tier, adds a duty and a document is a law change', () => {
    const b = makeBaseline(CV, TODAY);
    b.result = { ...b.result, tier: 'minimal', tier_name: 'Minimal risk', obligations: b.result.obligations.filter(o => o.ref !== 'Art. 10'), documents: b.result.documents.filter(d => d !== 'technical_documentation') };
    const kinds = diffSystem(b, CV, TODAY).law.map(x => x.kind);
    expect(kinds).toEqual(['tier', 'obligation_added', 'document_added']);
  });

  test("the user's own changes are kept apart from law changes", () => {
    const b = makeBaseline(CV, TODAY);
    const now = set(CV, 'hr.annex_iii', []);
    const c = diffSystem(b, now, TODAY);
    expect(c.law).toEqual([]);
    expect(c.changed_inputs).toEqual(['hr.annex_iii']);
    expect(c.answers[0]).toMatchObject({ kind: 'tier', text: 'Classification changed from High-risk AI system to Minimal risk.' });
    expect(c.answers.some(x => x.kind === 'obligation_removed' && x.ref === 'Art. 9')).toBe(true);
    expect(c.answers.some(x => x.kind === 'document_removed')).toBe(true);
  });

  test('an answer the catalog no longer accepts is flagged', () => {
    const b = makeBaseline(CV, TODAY);
    const c = diffSystem(b, set(CV, 'hr.annex_iii', ['emp_recruit', 'retired_option']), TODAY);
    expect(c.invalid.map(x => x.id)).toEqual(['hr.annex_iii']);
    expect(c.invalid[0].text).toMatch(/retired_option is no longer an option/);
  });

  test('catalog version changes are reported', () => {
    const b = makeBaseline(CV, TODAY);
    b.catalog_version = '0.4.0';
    expect(diffSystem(b, CV, TODAY).catalog).toEqual({ from: '0.4.0', to: CURRENT.catalog_version });
  });

  test('diffResults is empty for identical snapshots and symmetric in what it finds', () => {
    const s = snapshotResult(CV, classify(CV, TODAY));
    expect(diffResults(s, s)).toEqual([]);
    const other = snapshotResult(COMPLETE, classify(COMPLETE, TODAY));
    expect(diffResults(s, other).length).toBeGreaterThan(0);
    expect(diffResults(other, s).length).toBe(diffResults(s, other).length);
  });
});

describe('issued documents', () => {
  const bankResult = classify(COMPLETE, TODAY);

  test('an unchanged document does not need review, even months later', () => {
    const issued = issueDocument('fria', COMPLETE, bankResult, TODAY);
    expect(issued.structure_version).toBe('commission-draft-2026-11');
    expect(issued.required).toContain('risk.items');
    expect(reviewDocument(issued, COMPLETE, undefined)).toEqual({ needs_review: false, changes: [] });
    expect(reviewDocument(issued, COMPLETE, undefined, CURRENT)).toEqual({ needs_review: false, changes: [] });
  });

  test("an answer the document uses changed: needs review, naming the question", () => {
    const issued = issueDocument('fria', COMPLETE, bankResult, TODAY);
    const r = reviewDocument(issued, set(COMPLETE, 'ov.who', 'A new oversight team'), undefined);
    expect(r.needs_review).toBe(true);
    expect(r.changes).toEqual([{ kind: 'answer_changed', text: expect.stringMatching(/^Answers changed since it was issued: .+\.$/) }]);
  });

  test('an answer the document does not use does not trigger a review', () => {
    const issued = issueDocument('notice_chatbot', COMPLETE, bankResult, TODAY);
    expect(reviewDocument(issued, set(COMPLETE, 'risk.items', []), undefined).needs_review).toBe(false);
  });

  test('a document that prints the classification needs review when the law moves a date', () => {
    const issued = issueDocument('classification_report', COMPLETE, bankResult, TODAY);
    issued.result.obligations = issued.result.obligations.map((o, i) => (i === 0 ? { ...o, from: '2026-01-01' } : o));
    const r = reviewDocument(issued, COMPLETE, undefined);
    expect(r.changes.map(c => c.kind)).toEqual(['obligation_date']);
  });

  test('swapping in the final Commission FRIA template marks the FRIA for review without changing its text', () => {
    const issued = issueDocument('fria', COMPLETE, bankResult, TODAY);
    const before = structuredClone(issued);
    const textBefore = toMarkdown(issued.rendered);

    // The "final" template: a new structure version, one reworded section, one new
    // section, and a question moved from optional to required in the catalog.
    const src = readFileSync(join(TEMPLATES_DIR, 'fria.md'), 'utf8')
      .replace('template_version: 0.1.0', 'template_version: 1.0.0')
      .replace("in the order of the Commission's draft template", "in the order of the Commission's final template")
      + '\n<!-- section consultation fixed -->\n## 7. Consultation of affected groups\n\nRecord how affected groups were consulted.\n';
    const finalFria = { ...readTemplate(src, 'fria.md'), structure_version: 'commission-final-2027' };
    const friaDoc = CURRENT.documents.find(d => d.id === 'fria')!;
    const env: TrackEnv = {
      ...CURRENT,
      catalog_version: '0.6.0',
      templates: CURRENT.templates.map(t => (t.id === 'fria' ? finalFria : t)),
      documents: CURRENT.documents.map(d => (d.id === 'fria' ? { ...friaDoc, structure_version: 'commission-final-2027', inputs: { required: [...friaDoc.inputs!.required, 'priv.existing_dpia'], optional: [] } } : d)),
    };

    const r = reviewDocument(issued, COMPLETE, undefined, env);
    expect(r.needs_review).toBe(true);
    expect(r.changes.map(c => c.kind)).toEqual(['structure', 'template_version', 'section_changed', 'section_added', 'new_question']);
    expect(r.changes[0].text).toBe('The official structure changed from commission-draft-2026-11 to commission-final-2027.');
    expect(r.changes[3].text).toBe('New section: 7. Consultation of affected groups.');
    expect(r.changes[4].text).toMatch(/^1 new question: /);

    // The issued record, and its text, are untouched.
    expect(issued).toEqual(before);
    expect(toMarkdown(issued.rendered)).toBe(textBefore);

    // Other documents are not affected by the swap.
    const notice = issueDocument('notice_affected_persons', COMPLETE, bankResult, TODAY);
    expect(reviewDocument(notice, COMPLETE, undefined, env).needs_review).toBe(false);
  });

  test('a removed template or section is reported', () => {
    const issued = issueDocument('fria', COMPLETE, bankResult, TODAY);
    const gone = reviewDocument(issued, COMPLETE, undefined, { ...CURRENT, templates: CURRENT.templates.filter(t => t.id !== 'fria') });
    expect(gone.changes.map(c => c.kind)).toEqual(['template_missing']);
    const fewer = { ...CURRENT.templates.find(t => t.id === 'fria')! };
    fewer.sections = fewer.sections.filter(s => s.id !== 'period_frequency');
    const r = reviewDocument(issued, COMPLETE, undefined, { ...CURRENT, templates: [fewer] });
    expect(r.changes).toEqual([{ kind: 'section_removed', id: 'period_frequency', text: 'Section removed: 2. Period and frequency of use.' }]);
  });

  test('a new AI draft changes the text and is caught', () => {
    const issued = issueDocument('ai_literacy_plan', COMPLETE, bankResult, TODAY);
    const section = CURRENT.templates.find(t => t.id === 'ai_literacy_plan')!.sections.find(s => s.kind === 'drafted')!.id;
    const r = reviewDocument(issued, COMPLETE, { [section]: { paragraphs: ['A drafted paragraph.'], model: 'test', drafted_on: TODAY } });
    expect(r.changes.map(c => c.kind)).toEqual(['text']);
  });

  test('section hashes are stable and sensitive', () => {
    expect(hash('abc')).toBe(hash('abc'));
    expect(hash('abc')).not.toBe(hash('abd'));
    expect(hash('')).toMatch(/^[0-9a-f]{8}$/);
  });
});
