// Reference helpers with no Node dependencies, so the browser bundle can use them.
import type { Rules } from './rules.ts';

export const TABLES = ['prohibited', 'annex_iii', 'art63', 'transparency'] as const;

const ART = /(GDPR )?Art\. (\d+[a-z]?(?:\(\d+\))?(?:\([a-z]\))?)((?:, \d+(?![\d(]))*)|Annex [IVXL]+/g;

/**
 * The single references inside a citation string: "Art. 43, 47, 48" gives Art. 43,
 * Art. 47 and Art. 48; "Art. 26(1)-(2)" gives Art. 26(1); "Art. 8-15" gives Art. 8;
 * "Art. 26(9); GDPR Art. 35" gives Art. 26(9) and GDPR Art. 35.
 */
export function atomicRefs(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(ART)) {
    if (!m[2]) { out.push(m[0]); continue; }
    const prefix = (m[1] ?? '') + 'Art. ';
    out.push(prefix + m[2]);
    for (const n of (m[3] ?? '').split(',').map(x => x.trim()).filter(Boolean)) out.push(prefix + n);
  }
  return out;
}

/** References the rules know: the article registry plus every table entry's ref. */
export function knownRefs(r: Rules): Set<string> {
  const known = new Set(r.articles.map(a => a.ref));
  for (const t of TABLES) for (const e of r[t]) atomicRefs(e.ref).forEach(x => known.add(x));
  return known;
}
