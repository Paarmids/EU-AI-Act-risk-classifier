import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadCatalog, readRaw, validate, type RawCatalog } from '../src/load.ts';
import { renderOutputs } from '../src/build.ts';

const raw = readRaw();
const { catalog, errors } = loadCatalog();

describe('the real catalogs', () => {
  test('validate with no errors', () => {
    expect(errors).toEqual([]);
    expect(catalog).not.toBeNull();
  });

  test('have the expected size', () => {
    expect(catalog!.inputs).toHaveLength(57);
    expect(catalog!.groups).toHaveLength(15);
    expect(catalog!.documents).toHaveLength(37);
    const waves = Object.fromEntries(['A', 'B', 'C', 'later'].map(w => [w, catalog!.documents.filter(d => d.wave === w).length]));
    expect(waves).toEqual({ A: 16, B: 11, C: 4, later: 6 });
  });

  test('every group is used', () => {
    const used = new Set(catalog!.inputs.map(i => i.group));
    expect(catalog!.groups.filter(g => !used.has(g.id)).map(g => g.id)).toEqual([]);
  });

  test('shared inputs reach the documents the plan promises', () => {
    const count = (id: string) => catalog!.documents.filter(d => d.inputs.required.includes(id) || d.inputs.optional.includes(id)).length;
    expect(count('sys.name')).toBe(20);
    expect(count('org.name')).toBe(16);
    expect(count('sys.intended_purpose')).toBe(13);
  });

  test('the FRIA and the linked DPIA share their risk and people inputs', () => {
    const doc = (id: string) => catalog!.documents.find(d => d.id === id)!;
    for (const id of ['risk.items', 'people.categories']) {
      expect(doc('fria').inputs.required).toContain(id);
      expect(doc('dpia_linked').inputs.required).toContain(id);
    }
  });

  test('generated files are up to date (run: npm run build -w packages/catalog)', () => {
    for (const o of renderOutputs(catalog!)) expect(readFileSync(o.path, 'utf8'), o.path).toBe(o.content);
  });
});

// Each case breaks a copy of the real catalogs in one way and checks the loader says so.
const broken = (mutate: (r: RawCatalog) => void) => {
  const copy: RawCatalog = structuredClone(raw);
  mutate(copy);
  return validate(copy);
};
const input = (r: RawCatalog, id: string) => r.inputs.inputs.find(i => i.id === id)!;
const doc = (r: RawCatalog, id: string) => r.documents.documents.find(d => d.id === id)!;

describe('the loader rejects', () => {
  test.each<[string, (r: RawCatalog) => void, RegExp]>([
    ['a duplicate input id', r => r.inputs.inputs.push({ ...input(r, 'sys.name') }), /Duplicate input id "sys.name"/],
    ['a duplicate document id', r => r.documents.documents.push({ ...doc(r, 'fria') }), /Duplicate document id "fria"/],
    ['an unknown group', r => { input(r, 'sys.name').group = 'nowhere'; }, /sys.name: unknown group "nowhere"/],
    ['a document input that does not exist', r => { doc(r, 'fria').inputs!.required.push('sys.colour'); }, /document fria: "sys.colour" matches no input/],
    ['a glob that matches nothing', r => { doc(r, 'fria').inputs!.required.push('zzz.*'); }, /"zzz.\*" matches no input/],
    ['an input both required and optional', r => { doc(r, 'fria').inputs!.optional = ['priv.existing_dpia', 'sys.name']; }, /"sys.name" is both required and optional/],
    ['triggered_by and applies_when together', r => { doc(r, 'fria').applies_when = 'always'; }, /documents\.yaml\/documents\/\d+: must match exactly one schema/],
    ['neither triggered_by nor applies_when', r => { delete doc(r, 'fria').triggered_by; }, /must match exactly one schema/],
    ['a later document with inputs', r => { doc(r, 'ropa_ai').inputs = { required: ['sys.name'] }; }, /must NOT be valid/],
    ['an ask_when that does not parse', r => { input(r, 'hr.profiling').ask_when = 'not ('; }, /hr.profiling ask_when: Unexpected end/],
    ['an ask_when with a wrong option', r => { input(r, 'hr.third_party_assessment').ask_when = 'answers.hr.annex_i != c'; }, /"c" is not an option of hr.annex_i/],
    ['an ask_when that refers to itself', r => { input(r, 'hr.profiling').ask_when = 'answers.hr.profiling'; }, /refers to itself/],
    ['an applies_when with an unknown role', r => { doc(r, 'model_card').applies_when = 'role.maker'; }, /Unknown role "maker"/],
    ['an enum without options', r => { delete input(r, 'org.size').options; }, /must match exactly one schema/],
    ['an options_ref that does not exist', r => { input(r, 'hr.annex_iii').options_ref = 'rules.nothing'; }, /options_ref "rules.nothing" not found/],
    ['a document with no required inputs', r => { doc(r, 'fria').inputs!.required = []; }, /document fria: no required inputs/],
    ['a structure without a structure_version', r => { delete doc(r, 'fria').structure_version; }, /must have property structure_version/],
    ['mismatched catalog versions', r => { r.documents.catalog_version = '9.9.9'; }, /catalog_version differs/],
    ['an unknown field', r => { (input(r, 'sys.name') as unknown as Record<string, unknown>).per_system = true; }, /must NOT have additional properties/],
  ])('%s', (_name, mutate, msg) => {
    const res = broken(mutate);
    expect(res.catalog).toBeNull();
    expect(res.errors.join('\n')).toMatch(msg);
  });
});
