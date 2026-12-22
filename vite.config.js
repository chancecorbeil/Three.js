import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const root = import.meta.dirname;

// Every demos/<name>/index.html is its own page.
const demos = readdirSync(resolve(root, 'demos'))
  .map((name) => [name, resolve(root, 'demos', name, 'index.html')])
  .filter(([, page]) => existsSync(page));

export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      input: { index: resolve(root, 'index.html'), ...Object.fromEntries(demos) },
    },
  },
});
