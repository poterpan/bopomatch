import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readingsOf } from '../src/dictionary.ts';
import { createSearcher, search } from '../src/index.ts';

// createSearcher 用索引先篩掉不可能命中的項目；這裡用大量產生的查詢確認結果與 search() 完全相同。
let seed = 12345;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)] as T;
const shuffle = (s: string) => [...s].sort(() => rnd() - 0.5).join('');

const demo = JSON.parse(readFileSync(new URL('../playground/data/demo.json', import.meta.url), 'utf8')) as {
  groups: { items: string[] }[];
};
const words = demo.groups.flatMap((g) => g.items);
const specs = ['M6', '304', 'XL', 'LED', '18V', 'A4', 'ＵＳＢ', '㎜', '𠮷'];
const items = Array.from({ length: 400 }, (_, i) => ({
  sku: `${pick(['HW', 'MP', 'TL'])}-${1000 + i}`,
  name: `${pick(specs)} ${pick(words)}`,
  tags: [pick(words), pick(words)],
}));
const keys = [{ key: 'sku', phonetic: false }, { key: 'name', weight: 2 }, 'tags'] as const;

/** 一段文字照鍵盤打出來的樣子；`messy` 時音節內亂序。遇到詞庫沒有的字就原樣保留。 */
function typed(text: string, messy: boolean): string {
  let out = '';
  for (const ch of text) {
    const r = readingsOf(ch);
    if (!r) out += ch;
    else {
      const reading = pick(r);
      out += (messy ? shuffle(reading.base) : reading.base) + (reading.tone || ' ');
    }
  }
  return out;
}

function makeQueries(): string[] {
  const out: string[] = ['', ' ', 'm6', 'hw-10', 'x', 'u', '3', '顆技', '課程 資料', 'zzzz', 'usb', '㎜', 'mm', '𠮷'];
  // 特別容易被索引篩錯的形狀：未完成音節先按介音、聲調重按、同音字在第二個字、原文開頭接鍵位
  out.push('j5/4u', '5j/4u;', 'dk u', 'wj6g', 'wj64gj ', 'wj46gj ', '圖輸', '科際', '演蒜法', '圖gj ', 'm6 xji6', 'led g.3', 'xl m3');
  for (const word of words) {
    const chars = [...word];
    if (chars.length < 2 || !readingsOf(chars[0] as string) || !readingsOf(chars[1] as string)) continue;
    const second = pick(readingsOf(chars[1] as string) as { base: string; tone: string }[]);
    const head = typed(chars[0] as string, false);
    if (second.base.length >= 2) out.push(head + second.base.slice(1), head + second.base.slice(-1)); // 第二個字缺聲母
    out.push(chars[0] + second.base, head.trimEnd() + '4' + (head.trimEnd().slice(-1).match(/[3467]/) ? '' : ''));
  }
  for (let i = 0; i < 500; i++) {
    const word = pick(words);
    const chars = [...word];
    const start = Math.floor(rnd() * chars.length);
    const part = chars.slice(start, start + 1 + Math.floor(rnd() * 4)).join('');
    const full = typed(part, i % 3 === 0);
    switch (i % 7) {
      case 0: out.push(full); break;
      case 1: out.push(full.trimEnd().slice(0, Math.max(1, Math.floor(full.length * rnd())))); break; // 打到一半
      case 2: out.push(part); break; // 原文
      case 3: out.push(full.replace(/[3467]/g, '')); break; // 省略聲調
      case 4: out.push(`${pick(specs)} ${full}`); break; // 混合
      case 5: out.push(`${typed(pick(words).slice(0, 2), false)} ${part}`); break; // 兩個詞
      default: out.push(part.slice(0, 1) + typed(part.slice(1), false)); // 中文 + 鍵位
    }
  }
  return out;
}

test('createSearcher 的結果與 search() 完全相同', () => {
  const searcher = createSearcher(items, { keys });
  const strings = createSearcher(words);
  let nonEmpty = 0;
  for (const q of makeQueries()) {
    for (const phonetic of ['fallback', 'always', 'off'] as const) {
      const expected = search(items, q, { keys, phonetic });
      assert.deepEqual(searcher.search(q, { phonetic }), expected, `${JSON.stringify(q)} (${phonetic})`);
      if (expected.length > 0) nonEmpty++;
    }
    assert.deepEqual(strings.search(q), search(words, q), JSON.stringify(q));
  }
  assert.ok(nonEmpty > 600, `有結果的查詢太少（${nonEmpty}），測試沒有鑑別力`);
});
