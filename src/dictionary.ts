import { DICT_DATA } from './data.generated.ts';
import { isToneKey } from './keyboard.ts';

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

function decode(): (Reading[] | undefined)[] {
  const result: (Reading[] | undefined)[] = new Array(CJK_END - CJK_START + 1);
  for (const line of DICT_DATA.split('\n')) {
    if (line.charCodeAt(0) === 0x23) continue; // # 起始的行是來源與授權聲明
    const space = line.indexOf(' ');
    const keys = line.slice(0, space);
    const last = keys[keys.length - 1];
    const reading: Reading = isToneKey(last)
      ? { base: keys.slice(0, -1), tone: last as string }
      : { base: keys, tone: '' };
    for (const ch of line.slice(space + 1)) {
      const code = ch.charCodeAt(0);
      if (ch.length === 1 && code >= CJK_START && code <= CJK_END) {
        const list = result[code - CJK_START];
        if (list) list.push(reading);
        else result[code - CJK_START] = [reading];
      } else {
        const list = others.get(ch);
        if (list) list.push(reading);
        else others.set(ch, [reading]);
      }
    }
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
