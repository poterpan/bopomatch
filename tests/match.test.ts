import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DICT_DATA } from '../src/data.generated.ts';
import { match } from '../src/index.ts';

const kind = (text: string, query: string) => match(text, query)?.kind ?? null;

test('原文匹配', () => {
  assert.equal(kind('北科盒子', '北科'), 'literal');
  assert.equal(kind('LED 手電筒', 'led'), 'literal');
  assert.equal(kind('Ｍ６', 'M6'), 'literal');
  assert.equal(kind('M6', 'ｍ６'), 'literal');
  assert.equal(kind('商品 A 貨號 M6-103', 'M6-103'), 'literal');
  assert.equal(kind('北科盒子', '盒子 北科'), 'literal');
  assert.equal(kind('北科盒子', '台科'), null);
});

test('大千鍵位匹配', () => {
  assert.equal(kind('北科盒子', '1o3dk'), 'phonetic');
  assert.equal(kind('你好', 'su3cl3'), 'phonetic');
  assert.equal(kind('螺絲', 'xji6n'), 'phonetic');
  assert.equal(kind('螺絲', 'xji6n '), 'phonetic');
  assert.equal(kind('螺絲', 'XJI6N'), 'phonetic');
  assert.equal(kind('不鏽鋼螺絲', 'xji6n'), 'phonetic');
});

test('省略聲調與未完成的音節', () => {
  assert.equal(kind('北科盒子', '1odk'), 'phonetic');
  assert.equal(kind('螺絲', 'xjin'), 'phonetic');
  assert.equal(kind('北科盒子', '1o3d'), 'partial');
  assert.equal(kind('北科盒子', '1o3dk c'), 'partial'); // 「科」一聲按了空白，「盒」剛打第一鍵
  assert.equal(kind('螺絲', 'xj'), 'partial');
  assert.equal(kind('螺絲起子', 'xji6nf'), 'partial');
  // 未完成的音節只能在結尾
  assert.equal(kind('螺絲', 'xjn'), null);
});

test('一聲以空白鍵分隔', () => {
  assert.equal(kind('科技大樓', 'dk ru4'), 'phonetic');
  assert.equal(kind('資訊工程', 'y vmp4 ej/ t/6'), 'phonetic');
  assert.equal(kind('資工系', 'y ej/ vu4'), 'phonetic');
  assert.deepEqual(match('北科資訊工程系', 'y vmp4 ej/ t/6')?.ranges, [[2, 6]]);
  // 連續命中時，空白鍵代表一聲：「課」是四聲，不算連續命中，只能各 token 分散命中
  assert.deepEqual(match('科技與課技', 'dk ru4')?.ranges, [[0, 2]]);
  assert.equal(kind('課技', 'dk ru4'), 'phonetic');
  // 整串原文連續命中
  assert.equal(kind('LED 手電筒', 'led 手電'), 'literal');
});

test('聲調', () => {
  // 有打聲調就必須相符
  assert.equal(kind('螺絲', 'xji4n'), null);
  assert.equal(kind('螺絲', 'xji6n4'), null);
  // 連續聲調鍵以最後一個為準
  assert.equal(kind('螺絲', 'xji46n'), 'phonetic');
  assert.equal(kind('螺絲', 'xji64n'), null);
  // 輕聲
  assert.equal(kind('盒子', 'ck6y7'), 'phonetic');
});

test('直接輸入注音符號', () => {
  assert.equal(kind('北科盒子', 'ㄅㄟˇㄎㄜ'), 'phonetic');
  assert.equal(kind('北科盒子', 'ㄅㄟˇㄎ'), 'partial');
  assert.equal(kind('嗎', 'ㄇㄚ˙'), 'phonetic');
  assert.equal(kind('嗎', '˙ㄇㄚ'), 'phonetic');
  assert.equal(kind('好嗎', 'ㄏㄠˇ˙ㄇㄚ'), 'phonetic');
  // 組字到一半：已選字的中文 + 還在組字區的注音
  assert.equal(kind('北科盒子', '北科ㄏㄜˊ'), 'phonetic');
  assert.equal(kind('北科盒子', '北dk'), 'phonetic');
});

test('多音字接受任一讀音', () => {
  assert.equal(kind('銀行', 'up6c;6'), 'phonetic');
  assert.equal(kind('行走', 'vu/6y.3'), 'phonetic');
  assert.equal(kind('音樂', 'upm,4'), 'phonetic');
  assert.equal(kind('快樂', 'dj94xk4'), 'phonetic');
});

test('台灣口語讀音', () => {
  assert.equal(kind('垃圾', 'xk4nk4'), 'phonetic');
  assert.equal(kind('咖哩', 'e8 xu3'), 'phonetic');
  assert.equal(kind('液體', 'u4wu3'), 'phonetic');
  assert.equal(kind('企業', 'fu4u,4'), 'phonetic');
  assert.equal(kind('蛤蜊', 'ek6xu4'), 'phonetic');
});

test('基本區以外的字與相容字元', () => {
  assert.equal(kind('一〇一大樓', 'u xu/6u '), 'phonetic');
  assert.equal(kind('兀自', 'j4y4'), 'phonetic'); // U+FA0C 相容字
  assert.equal(kind('第１教學大樓，２樓', '2u4１'), 'phonetic');
  assert.deepEqual(match('（一）圖書館。', 'wj6gj ')?.ranges, [[3, 5]]);
});

test('中英數混合', () => {
  assert.equal(kind('M6 六角螺絲', 'M6 xji6n'), 'phonetic');
  assert.equal(kind('304 不鏽鋼螺絲', '304 xjin'), 'phonetic');
  assert.equal(kind('M6螺絲', 'm6xji6n'), 'phonetic');
  assert.equal(kind('第六教學大樓 603', '2u4xu.4 603'), 'phonetic');
  // 聲調數字不會被吃掉
  assert.equal(kind('六角螺絲', '304'), null);
  assert.equal(kind('型號 A347', 'a347'), 'literal');
  assert.equal(kind('型號 A347', 'a37'), null);
});

test('目標中的空白可以跨過', () => {
  assert.equal(kind('不鏽鋼 螺絲', 'e; xji6'), 'phonetic');
  assert.equal(kind('不鏽鋼 螺絲', 'e;xji6'), 'phonetic');
});

test('不照順序按鍵、同槽位覆蓋', () => {
  assert.equal(kind('螺絲', 'jxi6n'), 'corrected'); // ㄨㄌㄛˊ → ㄌㄨㄛˊ
  assert.equal(kind('螺絲', 'ixj6n'), 'corrected');
  assert.equal(kind('螺絲', 'xuji6n'), 'corrected'); // ㄧ 被 ㄨ 蓋掉
  assert.equal(kind('北科', '1o3kd'), 'corrected'); // 結尾音節亂序
  assert.equal(kind('北科', 'o13dk'), 'corrected');
  assert.equal(kind('科技大樓', 'kd ur4'), 'corrected'); // 一聲音節亂序，後面接空白
  // 照順序的寫法優先，不會被歸為修正
  assert.equal(kind('螺絲', 'xji6n'), 'phonetic');
});

test('結尾音節先按了介音或韻母、聲母還沒按', () => {
  assert.equal(kind('重量訓練室', 'j5/4u'), 'corrected'); // 「量」ㄌㄧㄤˋ 先按了 ㄧ
  assert.equal(kind('重量訓練室', '5j/4u;'), 'corrected');
  assert.equal(kind('中心', 'j5/ u'), 'corrected'); // 一聲空白之後
  assert.equal(kind('螺絲起子', 'xji6n u'), 'corrected');
  // 按下的鍵不在下一個字的讀音裡
  assert.equal(kind('重量訓練室', 'j5/4m'), null);
  assert.equal(kind('重量訓練室', 'j5/4uj'), null);
  // 前面沒有已對上的字時不適用，避免單一鍵對上大半清單
  assert.equal(kind('數量', 'u'), null);
  assert.equal(kind('數量 A', 'a u'), null);
  // 照開頭就對得上的仍歸為未完成
  assert.equal(kind('重量訓練室', '5j/4x'), 'partial');
});

test('一般英文不會被當成注音', () => {
  for (const word of ['led', 'usb', 'box', 'set', 'pro', 'max', 'mini', 'type', 'the', 'and']) {
    assert.equal(kind('不鏽鋼六角螺絲戰術手電筒', word), null, word);
  }
});

test('單一鍵只做原文匹配', () => {
  assert.equal(kind('螺絲', 'x'), null);
  assert.equal(kind('X 光室', 'x'), 'literal');
});

test('phonetic: off', () => {
  assert.equal(match('螺絲', 'xji6n', { phonetic: 'off' }), null);
  assert.equal(match('螺絲', '螺', { phonetic: 'off' })?.kind, 'literal');
});

test('命中範圍', () => {
  assert.deepEqual(match('不鏽鋼螺絲', 'xji6n')?.ranges, [[3, 5]]);
  assert.deepEqual(match('M6 六角螺絲', 'xji6n m6')?.ranges, [[0, 2], [5, 7]]);
  assert.deepEqual(match('北科盒子', '北科 科盒')?.ranges, [[0, 3]]);
  // 補充平面的字佔兩個 UTF-16 單位
  assert.deepEqual(match('𠮷野家螺絲', 'xji6n')?.ranges, [[4, 6]]);
  assert.deepEqual(match('𠮷野家', '野家')?.ranges, [[2, 4]]);
  // 相容字元展開後仍對回原字元
  assert.deepEqual(match('長度 5㎜', 'mm')?.ranges, [[4, 5]]);
});

test('邊界情況不會出錯', () => {
  assert.deepEqual(match('北科盒子', ''), { kind: 'literal', ranges: [] });
  assert.deepEqual(match('北科盒子', '   '), { kind: 'literal', ranges: [] });
  assert.equal(match('', 'xji6n'), null);
  assert.equal(match('😀🎉', 'xji6n'), null);
  assert.equal(kind('😀螺絲🎉', 'xji6n'), 'phonetic');
  assert.equal(match('螺絲', '3467'), null);
  assert.equal(match('螺絲', '6'), null);
  assert.equal(match('螺絲', ';;;;////'), null);
});

test('長字串與長查詢不會組合爆炸', () => {
  const text = '行樂重長'.repeat(500);
  const query = 'c;6'.repeat(60) + '~';
  const start = performance.now();
  assert.equal(match(text, query), null);
  assert.ok(performance.now() - start < 200);
});

test('內建資料帶有來源與授權聲明', () => {
  assert.match(DICT_DATA, /^# Readings derived from McBopomofo/);
  assert.match(DICT_DATA, /Copyright \(c\) 2011-2026 Mengjuei Hsieh et al\./);
  assert.match(DICT_DATA, /Permission is hereby granted, free of charge/);
  assert.match(DICT_DATA, /Copyright \(c\) 1999 Computer Systems and Communication Lab/);
  assert.match(DICT_DATA, /Neither the name of the TaBE Project/);
});
