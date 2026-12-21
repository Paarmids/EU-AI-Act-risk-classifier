// Compiles templates/*.md into generated/templates.json, checking each one against
// the catalog and the rules first. Run: npm run build -w packages/docgen
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from 'yaml';
import { DOCUMENTS, INPUTS } from '../../engine/src/documents.ts';
import { RULES } from '../../engine/src/engine.ts';
import { checkTemplate, splitSections, type CheckEnv, type CompiledTemplate } from './template.ts';

const here = dirname(fileURLToPath(import.meta.url));
export const TEMPLATES_DIR = join(here, '..', 'templates');
export const TEMPLATES_JSON = join(here, '..', 'generated', 'templates.json');

const ROLES = INPUTS.find(i => i.id === 'org.roles')!.options!;

/** Reads one template file: YAML front matter between --- lines, then the sections. */
export function readTemplate(src: string, file = 'template'): CompiledTemplate {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(src);
  if (!m) throw new Error(`${file}: missing front matter`);
  const fm = parse(m[1]) as Record<string, unknown>;
  for (const k of ['id', 'template_version', 'reviewed_on', 'uses_result']) if (!(k in fm)) throw new Error(`${file}: front matter needs "${k}"`);
  const doc = DOCUMENTS.find(d => d.id === fm.id);
  if (!doc) throw new Error(`${file}: "${fm.id}" is not a catalog document`);
  return {
    id: String(fm.id),
    title: doc.title,
    template_version: String(fm.template_version),
    structure_version: doc.structure_version ?? null,
    reviewed_on: fm.reviewed_on === null ? null : String(fm.reviewed_on),
    uses_result: fm.uses_result === true,
    sections: splitSections(m[2]),
  };
}

export function envFor(id: string): CheckEnv {
  const doc = DOCUMENTS.find(d => d.id === id)!;
  return {
    inputs: new Map(INPUTS.map(i => [i.id, { id: i.id, type: i.type, classifier: i.classifier, options: i.options, fields: i.fields, label: i.label }])),
    roles: ROLES,
    articles: new Set(RULES.articles.map(a => a.id)),
    dates: new Set(Object.keys(RULES.dates)),
    document: doc,
  };
}

/** All templates, in catalog order, with every problem found. */
export function loadTemplates(dir = TEMPLATES_DIR): { templates: CompiledTemplate[]; errors: string[] } {
  const errors: string[] = [];
  const templates: CompiledTemplate[] = [];
  for (const f of readdirSync(dir).filter(f => f.endsWith('.md')).sort()) {
    try {
      const t = readTemplate(readFileSync(join(dir, f), 'utf8'), f);
      if (f !== t.id + '.md') errors.push(`${f}: file name must be ${t.id}.md`);
      errors.push(...checkTemplate(t, envFor(t.id)));
      templates.push(t);
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  const order = DOCUMENTS.map(d => d.id);
  templates.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return { templates, errors };
}

export function renderTemplatesJson(templates: CompiledTemplate[]): string {
  return JSON.stringify({ templates }, null, 2) + '\n';
}

function main() {
  const { templates, errors } = loadTemplates();
  if (errors.length) {
    console.error('Templates invalid:');
    errors.forEach(e => console.error('  - ' + e));
    process.exit(1);
  }
  mkdirSync(dirname(TEMPLATES_JSON), { recursive: true });
  writeFileSync(TEMPLATES_JSON, renderTemplatesJson(templates));
  const unreviewed = templates.filter(t => t.reviewed_on === null).length;
  console.log(`${templates.length} templates (${unreviewed} not yet reviewed by a lawyer). Wrote generated/templates.json`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
