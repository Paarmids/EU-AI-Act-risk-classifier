import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { checkRules, readRules, renderRulesJson, RULES_JSON, type Rules } from '../src/rules.ts';

const data = readRules() as Rules;

describe('rules.yaml', () => {
  test('is valid', () => expect(checkRules(data)).toEqual([]));

  test('has the expected tables', () => {
    expect(data.prohibited).toHaveLength(10);
    expect(data.annex_iii).toHaveLength(17);
    expect(data.art63).toHaveLength(4);
    expect(data.transparency).toHaveLength(5);
  });

  test('dates are in the order the law sets them', () => {
    const d = data.dates;
    const order = [d.entry_into_force, d.prohibitions, d.gpai, d.transparency, d.new_bans, d.gpai_legacy, d.annex_iii, d.annex_i, d.public_legacy];
    expect([...order].sort()).toEqual(order);
  });

  test('generated/rules.json is up to date (run: npm run build -w packages/rules)', () => {
    expect(readFileSync(RULES_JSON, 'utf8')).toBe(renderRulesJson(data));
  });
});

describe('checkRules rejects', () => {
  const broken = (f: (r: Rules) => void) => { const c = structuredClone(data); f(c); return checkRules(c).join('\n'); };
  test.each<[string, (r: Rules) => void, RegExp]>([
    ['a duplicate id', r => { r.art63.push({ ...r.art63[0] }); }, /art63: duplicate id "narrow_procedural"/],
    ['an unknown source', r => { r.annex_iii[0].source = 'blog'; }, /unknown source "blog"/],
    ['a date that is not a named date', r => { r.art63[0].effective_from = '2027-01-01'; }, /not one of the named dates/],
    ['an Omnibus ban with the wrong date', r => { r.prohibited[9].effective_from = r.dates.prohibitions; }, /Omnibus bans apply from new_bans/],
    ['a malformed date', r => { r.dates.gpai = '2 Aug 2025'; }, /must match pattern/],
    ['a transparency duty without a role', r => { delete (r.transparency[0] as Partial<Rules['transparency'][0]>).role; }, /must have required property 'role'/],
    ['an unknown field', r => { (r.art63[0] as unknown as Record<string, unknown>).note = 'x'; }, /must NOT have additional properties/],
  ])('%s', (_n, f, msg) => expect(broken(f)).toMatch(msg));
});
