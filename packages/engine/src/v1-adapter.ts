// Translates between the v1 answer and result shapes (src/engine.js, the free page,
// old JSON exports) and the v2 engine, which uses catalog ids. The only place v1 ids live.
import type { Answers, AnswerTypes } from '../../catalog/src/generated/types.ts';
import type { Result, Tier, HighRiskRoute, GpaiStatus } from './engine.ts';

export interface V1Answers {
  name?: string; description?: string;
  isAI?: boolean;
  exclusion?: 'none' | 'military' | 'research' | 'personal' | 'opensource';
  euNexus?: boolean;
  role?: 'provider' | 'deployer' | 'both';
  providerInEU?: boolean;
  sme?: boolean;
  publicBody?: boolean;
  prohibited?: string[];
  annexI?: 'none' | 'A' | 'B';
  annexIThirdParty?: boolean;
  annexIII?: string[];
  art63?: string[];
  profiling?: boolean;
  transparency?: string[];
  gpai?: 'none' | 'gpai' | 'gpai-os' | 'systemic';
}

export interface V1Result {
  tier: 'out-of-scope' | 'prohibited' | 'high-risk' | 'limited' | 'minimal';
  tierName: string;
  tierShort: string;
  highRiskRoute: 'annexI-A' | 'annexI-B' | 'annexIII' | null;
  art63Exempt: boolean;
  gpai: 'gpai' | 'gpai-os' | 'systemic' | null;
  reasons: Result['reasons'];
  obligations: Result['obligations'];
  notes: Result['notes'];
  lawReviewed: string;
}

/** v1 answer key -> catalog input id. */
export const V1_KEYS = {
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
} as const satisfies Record<keyof V1Answers, keyof AnswerTypes>;

/** v1 option id -> catalog option id, per input. Ids not listed are the same in both. */
export const V1_IDS = {
  prohibited: { socialScoring: 'social_scoring', crimePrediction: 'crime_prediction', faceScraping: 'face_scraping', emotionWork: 'emotion_work_education', bioCategorisation: 'biometric_categorisation', realtimeRBI: 'realtime_rbi', nciiGeneration: 'ncii_generation', csamGeneration: 'csam_generation' },
  art63: { narrow: 'narrow_procedural', improve: 'improves_human_result', patterns: 'detects_patterns' },
  transparency: { synthetic: 'synthetic_content', emotionBio: 'emotion_or_biometric', publicText: 'public_interest_text' },
  exclusion: { opensource: 'open_source' },
  annexI: { A: 'section_a', B: 'section_b' },
  gpai: { 'gpai-os': 'gpai_open_source' },
} as const;

type IdMap = Record<string, string>;
const to = (m: IdMap, id: string) => m[id] ?? id;
const from = (m: IdMap, id: string) => Object.entries(m).find(([, v]) => v === id)?.[0] ?? id;
/** Annex III ids differ only in separator: emp-recruit <-> emp_recruit. */
const annexToV2 = (id: string) => id.replace(/-/g, '_');
export const annexToV1 = (id: string) => id.replace(/_/g, '-');

export const toV2Id = {
  prohibited: (id: string) => to(V1_IDS.prohibited, id),
  art63: (id: string) => to(V1_IDS.art63, id),
  transparency: (id: string) => to(V1_IDS.transparency, id),
  annexIII: annexToV2,
};
export const toV1Id = {
  prohibited: (id: string) => from(V1_IDS.prohibited, id),
  art63: (id: string) => from(V1_IDS.art63, id),
  transparency: (id: string) => from(V1_IDS.transparency, id),
  annexIII: annexToV1,
};

/** Converts v1 answers. Keys that are absent stay absent, so the engine's defaults apply. */
export function fromV1(v: V1Answers): Answers {
  const a: Record<string, unknown> = {};
  const set = <K extends keyof V1Answers>(k: K, f: (x: NonNullable<V1Answers[K]>) => unknown) => {
    const x = v[k];
    if (x !== undefined && x !== null) a[V1_KEYS[k]] = f(x as NonNullable<V1Answers[K]>);
  };
  set('name', x => x);
  set('description', x => x);
  set('isAI', x => x);
  set('exclusion', x => to(V1_IDS.exclusion, x));
  set('euNexus', x => x);
  set('role', x => (x === 'both' ? ['provider', 'deployer'] : [x]));
  set('providerInEU', x => x);
  set('sme', x => (x ? 'sme' : 'other'));
  set('publicBody', x => x);
  set('prohibited', x => x.map(toV2Id.prohibited));
  set('annexI', x => to(V1_IDS.annexI, x));
  set('annexIThirdParty', x => x);
  set('annexIII', x => x.map(annexToV2));
  set('art63', x => x.map(toV2Id.art63));
  set('profiling', x => x);
  set('transparency', x => x.map(toV2Id.transparency));
  set('gpai', x => to(V1_IDS.gpai, x));
  return a as Answers;
}

const TIER_V1: Record<Tier, V1Result['tier']> = { out_of_scope: 'out-of-scope', prohibited: 'prohibited', high_risk: 'high-risk', limited: 'limited', minimal: 'minimal' };
const ROUTE_V1: Record<HighRiskRoute, V1Result['highRiskRoute']> = { none: null, annex_i_a: 'annexI-A', annex_i_b: 'annexI-B', annex_iii: 'annexIII' };
const GPAI_V1: Record<GpaiStatus, V1Result['gpai']> = { none: null, gpai: 'gpai', gpai_open_source: 'gpai-os', systemic: 'systemic' };

export function toV1Result(r: Result): V1Result {
  return {
    tier: TIER_V1[r.tier],
    tierName: r.tier_name,
    tierShort: r.tier_short,
    highRiskRoute: ROUTE_V1[r.high_risk_route],
    art63Exempt: r.art63_exempt,
    gpai: GPAI_V1[r.gpai],
    reasons: r.reasons,
    obligations: r.obligations,
    notes: r.notes,
    lawReviewed: r.law_reviewed,
  };
}
