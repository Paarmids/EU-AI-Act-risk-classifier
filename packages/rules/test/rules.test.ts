import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { atomicRefs, checkRules, knownRefs, readRules, renderRulesJson, RULES_JSON, type Rules } from '../src/rules.ts';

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
    ['a duplicate article ref', r => { r.articles.push({ ...r.articles[0], id: 'other' }); }, /articles: duplicate ref "Art. 2\(1\)"/],
    ['an article with an unknown source', r => { r.articles[0].source = 'blog'; }, /articles.art_2_1: unknown source "blog"/],
    ['a malformed article ref', r => { r.articles[0].ref = 'Article 2'; }, /must match pattern/],
    ['an unknown field', r => { (r.art63[0] as unknown as Record<string, unknown>).note = 'x'; }, /must NOT have additional properties/],
  ])('%s', (_n, f, msg) => expect(broken(f)).toMatch(msg));
});

describe('atomicRefs', () => {
  test.each<[string, string[]]>([
    ['Art. 27', ['Art. 27']],
    ['Art. 43, 47, 48', ['Art. 43', 'Art. 47', 'Art. 48']],
    ['Art. 72, 73', ['Art. 72', 'Art. 73']],
    ['Art. 26(1)-(2)', ['Art. 26(1)']],
    ['Art. 2(2), Art. 102-109', ['Art. 2(2)', 'Art. 102']],
    ['Art. 26(9); GDPR Art. 35', ['Art. 26(9)', 'GDPR Art. 35']],
    ['Art. 53(1)(a), Annex XI', ['Art. 53(1)(a)', 'Annex XI']],
    ['Art. 6(3), last subparagraph', ['Art. 6(3)']],
    ['Annex III, 4(a)', ['Annex III']],
    ['See Art. 27 (fundamental rights) and Art. 86.', ['Art. 27', 'Art. 86']],
  ])('%s', (text, refs) => expect(atomicRefs(text)).toEqual(refs));

  test('every table ref is known', () => {
    const known = knownRefs(data);
    expect(known.has('Art. 5(1)(a)')).toBe(true);
    expect(known.has('Art. 50(4)')).toBe(true);
    expect(known.has('Art. 999')).toBe(false);
  });

  test('article titles only mention references the registry knows', () => {
    const known = knownRefs(data);
    for (const a of data.articles) expect(atomicRefs(a.title).filter(r => !known.has(r)), a.id).toEqual([]);
  });
});
