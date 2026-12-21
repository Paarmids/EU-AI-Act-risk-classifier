// The small, fixed expression language used by `ask_when` (inputs.yaml) and
// `applies_when` (documents.yaml). Hand-written parser, no eval. Grammar and
// semantics are documented in packages/catalog/README.md.

export type Ref =
  | { ns: 'answers'; id: string }
  | { ns: 'result'; field: string }
  | { ns: 'role'; role: string };

export type CompareOp = '=' | '!=' | 'includes';
export type ListOp = 'in' | 'includes_any';

export type Expr =
  | { kind: 'always' }
  | { kind: 'not'; expr: Expr }
  | { kind: 'and' | 'or'; left: Expr; right: Expr }
  | { kind: 'truthy'; ref: Ref }
  | { kind: 'is_empty'; ref: Ref }
  | { kind: 'compare'; op: CompareOp; ref: Ref; value: string }
  | { kind: 'list'; op: ListOp; ref: Ref; values: string[] };

export class ExprError extends Error {}

const TOKEN = /\s*(\(|\)|\[|\]|,|!=|=|[A-Za-z0-9_.\-]+)/y;

function tokenize(src: string): string[] {
  const out: string[] = [];
  TOKEN.lastIndex = 0;
  let pos = 0;
  while (pos < src.length) {
    if (/^\s*$/.test(src.slice(pos))) break;
    TOKEN.lastIndex = pos;
    const m = TOKEN.exec(src);
    if (!m) throw new ExprError(`Unexpected character at ${pos} in "${src}"`);
    out.push(m[1]);
    pos = TOKEN.lastIndex;
  }
  return out;
}

const KEYWORDS = new Set(['and', 'or', 'not', 'always', 'in', 'includes', 'includes_any', 'is_empty']);

export function parse(src: string): Expr {
  const t = tokenize(src);
  let i = 0;
  const peek = () => t[i];
  const next = () => {
    if (i >= t.length) throw new ExprError(`Unexpected end of "${src}"`);
    return t[i++];
  };
  const expect = (tok: string) => {
    const got = next();
    if (got !== tok) throw new ExprError(`Expected "${tok}" but found "${got}" in "${src}"`);
  };
  const word = (what: string) => {
    const w = next();
    if (KEYWORDS.has(w) || /^[()[\],=]|^!=$/.test(w)) throw new ExprError(`Expected ${what} but found "${w}" in "${src}"`);
    return w;
  };

  function orExpr(): Expr {
    let left = andExpr();
    while (peek() === 'or') { i++; left = { kind: 'or', left, right: andExpr() }; }
    return left;
  }
  function andExpr(): Expr {
    let left = unary();
    while (peek() === 'and') { i++; left = { kind: 'and', left, right: unary() }; }
    return left;
  }
  function unary(): Expr {
    if (peek() === 'not') { i++; return { kind: 'not', expr: unary() }; }
    return primary();
  }
  function list(): string[] {
    expect('[');
    const values = [word('a value')];
    while (peek() === ',') { i++; values.push(word('a value')); }
    expect(']');
    return values;
  }
  function primary(): Expr {
    const tok = peek();
    if (tok === '(') { i++; const e = orExpr(); expect(')'); return e; }
    if (tok === 'always') { i++; return { kind: 'always' }; }
    const ref = parseRef(word('a reference'), src);
    const op = peek();
    if (op === '=' || op === '!=' || op === 'includes') { i++; return { kind: 'compare', op, ref, value: word('a value') }; }
    if (op === 'in' || op === 'includes_any') { i++; return { kind: 'list', op, ref, values: list() }; }
    if (op === 'is_empty') { i++; return { kind: 'is_empty', ref }; }
    return { kind: 'truthy', ref };
  }

  const e = orExpr();
  if (i < t.length) throw new ExprError(`Unexpected "${t[i]}" in "${src}"`);
  return e;
}

function parseRef(w: string, src: string): Ref {
  const dot = w.indexOf('.');
  const ns = dot < 0 ? w : w.slice(0, dot);
  const rest = dot < 0 ? '' : w.slice(dot + 1);
  if (!rest) throw new ExprError(`Expected a reference like answers.<id>, result.<field> or role.<role>, found "${w}" in "${src}"`);
  if (ns === 'answers') return { ns, id: rest };
  if (ns === 'result') return { ns, field: rest };
  if (ns === 'role') return { ns, role: rest };
  throw new ExprError(`Unknown namespace "${ns}" in "${src}" (use answers, result or role)`);
}

// ---- Type checking against the catalog --------------------------------------

export interface InputShape {
  type: string;
  options?: string[];
}

/** Result fields that expressions may use, with their allowed values. Booleans have none. */
export const RESULT_FIELDS: Record<string, string[] | 'boolean'> = {
  tier: ['out_of_scope', 'prohibited', 'high_risk', 'limited', 'minimal'],
  high_risk_route: ['none', 'annex_i_a', 'annex_i_b', 'annex_iii'],
  art63_exempt: 'boolean',
  gpai: ['none', 'gpai', 'gpai_open_source', 'systemic'],
};

export interface CheckContext {
  inputs: Map<string, InputShape>;
  roles: string[];
}

/** Returns a list of problems; empty means the expression is well-typed. */
export function check(e: Expr, ctx: CheckContext): string[] {
  const errs: string[] = [];
  const walk = (x: Expr): void => {
    switch (x.kind) {
      case 'always': return;
      case 'not': return walk(x.expr);
      case 'and': case 'or': walk(x.left); walk(x.right); return;
      default: checkLeaf(x, ctx, errs);
    }
  };
  walk(e);
  return errs;
}

type Leaf = Exclude<Expr, { kind: 'always' | 'not' | 'and' | 'or' }>;

function checkLeaf(x: Leaf, ctx: CheckContext, errs: string[]) {
  const { ref } = x;
  const values = x.kind === 'compare' ? [x.value] : x.kind === 'list' ? x.values : [];

  if (ref.ns === 'role') {
    if (!ctx.roles.includes(ref.role)) errs.push(`Unknown role "${ref.role}"`);
    if (x.kind !== 'truthy') errs.push(`role.${ref.role} takes no operator`);
    return;
  }

  if (ref.ns === 'result') {
    const f = RESULT_FIELDS[ref.field];
    if (!f) { errs.push(`Unknown result field "${ref.field}"`); return; }
    if (f === 'boolean') {
      if (x.kind !== 'truthy') errs.push(`result.${ref.field} is boolean and takes no operator`);
      return;
    }
    if (x.kind === 'compare' && x.op === 'includes') errs.push(`result.${ref.field} does not support includes`);
    else if (x.kind === 'list' && x.op === 'includes_any') errs.push(`result.${ref.field} does not support includes_any`);
    else if (x.kind === 'truthy' || x.kind === 'is_empty') errs.push(`result.${ref.field} needs =, != or in`);
    for (const v of values) if (!f.includes(v)) errs.push(`"${v}" is not a value of result.${ref.field}`);
    return;
  }

  const input = ctx.inputs.get(ref.id);
  if (!input) { errs.push(`Unknown input "${ref.id}"`); return; }
  const allowed = OPS_BY_TYPE[input.type] ?? ['is_empty'];
  const opName = x.kind === 'compare' || x.kind === 'list' ? x.op : x.kind;
  if (!allowed.includes(opName)) {
    errs.push(`${opName} is not allowed on ${ref.id} (${input.type}); allowed: ${allowed.join(', ')}`);
    return;
  }
  if (input.type === 'boolean') {
    for (const v of values) if (v !== 'true' && v !== 'false') errs.push(`${ref.id} is boolean; "${v}" is not true or false`);
  } else if (input.options) {
    for (const v of values) if (!input.options.includes(v)) errs.push(`"${v}" is not an option of ${ref.id}`);
  }
}

const OPS_BY_TYPE: Record<string, string[]> = {
  boolean: ['truthy', '=', '!='],
  enum: ['=', '!=', 'in'],
  multi_enum: ['includes', 'includes_any', 'is_empty'],
};

// ---- Evaluation --------------------------------------------------------------

export interface EvalContext {
  answers: Record<string, unknown>;
  roles?: string[];
  result?: Record<string, unknown>;
}

/**
 * Evaluates an expression. An unanswered input (undefined or null) makes every
 * comparison false and `is_empty` true, so a dependent question only appears
 * once the question it depends on has been answered.
 */
export function evaluate(e: Expr, ctx: EvalContext): boolean {
  switch (e.kind) {
    case 'always': return true;
    case 'not': return !evaluate(e.expr, ctx);
    case 'and': return evaluate(e.left, ctx) && evaluate(e.right, ctx);
    case 'or': return evaluate(e.left, ctx) || evaluate(e.right, ctx);
  }
  if (e.ref.ns === 'role') return (ctx.roles ?? []).includes(e.ref.role);
  const v = e.ref.ns === 'answers' ? ctx.answers[e.ref.id] : ctx.result?.[e.ref.field];
  const missing = v === undefined || v === null;
  switch (e.kind) {
    case 'truthy': return v === true;
    case 'is_empty': return missing || v === '' || (Array.isArray(v) && v.length === 0);
    case 'compare': {
      if (missing) return false;
      if (e.op === 'includes') return Array.isArray(v) && v.includes(e.value);
      const eq = String(v) === e.value;
      return e.op === '=' ? eq : !eq;
    }
    case 'list': {
      if (missing) return false;
      if (e.op === 'in') return e.values.includes(String(v));
      return Array.isArray(v) && v.some(x => e.values.includes(String(x)));
    }
  }
}
