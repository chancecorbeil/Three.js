// npm run new <folder-name> ["Title"]         a plain scene
// npm run new:studio <folder-name> ["Title"]  the lit studio
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const [template, name, given] = process.argv.slice(2);
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name ?? '')) {
  console.error('Give the demo a folder name in lowercase with dashes, such as: npm run new liquid-metal "Liquid metal"');
  process.exit(1);
}

const demos = resolve(import.meta.dirname, '../demos');
const folder = resolve(demos, name);
if (existsSync(folder)) {
  console.error(`demos/${name} already exists.`);
  process.exit(1);
}

const spaced = name.replaceAll('-', ' ');
const title = (given ?? spaced[0].toUpperCase() + spaced.slice(1)).replace(/&/g, '&amp;').replace(/</g, '&lt;');
cpSync(resolve(demos, template), folder, { recursive: true });
const page = resolve(folder, 'index.html');
const today = new Date().toLocaleDateString('sv'); // YYYY-MM-DD, local time
writeFileSync(
  page,
  readFileSync(page, 'utf8')
    .replace(/<title>.*<\/title>/, () => `<title>${title}</title>`)
    .replace('name="date" content=""', `name="date" content="${today}"`),
);
console.log(`Created demos/${name}. Run npm run dev, then start in demos/${name}/main.js.`);
