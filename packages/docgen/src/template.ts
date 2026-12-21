// Template syntax: parsing and checking. Pure: no file system, so the web app can use it.
//
// A template is Markdown (headings, paragraphs, "- " lists, "|" tables, "> " notes,
// **bold**) split into sections by <!-- section <id> <fixed|field|drafted> --> lines,
// with these tags:
//
//   {{field <input>}}          a value the user gave, or a [Missing: ...] marker
//   {{cite <article id>}}      a reference from the rules.yaml article registry
//   {{table <list input>}}     a list input as a table (alone on its line)
//   {{bullets <multi input>}}  a multi-choice input as a list (alone on its line)
//   {{reasons}} {{obligations}} {{notes}}   the engine result (alone on its line)
//   {{tier_name}} {{tier_short}} {{route}} {{law_reviewed}} {{rules_version}}
//   {{today}} {{date <rules date key>}}
//   {{#if <expression>}} ... {{else}} ... {{/if}}   catalog expression language
//   {{#each <list input>}} ... {{item.<field>}} {{index}} ... {{else}} ... {{/each}}
//
// Fixed text never writes an article reference itself: it cites through {{cite}}, so
// every reference in a document comes from rules.yaml.
import { parse as parseExpr, check as checkExpr, type Expr, type Ref } from '../../catalog/src/expr.ts';
import { atomicRefs } from '../../rules/src/refs.ts';

export type SectionKind = 'fixed' | 'field' | 'drafted';
export interface Section { id: string; kind: SectionKind; body: string }
export interface CompiledTemplate {
  id: string;
  title: string;
  template_version: string;
  /** The official structure the sections follow (from the catalog), or null. */
  structure_version: string | null;
  reviewed_on: string | null;
  /** The template reads the engine result, so classifier inputs need no field tags. */
  uses_result: boolean;
  sections: Section[];
}

export type Node =
  | { k: 'text'; s: string }
  | { k: 'tag'; name: string; args: string[]; line: boolean }
  | { k: 'if'; src: string; expr: Expr; then: Node[]; else: Node[] }
  | { k: 'each'; list: string; body: Node[]; else: Node[] };

export const INLINE_TAGS = new Set(['field', 'cite', 'tier_name', 'tier_short', 'route', 'law_reviewed', 'rules_version', 'today', 'date', 'index']);
export const BLOCK_TAGS = new Set(['table', 'bullets', 'reasons', 'obligations', 'notes']);
const ARITY: Record<string, number> = { field: 1, cite: 1, date: 1, table: 1, bullets: 1 };

export class TemplateError extends Error {}

const SECTION = /^<!--\s*section\s+([a-z][a-z0-9_]*)\s+(fixed|field|drafted)\s*-->\s*$/;

/** Splits a template body into its sections. Text before the first marker is an error. */
export function splitSections(body: string): Section[] {
  const out: Section[] = [];
  for (const line of body.split('\n')) {
    const m = SECTION.exec(line.trim());
    if (m) { out.push({ id: m[1], kind: m[2] as SectionKind, body: '' }); continue; }
    if (!out.length) {
      if (line.trim()) throw new TemplateError(`text before the first section marker: "${line.trim()}"`);
      continue;
    }
    out[out.length - 1].body += line + '\n';
  }
  for (const s of out) s.body = s.body.replace(/^\n+|\n+$/g, '') + '\n';
  return out;
}

// A control tag alone on its line takes the whole line with it, so templates can be laid out readably.
const STANDALONE = /^[ \t]*(\{\{(?:#if|#each|else|\/if|\/each)\b[^}]*\}\})[ \t]*\n/gm;

/** Parses one section body into a tree of text, tags and blocks. */
export function parseBody(src: string): Node[] {
  const s = src.replace(STANDALONE, '$1');
  const root: Node[] = [];
  const stack: { node: Node & { k: 'if' | 'each' }; inElse: boolean }[] = [];
  const target = () => {
    const top = stack[stack.length - 1];
    return top ? (top.inElse ? top.node.else : top.node.k === 'if' ? top.node.then : top.node.body) : root;
  };
  let pos = 0;
  for (const m of s.matchAll(/\{\{\s*(.*?)\s*\}\}/gs)) {
    if (m.index! > pos) target().push({ k: 'text', s: s.slice(pos, m.index) });
    pos = m.index! + m[0].length;
    const inner = m[1];
    if (inner.startsWith('#if ')) {
      const src = inner.slice(4).trim();
      const node: Node & { k: 'if' } = { k: 'if', src, expr: parseExpr(src), then: [], else: [] };
      target().push(node);
      stack.push({ node, inElse: false });
    } else if (inner.startsWith('#each ')) {
      const node: Node & { k: 'each' } = { k: 'each', list: inner.slice(6).trim(), body: [], else: [] };
      target().push(node);
      stack.push({ node, inElse: false });
    } else if (inner === 'else') {
      const top = stack[stack.length - 1];
      if (!top || top.inElse) throw new TemplateError('{{else}} outside a block');
      top.inElse = true;
    } else if (inner === '/if' || inner === '/each') {
      const top = stack.pop();
      if (!top || '/' + top.node.k !== inner) throw new TemplateError(`unexpected {{${inner}}}`);
    } else {
      const [name, ...args] = inner.split(/\s+/);
      const before = s.slice(s.lastIndexOf('\n', m.index! - 1) + 1, m.index);
      const afterEnd = s.indexOf('\n', pos);
      const after = s.slice(pos, afterEnd === -1 ? undefined : afterEnd);
      target().push({ k: 'tag', name, args, line: !before.trim() && !after.trim() });
    }
  }
  if (stack.length) throw new TemplateError(`{{#${stack[stack.length - 1].node.k}}} is never closed`);
  if (pos < s.length) target().push({ k: 'text', s: s.slice(pos) });
  return root;
}

export interface CheckInput { id: string; type: string; classifier: boolean; options?: string[]; fields?: string[]; label: string }
export interface CheckEnv {
  inputs: Map<string, CheckInput>;
  roles: string[];
  /** Article registry ids. */
  articles: Set<string>;
  dates: Set<string>;
  document: { id: string; title: string; inputs: { required: string[]; optional: string[] }; structure?: string[] };
}

function refsOf(e: Expr, out: Set<string>) {
  if (e.kind === 'always') return;
  if (e.kind === 'not') return refsOf(e.expr, out);
  if (e.kind === 'and' || e.kind === 'or') { refsOf(e.left, out); refsOf(e.right, out); return; }
  const r: Ref = (e as Extract<Expr, { ref: Ref }>).ref;
  if (r.ns === 'answers') out.add(r.id);
}

/** Every problem with a template, checked against the catalog and the rules. Empty means fine. */
export function checkTemplate(t: CompiledTemplate, env: CheckEnv): string[] {
  const errors: string[] = [];
  const err = (where: string, msg: string) => errors.push(`${t.id}${where ? '.' + where : ''}: ${msg}`);
  const docInputs = new Set([...env.document.inputs.required, ...env.document.inputs.optional]);
  const used = new Set<string>();
  if (!/^\d+\.\d+\.\d+$/.test(t.template_version)) err('', 'template_version must look like 1.0.0');
  if (t.reviewed_on !== null && !/^\d{4}-\d{2}-\d{2}$/.test(String(t.reviewed_on))) err('', 'reviewed_on must be null or a date');
  if (!t.sections.length) err('', 'has no sections');
  const ids = t.sections.map(s => s.id);
  ids.filter((id, i) => ids.indexOf(id) !== i).forEach(id => err('', `duplicate section "${id}"`));
  if (env.document.structure) {
    const inOrder = ids.filter(id => env.document.structure!.includes(id));
    if (inOrder.join() !== env.document.structure.join()) err('', `sections must include the catalog structure in order: ${env.document.structure.join(', ')} (found ${inOrder.join(', ') || 'none'})`);
  }
  const fieldOk = (where: string, id: string, need?: (i: CheckInput) => string | null, shown = true) => {
    const i = env.inputs.get(id);
    if (!i) return err(where, `unknown input "${id}"`);
    // Conditions may always test a classifier input: its value is known whenever the system is classified.
    if (!docInputs.has(id) && !(i.classifier && (t.uses_result || !shown))) err(where, `"${id}" is not one of this document's catalog inputs`);
    const problem = need?.(i);
    if (problem) err(where, problem);
    if (shown) used.add(id);
  };
  const walk = (nodes: Node[], where: string, each: CheckInput | null) => {
    for (const n of nodes) {
      if (n.k === 'text') {
        const literal = atomicRefs(n.s);
        if (literal.length) err(where, `write {{cite ...}} instead of "${literal[0]}"`);
        if (/\{\{|\}\}/.test(n.s)) err(where, 'unbalanced braces');
      } else if (n.k === 'if') {
        const problems = checkExpr(n.expr, { inputs: env.inputs, roles: env.roles });
        problems.forEach(p => err(where, `{{#if ${n.src}}}: ${p}`));
        const refs = new Set<string>();
        refsOf(n.expr, refs);
        refs.forEach(id => fieldOk(where, id, undefined, false));
        walk(n.then, where, each);
        walk(n.else, where, each);
      } else if (n.k === 'each') {
        if (each) err(where, '{{#each}} cannot be nested');
        fieldOk(where, n.list, i => (i.type === 'list' && i.fields ? null : `{{#each}} needs a list input with fields, "${n.list}" is ${i.type}`));
        walk(n.body, where, env.inputs.get(n.list) ?? null);
        walk(n.else, where, null);
      } else {
        const { name, args } = n;
        if (name.startsWith('item.')) {
          if (!each) err(where, `{{${name}}} outside {{#each}}`);
          else if (!each.fields?.includes(name.slice(5))) err(where, `"${each.id}" has no field "${name.slice(5)}"`);
          continue;
        }
        if (!INLINE_TAGS.has(name) && !BLOCK_TAGS.has(name)) { err(where, `unknown tag {{${name}}}`); continue; }
        if ((ARITY[name] ?? 0) !== args.length) { err(where, `{{${name}}} takes ${ARITY[name] ?? 0} argument(s)`); continue; }
        if (BLOCK_TAGS.has(name) && !n.line) err(where, `{{${name}}} must stand alone on its line`);
        if (name === 'index' && !each) err(where, '{{index}} outside {{#each}}');
        if (['reasons', 'obligations', 'notes', 'tier_name', 'tier_short', 'route'].includes(name) && !t.uses_result) err(where, `{{${name}}} needs uses_result: true`);
        if (name === 'cite' && !env.articles.has(args[0])) err(where, `unknown article "${args[0]}" (add it to the articles registry in rules.yaml)`);
        if (name === 'date' && !env.dates.has(args[0])) err(where, `unknown date "${args[0]}"`);
        if (name === 'field') fieldOk(where, args[0]);
        if (name === 'table') fieldOk(where, args[0], i => (i.type === 'list' && i.fields ? null : `{{table}} needs a list input with fields`));
        if (name === 'bullets') fieldOk(where, args[0], i => (['multi_enum', 'multi_country', 'list'].includes(i.type) ? null : `{{bullets}} needs a multi-value input`));
      }
    }
  };
  for (const s of t.sections) {
    try { walk(parseBody(s.body), s.id, null); } catch (e) { err(s.id, (e as Error).message); }
  }
  // A required input counts as used only where its value is shown, not where it is only tested.
  for (const id of env.document.inputs.required) {
    const i = env.inputs.get(id);
    if (used.has(id)) continue;
    if (t.uses_result && i?.classifier) continue;
    err('', `required input "${id}" is never used`);
  }
  return errors;
}
