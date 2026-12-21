import { defineConfig } from 'vite';

// Builds into /app at the repo root, which GitHub Pages serves from the main branch
// as https://<user>.github.io/<repo>/app/. Relative base so it works at any path.
export default defineConfig({
  base: './',
  build: {
    outDir: '../../app',
    emptyOutDir: true,
    target: 'es2022',
    reportCompressedSize: false,
  },
});
