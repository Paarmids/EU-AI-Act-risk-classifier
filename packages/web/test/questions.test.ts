import { describe, expect, test } from 'vitest';
import { plan, unansweredClassifierInputs } from '../src/model/questions.ts';
import { PRESETS } from '../src/model/presets.ts';

const preset = (label: string) => PRESETS.find(p => p.label === label)!.answers;

describe('question plan', () => {
  test('plan success criterion: the chatbot preset needs 16 or fewer questions before its first result', () => {
    const p = plan(preset('Customer service chatbot'));
    expect(p.byStage.classify.length).toBeLessThanOrEqual(16);
    expect(p.byStage.classify).toMatchInlineSnapshot(`
      [
        "sys.name",
        "org.eu_established",
        "org.size",
        "org.public_role",
        "org.roles",
        "org.modifications",
        "scope.is_ai_system",
        "scope.eu_nexus",
        "scope.exclusion",
        "prohibited.practices",
        "hr.annex_i",
        "hr.annex_iii",
        "tr.triggers",
        "gpai.status",
        "people.workers_affected",
      ]
    `);
  });

  test('a blank system shows only the questions with no condition', () => {
    const ids = plan({}).byStage.classify;
    for (const hidden of ['hr.third_party_assessment', 'hr.art63_conditions', 'hr.profiling', 'org.modifications', 'people.workers_affected', 'gpai.training_compute']) {
      expect(ids).not.toContain(hidden);
    }
    expect(ids.length).toBe(13);
  });

  test('follow-up questions appear once their parent is answered', () => {
    const ids = plan({ 'hr.annex_i': 'section_a', 'hr.annex_iii': ['justice'], 'hr.art63_conditions': ['narrow_procedural'] }).questions.map(q => q.id);
    expect(ids).toContain('hr.third_party_assessment');
    expect(ids).toContain('hr.art63_conditions');
    expect(ids).toContain('hr.profiling');
    expect(ids).toContain('hr.significant_risk_reasoning');
  });

  test('document questions follow the applicable documents, each asked once', () => {
    const p = plan({ ...preset('Bank credit scoring'), 'priv.personal_data': ['ordinary'] });
    const ids = p.questions.map(q => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ['dep.processes', 'risk.items', 'people.categories', 'mit.complaints', 'priv.legal_basis']) expect(p.byStage.documents).toContain(id);
    expect(p.byStage.optional).toContain('priv.existing_dpia');
    // Provider-only technical inputs are not asked of a deployer.
    expect(ids).not.toContain('tech.accuracy_metrics');
  });

  test('only Wave A by default; the provider pack adds its questions when Wave B is included', () => {
    const cv = preset('CV screening tool');
    expect(plan(cv).questions.map(q => q.id)).not.toContain('tech.accuracy_metrics');
    expect(plan(cv, { waves: ['A', 'B'] }).byStage.documents).toContain('tech.accuracy_metrics');
  });

  test('a prohibited system asks no document questions beyond the report and inventory', () => {
    const p = plan(preset('Staff emotion monitor'));
    expect(p.documents.map(d => d.id).sort()).toEqual(['ai_inventory', 'classification_report']);
    expect(p.byStage.documents.every(id => id.startsWith('sys.'))).toBe(true);
  });

  test('completeness is reported for every applicable document', () => {
    const p = plan(preset('Bank credit scoring'));
    expect([...p.completeness.keys()].sort()).toEqual(p.documents.map(d => d.id).sort());
    expect(p.completeness.get('fria')!.missing).toContain('dep.processes');
  });

  test('unanswered classifier inputs are listed, so the UI can say defaults are assumed', () => {
    const a = preset('Email spam filter');
    const missing = unansweredClassifierInputs(a, plan(a));
    expect(missing).toContain('scope.is_ai_system');
    expect(missing).not.toContain('org.roles');
  });
});
