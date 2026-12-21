import { describe, expect, test } from 'vitest';
import { classify, RULES } from '../src/engine.ts';
import { fromV1 } from '../src/v1-adapter.ts';
import { atomicRefs, knownRefs } from '../../rules/src/rules.ts';
import { scenarios } from './scenarios.ts';

// Every reference the engine can emit must be in rules.yaml, so that generated
// documents never cite an article the rules do not know.
describe('engine citations', () => {
  test('every reference in every result is known to rules.yaml', () => {
    const known = knownRefs(RULES);
    const unknown = new Map<string, string>();
    for (const s of scenarios()) for (const day of ['2025-06-01', '2028-12-31']) {
      const r = classify(fromV1(s), day);
      for (const x of [...r.obligations, ...r.reasons, ...r.notes]) {
        const all = [x.ref, 'text' in x ? x.text : '', 'detail' in x ? x.detail ?? '' : '', 'title' in x ? x.title : ''].join(' ');
        for (const ref of atomicRefs(all)) if (!known.has(ref)) unknown.set(ref, x.ref);
      }
    }
    expect([...unknown]).toEqual([]);
  });
});
