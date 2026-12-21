// Keeps the catalog and the engine in step: obligation refs, engine inputs, and usage.
import { describe, expect, test } from 'vitest';
import { classify, DEFAULTS, ENGINE_INPUTS } from '../src/engine.ts';
import { applicableDocuments, DOCUMENTS, INPUTS } from '../src/documents.ts';
import { fromV1, V1_KEYS } from '../src/v1-adapter.ts';
import { scenarios } from './scenarios.ts';
import type { Answers } from '../../catalog/src/generated/types.ts';

// Every scenario of the golden matrix, plus the cases only v2 can express.
const extra: Answers[] = [
  { 'org.roles': ['deployer'], 'org.modifications': ['substantial_modification'], 'hr.annex_iii': ['emp_recruit'], 'hr.profiling': true },
  { 'org.roles': ['deployer'], 'hr.annex_iii': ['bio_emo'], 'people.workers_affected': true },
  { 'org.roles': ['importer'], 'hr.annex_iii': ['law'] },
  { 'scope.exclusion': 'third_country_law_enforcement' },
];
const emitted = new Set<string>();
for (const a of [...scenarios().map(fromV1), ...extra]) for (const o of classify(a, '2026-12-21').obligations) emitted.add(o.ref);

describe('catalog and engine agree', () => {
  test('every triggered_by ref is an obligation the engine can emit', () => {
    const missing = DOCUMENTS.flatMap(d => (d.triggered_by ?? []).filter(r => !emitted.has(r)).map(r => `${d.id}: ${r}`));
    expect(missing).toEqual([]);
  });

  test('classifier: true marks exactly the inputs the engine reads', () => {
    expect(INPUTS.filter(i => i.classifier).map(i => i.id).sort()).toEqual([...ENGINE_INPUTS].sort());
    expect(Object.keys(DEFAULTS).sort()).toEqual([...ENGINE_INPUTS].sort());
  });

  test('every v1 answer key maps to a catalog input', () => {
    const ids = new Set(INPUTS.map(i => i.id));
    expect(Object.values(V1_KEYS).filter(id => !ids.has(id))).toEqual([]);
  });

  test('every input is used by the engine or by a document', () => {
    const used = new Set<string>(ENGINE_INPUTS);
    for (const d of DOCUMENTS) [...d.inputs.required, ...d.inputs.optional].forEach(id => used.add(id));
    expect(INPUTS.map(i => i.id).filter(id => !used.has(id))).toEqual([]);
  });
});

describe('obligation-driven documents (property over the scenario matrix)', () => {
  // For every scenario and both application dates around the Omnibus deadlines: a document
  // with triggered_by applies exactly when the engine emits one of its refs, except that
  // prohibited and out-of-scope systems get no document beyond those that always apply.
  const triggered = DOCUMENTS.filter(d => d.triggered_by && d.wave !== 'later');
  const cases = [...scenarios().map(fromV1), ...extra];
  test.each(['2026-12-21', '2028-12-31'])('on %s', today => {
    let checked = 0;
    for (const a of cases) {
      const r = classify(a, today);
      const refs = new Set(r.obligations.map(o => o.ref));
      const blocked = r.tier === 'prohibited' || r.tier === 'out_of_scope';
      const got = new Set(applicableDocuments(a, r).map(d => d.id));
      for (const d of triggered) {
        const expected = !blocked && d.triggered_by!.some(ref => refs.has(ref));
        if (got.has(d.id as never) !== expected) throw new Error(`${d.id} for ${JSON.stringify(a)} on ${today}: expected ${expected}`);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });
});
