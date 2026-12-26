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

function run<T>(
  items: readonly T[],
  fieldsOf: readonly (readonly Field[])[],
  query: string,
  mode: PhoneticMode,
  limit: number,
): SearchResult<T>[] {
  const parsed = parseQuery(query);
  if (parsed.tokens.length === 0) {
    return items
      .slice(0, limit)
      .map((item, index) => ({ item, index, kind: 'literal' as const, matches: [] }));
  }

  const scan = (phonetic: boolean) => {
    const hits: Hit[] = [];
    for (let index = 0; index < fieldsOf.length; index++) {
      const hit = matchItem(fieldsOf[index] as readonly Field[], index, parsed, phonetic);
      if (hit) hits.push(hit);
    }
    return hits;
  };

  let hits = scan(mode === 'always');
  if (mode === 'fallback' && hits.length === 0) hits = scan(true);

  hits.sort(
    (a, b) =>
      a.worst - b.worst ||
      a.spread - b.spread ||
      a.total - b.total ||
      b.weight - a.weight ||
      a.position - b.position ||
      a.index - b.index,
  );

  return hits.slice(0, limit).map((hit) => ({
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
  const specs = resolveKeys(options?.keys);
  const fieldsOf = items.map((item) => collectFields(item, specs));
  return run(items, fieldsOf, query, options?.phonetic ?? 'fallback', options?.limit ?? Infinity);
}

/**
 * 預先處理一份清單，之後可以重複搜尋而不必每次重新處理，適合數萬筆以上、逐鍵搜尋的情況。
 *
 * 建立時會讀取一次每個項目的欄位；之後清單或項目內容有變動時，請重新呼叫 `createSearcher()`。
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
  const fieldsOf = snapshot.map((item) => collectFields(item, specs));
  const defaultMode = options?.phonetic ?? 'fallback';
  return {
    size: snapshot.length,
    search(query, searchOptions) {
      return run(snapshot, fieldsOf, query, searchOptions?.phonetic ?? defaultMode, searchOptions?.limit ?? Infinity);
    },
  };
}
