// Renders a compiled template for one system into blocks. Deterministic: the same
// answers, result and date give the same document. Nothing here decides whether a
// document applies; that is the engine's job (applicableDocuments).
import { evaluate } from '../../catalog/src/expr.ts';
import type { Answers } from '../../catalog/src/generated/types.ts';
import type { ResolvedInput } from '../../catalog/src/load.ts';
import { atomicRefs, knownRefs } from '../../rules/src/refs.ts';
import { RULES, fmt, type Result } from '../../engine/src/engine.ts';
import { INPUTS, isAnswered } from '../../engine/src/documents.ts';
import { documentText, plain, text, type Block, type Inline, type RenderedDocument, type SourceRef } from './blocks.ts';
import { enumText, humanize, optionText } from './labels.ts';
import { parseBody, TemplateError, type CompiledTemplate, type Node } from './template.ts';

const INPUT = new Map(INPUTS.map(i => [i.id, i]));
const ARTICLE = new Map(RULES.articles.map(a => [a.id, a]));
const BY_REF = new Map(RULES.articles.map(a => [a.ref, a]));

const ROUTE: Record<Result['high_risk_route'], string> = {
  none: 'not high-risk',
  annex_i_a: 'a safety component or product under Annex I, Section A',
  annex_i_b: 'a safety component or product under Annex I, Section B',
  annex_iii: 'an Annex III use case',
};

export interface RenderContext {
  answers: Answers;
  result: Result;
  /** ISO date of generation. */
  today: string;
  /** AI drafts of `drafted` sections, by section id. Each replaces the section's fill-in text. */
  drafts?: Record<string, SectionDraft>;
}

export interface SectionDraft { paragraphs: string[]; model: string; drafted_on: string }

const input = (id: string): ResolvedInput => {
  const i = INPUT.get(id);
  if (!i) throw new TemplateError(`unknown input "${id}"`);
  return i;
};

/** A value as a reader sees it, or null when it has not been given. */
export function formatValue(i: ResolvedInput, v: unknown): string | null {
  if (!isAnswered(v)) return null;
  switch (i.type) {
    case 'boolean': return v ? 'Yes' : 'No';
    case 'enum': return optionText(i.options_from, String(v)).label;
    case 'multi_enum': return (v as string[]).map(o => optionText(i.options_from, o).label).join('; ');
    case 'multi_country': return (v as string[]).join(', ');
    case 'number': return String(v) + (i.unit ? ' ' + i.unit : '');
    case 'list': {
      const rows = v as unknown[];
      if (typeof rows[0] === 'string') return (rows as string[]).join(', ');
      return `${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}`;
    }
    default: return String(v);
  }
}

// Slots keep user values and generated blocks out of the Markdown parser.
const IN = (n: number) => `\uE000${n}\uE001`;
const BL = (n: number) => `\uE002${n}\uE003`;

interface State {
  ctx: RenderContext;
  inl: Inline[][];
  blocks: Block[][];
  missing: string[];
  evalCtx: { answers: Record<string, unknown>; roles: string[]; result: Record<string, unknown> };
}

function miss(st: State, id: string): Inline {
  if (!st.missing.includes(id)) st.missing.push(id);
  return { t: 'missing', label: input(id).label };
}

function inlineSlot(st: State, inl: Inline[]): string {
  st.inl.push(inl);
  return IN(st.inl.length - 1);
}
function blockSlot(st: State, b: Block[]): string {
  st.blocks.push(b);
  return BL(st.blocks.length - 1);
}

const cite = (ref: string): Inline => ({ t: 'cite', ref });
/** "Some text (Art. 5)." from a sentence and its reference. */
const cited = (s: string, ref: string): Inline[] => {
  const end = /[.!?]$/.exec(s)?.[0] ?? '';
  return [text(s.slice(0, s.length - end.length) + ' ('), cite(ref), text(')' + end)];
};

function fieldInline(st: State, id: string): Inline[] {
  const i = input(id);
  const v = formatValue(i, (st.ctx.answers as Record<string, unknown>)[id]);
  return v === null ? [miss(st, id)] : [{ t: 'value', s: v }];
}

function tableBlock(st: State, id: string): Block[] {
  const i = input(id);
  const rows = (st.ctx.answers as Record<string, unknown>)[id] as Record<string, string>[] | undefined;
  if (!isAnswered(rows)) return [{ t: 'p', inl: [miss(st, id)] }];
  const fields = i.fields!;
  return [{
    t: 'table',
    head: fields.map(f => [text(humanize(f))]),
    rows: rows!.map(r => fields.map(f => (r[f] ? [{ t: 'value', s: i.enums?.[f] ? enumText(r[f]) : r[f] }] : [text('—')]) as Inline[])),
  }];
}

function bulletsBlock(st: State, id: string): Block[] {
  const i = input(id);
  const v = (st.ctx.answers as Record<string, unknown>)[id] as string[] | undefined;
  if (!isAnswered(v)) return [{ t: 'p', inl: [miss(st, id)] }];
  return [{
    t: 'ul',
    items: v!.map(o => {
      if (i.type !== 'multi_enum') return [{ t: 'value', s: String(o) }];
      const t = optionText(i.options_from, o);
      return t.ref ? cited(t.label, t.ref) : [text(t.label)];
    }),
  }];
}

function resultBlocks(st: State, name: string): Block[] {
  const r = st.ctx.result;
  if (name === 'reasons') {
    if (!r.reasons.length) return [{ t: 'p', inl: [text('None of the prohibited, high-risk or transparency triggers apply. Voluntary codes of conduct are encouraged ('), cite('Art. 95'), text(').')] }];
    return [{ t: 'ul', items: r.reasons.map(x => cited(x.text, x.ref)) }];
  }
  if (name === 'notes') {
    if (!r.notes.length) return [{ t: 'p', inl: [text('No further notes.')] }];
    return [{ t: 'ul', items: r.notes.map(x => cited(x.text, x.ref)) }];
  }
  if (!r.obligations.length) return [{ t: 'p', inl: [text('No obligations under the AI Act follow from these answers.')] }];
  return [{
    t: 'table',
    head: ['Obligation', 'Legal basis', 'Who', 'When'].map(h => [text(h)]),
    rows: r.obligations.map(o => [[text(o.title)], [cite(o.ref)], [text(o.who)], [text(o.status.label)]]),
  }];
}

function emit(st: State, nodes: Node[], item: { row: Record<string, string>; index: number; list: string } | null): string {
  let out = '';
  for (const n of nodes) {
    if (n.k === 'text') { out += n.s; continue; }
    if (n.k === 'if') { out += emit(st, evaluate(n.expr, st.evalCtx) ? n.then : n.else, item); continue; }
    if (n.k === 'each') {
      const rows = (st.ctx.answers as Record<string, unknown>)[n.list] as Record<string, string>[] | undefined;
      if (!isAnswered(rows)) out += emit(st, n.else, null);
      else rows!.forEach((row, index) => { out += emit(st, n.body, { row, index, list: n.list }); });
      continue;
    }
    const { name, args } = n;
    if (name.startsWith('item.') && item) {
      const f = name.slice(5);
      const i = input(item.list);
      const v = item.row[f];
      out += inlineSlot(st, v ? [{ t: 'value', s: i.enums?.[f] ? enumText(v) : v }] : [{ t: 'missing', label: humanize(f).toLowerCase() }]);
      continue;
    }
    switch (name) {
      case 'field': out += inlineSlot(st, fieldInline(st, args[0])); break;
      case 'cite': {
        const a = ARTICLE.get(args[0]);
        if (!a) throw new TemplateError(`unknown article "${args[0]}"`);
        out += inlineSlot(st, [cite(a.ref)]);
        break;
      }
      case 'index': out += String((item?.index ?? 0) + 1); break;
      case 'tier_name': out += inlineSlot(st, [text(st.ctx.result.tier_name)]); break;
      case 'tier_short': out += inlineSlot(st, [text(st.ctx.result.tier_short)]); break;
      case 'route': out += inlineSlot(st, [text(ROUTE[st.ctx.result.high_risk_route])]); break;
      case 'law_reviewed': out += fmt(st.ctx.result.law_reviewed); break;
      case 'rules_version': out += st.ctx.result.rules_version; break;
      case 'today': out += fmt(st.ctx.today); break;
      case 'date': out += fmt(RULES.dates[args[0]]); break;
      case 'table': out += blockSlot(st, tableBlock(st, args[0])); break;
      case 'bullets': out += blockSlot(st, bulletsBlock(st, args[0])); break;
      case 'reasons': case 'obligations': case 'notes': out += blockSlot(st, resultBlocks(st, name)); break;
      default: throw new TemplateError(`unknown tag {{${name}}}`);
    }
  }
  return out;
}

// ---- the Markdown subset ------------------------------------------------------------
function inlines(st: State, s: string): Inline[] {
  const out: Inline[] = [];
  let bold = false;
  for (const part of s.split(/(\uE000\d+\uE001|\*\*)/)) {
    if (!part) continue;
    if (part === '**') { bold = !bold; continue; }
    const m = /^\uE000(\d+)\uE001$/.exec(part);
    if (m) out.push(...st.inl[Number(m[1])].map(i => (bold && i.t === 'text' ? { ...i, b: true } : i)));
    else out.push(text(part, bold));
  }
  return out;
}

function toBlocks(st: State, src: string): Block[] {
  const out: Block[] = [];
  const lines = src.split('\n');
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ t: 'p', inl: inlines(st, para.join(' ')) });
    para = [];
  };
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n].trimEnd();
    const bm = /^\s*\uE002(\d+)\uE003\s*$/.exec(line);
    if (bm) { flush(); out.push(...st.blocks[Number(bm[1])]); continue; }
    if (!line.trim()) { flush(); continue; }
    const h = /^(#{1,3}) (.*)$/.exec(line);
    if (h) { flush(); out.push({ t: 'h', level: h[1].length as 1 | 2 | 3, inl: inlines(st, h[2]) }); continue; }
    if (line.startsWith('- ')) {
      flush();
      const items: Inline[][] = [];
      for (; n < lines.length && lines[n].startsWith('- '); n++) items.push(inlines(st, lines[n].slice(2).trim()));
      n--;
      out.push({ t: 'ul', items });
      continue;
    }
    if (line.startsWith('|')) {
      flush();
      const rows: string[] = [];
      for (; n < lines.length && lines[n].startsWith('|'); n++) rows.push(lines[n].trim());
      n--;
      const cells = (r: string) => r.replace(/^\||\|$/g, '').split('|').map(c => inlines(st, c.trim()));
      const body = rows.slice(2).map(cells);
      out.push({ t: 'table', head: cells(rows[0]), rows: body });
      continue;
    }
    if (line.startsWith('> ')) {
      flush();
      const note: string[] = [];
      for (; n < lines.length && lines[n].startsWith('> '); n++) note.push(lines[n].slice(2).trim());
      n--;
      out.push({ t: 'note', kind: 'info', inl: inlines(st, note.join(' ')) });
      continue;
    }
    para.push(line.trim());
  }
  flush();
  return out;
}

/** The registry entry behind a single reference: itself, or the article it is part of. */
export function sourceFor(ref: string): SourceRef | null {
  let r: string = ref;
  for (;;) {
    const a = BY_REF.get(r);
    if (a) return { ref: a.ref, title: a.title, source: RULES.sources[a.source].title, url: RULES.sources[a.source].url };
    const shorter = r.replace(/\([^()]*\)$/, '');
    if (shorter === r) return null;
    r = shorter;
  }
}

const KNOWN = knownRefs(RULES);

/** References in a rendered document that rules.yaml does not know. Must be empty. */
export function unknownRefs(doc: RenderedDocument): string[] {
  return atomicRefs(documentText(doc, false)).filter(r => !KNOWN.has(r));
}

export function render(t: CompiledTemplate, ctx: RenderContext): RenderedDocument {
  const r = ctx.result;
  const st: State = {
    ctx, inl: [], blocks: [], missing: [],
    evalCtx: {
      answers: ctx.answers as Record<string, unknown>,
      roles: r.roles,
      result: { tier: r.tier, high_risk_route: r.high_risk_route, art63_exempt: r.art63_exempt, gpai: r.gpai },
    },
  };
  const a = ctx.answers as Record<string, unknown>;
  const head: Inline[] = [];
  if (isAnswered(a['sys.name'])) head.push(text('System: '), { t: 'value', s: String(a['sys.name']) }, text(' · '));
  if (isAnswered(a['org.name'])) head.push(text('Organisation: '), { t: 'value', s: String(a['org.name']) }, text(' · '));
  head.push(text(`Generated ${fmt(ctx.today)}`));

  const blocks: Block[] = [{ t: 'h', level: 1, inl: [text(t.title)] }, { t: 'p', inl: head }];
  if (t.reviewed_on === null) {
    blocks.push({ t: 'note', kind: 'unreviewed', inl: [text(`This template (version ${t.template_version}) has not yet been reviewed by a lawyer. Check its fixed wording before you rely on it.`)] });
  }
  const aiDrafted: RenderedDocument['meta']['ai_drafted'] = [];
  for (const s of t.sections) {
    let body = toBlocks(st, emit(st, parseBody(s.body), null));
    if (!body.length) continue;
    if (s.kind === 'drafted') {
      const at = body[0].t === 'h' ? 1 : 0;
      const ai = ctx.drafts?.[s.id];
      if (ai && ai.paragraphs.length) {
        // Keep the template's heading; the draft replaces the fill-in text after it.
        body = [
          ...body.slice(0, at),
          { t: 'note', kind: 'ai', inl: [text(`This section was drafted by an AI model (${ai.model}) from your answers on ${fmt(ai.drafted_on)}. Check every statement before use.`)] },
          ...ai.paragraphs.map((p): Block => ({ t: 'p', inl: [{ t: 'draft', s: p }] })),
        ];
        aiDrafted.push({ section: s.id, model: ai.model, drafted_on: ai.drafted_on });
      } else {
        body.splice(at, 0, { t: 'note', kind: 'draft', inl: [text('Drafted from your answers. Check and complete this section before use.')] });
      }
    }
    blocks.push(...body);
  }

  const doc: RenderedDocument = {
    id: t.id, title: t.title, blocks,
    meta: { template_version: t.template_version, reviewed_on: t.reviewed_on, ai_drafted: aiDrafted, rules_version: r.rules_version, law_reviewed: r.law_reviewed, generated_on: ctx.today, missing: st.missing, refs: [], sources: [] },
  };
  const refs = [...new Set(atomicRefs(documentText(doc, false)))];
  const sources: SourceRef[] = [];
  for (const ref of refs) {
    const s = sourceFor(ref);
    if (s && !sources.some(x => x.ref === s.ref)) sources.push(s);
  }
  doc.meta.refs = refs;
  doc.meta.sources = sources;
  if (sources.length) {
    blocks.push({ t: 'h', level: 2, inl: [text('Legal sources')] });
    blocks.push({ t: 'table', head: [[text('Reference')], [text('Title')], [text('Source')]], rows: sources.map(s => [[cite(s.ref)], [text(s.title)], [text(s.source)]]) });
  }
  blocks.push({ t: 'note', kind: 'info', inl: [text(`Generated by Cited from rules ${r.rules_version} (law reviewed ${fmt(r.law_reviewed)}). A drafting aid, not legal advice: have it checked before you use it.`)] });
  return doc;
}

export { plain };
