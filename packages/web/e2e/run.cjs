// End-to-end check of the built workspace (app/) in Chromium, as a new user would use it.
// Run after `npm run build`:  npm run e2e -w packages/web
// Uses the machine's Playwright; not part of `npm test` or CI.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '../../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

const visible = page => page.$$eval('#stage-classify .q', qs => qs.length);

(async () => {
  await new Promise(r => server.listen(0, r));
  const url = `http://localhost:${server.address().port}/app/`;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  let actions = 0;
  const act = async f => { actions++; await f(); };
  const t0 = Date.now();

  await page.goto(url);
  assert.ok(await page.isVisible('#empty'), 'empty state shown first');

  // 1. A new user adds a chatbot system from scratch.
  await act(() => page.click('#newSystem'));
  await act(() => page.fill('#in-sys\\.name', 'Support assistant'));
  const roles = '[data-input="org.roles"]';
  await act(() => page.check(`${roles} input[value="provider"]`));
  await act(() => page.check(`${roles} input[value="deployer"]`));
  const tr = '[data-input="tr.triggers"]';
  await act(() => page.check(`${tr} input[value="chatbot"]`));
  await act(() => page.check(`${tr} input[value="synthetic_content"]`));
  const classifyCount = await visible(page);
  assert.ok(classifyCount <= 16, `chatbot shows ${classifyCount} classification questions; the plan allows 16`);
  assert.equal((await page.textContent('#result .tier')).trim(), 'Transparency obligations');
  const docTitles = await page.$$eval('#result ul.docs strong', s => s.map(x => x.textContent));
  for (const t of ['Chatbot disclosure notice', 'Synthetic content marking statement', 'AI literacy plan and training record']) assert.ok(docTitles.includes(t), `missing document ${t}`);
  assert.equal(await page.textContent('#systemList button[aria-current=true] span'), 'Support assistant');

  // 2. A missing-input link jumps to the question.
  await page.click('#result ul.docs li:has-text("Chatbot disclosure notice") summary');
  await page.click('#result ul.docs li:has-text("Chatbot disclosure notice") [data-jump="org.name"]');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'in-org.name');
  await act(() => page.fill('#in-org\\.name', 'Acme BV'));
  await page.waitForFunction(() => document.querySelector('#result ul.docs li') && [...document.querySelectorAll('#result ul.docs li')].find(li => li.textContent.includes('Chatbot disclosure notice')).querySelector('[aria-valuenow]').getAttribute('aria-valuenow') === '100');
  const elapsed = Date.now() - t0;

  // 3. Answers survive a reload (IndexedDB).
  await page.waitForTimeout(400);
  await page.reload();
  await page.waitForSelector('#in-sys\\.name');
  assert.equal(await page.inputValue('#in-sys\\.name'), 'Support assistant');
  assert.equal(await page.inputValue('#in-org\\.name'), 'Acme BV');

  // 4. Import a JSON export from the quick classifier.
  await page.click('#openImport');
  await page.fill('#importText', JSON.stringify({ answers: { name: 'Retail credit scoring model', role: 'deployer', annexIII: ['svc-credit'], profiling: true }, result: {} }));
  await page.click('#doImport');
  await page.waitForFunction(() => document.querySelector('#sysTitle').textContent === 'Retail credit scoring model');
  assert.equal((await page.textContent('#result .tier')).trim(), 'High-risk AI system');
  // The organisation name is shared with the imported system.
  assert.equal(await page.inputValue('#in-org\\.name'), 'Acme BV');
  assert.ok((await page.$$eval('#result ul.docs strong', s => s.map(x => x.textContent))).includes('Fundamental rights impact assessment'));
  // A bad paste shows an error instead of failing silently.
  await page.click('#openImport');
  await page.fill('#importText', 'not json');
  await page.click('#doImport');
  assert.match(await page.textContent('#importError'), /not valid JSON/);
  await page.click('#importDialog button[value=cancel]');

  // 5. Follow-up questions appear when their parent is answered.
  await page.click('#systemList li:first-child button');
  assert.equal(await page.$('#q-hr\\.third_party_assessment'), null);
  await page.selectOption('#in-hr\\.annex_i', 'section_a');
  await page.waitForSelector('#q-hr\\.third_party_assessment');

  // 6. The provider pack adds its questions when switched on.
  await page.click('#systemList li:nth-child(2) button');
  const before = await page.$$eval('#stage-documents .q', q => q.length);
  await page.check('#waveB');
  const afterB = await page.$$eval('#stage-documents .q', q => q.length);
  assert.equal(afterB, before, 'a deployer gets no provider pack');

  // 7. Examples.
  await page.selectOption('#examples', { label: 'Staff emotion monitor' });
  await page.waitForFunction(() => document.querySelector('#sysTitle').textContent === 'Call-centre mood tracker');
  assert.equal((await page.textContent('#result .tier')).trim(), 'Prohibited practice');
  assert.deepEqual((await page.$$eval('#result ul.docs strong', s => s.map(x => x.textContent))).sort(), ['AI inventory (register of systems)', 'Classification report with reasoning']);

  // 8. Documents: preview, Markdown and Word downloads, inventory export.
  await page.selectOption('#examples', { label: 'Bank credit scoring' });
  await page.waitForFunction(() => document.querySelector('#sysTitle').textContent === 'Retail credit scoring model');
  const fria = '#result ul.docs li:has-text("Fundamental rights impact assessment") ';
  await page.click(fria + '[data-preview]');
  await page.waitForSelector('#docDialog[open]');
  assert.equal(await page.textContent('#docBody h1'), 'Fundamental rights impact assessment');
  assert.ok(await page.$('#docBody mark.missing'), 'missing answers are marked');
  assert.match(await page.textContent('#docBody'), /Art\. 27\(3\)/);
  assert.match(await page.textContent('#docMissing'), /still missing/);
  await page.screenshot({ path: process.env.DOCSHOT || path.join(require('node:os').tmpdir(), 'cited-document.png') });
  const [docx] = await Promise.all([page.waitForEvent('download'), page.click('#docDocx')]);
  assert.match(docx.suggestedFilename(), /^retail-credit-scoring-model-fria-\d{4}-\d{2}-\d{2}\.docx$/);
  const bytes = fs.readFileSync(await docx.path());
  assert.equal(bytes.subarray(0, 2).toString(), 'PK');
  await page.click('#docClose');
  const [md] = await Promise.all([page.waitForEvent('download'), page.click(fria + '[data-download][data-format="md"]')]);
  assert.match(fs.readFileSync(await md.path(), 'utf8'), /^# Fundamental rights impact assessment/);
  const [csv] = await Promise.all([page.waitForEvent('download'), page.click('#exportCsv')]);
  const csvText = fs.readFileSync(await csv.path(), 'utf8');
  assert.equal(csvText.trim().split('\r\n').length, 1 + await page.$$eval('#systemList li', l => l.length));

  // 10. Change tracking: review a system, issue a document, then change answers.
  await page.selectOption('#examples', { label: 'Bank credit scoring' });
  await page.waitForFunction(() => document.querySelector('#sysTitle').textContent === 'Retail credit scoring model' && /Not reviewed yet/.test(document.querySelector('#result .track')?.textContent ?? ''));
  await page.click('#result [data-review]');
  await page.waitForSelector('#tracking.track.ok');
  const friaLi = '#result ul.docs li:has-text("Fundamental rights impact assessment") ';
  await page.click(friaLi + '[data-preview]');
  await page.waitForSelector('#docDialog[open]');
  await page.click('#docIssue');
  await page.waitForFunction(() => /still up to date/.test(document.querySelector('#docIssuedText').textContent));
  const issuedText = await page.textContent('#docBody');
  await page.click('#docClose');
  assert.match(await page.textContent(friaLi + '.issued'), /^Issued /);
  await page.fill('#in-dep\\.processes', 'Underwriting of consumer loans above EUR 5,000.');
  await page.press('#in-dep\\.processes', 'Tab');  // the change event re-renders the result list
  await page.waitForSelector(friaLi + '.needs');
  assert.ok(await page.isVisible('#tracking.track.ok'), 'an answer that does not change the result does not raise the banner');
  await page.click(friaLi + '[data-preview]');
  await page.waitForSelector('#docDialog[open]');
  assert.match(await page.textContent('#docIssuedText'), /needs review: Answers changed since it was issued/);
  assert.match(await page.textContent('#docBody'), /Underwriting of consumer loans/);
  await page.click('#docToggleIssued');
  assert.match(await page.textContent('#docTitle'), /\(issued version\)$/);
  assert.equal(await page.textContent('#docBody'), issuedText, 'the issued copy is unchanged');
  assert.equal(await page.isVisible('#docIssue'), false);
  const [issuedMd] = await Promise.all([page.waitForEvent('download'), page.click('#docMd')]);
  assert.match(issuedMd.suggestedFilename(), /-fria-\d{4}-\d{2}-\d{2}-issued\.md$/);
  assert.doesNotMatch(fs.readFileSync(await issuedMd.path(), 'utf8'), /Underwriting of consumer loans/);
  await page.click('#docClose');
  await page.selectOption('#in-scope\\.is_ai_system', 'false');
  await page.waitForSelector('#tracking.banner');
  const banner = await page.textContent('#tracking');
  assert.match(banner, /From your answers/);
  assert.match(banner, /Classification changed from High-risk AI system to/);
  assert.doesNotMatch(banner, /From the law/);
  await page.$eval('#tracking', el => el.scrollIntoView());
  await page.screenshot({ path: process.env.TRACKSHOT || path.join(require('node:os').tmpdir(), 'cited-tracking.png') });
  await page.click('#tracking [data-review]');
  await page.waitForSelector('#tracking.track.ok');

  // 9. Optional AI pre-fill and drafting, against the real service with a stand-in model.
  if (process.env.PYTHON) {
    const { spawn } = require('node:child_process');
    const port = 8765;
    const svc = spawn(process.env.PYTHON, [path.join(__dirname, 'fake_service.py'), String(port), new URL(url).origin], { stdio: ['ignore', 'inherit', 'inherit'] });
    try {
      for (let i = 0; i < 50; i++) {
        try { if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) break; } catch { /* starting */ }
        await new Promise(r => setTimeout(r, 200));
      }
      assert.equal(await page.isVisible('#openPrefill'), false, 'pre-fill is off by default');
      await page.click('#aiSettings summary');
      await page.fill('#aiUrl', 'http://evil.example');
      await page.click('#aiSave');
      assert.match(await page.textContent('#aiState'), /https/);
      await page.fill('#aiUrl', `http://127.0.0.1:${port}`);
      await page.click('#aiSave');
      await page.click('#newSystem');
      await page.click('#openPrefill');
      await page.fill('#prefillText', 'TalentMatch is a SaaS tool. It scores and ranks job applicants for recruiters. We are the provider.');
      await page.click('#prefillSend');
      await page.waitForSelector('#prefillResults:not([hidden])');
      assert.equal(await page.$$eval('#proposalList li', l => l.length), 3);
      assert.equal(await page.textContent('#result .tier span'), 'Minimal risk', 'nothing applied before the click');
      await page.uncheck('#proposalList input[data-proposal="1"]');  // keep the role unanswered
      await page.click('#prefillApply');
      await page.waitForFunction(() => document.querySelector('#sysTitle').textContent === 'TalentMatch');
      assert.equal((await page.textContent('#result .tier span')).trim(), 'High-risk AI system');
      assert.deepEqual(await page.$$eval('[data-input="org.roles"] input:checked', x => x.length), 0);
      // Drafting
      await page.click('#result ul.docs li:has-text("AI literacy plan") [data-preview]');
      await page.waitForSelector('#docDialog[open]');
      await page.click('#docDraft');
      await page.waitForSelector('#docBody .note.ai');
      assert.match(await page.textContent('#docBody'), /drafted by an AI model \(fake-model\)/);
      await page.click('#docUndraft');
      assert.equal(await page.$('#docBody .note.ai'), null);
      await page.click('#docClose');
    } finally {
      svc.kill();
    }
  }

  await page.screenshot({ path: process.env.SHOT || path.join(require('node:os').tmpdir(), 'cited-workspace.png'), fullPage: false });

  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ ok: true, classifyQuestions: classifyCount, actionsToCompleteChatbotNotice: actions, scriptSeconds: +(elapsed / 1000).toFixed(1) }));
  await browser.close();
  server.close();
})().catch(e => { console.error(e); process.exit(1); });
