import { describe, expect, test, vi, afterEach } from 'vitest';
import { checkReply, checkValue, draftAnswers, normaliseServiceUrl, requestDraft, requestPrefill } from '../src/model/prefill.ts';
import { INPUT_BY_ID } from '../src/model/questions.ts';
import { addSystem, emptyWorkspace, setDraft } from '../src/model/workspace.ts';
import type { InputId } from '../../catalog/src/generated/types.ts';

const input = (id: string) => INPUT_BY_ID.get(id as InputId)!;

describe('service address', () => {
  test.each([
    ['https://cited.example.org/', 'https://cited.example.org'],
    ['https://cited.example.org/api/', 'https://cited.example.org/api'],
    ['http://localhost:8000', 'http://localhost:8000'],
    ['http://127.0.0.1:8000/', 'http://127.0.0.1:8000'],
    ['http://cited.example.org', null],
    ['https://user:pw@cited.example.org', null],
    ['https://cited.example.org/?key=x', null],
    ['javascript:alert(1)', null],
    ['', null],
  ])('%s', (raw, want) => expect(normaliseServiceUrl(raw)).toBe(want));
});

describe('checkValue', () => {
  test.each<[string, unknown, unknown]>([
    ['sys.name', ' TalentMatch ', 'TalentMatch'],
    ['sys.name', '   ', null],
    ['hr.profiling', true, true],
    ['hr.profiling', 'yes', null],
    ['hr.annex_iii', ['emp_recruit', 'emp_recruit'], ['emp_recruit']],
    ['hr.annex_iii', ['emp-recruit'], null],
    ['hr.annex_iii', [], null],
    ['org.size', 'sme', 'sme'],
    ['org.size', 'large', null],
    ['gpai.training_compute', 1e25, 1e25],
    ['sys.markets', ['Netherlands'], ['Netherlands']],
    ['risk.items', [{ description: 'Bias', likelihood: 'high' }], [{ description: 'Bias', likelihood: 'high' }]],
    ['risk.items', [{ description: 'Bias', likelihood: 'very high' }], null],
    ['risk.items', [{ salary: 'x' }], null],
    ['tech.training_runs', 'x', null],
  ])('%s %j', (id, v, want) => expect(checkValue(input(id), v)).toEqual(want));
});

describe('checkReply', () => {
  test('keeps catalog values and rejects the rest', () => {
    const r = checkReply({
      model: 'claude-opus-5-6',
      proposals: [
        { input_id: 'hr.annex_iii', value: ['emp_recruit'], quote: 'ranks applicants', confidence: 'high', quote_verified: true },
        { input_id: 'hr.annex_iii', value: ['emp_manage'], quote: 'x', confidence: 'high' },
        { input_id: 'sys.colour', value: 'red', quote: 'x', confidence: 'high' },
        { input_id: 'org.size', value: 'huge', quote: 'x', confidence: 'high' },
        { input_id: 'sys.name', value: 'TalentMatch', quote: 'x'.repeat(500), confidence: 'certain' },
      ],
    });
    expect(r.proposals.map(p => [p.input_id, p.value, p.confidence, p.quote_verified])).toEqual([
      ['hr.annex_iii', ['emp_recruit'], 'high', true],
      ['sys.name', 'TalentMatch', 'low', null],
    ]);
    expect(r.proposals[1].quote).toHaveLength(300);
    expect(r.rejected.map(x => x.reason)).toEqual(['proposed twice', 'not a catalog input', 'value not allowed by the catalog']);
  });
  test('throws on a reply that is not a pre-fill reply', () => {
    expect(() => checkReply({ answers: {} })).toThrow(/unexpected reply/);
    expect(() => checkReply(null)).toThrow(/unexpected reply/);
  });
});

describe('requests', () => {
  afterEach(() => vi.unstubAllGlobals());
  const stub = (status: number, body: unknown) => {
    const f = vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', f);
    return f;
  };

  test('pre-fill posts the text and checks the reply', async () => {
    const f = stub(200, { proposals: [{ input_id: 'hr.profiling', value: true, quote: 'q', confidence: 'medium', quote_verified: true }], model: 'm' });
    const r = await requestPrefill('https://svc.example', { text: 'About our system' });
    expect(r.proposals[0].value).toBe(true);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://svc.example/prefill');
    expect(JSON.parse(init.body as string)).toEqual({ text: 'About our system' });
    expect(init.credentials).toBe('omit');
  });

  test('errors carry the service message', async () => {
    stub(422, { detail: 'The model declined this request.' });
    await expect(requestPrefill('https://svc.example', { text: 'x' })).rejects.toThrow('The pre-fill service said: The model declined this request.');
  });

  test('drafting sends only the inputs the document declares', async () => {
    const f = stub(200, { paragraphs: ['Draft.'], model: 'm' });
    await requestDraft('https://svc.example', 'fria', 'conclusion', { 'org.name': 'Acme', 'sys.vendor': 'Secret', 'hr.annex_iii': ['svc_credit'] });
    const body = JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toEqual({ document_id: 'fria', section_id: 'conclusion', answers: { 'org.name': 'Acme' } });
  });

  test('an empty draft is an error', async () => {
    stub(200, { paragraphs: ['  '] });
    await expect(requestDraft('https://svc.example', 'fria', 'conclusion', {})).rejects.toThrow(/empty draft/);
  });

  test('draftAnswers knows nothing of unknown documents', () => {
    expect(draftAnswers('nope', { 'org.name': 'Acme' })).toEqual({});
  });
});

describe('drafts in the workspace', () => {
  test('are stored per document and section, and removed', () => {
    const { ws, id } = addSystem(emptyWorkspace());
    const d = { paragraphs: ['x'], model: 'm', drafted_on: '2027-01-05' };
    let w = setDraft(ws, id, 'fria', 'conclusion', d);
    expect(w.systems[0].drafts).toEqual({ fria: { conclusion: d } });
    w = setDraft(w, id, 'fria', 'conclusion', null);
    expect(w.systems[0].drafts).toEqual({});
  });
});
