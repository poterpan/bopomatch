import { readingsOf, readingsOfCode, type Reading } from './dictionary.ts';
import { isToneKey } from './keyboard.ts';
import { hasLooseTail, imeCanonical, normalizeText, tokenize } from './normalize.ts';

/**
 * 匹配種類，由好到差：
 * - `literal`：原文（忽略大小寫與全半形）包含查詢。
 * - `phonetic`：以注音鍵位或注音符號匹配，所有音節完整。
 * - `partial`：注音匹配，但最後一個音節還沒打完。
 * - `corrected`：照輸入法組字區的規則解讀後才匹配（不照順序按鍵、同槽位覆蓋、
 *   結尾音節先按了介音或韻母）。
 * - `homophone`：查詢裡的中文字與目標同音不同字（輸入法選到同音的錯字，例如「顆技」對「科技」）。
 *
 * 之後的版本可能新增種類，判斷時請保留預設分支，不要假設只有這幾種。
 */
export type MatchKind = 'literal' | 'phonetic' | 'partial' | 'corrected' | 'homophone';

/** 原始字串中的命中範圍，UTF-16 索引，`[start, end)`。 */
export type Range = [start: number, end: number];

export interface Match {
  /** 各個 token 中最差的匹配種類。 */
  kind: MatchKind;
  /** 命中範圍，已排序並合併重疊。可直接用於高亮。 */
  ranges: Range[];
}

export interface MatchOptions {
  /**
   * 是否啟用注音匹配。
   * - `'always'`（預設）：原文沒命中時嘗試注音匹配。
   * - `'off'`：只做原文匹配。
   */
  phonetic?: 'always' | 'off';
}

export const TIER_LITERAL = 0;
export const TIER_PHONETIC = 1;
export const TIER_PARTIAL = 2;
export const TIER_CORRECTED = 3;
export const TIER_HOMOPHONE = 4;
export const KINDS: readonly MatchKind[] = ['literal', 'phonetic', 'partial', 'corrected', 'homophone'];

/**
 * 預處理過的目標字串。原始字串的每個字元（code point）是一個「單位」。
 */
export interface Prepared {
  text: string;
  /** 各單位正規化後的原文串接，供原文比對。 */
  norm: string;
  /** 單位數。 */
  size: number;
  /**
   * 各單位正規化後的原文；空白一律是 `' '`。通常一個字元，相容字元可能展開成多個。
   * 每個單位都剛好對應 norm 的一個字元時為 null（直接用 norm）。
   */
  lits: string[] | null;
  /** 各單位的讀音；不是漢字或查無讀音時為 undefined。單位與 norm 一對一時為 null（直接以字碼查表）。 */
  readings: (readonly Reading[] | undefined)[] | null;
  /** norm 的每個索引屬於第幾個單位；一對一時為 null。 */
  unitAt: number[] | null;
}

// 只含可見 ASCII、空白與 CJK 基本區的字串：轉小寫即完成正規化，單位與字元一對一
const PLAIN = /^[\x20-\x7e\u4e00-\u9fff]*$/;

const litCache = new Map<string, string>();

/** 非 ASCII、非 CJK 基本區字元的正規化結果（全形英數、注音符號、相容字元等），有上限的快取。 */
function normalizeChar(ch: string): string {
  let lit = litCache.get(ch);
  if (lit === undefined) {
    lit = normalizeText(ch);
    if (lit !== '' && lit.trim() === '') lit = ' ';
    if (litCache.size >= 4096) litCache.clear();
    litCache.set(ch, lit);
  }
  return lit;
}

export function prepare(text: string): Prepared {
  if (PLAIN.test(text)) {
    return { text, norm: text.toLowerCase(), size: text.length, lits: null, readings: null, unitAt: null };
  }
  // 次快路徑：其餘字元（全形標點、注音符號等）正規化後仍是一個字元，單位與字元仍一對一
  fast: {
    let norm = '';
    let from = 0;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if ((code >= 0x20 && code <= 0x7e) || (code >= 0x4e00 && code <= 0x9fff)) continue;
      if (code >= 0xd800 && code <= 0xdfff) break fast;
      const lit = normalizeChar(text[i] as string);
      if (lit.length !== 1) break fast;
      // 原字自己有讀音（以 addReadings 補上的相容字等）：改走完整路徑，才會用到原字的讀音
      if (lit !== text[i] && readingsOf(text[i] as string)) break fast;
      // 基本區以外卻有讀音的少數字（例如 〇）：改走完整路徑，才查得到讀音
      const litCode = lit.charCodeAt(0);
      if ((litCode < 0x4e00 || litCode > 0x9fff) && litCode > 0x7e && readingsOf(lit)) break fast;
      norm += text.slice(from, i) + lit;
      from = i + 1;
    }
    norm = (norm + text.slice(from)).toLowerCase();
    return { text, norm, size: text.length, lits: null, readings: null, unitAt: null };
  }
  const lits: string[] = [];
  const readings: (readonly Reading[] | undefined)[] = [];
  let norm = '';
  let simple = true;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    let lit: string;
    if (code < 0x80) {
      if (code >= 0x41 && code <= 0x5a) lit = String.fromCharCode(code + 32);
      else if (code === 0x20 || (code >= 0x09 && code <= 0x0d)) lit = ' ';
      else lit = ch;
      readings.push(undefined);
    } else if (code >= 0x4e00 && code <= 0x9fff) {
      lit = ch;
      readings.push(readingsOf(ch));
    } else {
      lit = normalizeChar(ch);
      readings.push(readingsOf(ch) ?? (lit !== ch ? readingsOf(lit) : undefined));
    }
    if (lit.length !== 1) simple = false;
    lits.push(lit);
    norm += lit;
  }
  let unitAt: number[] | null = null;
  if (!simple) {
    const map: number[] = [];
    lits.forEach((lit, unit) => {
      for (let i = 0; i < lit.length; i++) map.push(unit);
    });
    unitAt = map;
  }
  return { text, norm, size: lits.length, lits, readings, unitAt };
}

/** 一段查詢的匹配結果；start、end 是單位索引。 */
export interface SpanMatch {
  tier: number;
  start: number;
  end: number;
}

/**
 * 以注音鍵位比對：從每個起點出發，逐字推進「查詢已消耗到第幾個鍵」的狀態集合。
 * 每個字可以用原文或任一讀音消耗查詢，所以多音字不會造成組合爆炸。
 *
 * 查詢中的空白有兩種意義：接在沒打聲調的音節後面是一聲（該讀音必須是一聲），
 * 其他位置只是分隔。
 *
 * `loose` 為 true 時，結尾未完成的音節不必從頭對起：只要已按下的鍵都在該讀音裡就算
 * （先按了介音或韻母、聲母還沒按），但前面必須已經對上至少一個字。
 *
 * `homophone` 為 true 時，查詢裡的中文字可以對上同音（含聲調）的另一個字；
 * 這樣的命中至少要涵蓋兩個字，單一個字的同音太寬鬆。
 *
 * 回傳單位範圍與是否為未完成音節；沒有命中回傳 null。
 */
function matchPhonetic(
  prep: Prepared,
  q: string,
  loose = false,
  homophone = false,
): { start: number; end: number; partial: boolean } | null {
  const { lits, norm, readings } = prep;
  const n = prep.size;
  const qn = q.length;
  const first = q.charCodeAt(0);
  const firstReadings = homophone ? readingsOfCode(first) : undefined;
  let partial: { start: number; end: number; partial: boolean } | null = null;
  for (let s = 0; s < n; s++) {
    // 起點必須能消耗查詢的第一個鍵：原文相同，或某個讀音以它開頭
    const startLit = lits ? (lits[s] as string) : (norm[s] as string);
    if (startLit.charCodeAt(0) !== first) {
      const startReadings = readings ? readings[s] : readingsOfCode(norm.charCodeAt(s));
      if (!startReadings) continue;
      let possible = false;
      for (const reading of startReadings) {
        if (reading.base.charCodeAt(0) === first || firstReadings?.includes(reading)) {
          possible = true;
          break;
        }
      }
      if (!possible) continue;
    }
    // 狀態 = 已消耗鍵數 * 4 + 是否用過同音字 * 2 + 是否用過讀音
    let current: number[] = [0];
    for (let i = s; i < n && current.length > 0; i++) {
      const lit = lits ? (lits[i] as string) : (norm[i] as string);
      if (lit === ' ') continue; // 目標中的空白可以跨過
      const unitReadings = readings ? readings[i] : readingsOfCode(norm.charCodeAt(i));
      const next: number[] = [];
      for (const state of current) {
        const offset = state >> 2;
        const flags = state & 3;
        if (lit !== '' && q.startsWith(lit, offset)) {
          let end = offset + lit.length;
          if (q[end] === ' ') end++;
          if (end === qn) {
            if (flags & 1 && (!(flags & 2) || i > s)) return { start: s, end: i + 1, partial: false };
          } else if (!next.includes(end * 4 + flags)) {
            next.push(end * 4 + flags);
          }
        }
        if (!unitReadings) continue;
        if (homophone) {
          // 查詢的這個字與目標的這個字不同，但有相同的讀音
          const queryReadings = readingsOfCode(q.charCodeAt(offset));
          if (queryReadings && q[offset] !== lit && queryReadings.some((r) => unitReadings.includes(r))) {
            let end = offset + 1;
            if (q[end] === ' ') end++;
            if (end === qn) {
              if (i > s) return { start: s, end: i + 1, partial: false };
            } else if (!next.includes(end * 4 + 3)) {
              next.push(end * 4 + 3);
            }
          }
        }
        let rest: string | undefined;
        for (const reading of unitReadings) {
          const base = reading.base;
          if (q.startsWith(base, offset)) {
            let end = offset + base.length;
            // 連續的聲調鍵以最後一個為準（輸入法裡可以再按一次聲調改寫）
            let toneEnd = end;
            while (toneEnd < qn && isToneKey(q[toneEnd])) toneEnd++;
            if (toneEnd > end) {
              if (q[toneEnd - 1] !== reading.tone) continue;
              end = toneEnd;
              if (q[end] === ' ') end++;
            } else if (q[end] === ' ') {
              if (reading.tone !== '') continue; // 空白鍵 = 一聲
              end++;
            }
            if (end === qn) {
              if (!(flags & 2) || i > s) return { start: s, end: i + 1, partial: false };
            } else if (!next.includes(end * 4 + (flags | 1))) {
              next.push(end * 4 + (flags | 1));
            }
          } else if (!partial && !(flags & 2) && qn - offset < base.length) {
            rest ??= q.slice(offset);
            if (
              base.startsWith(rest) ||
              (loose &&
                offset > 0 &&
                base.includes(rest[0] as string) &&
                (rest.length === 1 || (rest[1] !== rest[0] && base.includes(rest[1] as string))))
            ) {
              partial = { start: s, end: i + 1, partial: true };
            }
          }
        }
      }
      current = next;
    }
  }
  return partial;
}

/** 一段要比對的查詢，以及它經輸入法組字規則重排後的樣子（每次查詢只算一次）。 */
export interface Needle {
  q: string;
  /** 重排後的鍵位；與 q 相同時為 null。 */
  canonical: string | null;
  /** 結尾是否有可以寬鬆比對的未完成音節。 */
  loose: boolean;
  /** 是否含有詞庫裡的中文字（才需要嘗試同音字比對）。 */
  hasHan: boolean;
}

export function toNeedle(q: string): Needle {
  const canonical = imeCanonical(q);
  let hasHan = false;
  for (let i = 0; i < q.length && !hasHan; i++) hasHan = readingsOfCode(q.charCodeAt(i)) !== undefined;
  return { q, canonical, loose: hasLooseTail(canonical ?? q), hasHan };
}

/**
 * 比對一段查詢（單一 token，或以單一空白相接的整串）。
 * @param allowPhonetic 原文沒命中時是否嘗試注音匹配。
 */
export function matchSpan(prep: Prepared, needle: Needle, allowPhonetic: boolean): SpanMatch | null {
  const { q } = needle;
  const index = prep.norm.indexOf(q);
  if (index >= 0) {
    const last = index + q.length - 1;
    return {
      tier: TIER_LITERAL,
      start: prep.unitAt ? (prep.unitAt[index] as number) : index,
      end: (prep.unitAt ? (prep.unitAt[last] as number) : last) + 1,
    };
  }
  if (!allowPhonetic) return null;
  const direct = matchPhonetic(prep, q);
  if (direct && !direct.partial) return { tier: TIER_PHONETIC, start: direct.start, end: direct.end };
  if (direct) return { tier: TIER_PARTIAL, start: direct.start, end: direct.end };
  if (needle.canonical || needle.loose) {
    const corrected = matchPhonetic(prep, needle.canonical ?? q, needle.loose);
    if (corrected) return { tier: TIER_CORRECTED, start: corrected.start, end: corrected.end };
  }
  if (needle.hasHan) {
    const similar = matchPhonetic(prep, needle.canonical ?? q, false, true);
    if (similar && !similar.partial) return { tier: TIER_HOMOPHONE, start: similar.start, end: similar.end };
  }
  return null;
}

/** 解析後的查詢。 */
export interface Query {
  tokens: Needle[];
  /** token 以單一空白相接的整串；只有一個 token 時與它相同。 */
  phrase: Needle;
}

export function parseQuery(query: string): Query {
  const tokens = tokenize(query);
  const needles = tokens.map(toNeedle);
  return { tokens: needles, phrase: needles.length === 1 ? (needles[0] as Needle) : toNeedle(tokens.join(' ')) };
}

/** 把單位範圍換算成原始字串的 UTF-16 範圍，排序並合併重疊。 */
export function toRanges(prep: Prepared, matches: readonly SpanMatch[]): Range[] {
  const { text } = prep;
  let offsets: number[] | null = null;
  if (text.length !== prep.size) {
    // 含補充平面字元：單位索引與 UTF-16 索引不同，需要換算
    offsets = [];
    let pos = 0;
    for (const ch of text) {
      offsets.push(pos);
      pos += ch.length;
    }
    offsets.push(pos);
  }
  const ranges: Range[] = matches
    .map((m): Range => (offsets ? [offsets[m.start] as number, offsets[m.end] as number] : [m.start, m.end]))
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: Range[] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push(range);
  }
  return merged;
}

/**
 * 判斷 `text` 是否符合 `query`，符合時回傳匹配種類與命中範圍，否則回傳 `null`。
 *
 * 查詢可以是原文、大千鍵位（`xji6n`）、注音符號（`ㄌㄨㄛˊㄙ`）或混合；
 * 以空白分隔的每個 token 都必須命中。空查詢視為符合。
 *
 * 單一字串無法分辨 `m6` 是型號還是「魚」的注音。要搜尋一份清單時請用 `search()`，
 * 它在清單裡有原文結果時不會用注音解讀。
 */
export function match(text: string, query: string, options?: MatchOptions): Match | null {
  const parsed = parseQuery(query);
  const { tokens } = parsed;
  if (tokens.length === 0) return { kind: 'literal', ranges: [] };
  const phonetic = options?.phonetic !== 'off';
  const prep = prepare(text);

  // 整串連續命中（多個 token 時；空白可能是一聲的按鍵）
  let phrase: SpanMatch | null = null;
  if (tokens.length > 1) {
    phrase = matchSpan(prep, parsed.phrase, phonetic);
    if (phrase && phrase.tier <= TIER_PHONETIC) {
      return { kind: KINDS[phrase.tier] as MatchKind, ranges: toRanges(prep, [phrase]) };
    }
  }

  // 每個 token 各自命中。單一鍵的 token 只有在還有其他 token 時才做注音解讀
  // （例如「資訊」打成 `y vmp4`，其中 `y` 是一聲的 ㄗ）。
  const found: SpanMatch[] = [];
  let worst = TIER_LITERAL;
  for (const token of tokens) {
    const m = matchSpan(prep, token, phonetic && (token.q.length >= 2 || tokens.length > 1));
    if (!m) {
      worst = Infinity;
      break;
    }
    if (m.tier > worst) worst = m.tier;
    found.push(m);
  }
  if (phrase && phrase.tier <= worst) {
    return { kind: KINDS[phrase.tier] as MatchKind, ranges: toRanges(prep, [phrase]) };
  }
  if (worst === Infinity) return null;
  return { kind: KINDS[worst] as MatchKind, ranges: toRanges(prep, found) };
}
