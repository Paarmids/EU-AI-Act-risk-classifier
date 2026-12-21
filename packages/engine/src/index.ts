export { classify, fmt, DEFAULTS, ENGINE_INPUTS, LEGAL_FIXES, LAW_REVIEWED, RULES, TIERS } from './engine.ts';
export type { Result, Tier, HighRiskRoute, GpaiStatus, Obligation, Cited, Status } from './engine.ts';
export { applicableDocuments, completeness, isAsked, isAnswered, DOCUMENTS, INPUTS } from './documents.ts';
export type { ApplicableDocument, Completeness } from './documents.ts';
export { fromV1, toV1Result, V1_KEYS, V1_IDS } from './v1-adapter.ts';
export type { V1Answers, V1Result } from './v1-adapter.ts';
