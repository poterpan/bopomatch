import { dictionaryVersion, forEachEntry, readingsOfCode, type Reading } from './dictionary.ts';
import { isToneKey } from './keyboard.ts';
import {
  KINDS,
  matchSpan,
  parseQuery,
  prepare,
  TIER_LITERAL,
  TIER_PHONETIC,
  toRanges,
  type MatchKind,
  type Needle,
  type Prepared,
  type Query,
  type Range,
  type SpanMatch,
} from './match.ts';

/** 欄位值：字串、數字、字串陣列，或沒有值。 */
export type FieldValue = string | number | readonly (string | number)[] | null | undefined;

/** 欄位的來源：屬性名稱，或自訂取值函式。 */
export type SearchKeySource<T> = (keyof T & string) | ((item: T) => FieldValue);

/** 帶設定的欄位。 */
export interface SearchKeyOptions<T> {
  key: SearchKeySource<T>;
  /**
   * 權重，預設 1。匹配種類相同時，命中權重較高欄位的項目排在前面。
   * 權重不會讓較差的匹配種類超前：原文命中永遠排在注音命中之前。
   */
  weight?: number;
  /** 設為 `false` 時這個欄位只做原文匹配，適合貨號、代碼這類不會用注音輸入的欄位。預設 `true`。 */
  phonetic?: boolean;
}

/** 要搜尋的欄位：屬性名稱、取值函式，或帶設定的物件。 */
export type SearchKey<T> = SearchKeySource<T> | SearchKeyOptions<T>;

/** 注音匹配的啟用時機。 */
export type PhoneticMode = 'fallback' | 'always' | 'off';

export interface SearchOptions<T> {
  /** 要搜尋的欄位。省略時 `items` 必須是字串陣列。 */
  keys?: readonly SearchKey<T>[];
  /**
   * 注音匹配的啟用時機：
   * - `'fallback'`（預設）：清單裡有項目以原文符合整個查詢時，只回傳原文結果；
   *   完全沒有原文結果時才用注音解讀。搜尋 `M6` 只會出現含 M6 的項目，不會混入「魚」。
   * - `'always'`：原文結果之後，一律附上注音解讀的結果。
   * - `'off'`：只做原文匹配。
   */
  phonetic?: PhoneticMode;
  /** 最多回傳幾筆。 */
  limit?: number;
}

export interface FieldMatch {
  /** 欄位名稱；以函式取值或直接搜尋字串陣列時為 `keys` 中的索引。 */
  key: string | number;
  /** 命中的欄位文字。 */
  text: string;
  /** 該欄位文字中的命中範圍，UTF-16 索引。 */
  ranges: Range[];
}

export interface SearchResult<T> {
  item: T;
  /** 在原始 `items` 中的索引。 */
  index: number;
  /** 各個 token 中最差的匹配種類。 */
  kind: MatchKind;
  /** 有命中的欄位。 */
  matches: FieldMatch[];
}

/** 預先處理好的清單，可以重複搜尋。 */
export interface Searcher<T> {
  /** 搜尋。行為與 `search()` 相同，但不必每次重新處理清單。 */
  search(query: string, options?: { phonetic?: PhoneticMode; limit?: number }): SearchResult<T>[];
  /** 清單的筆數。 */
  readonly size: number;
}

interface Field {
  key: string | number;
  prep: Prepared;
  weight: number;
  phonetic: boolean;
}

interface Hit {
  index: number;
  /** 各 token 中最差的等級。 */
  worst: number;
  /** 0 = 整串連續命中或只有一個 token；1 = 各 token 分散命中。 */
  spread: number;
  /** 各 token 等級的總和。 */
  total: number;
  /** 命中欄位的平均權重。 */
  weight: number;
  /** 0 = 命中範圍就是整個欄位；1 = 從欄位開頭命中；2 = 其他。 */
  position: number;
  perField: Map<Field, SpanMatch[]>;
}

interface KeySpec<T> {
  name: string | number;
  get: (item: T) => unknown;
  weight: number;
  phonetic: boolean;
}

function resolveKeys<T>(keys: readonly SearchKey<T>[] | undefined): KeySpec<T>[] | null {
  if (!keys) return null;
  return keys.map((entry, i) => {
    const options: SearchKeyOptions<T> = typeof entry === 'object' ? entry : { key: entry };
    const source = options.key;
    return {
      name: typeof source === 'function' ? i : source,
      get: typeof source === 'function' ? source : (item: T) => (item as Record<string, unknown>)[source],
      weight: options.weight ?? 1,
      phonetic: options.phonetic !== false,
    };
  });
}

function collectFields<T>(item: T, specs: KeySpec<T>[] | null): Field[] {
  const fields: Field[] = [];
  const add = (key: string | number, value: unknown, weight: number, phonetic: boolean) => {
    if (typeof value === 'number') value = String(value);
    if (typeof value === 'string' && value !== '') fields.push({ key, prep: prepare(value), weight, phonetic });
  };
  if (!specs) {
    if (typeof item !== 'string' && typeof item !== 'number') {
      throw new TypeError('bopomatch: items 不是字串陣列時，必須以 options.keys 指定要搜尋的欄位');
    }
    add(0, item, 1, true);
    return fields;
  }
  for (const spec of specs) {
    const value = spec.get(item);
    if (Array.isArray(value)) for (const v of value) add(spec.name, v, spec.weight, spec.phonetic);
    else add(spec.name, value, spec.weight, spec.phonetic);
  }
  return fields;
}

const positionOf = (prep: Prepared, m: SpanMatch) => (m.start !== 0 ? 2 : m.end === prep.size ? 0 : 1);

interface Best {
  match: SpanMatch;
  field: Field;
  position: number;
}

/** 在各欄位中找某段查詢的最佳命中：等級低者優先，其次是權重、位置。 */
function bestInFields(fields: readonly Field[], q: Needle, phonetic: boolean): Best | null {
  let best: Best | null = null;
  for (const field of fields) {
    const m = matchSpan(field.prep, q, phonetic && field.phonetic);
    if (!m) continue;
    const position = positionOf(field.prep, m);
    if (
      !best ||
      m.tier < best.match.tier ||
      (m.tier === best.match.tier &&
        (field.weight > best.field.weight || (field.weight === best.field.weight && position < best.position)))
    ) {
      best = { match: m, field, position };
    }
  }
  return best;
}

function matchItem(fields: readonly Field[], index: number, query: Query, phonetic: boolean): Hit | null {
  const { tokens } = query;

  // 整串在同一個欄位連續命中（多個 token 時；空白可能是一聲的按鍵）
  const phrase = tokens.length > 1 ? bestInFields(fields, query.phrase, phonetic) : null;
  const phraseHit = (): Hit | null =>
    phrase && {
      index,
      worst: phrase.match.tier,
      spread: 0,
      total: phrase.match.tier,
      weight: phrase.field.weight,
      position: phrase.position,
      perField: new Map([[phrase.field, [phrase.match]]]),
    };
  if (phrase && phrase.match.tier <= TIER_PHONETIC) return phraseHit();

  // 每個 token 各自命中，可以落在不同欄位。
  // 單一鍵的 token 只有在還有其他 token 時才做注音解讀（例如 `y vmp4` 的 `y`）。
  const perField = new Map<Field, SpanMatch[]>();
  let worst = TIER_LITERAL;
  let total = 0;
  let weight = 0;
  let position = 2;
  for (const token of tokens) {
    const best = bestInFields(fields, token, phonetic && (token.q.length >= 2 || tokens.length > 1));
    if (!best) return phraseHit();
    if (best.match.tier > worst) worst = best.match.tier;
    total += best.match.tier;
    weight += best.field.weight;
    if (tokens.length === 1) position = best.position;
    const list = perField.get(best.field);
    if (list) list.push(best.match);
    else perField.set(best.field, [best.match]);
  }
  if (phrase && phrase.match.tier <= worst) return phraseHit();
  return {
    index,
    worst,
    spread: tokens.length > 1 ? 1 : 0,
    total,
    weight: weight / tokens.length,
    position,
    perField,
  };
}

const compareHits = (a: Hit, b: Hit) =>
  a.worst - b.worst ||
  a.spread - b.spread ||
  a.total - b.total ||
  b.weight - a.weight ||
  a.position - b.position ||
  a.index - b.index;

/** `limit` 選項：沒給是不限；不是正數（0、負數、NaN）一律視為 0。小數無條件捨去。 */
const limitOf = (value: number | undefined) => (value === undefined ? Infinity : value >= 1 ? Math.floor(value) : 0);

/** 取出排序後的前 `limit` 筆。筆數遠多於 limit 時不必整批排序，只維護目前最好的 limit 筆。 */
function best(hits: Hit[], limit: number): Hit[] {
  if (limit === 0) return [];
  if (hits.length <= limit || hits.length < 64) return hits.sort(compareHits).slice(0, limit);
  const top: Hit[] = [];
  for (const hit of hits) {
    if (top.length === limit && compareHits(hit, top[limit - 1] as Hit) >= 0) continue;
    let low = 0;
    let high = top.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (compareHits(hit, top[mid] as Hit) < 0) high = mid;
      else low = mid + 1;
    }
    top.splice(low, 0, hit);
    if (top.length > limit) top.pop();
  }
  return top;
}

/** 把命中依匹配品質排序後轉成對外的結果。 */
function finish<T>(items: readonly T[], hits: Hit[], limit: number): SearchResult<T>[] {
  return best(hits, limit).map((hit) => ({
    item: items[hit.index] as T,
    index: hit.index,
    kind: KINDS[hit.worst] as MatchKind,
    matches: [...hit.perField].map(([field, found]) => ({
      key: field.key,
      text: field.prep.text,
      ranges: toRanges(field.prep, found),
    })),
  }));
}

const everything = <T>(items: readonly T[], limit: number): SearchResult<T>[] =>
  items.slice(0, limit).map((item, index) => ({ item, index, kind: 'literal' as const, matches: [] }));

/**
 * 在清單中搜尋符合 `query` 的項目，依匹配品質排序，同等級維持原本的順序。不會修改 `items`。
 *
 * 排序依序比較：匹配種類（原文 > 完整注音 > 未完成音節 > 重排修正 > 同音字）、
 * 整串連續命中優先於分散命中、欄位權重、命中整個欄位優先於從開頭命中再優先於其他位置。
 *
 * 查詢以空白分隔成多個 token，每個 token 都要在某個欄位命中（可以是不同欄位）。
 * 空查詢回傳全部項目。
 *
 * 每次呼叫都會重新處理整份清單；清單很大又要逐鍵搜尋時，改用 `createSearcher()`。
 */
export function search<T>(
  items: readonly T[],
  query: string,
  options?: SearchOptions<T>,
): SearchResult<T>[] {
  const mode = options?.phonetic ?? 'fallback';
  const limit = limitOf(options?.limit);
  const parsed = parseQuery(query);
  if (parsed.tokens.length === 0) return everything(items, limit);

  const specs = resolveKeys(options?.keys);
  const fieldsOf = items.map((item) => collectFields(item, specs));
  const scan = (phonetic: boolean) => {
    const hits: Hit[] = [];
    for (let index = 0; index < fieldsOf.length; index++) {
      const hit = matchItem(fieldsOf[index] as Field[], index, parsed, phonetic);
      if (hit) hits.push(hit);
    }
    return hits;
  };
  let hits = scan(mode === 'always');
  if (mode === 'fallback' && hits.length === 0) hits = scan(true);
  return finish(items, hits, limit);
}

// ---------- createSearcher：以字為單位的倒排索引 ----------

/** 由詞庫衍生的查表：某個音節有哪些字、與某個讀音同音的有哪些字。詞庫變動時重建。 */
interface PhoneticTables {
  version: number;
  bases: string[];
  codesOfBase: Map<string, number[]>;
  /** 音節（不含調）→ 聲調鍵（一聲為空字串）→ 字碼。 */
  codesOfTone: Map<string, Map<string, number[]>>;
  codesOfReading: Map<Reading, number[]>;
}
let tables: PhoneticTables | undefined;

function phoneticTables(): PhoneticTables {
  if (tables && tables.version === dictionaryVersion()) return tables;
  const codesOfBase = new Map<string, number[]>();
  const codesOfTone = new Map<string, Map<string, number[]>>();
  const codesOfReading = new Map<Reading, number[]>();
  forEachEntry((code, readings) => {
    for (const reading of readings) {
      const sameReading = codesOfReading.get(reading);
      if (sameReading) sameReading.push(code);
      else codesOfReading.set(reading, [code]);
      let tones = codesOfTone.get(reading.base);
      if (!tones) codesOfTone.set(reading.base, (tones = new Map()));
      const sameTone = tones.get(reading.tone);
      if (sameTone) sameTone.push(code);
      else tones.set(reading.tone, [code]);
      const sameBase = codesOfBase.get(reading.base);
      if (!sameBase) codesOfBase.set(reading.base, [code]);
      else if (sameBase[sameBase.length - 1] !== code) sameBase.push(code);
    }
  });
  tables = {
    version: dictionaryVersion(),
    bases: [...codesOfBase.keys()],
    codesOfBase,
    codesOfTone,
    codesOfReading,
  };
  return tables;
}

/** 命中的第一個字的一種可能：這些字碼之一，接著要比對剩下的查詢。 */
interface Lead {
  codes: readonly number[];
  rest: string;
}

/** 一段鍵位的第一個單位有哪些可能：原文、某個讀音整個吃掉開頭、讀音只打了前幾鍵、同音字。 */
function leads(variant: string, hasHan: boolean, t: PhoneticTables): Lead[] {
  const afterSpace = (index: number) => variant.slice(variant[index] === ' ' ? index + 1 : index);
  const out: Lead[] = [{ codes: [variant.charCodeAt(0)], rest: afterSpace(1) }];
  for (const base of t.bases) {
    if (variant.startsWith(base)) {
      // 音節後面接著聲調鍵（以最後一個為準）或空白（一聲）時，只需要那個聲調的字
      let end = base.length;
      while (isToneKey(variant[end])) end++;
      let codes: number[] | undefined;
      if (end > base.length) codes = t.codesOfTone.get(base)?.get(variant[end - 1] as string);
      else if (variant[end] === ' ') codes = t.codesOfTone.get(base)?.get('');
      else codes = t.codesOfBase.get(base);
      if (codes) out.push({ codes, rest: afterSpace(end) });
    } else if (base.startsWith(variant)) {
      out.push({ codes: t.codesOfBase.get(base) as number[], rest: '' });
    }
  }
  if (hasHan) {
    const same = new Set<number>();
    for (const reading of readingsOfCode(variant.charCodeAt(0)) ?? []) {
      for (const code of t.codesOfReading.get(reading) as number[]) same.add(code);
    }
    if (same.size > 0) out.push({ codes: [...same], rest: afterSpace(1) });
  }
  return out;
}

interface Requirement {
  /** true：看所有欄位的字（原文命中）；false：只看可做注音匹配的欄位。 */
  anyField: boolean;
  first: readonly number[];
  second: readonly number[] | null;
}

/**
 * 一段查詢要命中，項目必須含有哪些字。回傳幾組條件，滿足任一組即可；
 * 每一組是「含有 first 之一」而且（second 不是 null 時）「也含有 second 之一」。
 * 這只是用來先篩掉不可能命中的項目，條件寧可寬鬆不可漏。
 */
function requirements(needle: Needle, phonetic: boolean, sizeOf: (code: number) => number): Requirement[] {
  const { q } = needle;
  // 原文命中（任何欄位）：必須包含查詢的每個字，取最少見的那個就夠
  let rarest = q.charCodeAt(0);
  for (let i = 1; i < q.length; i++) {
    const code = q.charCodeAt(i);
    if (code !== 0x20 && sizeOf(code) < sizeOf(rarest)) rarest = code;
  }
  const out: Requirement[] = [{ anyField: true, first: [rarest], second: null }];
  if (!phonetic) return out;
  // 注音命中（只在可做注音匹配的欄位）
  const t = phoneticTables();
  for (const variant of needle.canonical ? [q, needle.canonical] : [q]) {
    for (const lead of leads(variant, needle.hasHan, t)) {
      // 剩下的部分若可能是「先按了介音或韻母」的未完成音節，第二個字無法由開頭推得，不加條件
      if (lead.rest === '' || (needle.loose && lead.rest.length <= 2)) {
        out.push({ anyField: false, first: lead.codes, second: null });
        continue;
      }
      const second = new Set<number>();
      for (const next of leads(lead.rest, needle.hasHan, t)) for (const code of next.codes) second.add(code);
      out.push({ anyField: false, first: lead.codes, second: [...second] });
    }
  }
  return out;
}

/**
 * 預先處理一份清單，之後可以重複搜尋而不必每次重新處理，適合數萬筆以上、逐鍵搜尋的情況。
 * 結果與 `search()` 完全相同。
 *
 * 建立時會替清單建立索引（記錄每個字出現在哪些項目），搜尋時只比對可能命中的項目。
 * 清單或項目內容有變動時，請重新呼叫 `createSearcher()`；之後才呼叫 `addReadings()` 則不必，
 * 索引會在下一次搜尋時自動重建。
 *
 * @example
 * const searcher = createSearcher(products, { keys: ['sku', 'name'] });
 * searcher.search('xji6n', { limit: 20 });
 */
export function createSearcher<T>(
  items: readonly T[],
  options?: Pick<SearchOptions<T>, 'keys' | 'phonetic'>,
): Searcher<T> {
  const specs = resolveKeys(options?.keys);
  const snapshot = items.slice();
  const count = snapshot.length;
  const defaultMode = options?.phonetic ?? 'fallback';

  // 字碼 → 含有這個字的項目索引（遞增）。含有展開字元或補充平面字元的項目不進索引，一律比對。
  // 有欄位設為只做原文匹配時，另外記一份「只含可做注音匹配的欄位」的索引。
  const split = specs?.some((spec) => !spec.phonetic) ?? false;
  let postings = new Map<number, Int32Array>();
  let phoneticPostings: Map<number, Int32Array> | undefined;
  let always: number[] = [];
  let builtFor = -1;

  /** 建立索引。字的正規化與讀音會隨 addReadings 改變，所以詞庫變動後要重建。 */
  function build(): void {
    const allLists = new Map<number, number[]>();
    const phoneticLists = split ? new Map<number, number[]>() : allLists;
    const record = (lists: Map<number, number[]>, code: number, index: number) => {
      const list = lists.get(code);
      if (!list) lists.set(code, [index]);
      else if (list[list.length - 1] !== index) list.push(index);
    };
    always = [];
    for (let index = 0; index < count; index++) {
      let complex = false;
      for (const field of collectFields(snapshot[index] as T, specs)) {
        const { norm, lits } = field.prep;
        if (lits) {
          complex = true;
          continue;
        }
        for (let i = 0; i < norm.length; i++) {
          const code = norm.charCodeAt(i);
          if (code === 0x20) continue;
          record(allLists, code, index);
          if (split && field.phonetic) record(phoneticLists, code, index);
        }
      }
      if (complex) always.push(index);
    }
    const pack = (lists: Map<number, number[]>) => {
      const packed = new Map<number, Int32Array>();
      for (const [code, list] of lists) packed.set(code, Int32Array.from(list));
      lists.clear();
      return packed;
    };
    phoneticPostings = split ? pack(phoneticLists) : undefined;
    postings = pack(allLists);
    builtFor = dictionaryVersion();
  }
  build();
  const sizeOf = (code: number) => postings.get(code)?.length ?? 0;
  /** 每個項目已經滿足了前幾個 token。 */
  const satisfied = new Uint8Array(count);
  /** 兩段式條件用的記號：項目在這一輪滿足了第一段。 */
  const stamps = new Uint32Array(count);
  let stamp = 0;

  /** 每個 token 都有可能命中的項目，依索引遞增。 */
  function candidates(query: Query, phonetic: boolean): number[] {
    const { tokens } = query;
    const out: number[] = [];
    if (tokens.length > 250) {
      for (let index = 0; index < count; index++) out.push(index);
      return out;
    }
    satisfied.fill(0);
    tokens.forEach((token, t) => {
      // 整串連續比對時，最後一個 token 可能是「先按了介音或韻母」的未完成音節，
      // 它對上的字不必以這幾個鍵開頭，所以無法用它篩選
      if (phonetic && tokens.length > 1 && t === tokens.length - 1 && query.phrase.loose) {
        for (let index = 0; index < count; index++) if (satisfied[index] === t) satisfied[index] = t + 1;
        return;
      }
      // 單一鍵的 token 只有在還有其他 token 時才做注音解讀，與 matchItem 一致
      const tokenPhonetic = phonetic && (token.q.length >= 2 || tokens.length > 1);
      for (const { anyField, first, second } of requirements(token, tokenPhonetic, sizeOf)) {
        const source = anyField ? postings : (phoneticPostings ?? postings);
        if (!second) {
          for (const code of first) {
            const list = source.get(code);
            if (!list) continue;
            for (let i = 0; i < list.length; i++) {
              const index = list[i] as number;
              if (satisfied[index] === t) satisfied[index] = t + 1;
            }
          }
          continue;
        }
        if (++stamp === 0xffffffff) {
          stamps.fill(0);
          stamp = 1;
        }
        for (const code of first) {
          const list = source.get(code);
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const index = list[i] as number;
            if (satisfied[index] === t) stamps[index] = stamp;
          }
        }
        for (const code of second) {
          const list = source.get(code);
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const index = list[i] as number;
            if (stamps[index] === stamp) satisfied[index] = t + 1;
          }
        }
      }
    });
    for (const index of always) satisfied[index] = tokens.length;
    for (let index = 0; index < count; index++) if (satisfied[index] === tokens.length) out.push(index);
    return out;
  }

  return {
    size: count,
    search(query, searchOptions) {
      const mode = searchOptions?.phonetic ?? defaultMode;
      const limit = limitOf(searchOptions?.limit);
      const parsed = parseQuery(query);
      if (parsed.tokens.length === 0) return everything(snapshot, limit);
      if (builtFor !== dictionaryVersion()) build();
      const scan = (phonetic: boolean) => {
        const hits: Hit[] = [];
        for (const index of candidates(parsed, phonetic)) {
          const hit = matchItem(collectFields(snapshot[index] as T, specs), index, parsed, phonetic);
          if (hit) hits.push(hit);
        }
        return hits;
      };
      let hits = scan(mode === 'always');
      if (mode === 'fallback' && hits.length === 0) hits = scan(true);
      return finish(snapshot, hits, limit);
    },
  };
}
