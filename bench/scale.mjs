// 大型清單的效能量測：用一份「每行一筆」的文字檔當清單（--file），或用內建詞表合成（預設）。
// 比較 search()（每次重新處理）與 createSearcher()（預先處理）。
// 用法：node bench/scale.mjs [--file path] [--limit N] [--sizes 10000,100000,1000000]
import { readFileSync } from 'node:fs';
import { readingsOf } from '../src/dictionary.ts';
import { createSearcher, search } from '../src/index.ts';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((a) => a.trim().split(/\s+/)));
const sizes = (args.sizes ?? '10000,100000,1000000').split(',').map(Number);
let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = (a) => a[Math.floor(rnd() * a.length)];

let pool;
let label;
if (args.file) {
  pool = readFileSync(args.file, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
  label = args.file.split('/').pop();
} else {
  const phrases = readFileSync(new URL('../data/upstream/mcbopomofo/BPMFMappings.txt', import.meta.url), 'utf8')
    .split('\n').map((l) => l.split(' ')[0]).filter((p) => p && [...p].length >= 2);
  pool = phrases;
  label = '小麥注音詞表（合成）';
}

function makeList(n) {
  if (args.file) return pool.length >= n ? pool.slice(0, n) : null;
  // 合成：兩到三個詞相接，像品名或條目標題
  return Array.from({ length: n }, () => pick(pool) + pick(pool) + (rnd() < 0.4 ? pick(pool) : ''));
}

/** 從清單抽樣，產生「忘記切輸入法」的查詢：取連續兩到三個字的鍵位。 */
function makeQueries(list, count) {
  const out = [];
  while (out.length < count) {
    const chars = [...pick(list)];
    const start = Math.floor(rnd() * Math.max(1, chars.length - 2));
    let q = '';
    let ok = true;
    const len = 2 + Math.floor(rnd() * 2);
    for (const ch of chars.slice(start, start + len)) {
      const r = readingsOf(ch);
      if (!r) { ok = false; break; }
      q += r[0].base + (r[0].tone || ' ');
    }
    if (!ok || q.length < 3) continue;
    const mode = out.length % 5;
    if (mode === 1) q = q.trimEnd().slice(0, -1); // 最後一個音節沒打完
    if (mode === 2) q = chars.slice(start, start + 2).join(''); // 原文
    if (mode === 3) q = q.slice(0, Math.max(2, Math.ceil(q.length / 2))); // 才打到一半
    out.push(q);
  }
  return out;
}

const stats = (times) => {
  times.sort((a, b) => a - b);
  const at = (p) => times[Math.min(times.length - 1, Math.floor(times.length * p))];
  return `P50 ${at(0.5).toFixed(1)} · P95 ${at(0.95).toFixed(1)} · 最慢 ${at(1).toFixed(1)} ms`;
};

console.log(`資料：${label}；Node ${process.version} ${process.platform}/${process.arch}`);
for (const n of sizes) {
  const list = makeList(n);
  if (!list) { console.log(`${n} 筆：資料不足，略過`); continue; }
  const chars = list.reduce((s, t) => s + t.length, 0);
  const queries = makeQueries(list, 60);
  global.gc?.();
  const memory = () => { const m = process.memoryUsage(); return m.heapUsed + m.arrayBuffers; };
  const heap0 = memory();
  let t = performance.now();
  const searcher = createSearcher(list);
  const buildMs = performance.now() - t;
  global.gc?.();
  const heapMb = (memory() - heap0) / 1048576;
  const prepared = [];
  const limited = [];
  let found = 0;
  for (const q of queries) {
    t = performance.now(); const r = searcher.search(q); prepared.push(performance.now() - t); found += r.length;
    t = performance.now(); searcher.search(q, { limit: 20 }); limited.push(performance.now() - t);
  }
  const fresh = [];
  for (const q of queries.slice(0, n > 200000 ? 10 : 30)) {
    t = performance.now(); search(list, q); fresh.push(performance.now() - t);
  }
  console.log(`${String(n).padStart(8)} 筆（平均 ${(chars / n).toFixed(1)} 字）：建立 ${buildMs.toFixed(0)} ms、記憶體約 ${heapMb.toFixed(0)} MB`);
  console.log(`           createSearcher：${stats(prepared)} · 平均命中 ${(found / queries.length).toFixed(0)} 筆`);
  console.log(`           createSearcher limit 20：${stats(limited)}`);
  console.log(`           search()：${stats(fresh)}`);
}
