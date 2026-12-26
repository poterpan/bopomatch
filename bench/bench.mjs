// 效能量測：合成的五金品名清單，量 search() 的延遲。
// 每次 search() 都從原始資料重新預處理（函式庫沒有快取），所以數字就是實際整合時的成本。
import { search } from '../src/index.ts';

function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261227);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const nouns = ['螺絲', '螺帽', '墊片', '膨脹螺絲', '手電筒', '戰術背心', '腰帶', '手套', '護目鏡', '雨衣', '束帶', '工作燈', '捲尺', '美工刀', '老虎鉗', '扳手', '起子', '電鑽', '鑽頭', '砂紙', '膠帶', '矽利康', '油漆刷', '水管', '水龍頭', '延長線', '電池', '掛鉤', '鐵鎚', '鋸子', '安全帽', '反光背心', '警棍', '哨子', '對講機', '迷彩服', '軍靴', '水壺', '睡袋', '急救包', '魚鉤', '魚線', '鎖頭', '鉸鏈', '門把', '滑軌', '角鐵', '鐵絲', '鋼索', '白板'];
const mods = ['不鏽鋼', '六角', '十字', '黑色', '加厚', '防水', '戰術', '多功能', '強力', '充電式', '伸縮', '迷你', '重型', '輕量', '鍍鋅', '白鐵', '尼龍', '橡膠', '磁性', '折疊'];
const specs = ['M3', 'M4', 'M5', 'M6', 'M8', 'M10', 'M12', '304', '316', '10mm', '18mm', '20cm', '50入', '100入', 'LED', 'USB', '12V', '18V', 'XL', 'A4', '3M', 'PVC', 'ABS', 'PE'];
const brands = ['ACME', '大漁', '山行', 'Lumen', '鐵匠', 'TOPO'];
const makeItems = (n) =>
  Array.from({ length: n }, () => ({
    sku: `${pick(['HW', 'MP', 'TL'])}-${Math.floor(rnd() * 9000 + 1000)}`,
    name: `${pick(specs)} ${pick(mods)}${pick(nouns)} ${pick(specs)}`,
    brand: pick(brands),
    description: `${pick(mods)}${pick(mods)}材質，適用於${pick(nouns)}與${pick(nouns)}，附${pick(nouns)}。`,
  }));

// 查詢：注音（含調、省略聲調、未完成、亂序）、原文、型號、混合
const queries = ['xji6n', 'xjin', 'xji6', 'jxi6n', 'g.32u04w', '5j4ej/ ', '1j4vu.4e; xji6n', 'm6', 'm6 xji6n', '304 xjin', 'led', 'hw-12', '螺絲', '不鏽鋼 m8', 'acme 2u04t6', 'ㄌㄨㄛˊㄙ', 'zzzz', 'x', '10'];

console.log(`Node ${process.version}，${process.platform}/${process.arch}，單執行緒；欄位：sku、name、brand、description`);
for (const n of [100, 3000, 10000, 50000]) {
  const items = makeItems(n);
  const keys = ['sku', 'name', 'brand', 'description'];
  const coldStart = performance.now();
  search(items, queries[0], { keys });
  const cold = performance.now() - coldStart;
  const times = [];
  let found = 0;
  const reps = n >= 50000 ? 2 : 5;
  for (let r = 0; r < reps; r++) {
    for (const q of queries) {
      const t = performance.now();
      found += search(items, q, { keys }).length;
      times.push(performance.now() - t);
    }
  }
  times.sort((a, b) => a - b);
  const pct = (p) => times[Math.min(times.length - 1, Math.floor(times.length * p))].toFixed(2);
  console.log(
    `${String(n).padStart(6)} 筆：首次 ${cold.toFixed(1)} ms · P50 ${pct(0.5)} · P95 ${pct(0.95)} · 最慢 ${pct(1)} ms · 平均命中 ${(found / times.length).toFixed(0)} 筆`,
  );
}
