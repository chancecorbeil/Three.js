import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const root = import.meta.dirname;

/** Every demos/<name>/index.html is its own page. */
const findDemos = () =>
  readdirSync(resolve(root, 'demos')).filter((name) => existsSync(resolve(root, 'demos', name, 'index.html')));

/** Fills the start page from each demo's title and description. */
const listDemos = {
  name: 'list-demos',
  transformIndexHtml: {
    order: 'pre',
    handler(html) {
      const items = findDemos()
        .filter((name) => !name.startsWith('_'))
        .map((name) => {
          const page = readFileSync(resolve(root, 'demos', name, 'index.html'), 'utf8');
          const title = page.match(/<title>(.*?)<\/title>/)?.[1] ?? name;
          const description = page.match(/<meta name="description" content="(.*?)"/)?.[1] ?? '';
          return `<li><a href="./demos/${name}/">${title}</a><p>${description}</p></li>`;
        });
      return html.replace('<!-- demos -->', items.join('\n      '));
    },
  },
};

export default defineConfig({
  base: './',
  plugins: [listDemos],
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      input: [resolve(root, 'index.html'), ...findDemos().map((name) => resolve(root, 'demos', name, 'index.html'))],
    },
  },
});
