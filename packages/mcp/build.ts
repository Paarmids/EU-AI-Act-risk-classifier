// Bundles the server, with the engine, catalog, rules and templates, into one file that
// needs only Node: dist/cited-mcp.mjs. Run: npm run build -w packages/mcp
import { build } from 'esbuild';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
await build({
  entryPoints: [join(here, 'src/main.ts')],
  outfile: join(here, 'dist/cited-mcp.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  legalComments: 'none',
  minify: true,
  // The Word export (docx) is only loaded by the browser app; the server renders Markdown.
  external: ['docx'],
  logLevel: 'warning',
});
console.log('Wrote dist/cited-mcp.mjs');
