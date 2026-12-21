// Builds the free single-page classifier: bundles src/api.ts (the v2 engine, rules and
// v1 adapter) into one script exposing self.AIAct, and inlines it into index.src.html.
// Output: index.html at the repo root, which GitHub Pages serves.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const out = buildSync({
  entryPoints: [join(here, 'src/api.ts')],
  bundle: true,
  format: 'iife',
  globalName: 'AIAct',
  target: 'es2020',
  write: false,
  legalComments: 'none',
  charset: 'utf8',
});
const engine = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync(join(here, 'index.src.html'), 'utf8');
if (!html.includes('/*ENGINE*/')) throw new Error('placeholder /*ENGINE*/ missing in index.src.html');
writeFileSync(join(here, '../../index.html'), html.replace('/*ENGINE*/', () => engine));
console.log(`Built index.html (engine bundle ${(engine.length / 1024).toFixed(1)} KB)`);
