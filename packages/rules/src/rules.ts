// Loads and checks packages/rules/rules.yaml and writes generated/rules.json.
// Run: npm run build -w packages/rules   (CI fails if the generated file is stale)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Ajv } from 'ajv';
import { parse } from 'yaml';

const here = dirname(fileURLToPath(import.meta.url));
export const RULES_DIR = join(here, '..');
export const RULES_YAML = join(RULES_DIR, 'rules.yaml');
export const RULES_JSON = join(RULES_DIR, 'generated/rules.json');

export interface RuleEntry { id: string; ref: string; label: string; source: string; effective_from: string }
export interface Rules {
  rules_version: string;
  law_reviewed: string;
  sources: Record<string, { title: string; url: string }>;
  dates: Record<string, string>;
  prohibited: RuleEntry[];
  annex_iii: (RuleEntry & { area: string })[];
  art63: RuleEntry[];
  transparency: (RuleEntry & { role: 'provider' | 'deployer'; duty: string; detail: string })[];
  /** Every reference a generated document may cite. */
  articles: Article[];
}

export interface Article { id: string; ref: string; title: string; source: string }

export { TABLES, atomicRefs, knownRefs } from './refs.ts';
import { TABLES } from './refs.ts';

export function readRules(path = RULES_YAML): unknown {
  return parse(readFileSync(path, 'utf8'));
}

/** Schema plus the checks a schema cannot express. Returns a list of problems. */
export function checkRules(data: unknown): string[] {
  const errors: string[] = [];
  const ajv = new Ajv({ allErrors: true });
  const schema = JSON.parse(readFileSync(join(RULES_DIR, 'schema/rules.schema.json'), 'utf8'));
  if (!ajv.validate(schema, data)) {
    for (const e of ajv.errors ?? []) errors.push(`rules.yaml${e.instancePath}: ${e.message}`);
    return errors;
  }
  const r = data as Rules;
  const dateValues = new Set(Object.values(r.dates));
  for (const t of TABLES) {
    const ids = r[t].map(e => e.id);
    ids.filter((id, i) => ids.indexOf(id) !== i).forEach(id => errors.push(`${t}: duplicate id "${id}"`));
    for (const e of r[t]) {
      if (!r.sources[e.source]) errors.push(`${t}.${e.id}: unknown source "${e.source}"`);
      if (!dateValues.has(e.effective_from)) errors.push(`${t}.${e.id}: effective_from ${e.effective_from} is not one of the named dates`);
      if (e.source === 'omnibus' && e.effective_from !== r.dates.new_bans && t === 'prohibited') errors.push(`${t}.${e.id}: Omnibus bans apply from new_bans`);
    }
  }
  const aIds = r.articles.map(a => a.id);
  aIds.filter((id, i) => aIds.indexOf(id) !== i).forEach(id => errors.push(`articles: duplicate id "${id}"`));
  const aRefs = r.articles.map(a => a.ref);
  aRefs.filter((ref, i) => aRefs.indexOf(ref) !== i).forEach(ref => errors.push(`articles: duplicate ref "${ref}"`));
  for (const a of r.articles) if (!r.sources[a.source]) errors.push(`articles.${a.id}: unknown source "${a.source}"`);
  return errors;
}

export function renderRulesJson(data: Rules): string {
  return JSON.stringify(data, null, 2) + '\n';
}

function main() {
  const data = readRules();
  const errors = checkRules(data);
  if (errors.length) {
    console.error('rules.yaml invalid:');
    errors.forEach(e => console.error('  - ' + e));
    process.exit(1);
  }
  mkdirSync(dirname(RULES_JSON), { recursive: true });
  writeFileSync(RULES_JSON, renderRulesJson(data as Rules));
  const r = data as Rules;
  console.log(`Rules ${r.rules_version} (law reviewed ${r.law_reviewed}): ${TABLES.map(t => `${r[t].length} ${t}`).join(', ')}, ${r.articles.length} articles. Wrote generated/rules.json`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
