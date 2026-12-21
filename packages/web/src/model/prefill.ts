// The optional pre-fill and drafting service: settings, requests, and a second check of
// everything it returns against the catalog. Nothing here changes answers by itself: the
// UI applies only the proposals a person selects.
import { INPUT_BY_ID } from './questions.ts';
import type { Answers, InputId } from '../../../catalog/src/generated/types.ts';
import type { ResolvedInput } from '../../../catalog/src/load.ts';
import { DOCUMENTS } from '../../../engine/src/documents.ts';

export const SETTINGS_KEY = 'cited.prefillUrl';

export interface Proposal {
  input_id: InputId;
  value: unknown;
  quote: string;
  confidence: 'low' | 'medium' | 'high';
  quote_verified: boolean | null;
}

export interface PrefillResponse { proposals: Proposal[]; rejected: { input_id: string; reason: string }[]; model: string }

/** A service URL is https, or http on this machine for local development. */
export function normaliseServiceUrl(raw: string): string | null {
  const s = raw.trim().replace(/\/+$/, '');
  if (!s) return null;
  try {
    const u = new URL(s);
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return null;
    if (u.username || u.password || u.search || u.hash) return null;
    return u.origin + u.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= 5000;

/** The value in the form the workspace stores, or null if the catalog does not allow it. */
export function checkValue(i: ResolvedInput, v: unknown): unknown {
  switch (i.type) {
    case 'boolean': return typeof v === 'boolean' ? v : null;
    case 'number': return typeof v === 'number' && Number.isFinite(v) ? v : null;
    case 'enum': return typeof v === 'string' && (i.options ?? []).includes(v) ? v : null;
    case 'multi_enum':
      return Array.isArray(v) && v.length && v.every(x => typeof x === 'string' && (i.options ?? []).includes(x)) ? [...new Set(v as string[])] : null;
    case 'multi_country':
      return Array.isArray(v) && v.length && v.every(isStr) ? (v as string[]).map(x => x.trim()) : null;
    case 'list':
      if (!Array.isArray(v) || !v.length) return null;
      if (!i.fields) return v.every(isStr) ? (v as string[]).map(x => x.trim()) : null;
      return v.every(row => row && typeof row === 'object' && !Array.isArray(row) && Object.entries(row).every(([f, x]) =>
        i.fields!.includes(f) && typeof x === 'string' && (!i.enums?.[f] || i.enums[f].includes(x))))
        ? v : null;
    case 'integration': return null;
    default: return isStr(v) ? v.trim() : null;
  }
}

/** Checks a service reply. Anything not in the catalog, or not of the catalog's type, is rejected. */
export function checkReply(data: unknown): PrefillResponse {
  const out: PrefillResponse = { proposals: [], rejected: [], model: '' };
  if (!data || typeof data !== 'object' || !Array.isArray((data as { proposals?: unknown }).proposals)) throw new Error('The pre-fill service sent an unexpected reply.');
  const d = data as { proposals: Record<string, unknown>[]; model?: unknown };
  out.model = typeof d.model === 'string' ? d.model.slice(0, 80) : '';
  const seen = new Set<string>();
  for (const p of d.proposals) {
    const id = String(p?.input_id ?? '');
    const input = INPUT_BY_ID.get(id as InputId);
    if (!input) { out.rejected.push({ input_id: id, reason: 'not a catalog input' }); continue; }
    if (seen.has(id)) { out.rejected.push({ input_id: id, reason: 'proposed twice' }); continue; }
    const value = checkValue(input, p.value);
    if (value === null) { out.rejected.push({ input_id: id, reason: 'value not allowed by the catalog' }); continue; }
    const confidence = p.confidence === 'high' || p.confidence === 'medium' ? p.confidence : 'low';
    seen.add(id);
    out.proposals.push({ input_id: id as InputId, value, quote: String(p.quote ?? '').slice(0, 300), confidence, quote_verified: p.quote_verified === true ? true : p.quote_verified === false ? false : null });
  }
  return out;
}

async function post(url: string, path: string, body: unknown, signal?: AbortSignal): Promise<unknown> {
  let r: Response;
  try {
    r = await fetch(url + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch {
    throw new Error('Could not reach the pre-fill service. Check its address and that it is running.');
  }
  let data: unknown = null;
  try { data = await r.json(); } catch { /* handled below */ }
  if (!r.ok) {
    const detail = data && typeof data === 'object' && typeof (data as { detail?: unknown }).detail === 'string' ? (data as { detail: string }).detail : `error ${r.status}`;
    throw new Error(`The pre-fill service said: ${detail.slice(0, 200)}`);
  }
  return data;
}

export type PrefillSource = { text: string } | { file: { name: string; media_type: 'application/pdf' | 'text/plain' | 'text/markdown'; data_base64: string } };

export async function requestPrefill(url: string, source: PrefillSource, signal?: AbortSignal): Promise<PrefillResponse> {
  return checkReply(await post(url, '/prefill', source, signal));
}

/** The answers one document declares: the only answers sent for drafting its sections. */
export function draftAnswers(documentId: string, answers: Answers): Answers {
  const d = DOCUMENTS.find(x => x.id === documentId);
  if (!d) return {};
  const keep = new Set([...d.inputs.required, ...d.inputs.optional]);
  return Object.fromEntries(Object.entries(answers).filter(([k]) => keep.has(k))) as Answers;
}

export async function requestDraft(url: string, documentId: string, sectionId: string, answers: Answers, signal?: AbortSignal): Promise<{ paragraphs: string[]; model: string }> {
  const data = await post(url, '/draft-section', { document_id: documentId, section_id: sectionId, answers: draftAnswers(documentId, answers) }, signal) as { paragraphs?: unknown; model?: unknown };
  const paragraphs = Array.isArray(data?.paragraphs) ? data.paragraphs.filter((p): p is string => typeof p === 'string' && p.trim() !== '').map(p => p.slice(0, 4000)) : [];
  if (!paragraphs.length) throw new Error('The pre-fill service returned an empty draft.');
  return { paragraphs, model: typeof data.model === 'string' ? data.model.slice(0, 80) : 'AI model' };
}
