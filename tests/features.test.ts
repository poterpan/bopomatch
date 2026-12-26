import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addReadings, createSearcher, match, search } from '../src/index.ts';

const kind = (text: string, query: string) => match(text, query)?.kind ?? null;

test('同音字：輸入法選到同音的錯字', () => {
  assert.equal(kind('科技大樓', '顆技'), 'homophone');
  assert.equal(kind('科技大樓', '科際'), 'homophone');
  assert.equal(kind('資料結構', '資料節構'), 'homophone');
  assert.deepEqual(match('北科資料結構', '資料節構')?.ranges, [[2, 6]]);
  // 完全相同的字仍是原文命中
  assert.equal(kind('科技大樓', '科技'), 'literal');
});

test('同音字：聲調不同不算、單一個字不算', () => {
  assert.equal(kind('科技大樓', '課技'), null); // 課 ㄎㄜˋ ≠ 科 ㄎㄜ
  assert.equal(kind('教室', '是'), null); // 單一個字的同音太寬鬆
  assert.equal(kind('教室', '事'), null);
  assert.equal(kind('螺絲', '蘿蔔'), null);
});

test('同音字：可以和還在組字的注音混用', () => {
  assert.equal(kind('科技大樓', '顆ㄐㄧˋ'), 'homophone');
  assert.equal(kind('科技大樓', '顆ru4'), 'homophone');
});

test('同音字：排在其他注音命中之後，且有原文結果時不出現', () => {
  const items = ['科技大樓', '顆粒技術', '課程'];
  assert.deepEqual(search(items, '顆技').map((r) => [r.item, r.kind]), [['科技大樓', 'homophone']]);
  assert.deepEqual(search(items, '顆粒').map((r) => r.item), ['顆粒技術']);
  assert.deepEqual(search(items, '顆技', { phonetic: 'off' }), []);
});

test('addReadings：補上詞庫沒有的字', () => {
  assert.equal(kind('图书馆', 'wj6gj ej03'), null);
  addReadings({ 图: 'ㄊㄨˊ', 书: 'ㄕㄨ', 馆: ['ㄍㄨㄢˇ'] });
  assert.equal(kind('图书馆', 'wj6gj ej03'), 'phonetic');
  assert.equal(kind('图书馆', 'ㄊㄨˊㄕㄨ'), 'phonetic');
  // 補上的讀音也參與同音字比對
  assert.equal(kind('图书馆', '圖書館'), 'homophone');
});

test('addReadings：替既有的字加念法，聲調記號在前在後都可以', () => {
  assert.equal(kind('蛤', 'c87'), null);
  addReadings({ 蛤: '˙ㄏㄚ' });
  assert.equal(kind('蛤', 'c87'), 'phonetic');
  assert.equal(kind('蛤蜊', 'ek6xu4'), 'phonetic'); // 內建讀音仍在
  addReadings({ 蛤: 'ㄏㄚ˙' }); // 重複加入不會出錯
});

test('addReadings：不合法的輸入會丟出錯誤', () => {
  assert.throws(() => addReadings({ 圖書: 'ㄊㄨˊ' }), TypeError);
  assert.throws(() => addReadings({ 圖: 'tu2' }), TypeError);
  assert.throws(() => addReadings({ 圖: '' }), TypeError);
  assert.throws(() => addReadings({ 圖: 'ㄊㄨˊˋ' }), TypeError);
  assert.throws(() => addReadings({ 圖: 'ㄊㄨㄛㄢㄤ' }), TypeError);
});

const products = [
  { sku: 'XJ-100', name: '水管接頭', note: '搭配螺絲使用' },
  { sku: 'HW-200', name: '不鏽鋼螺絲', note: '' },
  { sku: 'HW-300', name: '螺帽', note: '限羅斯福路門市' },
];

test('欄位設定：phonetic: false 的欄位只做原文匹配', () => {
  const loose = search(products, 'cj', { keys: ['sku', 'name'] });
  const strict = search(products, 'xj', { keys: [{ key: 'sku', phonetic: false }, 'name'] });
  assert.deepEqual(strict.map((r) => r.item.sku), ['XJ-100']);
  assert.ok(loose.length >= 0);
  // sku 欄不會被注音解讀：'xjp' 只會對上品名、備註裡的讀音
  const items = [{ sku: '輪胎', name: 'A' }, { sku: 'B', name: '輪胎' }];
  assert.deepEqual(
    search(items, 'xjp6w9', { keys: [{ key: 'sku', phonetic: false }, 'name'] }).map((r) => r.item.sku),
    ['B'],
  );
  assert.deepEqual(search(items, 'xjp6w9', { keys: ['sku', 'name'] }).map((r) => r.item.sku), ['輪胎', 'B']);
});

test('欄位設定：權重決定同種類命中的先後', () => {
  const keysEqual = ['name', 'note'] as const;
  assert.deepEqual(search(products, 'xji6n', { keys: keysEqual }).map((r) => r.item.sku), ['XJ-100', 'HW-200', 'HW-300']);
  const weighted = search(products, 'xji6n', { keys: [{ key: 'name', weight: 3 }, 'note'] });
  assert.deepEqual(weighted.map((r) => r.item.sku), ['HW-200', 'XJ-100', 'HW-300']);
  assert.equal(weighted[0]?.matches[0]?.key, 'name');
});

test('欄位設定：權重不會讓注音命中超前原文命中', () => {
  const items = [{ a: '螺絲', b: '' }, { a: '', b: 'xji6n 型' }];
  const results = search(items, 'xji6n', { keys: [{ key: 'a', weight: 100 }, 'b'], phonetic: 'always' });
  assert.deepEqual(results.map((r) => r.kind), ['literal', 'phonetic']);
});

test('createSearcher：結果與 search() 相同，可重複搜尋', () => {
  const keys = [{ key: 'sku', phonetic: false }, { key: 'name', weight: 2 }, 'note'] as const;
  const searcher = createSearcher(products, { keys });
  assert.equal(searcher.size, 3);
  for (const q of ['xji6n', 'xj', '螺', 'hw', 'jxi6n', '', 'zzz', '羅絲']) {
    assert.deepEqual(searcher.search(q), search(products, q, { keys }), q);
  }
  assert.equal(searcher.search('螺', { limit: 1 }).length, 1);
  assert.deepEqual(searcher.search('xji6n', { phonetic: 'off' }), []);
});

test('createSearcher：建立後清單再變動不影響結果', () => {
  const list = ['螺絲', '螺帽'];
  const searcher = createSearcher(list);
  list.push('螺旋槳');
  assert.deepEqual(searcher.search('螺').map((r) => r.item), ['螺絲', '螺帽']);
});

test('addReadings：有一項不合法時整批都不加入', () => {
  const searcher = createSearcher(['乐园']);
  assert.deepEqual(searcher.search('xk4m06'), []);
  assert.throws(() => addReadings({ 乐: 'ㄌㄜˋ', 园: 'X' }), TypeError);
  assert.equal(kind('乐园', 'xk4m06'), null);
  assert.deepEqual(createSearcher(['乐园']).search('xk4m06'), []);
  addReadings({ 乐: 'ㄌㄜˋ', 园: 'ㄩㄢˊ' });
  assert.equal(kind('乐园', 'xk4m06'), 'phonetic');
});

test('addReadings：先建立的 searcher 之後也查得到，含正規化後字碼會變的相容字', () => {
  const items = ['\uF900㐀', '啓明'];
  const searcher = createSearcher(items);
  assert.deepEqual(searcher.search('qu83'), []);
  addReadings({ '\uF900': 'ㄆㄧㄚˇ', 㐀: 'ㄑㄧㄡ', 啓: 'ㄑㄧˇ' });
  for (const q of ['qu83', 'qu83fu. ', 'fu3au/6', 'fu3']) {
    assert.deepEqual(searcher.search(q), search(items, q), q);
    assert.ok(search(items, q).length > 0, q);
  }
  // 單獨一個補了讀音的相容字也找得到
  assert.equal(kind('\uF900', 'qu83'), 'phonetic');
});

test('limit 為 0、負數或 NaN 時回傳空陣列', () => {
  const many = Array.from({ length: 100 }, () => 'a');
  for (const limit of [0, -1, Number.NaN]) {
    assert.deepEqual(search(many, 'a', { limit }), []);
    assert.deepEqual(createSearcher(many).search('a', { limit }), []);
    assert.deepEqual(search(many, '', { limit }), []);
    assert.deepEqual(search(many.slice(0, 5), 'a', { limit }), []);
  }
  assert.equal(search(many, 'a', { limit: 2.9 }).length, 2);
  assert.equal(search(many, 'a').length, 100);
});
