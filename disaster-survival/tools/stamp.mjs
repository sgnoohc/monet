// Run on the copy that gets published: `node tools/stamp.mjs <folder>`. Browsers keep files for ten minutes, so right after an update they could mix
// old and new ones and the game would not start. This puts a version (from the content) behind the address of every file, so a changed file is always fetched again.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'; import { createHash } from 'node:crypto'; import { join } from 'node:path';
const dir = process.argv[2]; if (!dir) throw Error('which folder?'); const page = join(dir, 'index.html'), MAIN = '<script type="module" src="src/main.js"></script>';
const hash = f => createHash('sha256').update(readFileSync(join(dir, f))).digest('hex').slice(0, 10), list = (d, ext = '') => readdirSync(join(dir, d), { withFileTypes: true }).filter(f => f.isFile() && f.name.endsWith(ext)).map(f => f.name).sort();
const imports = {}; for (const d of ['src', 'vendor']) for (const f of list(d, '.js')) imports[`./${d}/${f}`] = `./${d}/${f}?v=${hash(d + '/' + f)}`; const files = Object.fromEntries(list('assets').map(f => [f, hash('assets/' + f)]));
const html = readFileSync(page, 'utf8'); if (html.split(MAIN).length !== 2) throw Error('index.html does not start the game the way this expects');
writeFileSync(page, html.replace(MAIN, `<script type="importmap">${JSON.stringify({ imports })}</script>\n<script>window.FILES = ${JSON.stringify(files)};</script>\n<script type="module" src="${imports['./src/main.js'].slice(2)}"></script>`));
console.log(Object.keys(imports).length, 'scripts and', Object.keys(files).length, 'assets stamped');
