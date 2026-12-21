import { describe, expect, test } from 'vitest';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer, INSTRUCTIONS } from '../src/server.ts';
import { classifySystem, listDocuments, missingInputs, renderDoc, validateAnswers, ToolError, localToday } from '../src/tools.ts';
import { classify } from '../../engine/src/engine.ts';
import { PRESETS } from '../../web/src/model/presets.ts';

const TODAY = '2026-12-21';

describe('tools', () => {
  test('answers are checked against the catalog, all problems at once', () => {
    expect(() => validateAnswers({ 'org.roles': ['boss'], 'no.such': 1, 'hr.profiling': 'yes' })).toThrow(ToolError);
    try { validateAnswers({ 'org.roles': ['boss'], 'no.such': 1, 'hr.profiling': 'yes' }); } catch (e) {
      const m = (e as Error).message;
      expect(m).toContain('"no.such" is not a catalog input');
      expect(m).toContain('"org.roles" must be a list of: provider');
      expect(m).toContain('"hr.profiling" must be true or false; got "yes"');
    }
    expect(validateAnswers({ 'sys.name': '  X  ', 'org.size': null, 'hr.annex_iii': [] })).toEqual({ 'sys.name': 'X', 'hr.annex_iii': [] });
  });

  test('classification matches the engine exactly', () => {
    for (const p of PRESETS) {
      const r = classifySystem({ answers: p.answers as Record<string, unknown>, today: TODAY });
      const e = classify(p.answers, TODAY);
      expect(r.tier).toBe(e.tier);
      expect(r.obligations.map(o => [o.ref, o.who, o.applies_from])).toEqual(e.obligations.map(o => [o.ref, o.who, o.status.from ?? null]));
      expect(r.reasons).toEqual(e.reasons);
    }
  });

  test('an unanswered classification question is reported as an assumption', () => {
    const r = classifySystem({ answers: { 'tr.triggers': ['chatbot'] }, today: TODAY });
    expect(r.unanswered_classification_inputs).toContain('prohibited.practices');
    expect(r.assumption).toMatch(/assumes the usual answer/);
    const all = classifySystem({ answers: { 'prohibited.practices': [], 'hr.annex_iii': [] }, today: TODAY });
    expect(all.unanswered_classification_inputs).not.toContain('prohibited.practices');
  });

  test('bad dates, waves and document ids are refused with a reason', () => {
    expect(() => classifySystem({ today: '21/12/2026' })).toThrow(/YYYY-MM-DD/);
    expect(() => listDocuments({ waves: ['D'] })).toThrow(/waves must be A, B or C/);
    expect(() => renderDoc({ document_id: 'nope' })).toThrow(/not a catalog document/);
    expect(() => renderDoc({ document_id: 'technical_documentation' })).toThrow(/has no template yet/);
    expect(localToday(new Date(2027, 0, 5))).toBe('2027-01-05');
  });

  test('missing inputs: classification first, then documents; a document filter; [] answers', () => {
    const first = missingInputs({ answers: {}, today: TODAY, limit: 50 });
    expect(first.next[0].id).toBe('sys.name');
    // Classification questions come first; the documents every system needs follow.
    const stages = first.next.map(q => q.stage);
    expect(stages.lastIndexOf('classify')).toBeLessThan(stages.indexOf('documents'));
    const annex = first.next.find(q => q.id === 'hr.annex_iii')!;
    expect(annex.options!.find(o => o.id === 'emp_recruit')).toMatchObject({ ref: expect.stringContaining('Annex III') });
    const chat = { 'sys.name': 'Bot', 'tr.triggers': ['chatbot'], 'org.roles': ['provider'] };
    const forNotice = missingInputs({ answers: chat, document_id: 'notice_chatbot', today: TODAY });
    expect(forNotice.next.map(q => q.id)).toEqual(['org.name']);
    expect(forNotice.next[0].needed_for).toContain('Chatbot disclosure notice');
  });

  test('render_document warns when the document does not apply', () => {
    const r = renderDoc({ document_id: 'fria', answers: { 'sys.name': 'Spam filter' }, today: TODAY });
    expect(r.applies).toBe(false);
    expect(r.warning).toMatch(/does not apply/);
    expect(r.markdown).toMatch(/^# Fundamental rights impact assessment/);
  });
});

// The plan's success case, with a scripted client in place of the assistant: a provider of a
// customer service chatbot, assessed from nothing to a complete chatbot notice, over MCP.
const USER: Record<string, unknown> = {
  'sys.name': 'Support assistant',
  'org.roles': ['provider', 'deployer'],
  'org.eu_established': true,
  'org.size': 'sme',
  'org.public_role': false,
  'org.modifications': [],
  'scope.is_ai_system': true,
  'scope.eu_nexus': true,
  'scope.exclusion': 'none',
  'prohibited.practices': [],
  'hr.annex_i': 'none',
  'hr.annex_iii': [],
  'tr.triggers': ['chatbot'],
  'gpai.status': 'none',
  'people.workers_affected': false,
  'org.name': 'Acme Software B.V.',
  'sys.intended_purpose': 'Answer customer questions about orders and returns on the website.',
  'sys.sourcing': 'built',
  'sys.lifecycle_stage': 'production',
  'sys.owner': 'Head of Customer Service',
  'lit.roles': [{ role: 'Support agents', systems_operated: 'Support assistant', technical_level: 'low', training_given: 'One-hour onboarding on what the assistant can and cannot do', date: '2026-11-15' }],
};

async function connect() {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const server = createServer();
  await server.connect(a);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(b);
  return client;
}

const call = async (client: Client, name: string, args: Record<string, unknown>) => {
  const r = await client.callTool({ name, arguments: args });
  const text = (r.content as { type: string; text: string }[])[0].text;
  return { isError: !!r.isError, text, json: r.isError ? null : JSON.parse(text) };
};

describe('over MCP', () => {
  test('the server describes itself and its four read-only tools', async () => {
    const client = await connect();
    expect(client.getInstructions()).toBe(INSTRUCTIONS);
    const { tools } = await client.listTools();
    expect(tools.map(t => t.name).sort()).toEqual(['classify_ai_system', 'get_missing_inputs', 'list_applicable_documents', 'render_document']);
    for (const t of tools) expect(t.annotations?.readOnlyHint).toBe(true);
    await client.close();
  });

  test('a chatbot assessment end to end: ask, classify, list documents, render a complete notice', async () => {
    const client = await connect();
    const answers: Record<string, unknown> = {};
    const asked: string[] = [];
    for (let round = 0; round < 10; round++) {
      const { json, isError, text } = await call(client, 'get_missing_inputs', { answers, today: TODAY });
      if (isError) throw new Error(text);
      if (!json.remaining) break;
      for (const q of json.next) {
        if (!(q.id in USER)) throw new Error(`the assessment asked something the script has no answer for: ${q.id} (${q.label})`);
        answers[q.id] = USER[q.id];
        asked.push(q.id);
      }
    }
    expect(new Set(asked).size).toBe(asked.length);
    expect(asked[0]).toBe('sys.name');

    const c = await call(client, 'classify_ai_system', { answers, today: TODAY });
    expect(c.json.tier_name).toBe('Transparency obligations');
    expect(c.json.assumption).toBeNull();
    expect(c.json.obligations.map((o: { ref: string }) => o.ref)).toContain('Art. 50(1)');

    const d = await call(client, 'list_applicable_documents', { answers, today: TODAY });
    const notice = d.json.documents.find((x: { id: string }) => x.id === 'notice_chatbot');
    expect(notice).toMatchObject({ complete_percent: 100, missing: [], can_render: true, why: 'Required by Art. 50(1)' });
    for (const doc of d.json.documents) expect(doc.complete_percent).toBe(100);

    const r = await call(client, 'render_document', { document_id: 'notice_chatbot', answers, today: TODAY });
    expect(r.json.missing).toEqual([]);
    expect(r.json.markdown).toContain('Acme Software B.V.');
    expect(r.json.markdown).not.toContain('[Missing:');
    expect(r.json.markdown).toContain('## Legal sources');
    await client.close();
  });

  test('an invalid answer is a tool error the assistant can correct, not a crash', async () => {
    const client = await connect();
    const r = await call(client, 'classify_ai_system', { answers: { 'tr.triggers': ['chat bot'] } });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('"tr.triggers" must be a list of: ');
    await client.close();
  });

  test('the bundled dist/cited-mcp.mjs runs over stdio', async () => {
    const transport = new StdioClientTransport({ command: process.execPath, args: [join(import.meta.dirname, '../dist/cited-mcp.mjs')] });
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(transport);
    const r = await call(client, 'classify_ai_system', { answers: PRESETS[0].answers as Record<string, unknown>, today: TODAY });
    expect(r.json.tier).toBe('high_risk');
    await client.close();
  }, 20000);
});
