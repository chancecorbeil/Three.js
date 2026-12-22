import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { defineConfig } from 'vite';

const root = import.meta.dirname;
const demoFile = (name, file) => resolve(root, 'demos', name, file);

/** Every demos/<name>/index.html is its own page, except the templates, whose names start with an underscore. */
const findDemos = () =>
  readdirSync(resolve(root, 'demos')).filter((name) => !name.startsWith('_') && existsSync(demoFile(name, 'index.html')));

const readDemo = (name) => {
  const page = readFileSync(demoFile(name, 'index.html'), 'utf8');
  const meta = (key) => page.match(new RegExp(`<meta name="${key}" content="(.*?)"`))?.[1] ?? '';
  return {
    name,
    title: page.match(/<title>(.*?)<\/title>/)?.[1] ?? name,
    description: meta('description'),
    date: meta('date'),
    hasPicture: existsSync(demoFile(name, 'thumbnail.jpg')),
  };
};

const tile = ({ name, title, description, hasPicture }) => `<li>
          <a href="./demos/${name}/">
            <span class="picture">${hasPicture ? `<img src="./demos/${name}/thumbnail.jpg" alt="" />` : ''}</span>
            <h2>${title}</h2>
            <p>${description}</p>
          </a>
        </li>`;

/** Fills the gallery from the demos, newest first, and gives each demo a link back to it. */
const gallery = {
  name: 'gallery',
  transformIndexHtml: {
    order: 'pre',
    handler(html, { filename }) {
      if (relative(root, filename) === 'index.html') {
        const demos = findDemos().map(readDemo).sort((a, b) => b.date.localeCompare(a.date) || b.name.localeCompare(a.name, 'en', { numeric: true }));
        return html.replace('<!-- demos -->', () => demos.map(tile).join('\n        '));
      }
      return html
        .replace('</head>', () => '  <link rel="icon" href="../../gallery/icon.svg" />\n    <link rel="stylesheet" href="../../gallery/back.css" />\n  </head>')
        .replace('<body>', () => '<body>\n    <a id="all-demos" href="../../">All demos</a>');
    },
  },
};

export default defineConfig({
  base: './',
  plugins: [gallery],
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      input: [resolve(root, 'index.html'), ...findDemos().map((name) => demoFile(name, 'index.html'))],
    },
  },
});
