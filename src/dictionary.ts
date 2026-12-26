import { DICT_DATA } from './data.generated.ts';
import { isToneKey, keyOfSymbol } from './keyboard.ts';

/** 一個讀音：不含聲調的鍵位，以及聲調鍵（一聲為空字串）。 */
export interface Reading {
  readonly base: string;
  readonly tone: string;
}

const CJK_START = 0x4e00;
const CJK_END = 0x9fff;

/** CJK 基本區的字以字碼直接索引（比雜湊查詢快），其餘少數字放在 Map。 */
let table: (Reading[] | undefined)[] | undefined;
const others = new Map<string, Reading[]>();
/** 每個音節只有一個 Reading 物件，所以「兩個字是否同音」可以直接比較物件。 */
const interned = new Map<string, Reading>();

function readingOfKeys(keys: string): Reading {
  let reading = interned.get(keys);
  if (!reading) {
    const last = keys[keys.length - 1];
    reading = isToneKey(last) ? { base: keys.slice(0, -1), tone: last as string } : { base: keys, tone: '' };
    interned.set(keys, reading);
  }
  return reading;
}

function put(target: (Reading[] | undefined)[], ch: string, reading: Reading): void {
  const code = ch.charCodeAt(0);
  if (ch.length === 1 && code >= CJK_START && code <= CJK_END) {
    const list = target[code - CJK_START];
    if (!list) target[code - CJK_START] = [reading];
    else if (!list.includes(reading)) list.push(reading);
  } else {
    const list = others.get(ch);
    if (!list) others.set(ch, [reading]);
    else if (!list.includes(reading)) list.push(reading);
  }
}

function decode(): (Reading[] | undefined)[] {
  const result: (Reading[] | undefined)[] = new Array(CJK_END - CJK_START + 1);
  for (const line of DICT_DATA.split('\n')) {
    if (line.charCodeAt(0) === 0x23) continue; // # 起始的行是來源與授權聲明
    const space = line.indexOf(' ');
    const reading = readingOfKeys(line.slice(0, space));
    for (const ch of line.slice(space + 1)) put(result, ch, reading);
  }
  return result;
}

/** 以 UTF-16 字碼查 CJK 基本區的字的讀音；其他字碼一律回傳 undefined。 */
export function readingsOfCode(code: number): readonly Reading[] | undefined {
  if (code < CJK_START || code > CJK_END) return undefined;
  return (table ??= decode())[code - CJK_START];
}

/** 查一個字的所有讀音；第一次呼叫時才解開內建資料。查無此字回傳 undefined。 */
export function readingsOf(char: string): readonly Reading[] | undefined {
  const code = char.charCodeAt(0);
  if (char.length === 1 && code >= CJK_START && code <= CJK_END) return readingsOfCode(code);
  table ??= decode();
  return others.get(char);
}

let version = 0;

/** 詞庫內容的版本，每次 addReadings 之後遞增；用來讓衍生的索引失效。 */
export function dictionaryVersion(): number {
  return version;
}

/** 走訪詞庫中所有位於基本多文種平面的字與其讀音。 */
export function forEachEntry(visit: (code: number, readings: readonly Reading[]) => void): void {
  const entries = (table ??= decode());
  for (let i = 0; i < entries.length; i++) {
    const list = entries[i];
    if (list) visit(i + CJK_START, list);
  }
  for (const [ch, list] of others) if (ch.length === 1) visit(ch.charCodeAt(0), list);
}

/** 注音字串（聲調記號可在前或後）→ 鍵位加聲調鍵；不是合法的注音時回傳 null。 */
function zhuyinToKeys(zhuyin: string): string | null {
  let base = '';
  let tone = '';
  for (const ch of zhuyin.trim()) {
    if (ch === 'ˉ') continue; // 一聲記號
    const key = keyOfSymbol(ch);
    if (!key) return null;
    if (isToneKey(key)) {
      if (tone) return null;
      tone = key;
    } else {
      base += key;
    }
  }
  return base && base.length <= 3 ? base + tone : null;
}

/**
 * 替內建詞庫補上讀音：詞庫沒收的字（罕用字、簡體字），或某個字在你的資料裡的特殊念法。
 * 只會新增，不會移除內建的讀音；對整個應用程式生效，通常在啟動時呼叫一次。
 *
 * @example
 * addReadings({ 峯: 'ㄈㄥ', 啓: 'ㄑㄧˇ', 图: 'ㄊㄨˊ', 乐: ['ㄌㄜˋ', 'ㄩㄝˋ'] });
 *
 * @param entries 字 → 注音（或多個注音）。注音以注音符號書寫，聲調記號在前在後都可以，一聲不必標。
 * @throws TypeError 鍵不是單一個字，或注音不合法。有任何一項不合法時，整批都不會加入。
 */
export function addReadings(entries: Readonly<Record<string, string | readonly string[]>>): void {
  // 先全部驗證，再一次寫入：不會只加進一半
  const pending: [char: string, keys: string][] = [];
  for (const [char, value] of Object.entries(entries)) {
    if ([...char].length !== 1) {
      throw new TypeError(`bopomatch: addReadings 的鍵必須是單一個字，收到「${char}」`);
    }
    for (const zhuyin of typeof value === 'string' ? [value] : value) {
      const keys = zhuyinToKeys(zhuyin);
      if (!keys) throw new TypeError(`bopomatch: 「${char}」的注音「${zhuyin}」不合法`);
      pending.push([char, keys]);
    }
  }
  const target = (table ??= decode());
  for (const [char, keys] of pending) put(target, char, readingOfKeys(keys));
  version++;
}
