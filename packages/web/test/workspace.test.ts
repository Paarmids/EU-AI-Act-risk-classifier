import { describe, expect, test } from 'vitest';
import { addSystem, emptyWorkspace, importV1Json, isWorkspace, markReviewed, mergedAnswers, recordIssued, removeSystem, selectSystem, setAnswer, splitByScope } from '../src/model/workspace.ts';
import { diffSystem, issueDocument, makeBaseline, reviewDocument } from '../../docgen/src/changes.ts';
import { classify } from '../../engine/src/engine.ts';
import { memoryStore } from '../src/model/storage.ts';

describe('workspace', () => {
  test('organisation answers are stored once and shared by every system', () => {
    let { ws, id: a } = addSystem(emptyWorkspace());
    const r = addSystem(ws); ws = r.ws; const b = r.id;
    ws = setAnswer(ws, a, 'org.name', 'Acme BV');
    ws = setAnswer(ws, a, 'sys.name', 'Helper');
    expect(mergedAnswers(ws, b)['org.name']).toBe('Acme BV');
    expect(mergedAnswers(ws, b)['sys.name']).toBeUndefined();
    expect(mergedAnswers(ws, a)['sys.name']).toBe('Helper');
    expect(ws.org).toEqual({ 'org.name': 'Acme BV' });
  });

  test('roles and modifications are per system even though they sit in the organisation group', () => {
    let { ws, id } = addSystem(emptyWorkspace());
    ws = setAnswer(ws, id, 'org.roles', ['deployer']);
    expect(ws.org).toEqual({});
    expect(ws.systems[0].answers['org.roles']).toEqual(['deployer']);
  });

  test('clearing an answer removes it, so the engine default applies again', () => {
    let { ws, id } = addSystem(emptyWorkspace(), { 'hr.profiling': true });
    ws = setAnswer(ws, id, 'hr.profiling', undefined);
    expect('hr.profiling' in ws.systems[0].answers).toBe(false);
    ws = setAnswer(ws, id, 'hr.annex_iii', []);
    expect('hr.annex_iii' in ws.systems[0].answers).toBe(false);
    ws = setAnswer(ws, id, 'hr.profiling', false);
    expect(ws.systems[0].answers['hr.profiling']).toBe(false);
  });

  test('a new system fills unanswered organisation inputs and reports conflicts', () => {
    let { ws } = addSystem(emptyWorkspace(), { 'org.size': 'sme' });
    const r = addSystem(ws, { 'org.size': 'other', 'org.public_role': true, 'sys.name': 'X' });
    expect(r.conflicts).toEqual(['org.size']);
    expect(r.ws.org).toEqual({ 'org.size': 'sme', 'org.public_role': true });
  });

  test('select and remove', () => {
    let { ws, id: a } = addSystem(emptyWorkspace());
    const { ws: w2, id: b } = addSystem(ws); ws = w2;
    expect(ws.activeId).toBe(b);
    ws = selectSystem(ws, a);
    ws = removeSystem(ws, a);
    expect(ws.systems.map(s => s.id)).toEqual([b]);
    expect(ws.activeId).toBe(b);
  });

  test('splitByScope drops and reports unknown keys', () => {
    expect(splitByScope({ 'org.name': 'A', 'sys.name': 'B', nonsense: 1 } as never)).toEqual({ org: { 'org.name': 'A' }, system: { 'sys.name': 'B' }, unknown: ['nonsense'] });
  });
});

describe('importing a v1 JSON export', () => {
  const exported = JSON.stringify({ answers: { name: 'Retail credit scoring model', role: 'deployer', annexIII: ['svc-credit'], profiling: true, publicBody: false, sme: true, _preset: '1' }, result: { tier: 'high-risk' } });

  test('becomes a system with catalog ids, split by scope', () => {
    const r = importV1Json(emptyWorkspace(), exported);
    const s = r.ws.systems[0];
    expect(s.answers['sys.name']).toBe('Retail credit scoring model');
    expect(s.answers['hr.annex_iii']).toEqual(['svc_credit']);
    expect(s.answers['org.roles']).toEqual(['deployer']);
    expect(r.ws.org).toEqual({ 'org.size': 'sme', 'org.public_role': false });
    expect(r.unknown).toEqual(['_preset']);
  });

  test('bare v1 answers work too', () => {
    expect(importV1Json(emptyWorkspace(), '{"role":"provider","transparency":["chatbot"]}').ws.systems[0].answers['tr.triggers']).toEqual(['chatbot']);
  });

  test.each([
    ['not json', /not valid JSON/],
    ['[1,2]', /Expected the JSON export/],
    ['{"answers":{"colour":"red"}}', /No classifier answers/],
  ])('rejects %j', (text, msg) => {
    expect(() => importV1Json(emptyWorkspace(), text)).toThrow(msg);
  });
});

describe('storage', () => {
  test('the memory store round-trips a workspace', async () => {
    const s = memoryStore();
    const { ws } = addSystem(emptyWorkspace(), { 'sys.name': 'A', 'org.name': 'Acme' });
    await s.save(ws);
    const back = await s.load();
    expect(back).toEqual(ws);
    expect(isWorkspace(back)).toBe(true);
    expect(isWorkspace({ schema: 2 })).toBe(false);
  });
});

describe('change tracking in the workspace', () => {
  test('a review and an issued document are stored per system, survive storage, and report changes', async () => {
    const today = '2026-12-21';
    let { ws, id } = addSystem(emptyWorkspace(), { 'sys.name': 'Screener', 'org.roles': ['provider'], 'hr.annex_iii': ['emp_recruit'] });
    const answers = mergedAnswers(ws, id);
    ws = markReviewed(ws, id, makeBaseline(answers, today));
    ws = recordIssued(ws, id, 'classification_report', issueDocument('classification_report', answers, classify(answers, today), today));
    const s = memoryStore();
    await s.save(ws);
    ws = await s.load();
    expect(isWorkspace(ws)).toBe(true);
    const rec = ws.systems[0];
    expect(diffSystem(rec.reviewed!, mergedAnswers(ws, id), today).any).toBe(false);

    ws = setAnswer(ws, id, 'hr.annex_iii', undefined);
    const now = mergedAnswers(ws, id);
    const c = diffSystem(ws.systems[0].reviewed!, now, today);
    expect(c.law).toEqual([]);
    expect(c.answers[0].kind).toBe('tier');
    expect(reviewDocument(ws.systems[0].issued!.classification_report, now, undefined).needs_review).toBe(true);

    ws = recordIssued(ws, id, 'classification_report', null);
    expect(ws.systems[0].issued).toEqual({});
  });
});
