// Golden tests: the v2 engine, fed v1 answers through the adapter, must give exactly what
// the frozen v1 engine gives (tier, route, reasons, obligations with text and dates,
// notes), except for the intended legal fixes, which are patched in by name below.
import { describe, expect, test } from 'vitest';
import { createRequire } from 'node:module';
import { classify } from '../src/engine.ts';
import { fromV1, toV1Result, toV1Id, type V1Answers, type V1Result } from '../src/v1-adapter.ts';
import { scenarios } from './scenarios.ts';
import { RULES } from '../src/engine.ts';

const require = createRequire(import.meta.url);
const v1 = require('../legacy/engine.v1.cjs');

const TODAYS = ['2025-01-01', '2026-11-01', '2026-12-21', '2028-09-01'];

/** The intended differences from v1, applied to a v1 result. */
function expectedV2(s: V1Answers, r: V1Result): V1Result {
  const e: V1Result = structuredClone(r);
  const deployer = s.role === 'deployer' || s.role === 'both';
  const onlyPoint2 = (s.annexIII ?? []).length > 0 && (s.annexIII ?? []).every(id => id === 'infra');
  // Fix 1: Art. 27(1) and Art. 86(1) exclude Annex III point 2.
  if (r.highRiskRoute === 'annexIII' && deployer && onlyPoint2) {
    e.obligations = e.obligations.filter(o => o.ref !== 'Art. 86' && o.ref !== 'Art. 27');
    if (s.publicBody) {
      const at = e.notes.findIndex(n => n.ref === 'Art. 25(1)');
      e.notes.splice(at, 0, { text: 'Critical infrastructure systems (Annex III, point 2) are excluded from the fundamental rights impact assessment and from the right to an explanation.', ref: 'Art. 27(1); Art. 86(1)' });
    }
  }
  return e;
}

const all = scenarios();

describe('v2 matches frozen v1', () => {
  test('on the whole scenario matrix, apart from the named legal fixes', () => {
    let compared = 0, patched = 0;
    const failures: string[] = [];
    for (const s of all) for (const today of TODAYS) {
      const r1 = v1.classify(s, today) as V1Result;
      const want = expectedV2(s, r1);
      if (JSON.stringify(want) !== JSON.stringify(r1)) patched++;
      const got = toV1Result(classify(fromV1(s), today));
      compared++;
      if (JSON.stringify(got) !== JSON.stringify(want) && failures.length < 5) failures.push(JSON.stringify({ s, today, got, want }).slice(0, 1500));
    }
    expect(failures).toEqual([]);
    expect(compared).toBeGreaterThan(20000);
    // The fix must actually be exercised, and must stay a small, named set of cases.
    expect(patched).toBeGreaterThan(0);
    expect(patched).toBeLessThan(compared / 20);
  });

  test('the rule tables match v1 one to one', () => {
    expect(RULES.prohibited.map(p => [toV1Id.prohibited(p.id), p.ref, p.label, p.source === 'omnibus' ? p.effective_from : undefined]))
      .toEqual(v1.PROHIBITED.map((p: { id: string; ref: string; label: string; from?: string }) => [p.id, p.ref, p.label, p.from]));
    expect(RULES.annex_iii.map(x => [toV1Id.annexIII(x.id), x.area, x.ref, x.label])).toEqual(v1.ANNEX_III.map((x: Record<string, string>) => [x.id, x.area, x.ref, x.label]));
    expect(RULES.art63.map(x => [toV1Id.art63(x.id), x.ref, x.label])).toEqual(v1.ART63.map((x: Record<string, string>) => [x.id, x.ref, x.label]));
    expect(RULES.transparency.map(x => [toV1Id.transparency(x.id), x.role, x.ref, x.label, x.duty, x.detail])).toEqual(v1.TRANSPARENCY.map((x: Record<string, string>) => [x.id, x.role, x.ref, x.label, x.duty, x.detail]));
    expect(RULES.law_reviewed).toBe(v1.LAW_REVIEWED);
  });
});
