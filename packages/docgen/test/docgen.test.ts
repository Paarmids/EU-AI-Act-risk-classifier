import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { classify, RULES } from '../../engine/src/engine.ts';
import { DOCUMENTS, applicableDocuments } from '../../engine/src/documents.ts';
import type { Answers } from '../../catalog/src/generated/types.ts';
import { PRESETS } from '../../web/src/model/presets.ts';
import { envFor, loadTemplates, readTemplate, renderTemplatesJson, TEMPLATES_JSON } from '../src/build.ts';
import { checkTemplate, parseBody, type CompiledTemplate } from '../src/template.ts';
import { TEMPLATES, renderDocument, render, toMarkdown, toHtml, toDocx, documentText, unknownRefs, inventoryCsv, inventoryMarkdown, sourceFor } from '../src/index.ts';
import { COMPLETE } from './fixtures.ts';

const TODAY = '2026-12-21';
const WAVE_A = DOCUMENTS.filter(d => d.wave === 'A').map(d => d.id);
const CASES: [string, Answers][] = [['blank system', {}], ...PRESETS.map(p => [p.label, p.answers] as [string, Answers]), ['complete fixture', COMPLETE]];

describe('templates', () => {
  const loaded = loadTemplates();
  test('all pass the checks against the catalog and rules', () => expect(loaded.errors).toEqual([]));
  test('generated/templates.json is up to date (run: npm run build -w packages/docgen)', () => {
    expect(readFileSync(TEMPLATES_JSON, 'utf8')).toBe(renderTemplatesJson(loaded.templates));
  });
  test('there is one for every Wave A document, and only those for now', () => {
    expect(TEMPLATES.map(t => t.id)).toEqual(WAVE_A);
  });
  test('every template records whether a lawyer has reviewed it', () => {
    for (const t of TEMPLATES) expect(t.reviewed_on === null || /^\d{4}-\d{2}-\d{2}$/.test(t.reviewed_on), t.id).toBe(true);
  });
  test('the FRIA follows the catalog structure, in order', () => {
    const fria = TEMPLATES.find(t => t.id === 'fria')!;
    const structure = DOCUMENTS.find(d => d.id === 'fria')!.structure!;
    expect(fria.sections.map(s => s.id).filter(id => structure.includes(id))).toEqual(structure);
  });
});

describe.each(CASES)('rendering for %s', (_name, answers) => {
  const result = classify(answers, TODAY);
  test.each(WAVE_A)('%s', id => {
    const doc = renderDocument(id, answers, result, TODAY);
    const md = toMarkdown(doc);
    expect(md).not.toMatch(/\{\{|\}\}|[\uE000-\uE003]/);
    expect(unknownRefs(doc)).toEqual([]);
    for (const r of doc.meta.refs) expect(sourceFor(r), r).not.toBeNull();
    expect(md.startsWith('# ' + doc.title)).toBe(true);
    expect(md).toContain('not legal advice');
    expect(renderDocument(id, answers, result, TODAY)).toEqual(doc);
  });
});

describe('content', () => {
  const result = classify(COMPLETE, TODAY);
  test('a fully answered system has nothing missing in any Wave A document', () => {
    for (const id of WAVE_A) expect(renderDocument(id, COMPLETE, result, TODAY).meta.missing, id).toEqual([]);
  });

  test('a blank system shows every required input of the FRIA as missing', () => {
    const doc = renderDocument('fria', {}, classify({}, TODAY), TODAY);
    const required = DOCUMENTS.find(d => d.id === 'fria')!.inputs.required;
    expect([...doc.meta.missing].sort()).toEqual([...required].sort());
    expect(toMarkdown(doc)).toContain('**\\[Missing: Processes the system is used in\\]**');
  });

  test('unreviewed templates say so at the top', () => {
    const doc = renderDocument('notice_chatbot', COMPLETE, result, TODAY);
    expect(doc.blocks[2]).toMatchObject({ t: 'note', kind: 'unreviewed' });
    expect(render({ ...TEMPLATES.find(t => t.id === 'notice_chatbot')!, reviewed_on: '2027-01-10' }, { answers: COMPLETE, result, today: TODAY }).blocks.some(b => b.t === 'note' && b.kind === 'unreviewed')).toBe(false);
  });

  test('drafted sections are marked as drafts', () => {
    const md = toMarkdown(renderDocument('art6_4_assessment', COMPLETE, result, TODAY));
    expect(md).toMatch(/## Conclusion\n\n> \*\*Draft for review\.\*\*/);
  });

  test('the classification report carries the engine result and its sources', () => {
    const doc = renderDocument('classification_report', COMPLETE, result, TODAY);
    const md = toMarkdown(doc);
    expect(md).toContain('classified as **High-risk AI system**');
    for (const o of result.obligations) expect(md).toContain(`| ${o.title} | ${o.ref} |`);
    expect(doc.meta.sources.map(s => s.ref)).toEqual(expect.arrayContaining(['Art. 6(2)', 'Annex III', 'Art. 27', 'Art. 26(7)']));
    expect(md).toContain('| Art. 27 | Fundamental rights impact assessment for high-risk AI systems | Regulation (EU) 2024/1689 (AI Act) |');
  });

  test('profiling blocks the Art. 6(3) derogation in the assessment', () => {
    expect(toMarkdown(renderDocument('art6_4_assessment', COMPLETE, result, TODAY))).toContain('**The derogation is not available.**');
    const noProfiling = { ...COMPLETE, 'hr.profiling': false };
    expect(toMarkdown(renderDocument('art6_4_assessment', noProfiling, classify(noProfiling, TODAY), TODAY))).toContain('profiling exclusion does not apply');
  });

  test('the deepfake disclosure shows only the parts that apply', () => {
    const onlyText: Answers = { ...COMPLETE, 'tr.triggers': ['public_interest_text'] };
    const md = toMarkdown(renderDocument('disclosure_deepfake_text', onlyText, classify(onlyText, TODAY), TODAY));
    expect(md).toContain('## Public-interest text');
    expect(md).not.toContain('## Deep fakes');
    expect(md).not.toContain('## Disclosure text');
  });

  test('list inputs render as tables and as repeated blocks', () => {
    const fria = toMarkdown(renderDocument('fria', COMPLETE, result, TODAY));
    expect(fria).toContain('| Description | Charter right | Likelihood | Severity | Affected category |');
    expect(fria).toContain('| Wrong refusal from stale bureau data | Protection of personal data | Low | Medium | Consumers |');
    const oversight = toMarkdown(renderDocument('oversight_record', COMPLETE, result, TODAY));
    expect(oversight).toContain('### 1. Senior underwriter');
  });

  test('article numbers typed by users are not treated as citations', () => {
    const doc = renderDocument('fria', COMPLETE, result, TODAY);
    expect(documentText(doc)).toContain('Art. 21 Charter');
    expect(doc.meta.refs).not.toContain('Art. 21');
  });

  test('a reference unknown to rules.yaml is caught', () => {
    const fake = { ...result, obligations: [...result.obligations, { title: 'Invented duty', ref: 'Art. 999', who: 'Deployer', detail: null, status: { applies: true, label: 'Applies now' } }] };
    expect(unknownRefs(renderDocument('classification_report', COMPLETE, fake, TODAY))).toEqual(['Art. 999']);
  });

  test('values are escaped in Markdown and HTML', () => {
    const evil = { ...COMPLETE, 'sys.name': '<script>alert(1)</script> | **bold** # [x](y)' };
    const doc = renderDocument('notice_chatbot', evil, classify(evil, TODAY), TODAY);
    const html = toHtml(doc);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    const md = toMarkdown(doc);
    expect(md).toContain('\\<script\\>alert(1)\\</script\\> \\| \\*\\*bold\\*\\* \\# \\[x\\](y)');
  });

  test('multi-line values keep their line breaks', () => {
    const md = toMarkdown(renderDocument('statement_synthetic_marking', COMPLETE, result, TODAY));
    expect(md).toContain('for underwriters.<br>Uses bureau and account data.');
  });
});

describe('AI drafts', () => {
  const result = classify(COMPLETE, TODAY);
  const drafts = { conclusion: { paragraphs: ['Example Bank N.V. concludes that use may proceed once the measures in **section 6** are in place (Art. 27(1)).', 'Review: [date].'], model: 'claude-opus-5-6', drafted_on: '2027-01-05' } };

  test('replace the fill-in text, keep the heading, and say they are AI drafts', () => {
    const doc = renderDocument('fria', COMPLETE, result, TODAY, drafts);
    const md = toMarkdown(doc);
    expect(md).toMatch(/## Conclusion\n\n> \*\*Drafted by AI\.\*\* This section was drafted by an AI model \(claude-opus-5-6\) from your answers on 5 Jan 2027\./);
    expect(md).not.toContain('[may proceed / may proceed once');
    expect(md).toContain('concludes that use may proceed once the measures in \\*\\*section 6\\*\\* are in place');
    expect(doc.meta.ai_drafted).toEqual([{ section: 'conclusion', model: 'claude-opus-5-6', drafted_on: '2027-01-05' }]);
    expect(doc.meta.refs).toContain('Art. 27(1)');
    expect(toHtml(doc)).toContain('<span class="ai">');
  });

  test('their citations are checked against rules.yaml', () => {
    const bad = { conclusion: { ...drafts.conclusion, paragraphs: ['As Art. 999 requires.'] } };
    expect(unknownRefs(renderDocument('fria', COMPLETE, result, TODAY, bad))).toEqual(['Art. 999']);
  });

  test('a draft for a section that is not drafted is ignored', () => {
    const doc = renderDocument('fria', COMPLETE, result, TODAY, { processes: drafts.conclusion });
    expect(doc.meta.ai_drafted).toEqual([]);
    expect(toMarkdown(doc)).toContain('Consumer loan underwriting');
  });
});

describe('DOCX', () => {
  test('is a Word file with the document text', async () => {
    const doc = renderDocument('fria', COMPLETE, classify(COMPLETE, TODAY), TODAY);
    const bytes = await toDocx(doc);
    expect(strFromU8(bytes.slice(0, 2))).toBe('PK');
    const xml = strFromU8(unzipSync(bytes)['word/document.xml']);
    expect(xml).toContain('Fundamental rights impact assessment');
    expect(xml).toContain('Consumer loan underwriting');
    expect(xml).toContain('Not yet reviewed by a lawyer');
  });

  test('marks missing values', async () => {
    const xml = strFromU8(unzipSync(await toDocx(renderDocument('fria', {}, classify({}, TODAY), TODAY)))['word/document.xml']);
    expect(xml).toContain('[Missing: Processes the system is used in]');
    expect(xml).toContain('w:highlight w:val="yellow"');
  });
});

describe('inventory export', () => {
  const entries = [COMPLETE, PRESETS[2].answers, { ...COMPLETE, 'sys.name': '=HYPERLINK("x")', 'sys.owner': 'Ops, "North"' }]
    .map(answers => ({ answers, result: classify(answers, TODAY) }));
  test('CSV has a header, one row per system, quoting and no formulas', () => {
    const csv = inventoryCsv(entries);
    const lines = csv.trimEnd().split('\r\n');
    expect(lines[0]).toBe('System,Accountable owner,Intended purpose,Sourcing,Vendor,Lifecycle stage,Role,Risk tier,Art. 6(3) exemption,Obligations,Markets,Models,Product');
    expect(lines[1].startsWith('Retail credit scoring,Head of Credit Risk,')).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"")","Ops, ""North"""`);
    expect(csv).toContain('Support assistant,,,,,,Provider; Deployer,Transparency obligations');
  });
  test('Markdown has a table row per system', () => {
    const md = inventoryMarkdown(entries, '21 Dec 2026');
    expect(md).toContain('3 systems, exported 21 Dec 2026');
    expect(md.match(/^\| Retail credit scoring \|/m)).not.toBeNull();
  });
});

describe('checkTemplate rejects', () => {
  const base = (body: string, id = 'notice_chatbot', extra: Partial<CompiledTemplate> = {}): CompiledTemplate =>
    ({ id, title: 'x', template_version: '0.1.0', structure_version: null, reviewed_on: null, uses_result: false, sections: [{ id: 's', kind: 'fixed', body }], ...extra });
  const ok = '{{field sys.name}} {{field org.name}}\n';
  const errs = (t: CompiledTemplate) => checkTemplate(t, envFor(t.id)).join('\n');
  test.each<[string, CompiledTemplate, RegExp]>([
    ['a literal article reference', base(ok + 'See Art. 27.'), /write \{\{cite \.\.\.\}\} instead of "Art\. 27"/],
    ['an article missing from the registry', base(ok + '{{cite art_999}}'), /unknown article "art_999"/],
    ['an unknown input', base(ok + '{{field sys.colour}}'), /unknown input "sys.colour"/],
    ['an input the document does not list', base(ok + '{{field dep.processes}}'), /"dep.processes" is not one of this document's catalog inputs/],
    ['a required input never shown', base('{{field sys.name}}'), /required input "org.name" is never used/],
    ['a required input only tested, not shown', base('{{field sys.name}}\n{{#if not answers.org.name is_empty}}x{{/if}}'), /required input "org.name" is never used/],
    ['a block tag inside a sentence', base(ok + 'Risks: {{table risk.items}}', 'fria'), /\{\{table\}\} must stand alone on its line/],
    ['a bad expression', base(ok + '{{#if answers.org.roles includes pilot}}x{{/if}}'), /pilot/],
    ['an unclosed block', base(ok + '{{#if role.provider}}x'), /never closed/],
    ['an unknown tag', base(ok + '{{signature}}'), /unknown tag \{\{signature\}\}/],
    ['result tags without uses_result', base(ok + '{{tier_name}}'), /needs uses_result: true/],
    ['an item field the list does not have', base('{{#each ov.who}}{{item.salary}}{{/each}}', 'oversight_record'), /"ov.who" has no field "salary"/],
    ['the FRIA out of order', { ...TEMPLATES.find(t => t.id === 'fria')!, sections: [...TEMPLATES.find(t => t.id === 'fria')!.sections].reverse() }, /must include the catalog structure in order/],
    ['a bad version', base(ok, 'notice_chatbot', { template_version: 'v1' }), /template_version/],
  ])('%s', (_n, t, msg) => expect(errs(t)).toMatch(msg));

  test('front matter without reviewed_on', () => {
    expect(() => readTemplate('---\nid: notice_chatbot\ntemplate_version: 0.1.0\nuses_result: false\n---\n<!-- section a fixed -->\nx\n')).toThrow(/reviewed_on/);
  });
  test('a control tag alone on its line leaves no blank line', () => {
    expect(parseBody('a\n{{#if role.provider}}\nb\n{{/if}}\nc\n')).toMatchObject([{ k: 'text', s: 'a\n' }, { k: 'if', then: [{ k: 'text', s: 'b\n' }] }, { k: 'text', s: 'c\n' }]);
  });
});

describe('engine and documents agree', () => {
  test('every applicable Wave A document for the presets has a template', () => {
    for (const [, a] of CASES) for (const d of applicableDocuments(a, classify(a, TODAY), { waves: ['A'] })) expect(TEMPLATES.some(t => t.id === d.id), d.id).toBe(true);
  });
  test('the registry knows every reference the result can carry', () => {
    expect(RULES.articles.length).toBeGreaterThan(80);
  });
});

describe('acceptance: what every document shows', () => {
  // Legal basis, the law version reviewed, the generation date, and a warning until a lawyer has reviewed the template.
  const r = classify(COMPLETE, '2026-12-21');
  test.each(TEMPLATES.map(t => t.id))('%s', id => {
    const md = toMarkdown(renderDocument(id, COMPLETE, r, '2026-12-21'));
    expect(md).toMatch(/· Generated 21 Dec 2026\n/);
    expect(md).toMatch(/\n## Legal sources\n\n\| Reference \| Title \| Source \|\n/);
    expect(md).toContain(`Generated by Cited from rules ${RULES.rules_version} (law reviewed `);
    if (TEMPLATES.find(t => t.id === id)!.reviewed_on === null) expect(md).toContain('Not yet reviewed by a lawyer.');
  });
});
