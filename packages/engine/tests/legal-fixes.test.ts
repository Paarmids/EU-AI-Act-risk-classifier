// One test per intended change from v1 (LEGAL_FIXES in src/engine.ts).
import { describe, expect, test } from 'vitest';
import { classify, LEGAL_FIXES } from '../src/engine.ts';
import type { Answers } from '../../catalog/src/generated/types.ts';

const TODAY = '2026-12-21';
const run = (a: Answers) => classify(a, TODAY);
const refs = (a: Answers) => run(a).obligations.map(o => o.ref);
const noteRefs = (a: Answers) => run(a).notes.map(n => n.ref);

test('every fix in LEGAL_FIXES has a describe block below', () => {
  expect(LEGAL_FIXES).toHaveLength(5);
});

describe('annex_iii_point_2_excluded_from_fria_and_art86', () => {
  const infra: Answers = { 'org.roles': ['deployer'], 'hr.annex_iii': ['infra'], 'org.public_role': true };

  test('a public authority deploying a critical-infrastructure system needs no FRIA and no Art. 86 explanation', () => {
    const r = refs(infra);
    expect(r).not.toContain('Art. 27');
    expect(r).not.toContain('Art. 86');
    expect(r).toContain('Art. 26(1)-(2)');
    expect(r).toContain('Art. 26(11)');
    expect(r).toContain('Art. 49(3)');
    expect(noteRefs(infra)).toContain('Art. 27(1); Art. 86(1)');
  });

  test('a system that is also used in another Annex III area still needs both', () => {
    const r = refs({ ...infra, 'hr.annex_iii': ['infra', 'svc_benefits'] });
    expect(r).toContain('Art. 27');
    expect(r).toContain('Art. 86');
  });

  test('other public-body deployments are unchanged', () => {
    const r = refs({ ...infra, 'hr.annex_iii': ['svc_benefits'] });
    expect(r).toContain('Art. 27');
    expect(r).toContain('Art. 86');
  });
});

describe('art26_7_any_high_risk_system_at_the_workplace', () => {
  test('a high-risk system outside employment used on staff triggers the worker notice', () => {
    expect(refs({ 'org.roles': ['deployer'], 'hr.annex_iii': ['bio_emo'], 'people.workers_affected': true })).toContain('Art. 26(7)');
  });

  test('so does an Annex I Section A product used at work', () => {
    expect(refs({ 'org.roles': ['deployer'], 'hr.annex_i': 'section_a', 'hr.third_party_assessment': true, 'people.workers_affected': true })).toContain('Art. 26(7)');
  });

  test('employment use cases still trigger it without the workers question', () => {
    expect(refs({ 'org.roles': ['deployer'], 'hr.annex_iii': ['emp_manage'], 'hr.profiling': true })).toContain('Art. 26(7)');
  });

  test('not for systems that are not high-risk', () => {
    expect(refs({ 'org.roles': ['deployer'], 'tr.triggers': ['chatbot'], 'people.workers_affected': true })).not.toContain('Art. 26(7)');
  });

  test('not when no workers are affected', () => {
    expect(refs({ 'org.roles': ['deployer'], 'hr.annex_iii': ['svc_credit'] })).not.toContain('Art. 26(7)');
  });
});

describe('art25_1_modifying_deployer_becomes_provider', () => {
  const rebrand: Answers = { 'org.roles': ['deployer'], 'org.modifications': ['own_name_or_trademark'], 'hr.annex_iii': ['emp_recruit'], 'hr.profiling': true };

  test('a deployer that rebrands a high-risk system takes on provider duties', () => {
    const r = run(rebrand);
    expect(r.roles).toEqual(['deployer', 'provider']);
    const ob = r.obligations.map(o => o.ref);
    for (const ref of ['Art. 9', 'Art. 11, Annex IV', 'Art. 49(1)', 'Art. 26(7)']) expect(ob).toContain(ref);
    expect(r.reasons.some(x => x.ref === 'Art. 25(1)' && x.text.includes('own name or trademark'))).toBe(true);
    expect(r.obligations.find(o => o.ref === 'Art. 4')!.who).toBe('Provider and deployer');
    expect(r.notes.map(n => n.ref)).not.toContain('Art. 25(1)');
  });

  test('without modifications the deployer keeps the v1 warning note only', () => {
    const r = run({ ...rebrand, 'org.modifications': [] });
    expect(r.roles).toEqual(['deployer']);
    expect(r.obligations.map(o => o.ref)).not.toContain('Art. 9');
    expect(r.notes.map(n => n.ref)).toContain('Art. 25(1)');
  });

  test('modifying a system that is not high-risk does not make you a provider', () => {
    const r = run({ 'org.roles': ['deployer'], 'org.modifications': ['substantial_modification'], 'tr.triggers': ['chatbot'] });
    expect(r.roles).toEqual(['deployer']);
  });
});

describe('importer_distributor_roles_noted_not_covered', () => {
  test.each([['importer', 'Art. 23'], ['distributor', 'Art. 24'], ['product_manufacturer', 'Art. 25(3)'], ['authorised_representative', 'Art. 22']] as const)(
    '%s of a high-risk system gets a "not covered yet" note citing %s', (role, ref) => {
      const r = run({ 'org.roles': [role], 'hr.annex_iii': ['edu_access'] });
      expect(r.tier).toBe('high_risk');
      expect(r.notes.map(n => n.ref)).toContain(ref);
      expect(r.obligations.map(o => o.ref)).toEqual(['Art. 4']);
    });

  test('no note when the system is not high-risk', () => {
    expect(noteRefs({ 'org.roles': ['importer'], 'tr.triggers': ['chatbot'] })).not.toContain('Art. 23');
  });
});

describe('art2_4_third_country_law_enforcement_exclusion', () => {
  test('is out of scope with its own reason', () => {
    const r = run({ 'scope.exclusion': 'third_country_law_enforcement', 'hr.annex_iii': ['law'] });
    expect(r.tier).toBe('out_of_scope');
    expect(r.reasons[0].ref).toBe('Art. 2(4)');
  });
});
