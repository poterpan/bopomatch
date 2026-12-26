// 把 Playground 打包成單一 HTML（playground/dist/index.html），可直接用瀏覽器開啟，不需要伺服器。
// 資料集來自 playground/data/*.json；檔名以 .local.json 結尾的不進版控。
import { build } from 'esbuild';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = join(root, 'playground/data');
const datasets = readdirSync(dataDir)
  .filter((f) => f.endsWith('.json'))
  .sort((a, b) => Number(a.endsWith('.local.json')) - Number(b.endsWith('.local.json')) || a.localeCompare(b))
  .map((f) => JSON.parse(readFileSync(join(dataDir, f), 'utf8')));

const bundle = await build({
  entryPoints: [join(root, 'playground/app.ts')],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  legalComments: 'inline',
  write: false,
});
const escape = (s) => s.replace(/<\/script/gi, '<\\/script');
const html = readFileSync(join(root, 'playground/template.html'), 'utf8')
  .replace('/*DATASETS*/[]', () => escape(JSON.stringify(datasets)))
  .replace('/*APP*/', () => escape(bundle.outputFiles[0].text));

mkdirSync(join(root, 'playground/dist'), { recursive: true });
const out = join(root, 'playground/dist/index.html');
writeFileSync(out, html);
console.log(`已產生 ${out}（${(Buffer.byteLength(html) / 1024).toFixed(0)} KiB，資料集：${datasets.map((d) => d.name).join('、')}）`);
