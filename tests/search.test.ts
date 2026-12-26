import assert from 'node:assert/strict';
import { test } from 'node:test';
import { search } from '../src/index.ts';

const products = [
  { sku: 'HW-1001', name: 'M6 不鏽鋼六角螺絲', brand: 'ACME' },
  { sku: 'HW-1002', name: 'M8 鍍鋅螺帽', brand: 'ACME' },
  { sku: 'FS-2001', name: '海釣魚鉤 10 入', brand: '大漁' },
  { sku: 'RC-3001', name: '輕量雨衣 XL', brand: '山行' },
  { sku: 'TL-4001', name: 'LED 戰術手電筒', brand: 'Lumen' },
  { sku: 'M6-103', name: '墊片', brand: 'ACME' },
];
const keys = ['sku', 'name', 'brand'] as const;
const skus = (query: string, options = {}) =>
  search(products, query, { keys, ...options }).map((r) => r.item.sku);

test('字串陣列', () => {
  const rooms = ['第一教學大樓', '第六教學大樓', '科技大樓', '共同科館'];
  assert.deepEqual(search(rooms, 'dk ru4').map((r) => r.item), ['科技大樓']);
  assert.deepEqual(search(rooms, '2u4xu.4').map((r) => r.item), ['第六教學大樓']);
  assert.deepEqual(search(rooms, '大樓').map((r) => r.index), [0, 1, 2]);
});

test('物件需要指定 keys', () => {
  assert.throws(() => search(products, 'xji6n'), TypeError);
});

test('有原文命中時不啟用注音（M6 不會找到魚、雨）', () => {
  assert.deepEqual(skus('M6'), ['HW-1001', 'M6-103']);
  assert.deepEqual(skus('m6', { phonetic: 'always' }), ['HW-1001', 'M6-103', 'FS-2001']);
});

test('沒有原文命中時退回注音', () => {
  assert.deepEqual(skus('xji6n'), ['HW-1001']);
  assert.deepEqual(skus('m3'), ['RC-3001']); // ㄩˇ 雨
  assert.deepEqual(skus('xji6n', { phonetic: 'off' }), []);
});

test('多個 token 可以落在不同欄位', () => {
  assert.deepEqual(skus('acme xji6n'), ['HW-1001']);
  assert.deepEqual(skus('M8 acme'), ['HW-1002']);
  assert.deepEqual(skus('M6 xji6n'), ['HW-1001']);
});

test('原文命中排在注音命中之前，同級維持原順序', () => {
  const items = ['螺絲起子', 'XJI 系列', '鋁窗', '羅斯福路'];
  // 'xji' 有原文命中 → 預設只回原文命中
  assert.deepEqual(search(items, 'xji').map((r) => r.item), ['XJI 系列']);
  const all = search(items, 'xji', { phonetic: 'always' });
  assert.deepEqual(all.map((r) => r.item), ['XJI 系列', '螺絲起子', '羅斯福路']);
  const partial = search(['螺絲起子', '鋁窗'], 'xj');
  assert.deepEqual(partial.map((r) => [r.item, r.kind]), [['螺絲起子', 'partial']]);
  // 整串連續命中排在分散命中之前
  const spread = search(['技術與科學', '科技大樓'], 'dk ru4');
  assert.deepEqual(spread.map((r) => r.item), ['科技大樓', '技術與科學']);
  assert.deepEqual(all.map((r) => r.kind), ['literal', 'phonetic', 'phonetic']);
});

test('回傳命中欄位與範圍，且不修改原資料', () => {
  const before = JSON.stringify(products);
  const [first] = search(products, 'acme xji6n', { keys });
  assert.deepEqual(first?.matches, [
    { key: 'brand', text: 'ACME', ranges: [[0, 4]] },
    { key: 'name', text: 'M6 不鏽鋼六角螺絲', ranges: [[8, 10]] },
  ]);
  assert.equal(first?.kind, 'phonetic');
  assert.equal(JSON.stringify(products), before);
});

test('取值函式、陣列欄位、空值', () => {
  const items = [
    { id: 1, tags: ['螺絲', '五金'], note: null },
    { id: 2, tags: [], note: undefined },
    { id: 3, tags: ['手電筒'], note: '附電池' },
  ];
  const opts = { keys: [(i: (typeof items)[number]) => i.tags, 'note', 'id'] as const };
  assert.deepEqual(search(items, 'xji6n', opts).map((r) => r.item.id), [1]);
  assert.deepEqual(search(items, '2u04t6', opts).map((r) => r.item.id), [3]);
  assert.deepEqual(search(items, '3', opts).map((r) => r.item.id), [3]);
  assert.equal(search(items, 'xji6n', opts)[0]?.matches[0]?.key, 0);
});

test('空查詢回傳全部，limit 生效', () => {
  assert.equal(search(products, '', { keys }).length, products.length);
  assert.equal(search(products, '', { keys, limit: 2 }).length, 2);
  assert.equal(search(products, 'acme', { keys, limit: 1 }).length, 1);
});

test('結果可重現', () => {
  assert.deepEqual(search(products, 'xjin', { keys }), search(products, 'xjin', { keys }));
});
