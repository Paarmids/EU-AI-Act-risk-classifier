// The 20 original v1 tests, unchanged, now run against the v2 engine through the v1 API.
const test = require('node:test');
const assert = require('node:assert/strict');
const { classify } = require('../src/api.ts');

const TODAY = '2026-12-21';
const run = a => classify(a, TODAY);
const refs = r => r.obligations.map(o => o.ref);

test('not an AI system is out of scope', () => {
  assert.equal(run({ isAI: false }).tier, 'out-of-scope');
});

test('no EU nexus is out of scope', () => {
  assert.equal(run({ euNexus: false }).tier, 'out-of-scope');
});

test('military exclusion', () => {
  assert.equal(run({ exclusion: 'military', annexIII: ['law'] }).tier, 'out-of-scope');
});

test('personal-use exclusion covers deployers but not providers', () => {
  assert.equal(run({ exclusion: 'personal', role: 'deployer' }).tier, 'out-of-scope');
  assert.notEqual(run({ exclusion: 'personal', role: 'provider' }).tier, 'out-of-scope');
});

test('workplace emotion recognition is prohibited', () => {
  const r = run({ prohibited: ['emotionWork'], annexIII: ['bio-emo'] });
  assert.equal(r.tier, 'prohibited');
  assert.ok(r.reasons.some(x => x.ref === 'Art. 5(1)(f)'));
});

test('new Omnibus ban applies from 2 Dec 2026', () => {
  const before = classify({ prohibited: ['nciiGeneration'] }, '2026-11-01');
  const after = classify({ prohibited: ['nciiGeneration'] }, TODAY);
  assert.equal(before.obligations[0].status.applies, false);
  assert.equal(after.obligations[0].status.applies, true);
});

test('CV screening vendor is high-risk from 2 Dec 2027', () => {
  const r = run({ role: 'provider', annexIII: ['emp-recruit'], profiling: true });
  assert.equal(r.tier, 'high-risk');
  assert.equal(r.highRiskRoute, 'annexIII');
  for (const ref of ['Art. 9', 'Art. 10', 'Art. 14', 'Art. 17', 'Art. 49(1)']) assert.ok(refs(r).includes(ref), ref);
  const art9 = r.obligations.find(o => o.ref === 'Art. 9');
  assert.equal(art9.status.applies, false);
  assert.equal(art9.status.from, '2027-12-02');
});

test('profiling blocks the Art. 6(3) exemption', () => {
  const r = run({ annexIII: ['emp-recruit'], art63: ['preparatory'], profiling: true });
  assert.equal(r.tier, 'high-risk');
  assert.equal(r.art63Exempt, false);
});

test('Art. 6(3) exemption: not high-risk, but document and register', () => {
  const r = run({ role: 'provider', annexIII: ['justice'], art63: ['narrow'] });
  assert.equal(r.tier, 'minimal');
  assert.equal(r.art63Exempt, true);
  assert.ok(refs(r).includes('Art. 6(4)'));
  assert.ok(refs(r).includes('Art. 6(4), Art. 49(2)'));
});

test('bank deploying credit scoring needs a FRIA', () => {
  const r = run({ role: 'deployer', annexIII: ['svc-credit'], profiling: true });
  assert.equal(r.tier, 'high-risk');
  assert.ok(refs(r).includes('Art. 27'));
  assert.ok(!refs(r).includes('Art. 9'), 'deployer gets no provider duties');
});

test('employer deploying HR tool must inform workers', () => {
  const r = run({ role: 'deployer', annexIII: ['emp-manage'], profiling: true });
  assert.ok(refs(r).includes('Art. 26(7)'));
  assert.ok(!refs(r).includes('Art. 27'));
});

test('Annex I without third-party assessment is not high-risk', () => {
  assert.equal(run({ annexI: 'A', annexIThirdParty: false }).tier, 'minimal');
});

test('Annex I Section A medical device is high-risk from 2 Aug 2028', () => {
  const r = run({ annexI: 'A', annexIThirdParty: true });
  assert.equal(r.tier, 'high-risk');
  assert.equal(r.obligations.find(o => o.ref === 'Art. 9').status.from, '2028-08-02');
});

test('customer service chatbot has transparency duties', () => {
  const r = run({ role: 'provider', transparency: ['chatbot'] });
  assert.equal(r.tier, 'limited');
  assert.ok(refs(r).includes('Art. 50(1)'));
  assert.equal(r.obligations.find(o => o.ref === 'Art. 50(1)').status.applies, true);
});

test('deepfake duty sits with the deployer', () => {
  const r = run({ role: 'provider', transparency: ['deepfake'] });
  assert.ok(!refs(r).includes('Art. 50(4)'));
  assert.ok(r.notes.some(n => n.ref === 'Art. 50(4)'));
});

test('spam filter is minimal risk with only AI literacy', () => {
  const r = run({});
  assert.equal(r.tier, 'minimal');
  assert.deepEqual(refs(r), ['Art. 4']);
});

test('open-source minimal system is out of scope; open-source chatbot is not', () => {
  assert.equal(run({ exclusion: 'opensource' }).tier, 'out-of-scope');
  assert.equal(run({ exclusion: 'opensource', transparency: ['chatbot'] }).tier, 'limited');
});

test('systemic-risk GPAI provider gets Art. 53 and 55', () => {
  const r = run({ gpai: 'systemic', providerInEU: false });
  for (const ref of ['Art. 53(1)(a), Annex XI', 'Art. 55(1)(a)-(b)', 'Art. 54']) assert.ok(refs(r).includes(ref), ref);
});

test('open-source GPAI skips documentation duties but keeps copyright', () => {
  const r = run({ gpai: 'gpai-os' });
  assert.ok(!refs(r).includes('Art. 53(1)(a), Annex XI'));
  assert.ok(refs(r).includes('Art. 53(1)(c)'));
});

test('non-EU high-risk provider needs an authorised representative', () => {
  const r = run({ annexIII: ['edu-access'], providerInEU: false });
  assert.ok(refs(r).includes('Art. 22'));
});
