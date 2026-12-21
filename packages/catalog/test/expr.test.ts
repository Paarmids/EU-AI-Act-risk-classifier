import { describe, expect, test } from 'vitest';
import { parse, check, evaluate, ExprError, type InputShape } from '../src/expr.ts';

const inputs = new Map<string, InputShape>([
  ['org.public_role', { type: 'boolean' }],
  ['hr.annex_i', { type: 'enum', options: ['none', 'section_a', 'section_b'] }],
  ['hr.annex_iii', { type: 'multi_enum', options: ['emp_recruit', 'svc_credit', 'infra'] }],
  ['sys.name', { type: 'text' }],
]);
const roles = ['provider', 'deployer'];
const errs = (src: string) => check(parse(src), { inputs, roles });
const run = (src: string, answers: Record<string, unknown>, extra: { roles?: string[]; result?: Record<string, unknown> } = {}) =>
  evaluate(parse(src), { answers, ...extra });

describe('parse', () => {
  test('each operator', () => {
    expect(parse('always')).toEqual({ kind: 'always' });
    expect(parse('answers.org.public_role')).toEqual({ kind: 'truthy', ref: { ns: 'answers', id: 'org.public_role' } });
    expect(parse('answers.hr.annex_i = none')).toMatchObject({ kind: 'compare', op: '=', value: 'none' });
    expect(parse('answers.hr.annex_i != none')).toMatchObject({ kind: 'compare', op: '!=' });
    expect(parse('answers.hr.annex_iii includes infra')).toMatchObject({ kind: 'compare', op: 'includes', value: 'infra' });
    expect(parse('answers.hr.annex_i in [section_a, section_b]')).toMatchObject({ kind: 'list', op: 'in', values: ['section_a', 'section_b'] });
    expect(parse('answers.hr.annex_iii includes_any [infra]')).toMatchObject({ kind: 'list', op: 'includes_any', values: ['infra'] });
    expect(parse('answers.hr.annex_iii is_empty')).toMatchObject({ kind: 'is_empty' });
    expect(parse('role.provider')).toEqual({ kind: 'truthy', ref: { ns: 'role', role: 'provider' } });
    expect(parse('result.tier = high_risk')).toMatchObject({ kind: 'compare', ref: { ns: 'result', field: 'tier' } });
  });

  test('and binds tighter than or; not binds tightest', () => {
    const e = parse('not role.provider or role.deployer and answers.org.public_role');
    expect(e.kind).toBe('or');
    if (e.kind !== 'or') return;
    expect(e.left.kind).toBe('not');
    expect(e.right.kind).toBe('and');
  });

  test('parentheses override precedence', () => {
    const e = parse('(role.provider or role.deployer) and answers.org.public_role');
    expect(e.kind).toBe('and');
  });

  test.each([
    ['', /Unexpected end/],
    ['role.provider role.deployer', /Unexpected "role.deployer"/],
    ['answers.hr.annex_i in []', /Expected a value/],
    ['answers.hr.annex_i in [a, b', /Unexpected end|Expected "\]"/],
    ['(role.provider', /Unexpected end|Expected "\)"/],
    ['doc.fria', /Unknown namespace "doc"/],
    ['answers', /Expected a reference/],
    ['role.provider and', /Unexpected end/],
    ['answers.x = $', /Unexpected character/],
  ])('rejects %j', (src, msg) => {
    expect(() => parse(src)).toThrow(ExprError);
    expect(() => parse(src)).toThrow(msg);
  });
});

describe('check', () => {
  test('well-typed expressions pass', () => {
    for (const src of [
      'always',
      'answers.org.public_role',
      'answers.org.public_role = false',
      'answers.hr.annex_i != none',
      'answers.hr.annex_i in [section_a, section_b]',
      'not answers.hr.annex_iii is_empty',
      'answers.hr.annex_iii includes_any [svc_credit, infra]',
      'answers.sys.name is_empty',
      'role.deployer and result.tier = high_risk',
      'result.art63_exempt',
    ]) expect(errs(src), src).toEqual([]);
  });

  test.each([
    ['answers.hr.nope', /Unknown input "hr.nope"/],
    ['answers.hr.annex_i = section_c', /"section_c" is not an option of hr.annex_i/],
    ['answers.hr.annex_i includes none', /includes is not allowed on hr.annex_i/],
    ['answers.hr.annex_iii = infra', /= is not allowed on hr.annex_iii/],
    ['answers.hr.annex_iii', /truthy is not allowed on hr.annex_iii/],
    ['answers.org.public_role = yes', /not true or false/],
    ['answers.sys.name = x', /= is not allowed on sys.name/],
    ['role.importer', /Unknown role "importer"/],
    ['result.colour = red', /Unknown result field "colour"/],
    ['result.tier = high-risk', /"high-risk" is not a value of result.tier/],
    ['result.tier', /needs =, != or in/],
    ['result.art63_exempt = true', /boolean and takes no operator/],
  ])('reports %j', (src, msg) => {
    const e = errs(src);
    expect(e.length).toBeGreaterThan(0);
    expect(e.join('\n')).toMatch(msg);
  });
});

describe('evaluate', () => {
  test('always', () => expect(run('always', {})).toBe(true));

  test('boolean truthy, = and !=', () => {
    expect(run('answers.org.public_role', { 'org.public_role': true })).toBe(true);
    expect(run('answers.org.public_role', { 'org.public_role': false })).toBe(false);
    expect(run('answers.org.public_role = false', { 'org.public_role': false })).toBe(true);
    expect(run('answers.org.public_role != true', { 'org.public_role': false })).toBe(true);
  });

  test('enum = != in', () => {
    const a = { 'hr.annex_i': 'section_a' };
    expect(run('answers.hr.annex_i = section_a', a)).toBe(true);
    expect(run('answers.hr.annex_i != none', a)).toBe(true);
    expect(run('answers.hr.annex_i != section_a', a)).toBe(false);
    expect(run('answers.hr.annex_i in [section_b, section_a]', a)).toBe(true);
    expect(run('answers.hr.annex_i in [section_b]', a)).toBe(false);
  });

  test('multi_enum includes, includes_any, is_empty', () => {
    const a = { 'hr.annex_iii': ['svc_credit'] };
    expect(run('answers.hr.annex_iii includes svc_credit', a)).toBe(true);
    expect(run('answers.hr.annex_iii includes infra', a)).toBe(false);
    expect(run('answers.hr.annex_iii includes_any [infra, svc_credit]', a)).toBe(true);
    expect(run('answers.hr.annex_iii includes_any [infra]', a)).toBe(false);
    expect(run('answers.hr.annex_iii is_empty', a)).toBe(false);
    expect(run('answers.hr.annex_iii is_empty', { 'hr.annex_iii': [] })).toBe(true);
  });

  test('unanswered inputs make comparisons false and is_empty true', () => {
    expect(run('answers.hr.annex_i != none', {})).toBe(false);
    expect(run('answers.hr.annex_i = none', {})).toBe(false);
    expect(run('answers.hr.annex_i in [none]', {})).toBe(false);
    expect(run('answers.hr.annex_iii includes infra', {})).toBe(false);
    expect(run('answers.hr.annex_iii includes_any [infra]', {})).toBe(false);
    expect(run('answers.hr.annex_iii is_empty', {})).toBe(true);
    expect(run('not answers.hr.annex_iii is_empty', {})).toBe(false);
    expect(run('answers.org.public_role', { 'org.public_role': null })).toBe(false);
  });

  test('role and result', () => {
    expect(run('role.deployer', {}, { roles: ['deployer'] })).toBe(true);
    expect(run('role.provider', {}, { roles: ['deployer'] })).toBe(false);
    expect(run('role.provider', {})).toBe(false);
    expect(run('result.tier = high_risk', {}, { result: { tier: 'high_risk' } })).toBe(true);
    expect(run('result.tier in [limited, minimal]', {}, { result: { tier: 'high_risk' } })).toBe(false);
    expect(run('result.art63_exempt', {}, { result: { art63_exempt: true } })).toBe(true);
    expect(run('result.tier = high_risk', {})).toBe(false);
  });

  test('and, or, not', () => {
    const ctx = { roles: ['deployer'] };
    expect(run('role.deployer and not role.provider', {}, ctx)).toBe(true);
    expect(run('role.provider or role.deployer', {}, ctx)).toBe(true);
    expect(run('role.provider and role.deployer', {}, ctx)).toBe(false);
    expect(run('not (role.provider or role.deployer)', {}, ctx)).toBe(false);
  });
});
