// The golden scenario matrix: every branch of the engine, crossed with role, public body,
// EU establishment, SME status and exclusion. Shared by golden.test.ts and engine-link.test.ts.
import { createRequire } from 'node:module';
import type { V1Answers } from '../src/v1-adapter.ts';

const v1 = createRequire(import.meta.url)('../legacy/engine.v1.cjs');

export function scenarios(): V1Answers[] {
  const base: V1Answers[] = [{}, { isAI: false }, { euNexus: false }];
  for (const p of v1.PROHIBITED) base.push({ prohibited: [p.id] });
  base.push({ prohibited: ['manipulation', 'nciiGeneration'] }, { prohibited: ['nciiGeneration', 'csamGeneration'] });
  for (const h of v1.ANNEX_III) {
    base.push({ annexIII: [h.id] }, { annexIII: [h.id], profiling: true }, { annexIII: [h.id], art63: ['narrow'] }, { annexIII: [h.id], transparency: ['chatbot'] });
  }
  base.push({ annexIII: ['infra', 'svc-credit'] }, { annexIII: ['emp-recruit', 'emp-manage'], art63: ['narrow', 'preparatory'] });
  for (const s of ['A', 'B'] as const) base.push({ annexI: s, annexIThirdParty: true }, { annexI: s }, { annexI: s, annexIThirdParty: true, annexIII: ['infra'] });
  for (const t of v1.TRANSPARENCY) base.push({ transparency: [t.id] });
  base.push({ transparency: v1.TRANSPARENCY.map((t: { id: string }) => t.id) });
  for (const g of ['gpai', 'gpai-os', 'systemic'] as const) base.push({ gpai: g }, { gpai: g, transparency: ['chatbot'] });

  const out: V1Answers[] = [];
  for (const b of base)
    for (const role of ['provider', 'deployer', 'both'] as const)
      for (const publicBody of [false, true])
        for (const providerInEU of [true, false])
          for (const sme of [false, true])
            for (const exclusion of ['none', 'military', 'research', 'personal', 'opensource'] as const)
              out.push({ ...b, role, publicBody, providerInEU, sme, exclusion });
  return out;
}
