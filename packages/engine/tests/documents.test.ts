// Document applicability and completeness: the plan's success criteria and test scenarios.
import { describe, expect, test } from 'vitest';
import { classify } from '../src/engine.ts';
import { applicableDocuments, completeness, isAsked, DOCUMENTS } from '../src/documents.ts';
import { fromV1 } from '../src/v1-adapter.ts';
import type { Answers, DocumentId } from '../../catalog/src/generated/types.ts';

const TODAY = '2026-12-21';
const docs = (a: Answers, waves?: ('A' | 'B' | 'C')[]) => applicableDocuments(a, classify(a, TODAY), { waves }).map(d => d.id).sort();
const sorted = (xs: string[]) => [...xs].sort();

// The six presets of the free page, as v1 answers.
const PRESETS = {
  cv: fromV1({ name: 'TalentMatch candidate ranking', role: 'provider', annexIII: ['emp-recruit'], profiling: true }),
  bank: fromV1({ name: 'Retail credit scoring model', role: 'deployer', annexIII: ['svc-credit'], profiling: true }),
  chatbot: fromV1({ name: 'Support assistant', role: 'both', transparency: ['chatbot', 'synthetic'] }),
  court: fromV1({ name: 'Registry intake sorter', role: 'provider', annexIII: ['justice'], art63: ['narrow'] }),
  emotion: fromV1({ name: 'Call-centre mood tracker', role: 'deployer', prohibited: ['emotionWork'], annexIII: ['bio-emo'] }),
  spam: fromV1({ name: 'Inbox spam filter', role: 'both' }),
};

const ALWAYS = ['classification_report', 'ai_inventory'];

describe('plan success criteria', () => {
  test('CV screening provider: report, literacy plan, inventory and the Wave B provider pack', () => {
    expect(docs(PRESETS.cv)).toEqual(sorted([
      ...ALWAYS, 'ai_literacy_plan',
      'technical_documentation', 'instructions_for_use', 'risk_management_file', 'data_governance_record', 'model_card',
      'qms_manual', 'eu_declaration', 'registration_full', 'pmm_plan', 'incident_report',
    ]));
  });

  test('bank deploying credit scoring: the FRIA set, with the DPIA once personal data is answered', () => {
    const wave = docs({ ...PRESETS.bank, 'priv.personal_data': ['ordinary'] }, ['A']);
    expect(wave).toEqual(sorted([
      ...ALWAYS, 'ai_literacy_plan', 'fria', 'fria_notification', 'dpia_linked',
      'notice_affected_persons', 'decision_explanation', 'oversight_record',
    ]));
    expect(docs(PRESETS.bank, ['A'])).not.toContain('dpia_linked');
  });
});

describe('plan test scenarios', () => {
  test('employer deploying an HR monitoring tool gets the worker notice and no FRIA', () => {
    const d = docs({ 'org.roles': ['deployer'], 'hr.annex_iii': ['emp_manage'], 'hr.profiling': true });
    expect(d).toContain('notice_workers');
    expect(d).not.toContain('fria');
  });

  test('public authority deploying a critical-infrastructure system: no FRIA, no decision explanation', () => {
    const d = docs({ 'org.roles': ['deployer'], 'org.public_role': true, 'hr.annex_iii': ['infra'] });
    expect(d).toContain('oversight_record');
    expect(d).toContain('notice_affected_persons');
    expect(d).not.toContain('fria');
    expect(d).not.toContain('fria_notification');
    expect(d).not.toContain('decision_explanation');
  });

  test('deployer that rebrands a vendor CV screener gets the provider documents', () => {
    const d = docs({ 'org.roles': ['deployer'], 'org.modifications': ['own_name_or_trademark'], 'hr.annex_iii': ['emp_recruit'], 'hr.profiling': true });
    for (const id of ['technical_documentation', 'registration_full', 'model_card', 'notice_workers']) expect(d).toContain(id);
  });

  test('court sorter with the Art. 6(3)(a) exemption: the Art. 6(4) assessment and simplified registration, no high-risk pack', () => {
    const d = docs(PRESETS.court);
    expect(d).toEqual(sorted([...ALWAYS, 'ai_literacy_plan', 'art6_4_assessment', 'registration_simplified', 'model_card']));
  });

  test('e-commerce chatbot that generates images', () => {
    expect(docs(PRESETS.chatbot, ['A'])).toEqual(sorted([...ALWAYS, 'ai_literacy_plan', 'notice_chatbot', 'statement_synthetic_marking']));
    expect(docs({ ...PRESETS.chatbot, 'priv.personal_data': ['ordinary'] }, ['A'])).toContain('dpia_linked');
  });

  test('a prohibited system gets the classification report and inventory entry only', () => {
    expect(docs(PRESETS.emotion)).toEqual(sorted(ALWAYS));
    expect(docs({ ...PRESETS.emotion, 'tr.triggers': ['emotion_or_biometric'], 'priv.personal_data': ['special_category'] })).toEqual(sorted(ALWAYS));
  });

  test('an out-of-scope system gets the report and inventory entry only', () => {
    expect(docs({ 'scope.exclusion': 'military', 'hr.annex_iii': ['law'], 'org.roles': ['deployer'] })).toEqual(sorted(ALWAYS));
  });

  test('importer of a high-risk system: no documents beyond the always ones and literacy', () => {
    expect(docs({ 'org.roles': ['importer'], 'hr.annex_iii': ['edu_access'] })).toEqual(sorted([...ALWAYS, 'ai_literacy_plan']));
  });

  test('open-source GPAI provider without systemic risk: training summary and copyright policy, no Annex XI document', () => {
    const d = docs({ 'org.roles': ['provider'], 'gpai.status': 'gpai_open_source' }, ['C']);
    expect(d).toEqual(sorted(['gpai_training_summary', 'gpai_copyright_policy']));
  });

  test('vendor questionnaire only for bought or service systems', () => {
    expect(docs({ 'sys.sourcing': 'bought' }, ['B'])).toContain('vendor_questionnaire');
    expect(docs({ 'sys.sourcing': 'built' }, ['B'])).not.toContain('vendor_questionnaire');
  });

  test('spam filter: nothing beyond the basics', () => {
    expect(docs(PRESETS.spam)).toEqual(sorted([...ALWAYS, 'ai_literacy_plan', 'model_card']));
  });

  test('each applicable document says why it applies', () => {
    const a = PRESETS.bank;
    const fria = applicableDocuments(a, classify(a, TODAY)).find(d => d.id === 'fria')!;
    expect(fria.because).toBe('Art. 27');
  });
});

describe('completeness', () => {
  test('filling sys.intended_purpose once raises every applicable document that requires it', () => {
    const a = PRESETS.bank;
    const applicable = applicableDocuments(a, classify(a, TODAY)).map(d => d.id);
    const needing = applicable.filter(id => DOCUMENTS.find(d => d.id === id)!.inputs.required.includes('sys.intended_purpose'));
    expect(sorted(needing)).toEqual(sorted(['ai_inventory', 'fria', 'notice_affected_persons', 'decision_explanation']));
    const filled = { ...a, 'sys.intended_purpose': 'Assess consumer creditworthiness' };
    for (const id of needing) {
      expect(completeness(id as DocumentId, filled).ratio, id).toBeGreaterThan(completeness(id as DocumentId, a).ratio);
    }
  });

  test('inputs hidden by ask_when do not count', () => {
    const noExemption = completeness('classification_report', { 'hr.annex_iii': ['svc_credit'] });
    expect(noExemption.required).not.toContain('hr.significant_risk_reasoning');
    expect(noExemption.required).toContain('hr.profiling');
    const exemption = completeness('classification_report', { 'hr.annex_iii': ['justice'], 'hr.art63_conditions': ['narrow_procedural'] });
    expect(exemption.required).toContain('hr.significant_risk_reasoning');
    expect(completeness('classification_report', {}).required).not.toContain('hr.profiling');
  });

  test('false is an answer; empty lists and strings are not', () => {
    const c = completeness('notice_workers', { 'org.name': 'Acme', 'sys.name': '', 'sys.intended_purpose': 'x', 'ov.who': [] });
    expect(c.filled).toEqual(['org.name', 'sys.intended_purpose']);
    expect(c.missing).toEqual(['sys.name', 'ov.who']);
    expect(c.ratio).toBe(0.5);
    expect(completeness('classification_report', { 'hr.profiling': false, 'hr.annex_iii': ['law'] }).filled).toContain('hr.profiling');
  });

  test('a fully answered document is complete', () => {
    const c = completeness('notice_chatbot', { 'org.name': 'Acme', 'sys.name': 'Helper' });
    expect(c).toMatchObject({ ratio: 1, missing: [] });
  });

  test('isAsked follows ask_when', () => {
    expect(isAsked('hr.third_party_assessment', {})).toBe(false);
    expect(isAsked('hr.third_party_assessment', { 'hr.annex_i': 'section_a' })).toBe(true);
    expect(isAsked('sys.vendor', { 'sys.sourcing': 'used_as_service' })).toBe(true);
    expect(isAsked('sys.name', {})).toBe(true);
  });
});
