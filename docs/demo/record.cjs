// Records the demo video of the workspace: a bank's credit scoring system, from example
// to issued FRIA and change tracking. Run after `npm run build`:
//   node docs/demo/record.cjs            -> docs/demo/demo.webm
// then convert (see docs/demo/README.md). Uses the machine's Playwright.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '../..');
const OUT = __dirname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

const SIZE = { width: 1280, height: 800 };
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  await new Promise(r => server.listen(0, r));
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: SIZE, recordVideo: { dir: OUT, size: SIZE } });
  const page = await context.newPage();

  // A caption bar, so the silent video explains itself.
  const caption = async (text, ms = 2600) => {
    await page.evaluate(t => {
      // An open modal dialog sits in the top layer, so the caption goes inside it.
      const host = document.querySelector('dialog[open]') || document.body;
      let el = document.getElementById('demo-caption');
      if (!el || el.parentElement !== host) {
        el?.remove();
        el = document.createElement('div');
        el.id = 'demo-caption';
        el.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;max-width:900px;padding:12px 20px;border-radius:8px;background:rgba(17,24,39,.92);color:#fff;font:500 18px/1.4 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.25);text-align:center';
        host.appendChild(el);
      }
      el.textContent = t;
    }, text);
    await wait(ms);
  };
  const scrollResult = async (selector) => {
    await page.$eval(selector, el => el.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    await wait(900);
  };

  // 1. The free classifier.
  await page.goto(`${base}/`);
  await caption('The free classifier: answer plain questions, get the EU AI Act tier with every article cited.', 3200);

  // 2. The workspace with an example.
  await page.goto(`${base}/app/`);
  await caption('The workspace keeps an inventory of AI systems in your browser.', 2400);
  await page.selectOption('#examples', { label: 'Bank credit scoring' });
  await page.waitForFunction(() => document.querySelector('#sysTitle').textContent === 'Retail credit scoring model');
  await caption('A bank deploying a vendor\u2019s credit scoring model: high-risk under Annex III.', 3000);
  await scrollResult('#result h3');
  await caption('Each document it needs, with how complete it is and the questions still missing.', 3200);

  // 3. Preview the FRIA.
  await page.click('#result ul.docs li:has-text("Fundamental rights impact assessment") [data-preview]');
  await page.waitForSelector('#docDialog[open]');
  await caption('Documents are generated from the answers. Missing answers are marked in the text.', 3000);
  for (let i = 1; i <= 14; i++) { await page.$eval('#docDialog', (el, y) => { el.scrollTop = y; }, i * 50); await wait(60); }
  await wait(600);
  await caption('Fixed wording cites articles from one registry, so every reference is checked.', 2800);

  // 4. Issue it and mark the system reviewed.
  await page.click('#docIssue');
  await caption('Record as issued keeps an exact copy of the document.', 2600);
  await page.click('#docClose');
  await page.click('#result [data-review]');
  await page.$eval('#tracking', el => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  await caption('Mark as reviewed: from now on you are told what changes.', 2600);

  // 5. Change an answer the FRIA uses.
  await page.$eval('#in-dep\\.processes', el => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  await wait(800);
  await page.click('#in-dep\\.processes');
  await page.keyboard.type('Underwriting of consumer loans above EUR 5,000.', { delay: 25 });
  await page.press('#in-dep\\.processes', 'Tab');
  await page.$eval('#result ul.docs li .needs', el => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  await page.click('#result ul.docs li .needs summary');
  await caption('The issued FRIA is flagged for review, with the reason.', 3000);
  await page.click('#result ul.docs li:has-text("Fundamental rights impact assessment") [data-preview]');
  await page.waitForSelector('#docDialog[open]');
  await page.click('#docToggleIssued');
  await caption('The issued copy never changes. View it or download it as it was.', 3000);
  await page.click('#docClose');

  // 6. A change in the classification.
  await page.$eval('#in-scope\\.is_ai_system', el => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  await wait(800);
  await page.selectOption('#in-scope\\.is_ai_system', 'false');
  await page.$eval('#tracking', el => el.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  await caption('A banner lists what changed since the review: from the law, or from your answers.', 3400);
  await caption('Free, open source, and every decision comes from public rules, not a language model.', 3200);

  const video = page.video();
  await context.close();
  fs.renameSync(await video.path(), path.join(OUT, 'demo.webm'));
  await browser.close();
  server.close();
  console.log('Wrote docs/demo/demo.webm');
})().catch(e => { console.error(e); process.exit(1); });
