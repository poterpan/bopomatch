// 誤命中量測：一般英文、縮寫、數字、型號樣式的查詢，在合成五金清單上
// 有多少會得到「注音解讀」的結果（預設的 fallback 模式）。這些查詢本意都不是注音，所以越少越好。
import { readFileSync } from 'node:fs';
import { search } from '../src/index.ts';

let seed = 20261227;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const nouns = ['螺絲', '螺帽', '墊片', '膨脹螺絲', '手電筒', '戰術背心', '腰帶', '手套', '護目鏡', '雨衣', '束帶', '工作燈', '捲尺', '美工刀', '老虎鉗', '扳手', '起子', '電鑽', '鑽頭', '砂紙', '膠帶', '矽利康', '油漆刷', '水管', '水龍頭', '延長線', '電池', '掛鉤', '鐵鎚', '鋸子', '安全帽', '反光背心', '警棍', '哨子', '對講機', '迷彩服', '軍靴', '水壺', '睡袋', '急救包', '魚鉤', '魚線', '鎖頭', '鉸鏈', '門把', '滑軌', '角鐵', '鐵絲', '鋼索', '白板'];
const mods = ['不鏽鋼', '六角', '十字', '黑色', '加厚', '防水', '戰術', '多功能', '強力', '充電式', '伸縮', '迷你', '重型', '輕量', '鍍鋅', '白鐵', '尼龍', '橡膠', '磁性', '折疊'];
const specs = ['M3', 'M4', 'M5', 'M6', 'M8', 'M10', 'M12', '304', '316', '10mm', '18mm', '20cm', '50入', '100入', 'LED', 'USB', '12V', '18V', 'XL', 'A4', '3M', 'PVC', 'ABS', 'PE'];
const items = Array.from({ length: 3000 }, () => ({
  sku: `${pick(['HW', 'MP', 'TL'])}-${Math.floor(rnd() * 9000 + 1000)}`,
  name: `${pick(specs)} ${pick(mods)}${pick(nouns)} ${pick(specs)}`,
}));

const sets = {
  '常見英文與縮寫': ['led', 'usb', 'box', 'set', 'pro', 'max', 'mini', 'type', 'black', 'red', 'blue', 'steel', 'nut', 'bolt', 'abs', 'pvc', 'pp', 'pe', 'xl', 'kg', 'cm', 'mm', 'pcs', 'id', 'no', 'ok', 'hi', 'us', 'up', 'go', 'me', 'my', 'the', 'and', 'for', 'new', 'hot', 'top', 'air', 'wifi', 'ssd', 'ram', 'cpu', 'gps', 'hdmi', 'gun', 'bag', 'cap', 'tool', 'lock', 'key', 'pen', 'cup', 'fan', 'lamp', 'tape', 'belt', 'boot', 'vest', 'knife', 'light', 'power', 'water', 'npm', 'git', 'css', 'pc', 'tv'],
  '純數字 0–999': Array.from({ length: 1000 }, (_, i) => String(i)),
  '型號樣式': ['m', 'a', 'b', 'c', 'x', 'k', 't', 'v', 's', 'r'].flatMap((p) => Array.from({ length: 30 }, (_, i) => [p + (i + 1), i + 1 + p]).flat()),
};
try {
  const words = readFileSync('/usr/share/dict/words', 'utf8').split('\n').filter((w) => /^[a-z]{2,6}$/.test(w));
  sets['英文字典 2–6 字母（抽 3000）'] = Array.from({ length: 3000 }, () => pick(words));
} catch {
  // 沒有系統字典檔時略過
}

for (const [label, queries] of Object.entries(sets)) {
  let noisy = 0;
  let total = 0;
  const worst = [];
  for (const q of queries) {
    const results = search(items, q, { keys: ['sku', 'name'] });
    if (results.length > 0 && results[0].kind !== 'literal') {
      noisy++;
      total += results.length;
      worst.push([q, results.length]);
    }
  }
  worst.sort((a, b) => b[1] - a[1]);
  console.log(`${label}：${noisy}/${queries.length} 個查詢得到注音結果，共 ${total} 筆；最多的：${worst.slice(0, 8).map(([q, n]) => `${q}→${n}`).join(' ') || '無'}`);
}
