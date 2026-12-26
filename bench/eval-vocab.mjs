// 詞彙回測：對資料集裡每個「讀音沒有歧義」的詞，模擬忘記切輸入法時會打出的鍵位，
// 檢查 search() 能不能找到它、排第幾名。另外模擬不照順序按鍵的情況。
// 用法：node bench/eval-vocab.mjs playground/data/demo.json
import { readFileSync } from 'node:fs';
import { readingsOf } from '../src/dictionary.ts';
import { search } from '../src/index.ts';

const dataset = JSON.parse(readFileSync(process.argv[2] ?? 'playground/data/demo.json', 'utf8'));
const items = [...new Set(dataset.groups.flatMap((g) => g.items))];
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

/** 每個字只有一個讀音的詞 → 各音節的鍵位（含聲調鍵；一聲為空白）。有歧義回傳 null。 */
function syllables(term) {
  const out = [];
  for (const ch of term) {
    const readings = readingsOf(ch);
    if (!readings || readings.length !== 1) return null;
    out.push({ base: readings[0].base, tone: readings[0].tone || ' ' });
  }
  return out;
}
const shuffle = (s) => {
  const a = [...s];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.join('');
};

function run(label, make) {
  let n = 0;
  let found = 0;
  let top1 = 0;
  let top5 = 0;
  const misses = [];
  const ranks = [];
  for (const term of items) {
    if (!/^\p{Script=Han}{2,8}$/u.test(term)) continue;
    const syl = syllables(term);
    if (!syl) continue;
    const typed = make(syl);
    if (typed === null) continue;
    n++;
    const rank = search(items, typed).findIndex((r) => r.item === term) + 1;
    if (rank > 0) {
      found++;
      ranks.push(rank);
      if (rank === 1) top1++;
      if (rank <= 5) top5++;
    } else if (misses.length < 8) misses.push(`${term}←${JSON.stringify(typed)}`);
  }
  ranks.sort((a, b) => a - b);
  const pc = (x) => ((x / n) * 100).toFixed(1) + '%';
  console.log(`${label}：${n} 詞 · 找到 ${pc(found)} · 第 1 名 ${pc(top1)} · 前 5 名 ${pc(top5)} · 名次中位數 ${ranks[ranks.length >> 1] ?? '-'}`);
  if (misses.length) console.log('  沒找到：', misses.join(' '));
}

console.log(`資料集「${dataset.name}」共 ${items.length} 筆`);
run('完整按鍵（含聲調與空白）', (syl) => syl.map((s) => s.base + s.tone).join(''));
run('全部省略聲調', (syl) => syl.map((s) => s.base).join(''));
run('只打前兩個字', (syl) => syl.slice(0, 2).map((s) => s.base + s.tone).join(''));
run('最後一個音節沒打完', (syl) => {
  const last = syl[syl.length - 1];
  return syl.slice(0, -1).map((s) => s.base + s.tone).join('') + last.base.slice(0, Math.max(1, last.base.length - 1));
});
run('每個音節亂序', (syl) => {
  if (!syl.some((s) => s.base.length > 1)) return null;
  return syl.map((s) => shuffle(s.base) + s.tone).join('');
});
run('其中一個音節亂序', (syl) => {
  const idx = syl.findIndex((s) => s.base.length > 1);
  if (idx < 0) return null;
  let swapped = shuffle(syl[idx].base);
  if (swapped === syl[idx].base) swapped = [...swapped].reverse().join('');
  return syl.map((s, i) => (i === idx ? swapped : s.base) + s.tone).join('');
});
