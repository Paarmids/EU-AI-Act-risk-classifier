// The block structure every rendered document is made of, and its Markdown and HTML forms.
// DOCX is in docx.ts so that the docx library is only loaded when someone downloads one.

export type Inline =
  | { t: 'text'; s: string; b?: boolean }
  /** A value the user gave. Kept apart from template text so it is escaped, never parsed. */
  | { t: 'value'; s: string }
  /** Text an AI model drafted. Escaped like a value, but its citations are checked like template text. */
  | { t: 'draft'; s: string }
  /** A required value the user has not given yet. */
  | { t: 'missing'; label: string }
  /** A citation, resolved against rules.yaml. */
  | { t: 'cite'; ref: string };

export type Block =
  | { t: 'h'; level: 1 | 2 | 3; inl: Inline[] }
  | { t: 'p'; inl: Inline[] }
  | { t: 'ul'; items: Inline[][] }
  | { t: 'table'; head: Inline[][]; rows: Inline[][][] }
  /** A boxed note: a draft to review, an unreviewed template, or the disclaimer. */
  | { t: 'note'; kind: 'draft' | 'ai' | 'unreviewed' | 'info'; inl: Inline[] };

export interface SourceRef { ref: string; title: string; url: string; source: string }

export interface RenderedDocument {
  id: string;
  title: string;
  blocks: Block[];
  meta: {
    template_version: string;
    reviewed_on: string | null;
    rules_version: string;
    law_reviewed: string;
    generated_on: string;
    /** Sections whose text an AI model drafted, with the model named. */
    ai_drafted: { section: string; model: string; drafted_on: string }[];
    /** Inputs shown as missing, in order of first appearance. */
    missing: string[];
    /** Every single reference the document cites, in order of first appearance. */
    refs: string[];
    /** The registry entries behind those references, for the sources list. */
    sources: SourceRef[];
  };
}

export const text = (s: string, b = false): Inline => (b ? { t: 'text', s, b } : { t: 'text', s });
export const missingText = (label: string) => `[Missing: ${label}]`;

/**
 * Plain text of a run of inlines, as a reader sees it. Without values: only what Cited
 * wrote (template, rules and AI drafts), so drafted citations are checked too.
 */
export function plain(inl: Inline[], values = true): string {
  return inl.map(i => (i.t === 'missing' ? missingText(i.label) : i.t === 'cite' ? i.ref : i.t === 'value' && !values ? ' ' : i.s)).join('');
}

/**
 * All plain text in a document. With values false, the user's own answers are left
 * out: the citation checks cover what Cited writes, not what users type.
 */
export function documentText(doc: RenderedDocument, values = true): string {
  const out: string[] = [doc.title];
  for (const b of doc.blocks) {
    if (b.t === 'ul') b.items.forEach(i => out.push(plain(i, values)));
    else if (b.t === 'table') [b.head, ...b.rows].forEach(r => r.forEach(c => out.push(plain(c, values))));
    else out.push(plain(b.inl, values));
  }
  return out.join('\n');
}

// ---- Markdown ------------------------------------------------------------------
const mdEscape = (s: string) => s.replace(/([\\`*_[\]<>|#])/g, '\\$1');

function mdInline(inl: Inline[], inCell = false): string {
  return inl.map(i => {
    let s: string;
    if (i.t === 'text') s = i.b ? `**${i.s}**` : i.s;
    else if (i.t === 'value' || i.t === 'draft') s = mdEscape(i.s);
    else if (i.t === 'missing') s = `**${mdEscape(missingText(i.label))}**`;
    else s = i.ref;
    return inCell ? s.replace(/\n/g, '<br>') : s.replace(/\n/g, '  \n');
  }).join('');
}

const NOTE_LABEL = { draft: 'Draft for review', ai: 'Drafted by AI', unreviewed: 'Not yet reviewed by a lawyer', info: 'Note' } as const;

export function toMarkdown(doc: RenderedDocument): string {
  const out: string[] = [];
  for (const b of doc.blocks) {
    if (b.t === 'h') out.push('#'.repeat(b.level) + ' ' + mdInline(b.inl));
    else if (b.t === 'p') out.push(mdInline(b.inl));
    else if (b.t === 'ul') out.push(b.items.map(i => '- ' + mdInline(i).replace(/  \n/g, '  \n  ')).join('\n'));
    else if (b.t === 'note') out.push('> **' + NOTE_LABEL[b.kind] + '.** ' + mdInline(b.inl).replace(/  \n/g, '  \n> '));
    else {
      const row = (r: Inline[][]) => '| ' + r.map(c => mdInline(c, true) || ' ').join(' | ') + ' |';
      out.push([row(b.head), '| ' + b.head.map(() => '---').join(' | ') + ' |', ...b.rows.map(row)].join('\n'));
    }
  }
  return out.join('\n\n') + '\n';
}

// ---- HTML (for the preview) -------------------------------------------------------
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function htmlInline(inl: Inline[]): string {
  return inl.map(i => {
    if (i.t === 'text') return i.b ? `<strong>${esc(i.s)}</strong>` : esc(i.s);
    if (i.t === 'value') return `<span class="val">${esc(i.s).replace(/\n/g, '<br>')}</span>`;
    if (i.t === 'draft') return `<span class="ai">${esc(i.s).replace(/\n/g, '<br>')}</span>`;
    if (i.t === 'missing') return `<mark class="missing">${esc(missingText(i.label))}</mark>`;
    return `<span class="cite">${esc(i.ref)}</span>`;
  }).join('');
}

export function toHtml(doc: RenderedDocument): string {
  return doc.blocks.map(b => {
    if (b.t === 'h') return `<h${b.level}>${htmlInline(b.inl)}</h${b.level}>`;
    if (b.t === 'p') return `<p>${htmlInline(b.inl)}</p>`;
    if (b.t === 'ul') return `<ul>${b.items.map(i => `<li>${htmlInline(i)}</li>`).join('')}</ul>`;
    if (b.t === 'note') return `<p class="note ${b.kind}"><strong>${NOTE_LABEL[b.kind]}.</strong> ${htmlInline(b.inl)}</p>`;
    return `<table><thead><tr>${b.head.map(c => `<th>${htmlInline(c)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(r => `<tr>${r.map(c => `<td>${htmlInline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }).join('\n');
}

export { NOTE_LABEL };
