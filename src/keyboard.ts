/**
 * 大千式（標準）注音鍵盤配置。
 * 每個鍵對應一個注音符號或聲調；一聲以空白鍵表示，不在表內。
 */

/** 槽位：聲母、介音、韻母、聲調。與輸入法組字區的四個位置相同。 */
export const SLOT_INITIAL = 0;
export const SLOT_MEDIAL = 1;
export const SLOT_FINAL = 2;
export const SLOT_TONE = 3;

const LAYOUT: readonly (readonly [key: string, symbol: string, slot: number])[] = [
  ['1', 'ㄅ', 0], ['q', 'ㄆ', 0], ['a', 'ㄇ', 0], ['z', 'ㄈ', 0],
  ['2', 'ㄉ', 0], ['w', 'ㄊ', 0], ['s', 'ㄋ', 0], ['x', 'ㄌ', 0],
  ['e', 'ㄍ', 0], ['d', 'ㄎ', 0], ['c', 'ㄏ', 0],
  ['r', 'ㄐ', 0], ['f', 'ㄑ', 0], ['v', 'ㄒ', 0],
  ['5', 'ㄓ', 0], ['t', 'ㄔ', 0], ['g', 'ㄕ', 0], ['b', 'ㄖ', 0],
  ['y', 'ㄗ', 0], ['h', 'ㄘ', 0], ['n', 'ㄙ', 0],
  ['u', 'ㄧ', 1], ['j', 'ㄨ', 1], ['m', 'ㄩ', 1],
  ['8', 'ㄚ', 2], ['i', 'ㄛ', 2], ['k', 'ㄜ', 2], [',', 'ㄝ', 2],
  ['9', 'ㄞ', 2], ['o', 'ㄟ', 2], ['l', 'ㄠ', 2], ['.', 'ㄡ', 2],
  ['0', 'ㄢ', 2], ['p', 'ㄣ', 2], [';', 'ㄤ', 2], ['/', 'ㄥ', 2], ['-', 'ㄦ', 2],
  ['6', 'ˊ', 3], ['3', 'ˇ', 3], ['4', 'ˋ', 3], ['7', '˙', 3],
];

const symbolToKey = new Map<string, string>();
const keyToSymbol = new Map<string, string>();
const keySlot = new Map<string, number>();
for (const [key, symbol, slot] of LAYOUT) {
  symbolToKey.set(symbol, key);
  keyToSymbol.set(key, symbol);
  keySlot.set(key, slot);
}

/** 注音符號或聲調記號 → 大千鍵；不是注音符號時回傳 undefined。 */
export function keyOfSymbol(symbol: string): string | undefined {
  return symbolToKey.get(symbol);
}

/** 大千鍵 → 注音符號或聲調記號。 */
export function symbolOfKey(key: string): string | undefined {
  return keyToSymbol.get(key);
}

/** 鍵所屬的槽位（0 聲母、1 介音、2 韻母、3 聲調）；不是注音鍵時回傳 -1。 */
export function slotOfKey(key: string): number {
  return keySlot.get(key) ?? -1;
}

export function isToneKey(ch: string | undefined): boolean {
  return ch === '3' || ch === '4' || ch === '6' || ch === '7';
}

/** 把鍵位字串轉回注音符號，供除錯與展示使用；不認得的字元原樣保留。 */
export function keysToZhuyin(keys: string): string {
  let out = '';
  for (const ch of keys) out += keyToSymbol.get(ch) ?? ch;
  return out;
}
