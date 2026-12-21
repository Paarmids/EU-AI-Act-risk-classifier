// Ties the catalogs to the rules engine as it is today (v1, src/engine.js), so the two
// cannot drift apart before Phase 2 ports the engine onto the catalog ids.
import { describe, expect, test } from 'vitest';
import { createRequire } from 'node:module';
import { loadCatalog, readRaw } from '../src/load.ts';

const require = createRequire(import.meta.url);
const engine = require('../../engine/src/engine.js');
const catalog = loadCatalog().catalog!;

/** v1 answer key -> catalog input id. Phase 2 moves this into packages/engine/src/v1-adapter.ts. */
const V1_KEYS: Record<string, string> = {
  name: 'sys.name',
  description: 'sys.description',
  isAI: 'scope.is_ai_system',
  exclusion: 'scope.exclusion',
  euNexus: 'scope.eu_nexus',
  role: 'org.roles',
  providerInEU: 'org.eu_established',
  sme: 'org.size',
  publicBody: 'org.public_role',
  prohibited: 'prohibited.practices',
  annexI: 'hr.annex_i',
  annexIThirdParty: 'hr.third_party_assessment',
  annexIII: 'hr.annex_iii',
  art63: 'hr.art63_conditions',
  profiling: 'hr.profiling',
  transparency: 'tr.triggers',
  gpai: 'gpai.status',
};

/**
 * Inputs no document or engine uses yet. Phase 2 makes the engine read both
 * (Art. 25(1) role change; Art. 26(7) for any high-risk system at the workplace),
 * then this list must be emptied.
 */
const PENDING_PHASE_2 = ['org.modifications', 'people.workers_affected'];

/** Every combination that reaches a different branch of the engine. */
function scenarios(): Record<string, unknown>[] {
  const base: Record<string, unknown>[] = [{}];
  for (const p of engine.PROHIBITED) base.push({ prohibited: [p.id] });
  for (const h of engine.ANNEX_III) {
    base.push({ annexIII: [h.id] }, { annexIII: [h.id], profiling: true }, { annexIII: [h.id], art63: ['narrow'] });
  }
  for (const s of ['A', 'B']) base.push({ annexI: s, annexIThirdParty: true }, { annexI: s });
  for (const t of engine.TRANSPARENCY) base.push({ transparency: [t.id] });
  for (const g of ['gpai', 'gpai-os', 'systemic']) base.push({ gpai: g });
  const out: Record<string, unknown>[] = [];
  for (const a of base) for (const role of ['provider', 'deployer', 'both']) for (const publicBody of [false, true]) for (const providerInEU of [true, false]) {
    out.push({ ...a, role, publicBody, providerInEU });
  }
  return out;
}

const emitted = new Set<string>();
for (const a of scenarios()) for (const o of engine.classify(a, '2026-12-21').obligations) emitted.add(o.ref);

describe('catalog and engine agree', () => {
  test('every triggered_by ref is an obligation the engine can emit', () => {
    const missing = catalog.documents.flatMap(d => (d.triggered_by ?? []).filter(r => !emitted.has(r)).map(r => `${d.id}: ${r}`));
    expect(missing).toEqual([]);
  });

  test('every engine answer key maps to a catalog input', () => {
    const keys = Object.keys(engine.defaults());
    expect(keys.filter(k => !(k in V1_KEYS))).toEqual([]);
    const ids = new Set(catalog.inputs.map(i => i.id));
    expect(Object.values(V1_KEYS).filter(id => !ids.has(id))).toEqual([]);
  });

  test('classifier: true marks exactly the inputs the engine reads', () => {
    const engineReads = Object.entries(V1_KEYS).filter(([k]) => k !== 'name' && k !== 'description').map(([, id]) => id).sort();
    const flagged = catalog.inputs.filter(i => i.classifier).map(i => i.id).sort();
    expect(flagged).toEqual(engineReads);
  });

  test('the Annex III stub matches the engine one to one', () => {
    const stub = readRaw().rules.annex_iii.map(x => [x.id, x.ref]);
    const fromEngine = engine.ANNEX_III.map((x: { id: string; ref: string }) => [x.id.replace(/-/g, '_'), x.ref]);
    expect(stub).toEqual(fromEngine);
  });

  test('every input is used by the classifier or a document, apart from the Phase 2 list', () => {
    const used = new Set<string>(catalog.inputs.filter(i => i.classifier).map(i => i.id));
    for (const d of catalog.documents) [...d.inputs.required, ...d.inputs.optional].forEach(id => used.add(id));
    const unused = catalog.inputs.map(i => i.id).filter(id => !used.has(id));
    expect(unused).toEqual(PENDING_PHASE_2);
  });

  test('scenario matrix is broad enough to matter', () => {
    expect(scenarios().length).toBeGreaterThan(500);
    expect(emitted.size).toBeGreaterThan(30);
  });
});
