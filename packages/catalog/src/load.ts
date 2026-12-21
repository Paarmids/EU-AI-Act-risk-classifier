// Loads, validates and resolves the two catalogs. Everything that can go wrong in
// the YAML is reported as a list of errors, so the build and the tests share one check.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Ajv } from 'ajv';
import { parse as parseYaml } from 'yaml';
import { parse as parseExpr, check, ExprError, type Expr, type InputShape } from './expr.ts';

const here = dirname(fileURLToPath(import.meta.url));
export const PACKAGE_DIR = join(here, '..');
export const REPO_DIR = join(PACKAGE_DIR, '..', '..');
export const DEFAULT_PATHS = {
  inputs: join(REPO_DIR, 'docs/catalog/inputs.yaml'),
  documents: join(REPO_DIR, 'docs/catalog/documents.yaml'),
  rules: join(REPO_DIR, 'packages/rules/rules.yaml'),
};

export type Scope = 'org' | 'system';

export interface Group { id: string; label: string; scope: Scope }

export interface Input {
  id: string;
  group: string;
  type: string;
  label: string;
  options?: string[];
  options_ref?: string;
  fields?: string[];
  enums?: Record<string, string[]>;
  unit?: string;
  sources: string[];
  scope?: Scope;
  classifier?: boolean;
  ask_when?: string;
}

export interface Document {
  id: string;
  title: string;
  legal_basis: string[];
  author: string;
  wave: 'A' | 'B' | 'C' | 'later';
  seen_at: string[];
  triggered_by?: string[];
  applies_when?: string;
  inputs?: { required: string[]; optional?: string[] };
  structure?: string[];
  /** Names the official structure the sections follow, so a new version can be detected. Set with structure. */
  structure_version?: string;
  note?: string;
}

export interface RawCatalog {
  inputs: { catalog_version: string; groups: Group[]; inputs: Input[] };
  documents: { catalog_version: string; waves: Record<string, string>; documents: Document[] };
  rules: Record<string, unknown>;
}

/** An input with its scope and options filled in. */
export interface ResolvedInput extends Omit<Input, 'scope' | 'options_ref'> {
  scope: Scope;
  classifier: boolean;
  options?: string[];
  options_from?: string;
}

/** A document with its input globs expanded. */
export interface ResolvedDocument extends Omit<Document, 'inputs'> {
  inputs: { required: string[]; optional: string[] };
}

export interface Catalog {
  catalog_version: string;
  groups: Group[];
  inputs: ResolvedInput[];
  waves: Record<string, string>;
  documents: ResolvedDocument[];
}

export interface LoadResult { catalog: Catalog | null; errors: string[] }

export function readRaw(paths = DEFAULT_PATHS): RawCatalog {
  return {
    inputs: parseYaml(readFileSync(paths.inputs, 'utf8')),
    documents: parseYaml(readFileSync(paths.documents, 'utf8')),
    rules: parseYaml(readFileSync(paths.rules, 'utf8')),
  };
}

const readJson = (name: string) => JSON.parse(readFileSync(join(PACKAGE_DIR, 'schema', name), 'utf8'));

export function loadCatalog(paths = DEFAULT_PATHS): LoadResult {
  return validate(readRaw(paths));
}

/** Validates raw catalog data. Pure apart from reading the schemas. */
export function validate(raw: RawCatalog): LoadResult {
  const errors: string[] = [];
  const ajv = new Ajv({ allErrors: true });
  for (const [name, data] of [['inputs', raw.inputs], ['documents', raw.documents]] as const) {
    const ok = ajv.validate(readJson(`${name}.schema.json`), data);
    if (!ok) for (const e of ajv.errors ?? []) errors.push(`${name}.yaml${e.instancePath || ''}: ${e.message}${e.params && 'allowedValues' in e.params ? ' ' + JSON.stringify(e.params.allowedValues) : ''}`);
  }
  if (errors.length) return { catalog: null, errors };

  const { groups, inputs, catalog_version } = raw.inputs;
  const { documents, waves } = raw.documents;
  if (raw.documents.catalog_version !== catalog_version) errors.push(`catalog_version differs: inputs ${catalog_version}, documents ${raw.documents.catalog_version}`);

  dupes(groups.map(g => g.id)).forEach(id => errors.push(`Duplicate group id "${id}"`));
  dupes(inputs.map(i => i.id)).forEach(id => errors.push(`Duplicate input id "${id}"`));
  dupes(documents.map(d => d.id)).forEach(id => errors.push(`Duplicate document id "${id}"`));

  const groupById = new Map(groups.map(g => [g.id, g]));
  const resolvedInputs: ResolvedInput[] = inputs.map(i => {
    const g = groupById.get(i.group);
    if (!g) errors.push(`${i.id}: unknown group "${i.group}"`);
    let options = i.options;
    if (i.options_ref) {
      const list = raw.rules[i.options_ref.slice('rules.'.length)];
      if (!Array.isArray(list)) errors.push(`${i.id}: options_ref "${i.options_ref}" not found in rules`);
      else options = list.map((x: { id: string }) => x.id);
    }
    const { options_ref, ...rest } = i;
    return {
      ...rest,
      scope: i.scope ?? g?.scope ?? 'system',
      classifier: i.classifier ?? false,
      ...(options ? { options } : {}),
      ...(options_ref ? { options_from: options_ref } : {}),
    };
  });

  const ids = resolvedInputs.map(i => i.id);
  const shapes = new Map<string, InputShape>(resolvedInputs.map(i => [i.id, { type: i.type, options: i.options }]));
  const roles = resolvedInputs.find(i => i.id === 'org.roles')?.options ?? [];
  if (!roles.length) errors.push('org.roles must exist and list the roles that role.<role> may name');

  const checkExpr = (where: string, src: string) => {
    let e: Expr;
    try { e = parseExpr(src); } catch (err) {
      if (err instanceof ExprError) { errors.push(`${where}: ${err.message}`); return; }
      throw err;
    }
    check(e, { inputs: shapes, roles }).forEach(m => errors.push(`${where}: ${m}`));
  };

  for (const i of resolvedInputs) {
    if (i.ask_when) {
      checkExpr(`${i.id} ask_when`, i.ask_when);
      for (const m of i.ask_when.matchAll(/\banswers\.([a-z]+\.[a-z0-9_]+)/g)) {
        if (m[1] === i.id) errors.push(`${i.id} ask_when refers to itself`);
      }
    }
  }

  const expand = (where: string, ref: string): string[] => {
    const out = ref.endsWith('.*') ? ids.filter(id => id.startsWith(ref.slice(0, -1))) : ids.filter(id => id === ref);
    if (!out.length) errors.push(`${where}: "${ref}" matches no input`);
    return out;
  };

  const resolvedDocs: ResolvedDocument[] = documents.map(d => {
    const where = `document ${d.id}`;
    if (d.applies_when) checkExpr(`${where} applies_when`, d.applies_when);
    const required = unique((d.inputs?.required ?? []).flatMap(r => expand(where, r)));
    const optional = unique((d.inputs?.optional ?? []).flatMap(r => expand(where, r)));
    required.filter(id => optional.includes(id)).forEach(id => errors.push(`${where}: "${id}" is both required and optional`));
    if (d.wave !== 'later' && !required.length) errors.push(`${where}: no required inputs`);
    return { ...d, inputs: { required, optional } };
  });

  if (errors.length) return { catalog: null, errors };
  return { catalog: { catalog_version, groups, inputs: resolvedInputs, waves, documents: resolvedDocs }, errors };
}

const dupes = (xs: string[]) => unique(xs.filter((x, i) => xs.indexOf(x) !== i));
const unique = <T>(xs: T[]) => [...new Set(xs)];
