// DINO-049 — Sinh <link rel="modulepreload"> cho đồ thị import TĨNH của coach/js/app.js, chèn vào coach/index.html.
// Chạy: node tools/gen_modulepreload.mjs        (ghi file)
//       node tools/gen_modulepreload.mjs --check (chỉ kiểm tra, lệch thì exit 1)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COACH = path.join(ROOT, 'coach');
const ENTRY = path.join(COACH, 'js', 'app.js');
const START = '<!-- modulepreload:start -->';
const END = '<!-- modulepreload:end -->';

export function staticImports(src) {
  const out = [];
  const re = /^\s*import\s+(?:[\s\S]*?\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/gm;
  let m; while ((m = re.exec(src))) out.push(m[1]);
  return out;
}
export function graph(entry = ENTRY) {
  const seen = new Set(); const order = [];
  const walk = (f) => {
    if (seen.has(f) || !fs.existsSync(f)) return; seen.add(f);
    for (const rel of staticImports(fs.readFileSync(f, 'utf8'))) walk(path.resolve(path.dirname(f), rel));
    order.push(f);
  };
  walk(entry);
  return order.filter((f) => f !== entry).map((f) => '/' + path.relative(ROOT, f).split(path.sep).join('/'));
}
export function block(files) {
  return [START, ...files.map((u) => `  <link rel="modulepreload" href="${u}">`), `  ${END}`].join('\n');
}
function apply(html, files) {
  const b = block(files);
  if (html.includes(START)) return html.replace(new RegExp(`${START}[\\s\\S]*?${END}`), b.replace(/^ {2}/, ''));
  return html.replace('<script type="module" src="/coach/js/app.js"></script>', `${b}\n  <script type="module" src="/coach/js/app.js"></script>`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const idx = path.join(COACH, 'index.html');
  const html = fs.readFileSync(idx, 'utf8');
  const next = apply(html, graph());
  if (process.argv.includes('--check')) { if (next.replace(/\r\n/g, '\n') !== html.replace(/\r\n/g, '\n')) { console.error('modulepreload lệch — chạy node tools/gen_modulepreload.mjs'); process.exit(1); } console.log('modulepreload OK'); }
  else { fs.writeFileSync(idx, next); console.log(`Đã ghi ${graph().length} modulepreload`); }
}
