<div align="center">

# BopoMatch

**Wrong keyboard. Right results.**<br>
A lightweight, Zhuyin-aware search matching library for JavaScript and TypeScript.

[![npm](https://img.shields.io/npm/v/bopomatch?color=cb3837&logo=npm)](https://www.npmjs.com/package/bopomatch)
[![CI](https://github.com/poterpan/bopomatch/actions/workflows/ci.yml/badge.svg)](https://github.com/poterpan/bopomatch/actions/workflows/ci.yml)
![gzip size](https://img.shields.io/badge/gzip-49%20KiB-2ea44f)
![dependencies](https://img.shields.io/badge/dependencies-0-2ea44f)
![types](https://img.shields.io/badge/types-TypeScript-3178c6?logo=typescript&logoColor=white)
[![license](https://img.shields.io/badge/license-MIT-blue)](../LICENSE)

[繁體中文](../README.md) · [Install](#install) · [Usage](#usage) · [API](#api) · [Large lists](#large-lists) · [Limitations](#limitations)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/poterpan/bopomatch/main/.github/assets/hero-en-dark.svg">
  <img src="https://raw.githubusercontent.com/poterpan/bopomatch/main/.github/assets/hero-en-light.svg" alt="Typing x j i 6 n on an English layout (Zhuyin ㄌㄨㄛˊㄙ) still finds 不鏽鋼螺絲" width="880">
</picture>

</div>

People in Taiwan type Chinese with the Zhuyin (Bopomofo) keyboard layout. When they forget to
switch input methods, a search box receives `xji6n` instead of 螺絲 and finds nothing.
BopoMatch lets your search understand those keystrokes.

It is not an input method and does not "translate" keys into Chinese. It matches the keystrokes
against **the text you already have**, so homophones, proper nouns and product names are never lost.

## Features

| | |
| --- | --- |
| **Works out of the box** | Reading data is bundled: no setup, no index, no dictionary download |
| **Keeps normal search intact** | Chinese, English, numbers and SKUs match as usual; phonetic guesses never mix into literal results |
| **Understands real typing** | Omitted tones, half-typed syllables, corrected tones, keys pressed out of order, wrong homophones |
| **Small and fast** | Zero dependencies, about 49 KiB gzipped; a few milliseconds for 3,000 items, and for a million once indexed |
| **Offline** | No network requests, no API calls, no query collection |
| **Runs anywhere** | Browsers, Node.js, Cloudflare Workers and other edge runtimes; TypeScript types included |

## Install

```sh
npm install bopomatch
```

## Usage

```ts
import { search, match } from 'bopomatch';

const products = [
  { sku: 'HW-1001', name: 'M6 不鏽鋼六角螺絲' },
  { sku: 'FS-2001', name: '海釣魚鉤 10 入' },
];

search(products, 'xji6n', { keys: ['sku', 'name'] });
// → [{ item: { sku: 'HW-1001', … }, index: 0, kind: 'phonetic',
//      matches: [{ key: 'name', text: 'M6 不鏽鋼六角螺絲', ranges: [[8, 10]] }] }]

match('不鏽鋼螺絲', 'xji6n'); // { kind: 'phonetic', ranges: [[3, 5]] }
match('不鏽鋼螺絲', 'abc');   // null
```

`search()` computes from the array you pass every time; when your data changes, just call it again.

## What it accepts

Using the target 螺絲 (ㄌㄨㄛˊ ㄙ) as an example:

| Input | Example |
| --- | --- |
| The text itself, ignoring case and full-width forms | `螺絲` |
| Dachen (standard Zhuyin) keys | `xji6n` |
| Bopomofo symbols, including text still being composed | `ㄌㄨㄛˊㄙ` |
| An unfinished last syllable | `xji6`, `xj` |
| Omitted tones | `xjin` |
| A corrected tone (the last tone key wins) | `xji46n` |
| Keys pressed out of order within a syllable, or overwritten | `jxi6n`, `xuji6n` |
| Mixed text, numbers and Zhuyin | `M6 xji6n`, `304 xjin` |
| A wrong homophone picked by the input method | `羅絲`, `螺斯` |

A typed tone must match. Characters with several readings accept any of them.

> [!NOTE]
> Out-of-order keys are more common than you might expect. Input methods silently put the
> initial, medial and final back in place, so many people type the medial first without knowing it.
> BopoMatch reads keystrokes by the same rules.

## Match kinds and ranking

Every result carries a `kind`, best first:

| `kind` | Meaning |
| --- | --- |
| `literal` | The text contains the query |
| `phonetic` | Zhuyin match with complete syllables |
| `partial` | Zhuyin match; the last syllable is unfinished |
| `corrected` | Matched after reinterpreting the keys the way an input method's composing buffer would |
| `homophone` | Chinese characters in the query sound the same as the target but differ (two or more characters, same tone) |

`search()` sorts by `kind`, then prefers a contiguous match over scattered ones and a whole-field
match over a prefix match; otherwise the original order is kept.

More kinds may be added later; keep a default branch when switching on `kind`.

## Is `m6` a model number or 魚?

The keystrokes are identical. By default `search()` returns **only literal results when the list
has any**, and falls back to Zhuyin only when it has none. Searching `M6` returns M6 products only.

| `phonetic` | Behavior |
| --- | --- |
| `'fallback'` (default) | Literal results only, when there are any |
| `'always'` | Phonetic results are appended after literal ones |
| `'off'` | Literal matching only |

`match()` sees a single string and cannot make that call, so `match('魚鉤', 'm6')` matches.
Use `search()` to filter a list.

## API

```ts
search<T>(items: readonly T[], query: string, options?: {
  keys?: SearchKey<T>[];
  phonetic?: 'fallback' | 'always' | 'off';
  limit?: number;
}): { item: T; index: number; kind: MatchKind; matches: { key; text; ranges }[] }[]

match(text: string, query: string, options?: { phonetic?: 'always' | 'off' }):
  { kind: MatchKind; ranges: [start, end][] } | null

createSearcher<T>(items: readonly T[], options?: { keys?; phonetic? }):
  { search(query: string, options?: { phonetic?; limit? }): SearchResult<T>[]; size: number }

addReadings(entries: Record<string, string | string[]>): void
```

- `keys` may be omitted for an array of strings and is required for an array of objects.
- Query parts separated by spaces must all match, possibly in different fields.
- `ranges` are UTF-16 indices `[start, end)` into the original string, ready for highlighting.
- An empty query returns every item from `search()` and matches in `match()`.

### Key options

Each entry in `keys` is a property name, a getter function, or an object with options:

```ts
search(products, query, {
  keys: [
    { key: 'sku', phonetic: false },   // SKUs match literally only, never as Zhuyin
    { key: 'name', weight: 3 },        // among matches of the same kind, names come first
    'brand',
    (p) => p.tags,                     // a getter may return an array
  ],
});
```

Weights only order results within the same `kind`; a literal match always ranks above a phonetic one.

### Adding readings

For characters the bundled data lacks (rare, variant or Simplified characters), or a reading
specific to your data, register them once at startup:

```ts
import { addReadings } from 'bopomatch';

addReadings({ 峯: 'ㄈㄥ', 啓: 'ㄑㄧˇ', 图: 'ㄊㄨˊ', 乐: ['ㄌㄜˋ', 'ㄩㄝˋ'] });
```

Readings are only added; built-in ones are never removed. If any entry is invalid the call throws and nothing is added.

## Large lists

`search()` processes the whole list on every call, which is simplest and fast enough up to
ten or twenty thousand items. For larger lists searched on every keystroke use `createSearcher()`:
it indexes the list once and only matches items that can possibly match. Results are identical to `search()`.

```ts
import { createSearcher } from 'bopomatch';

const searcher = createSearcher(courses, { keys: ['name', 'teacher', 'dept'] });
searcher.search('y xul4ru,6e.4', { limit: 20 }); // 資料結構
```

Measured on public datasets (Apple Silicon, Node 24; each cell is P50 / P95 in milliseconds):

| Data | Items | `search()` | `createSearcher()` | Index build | Index memory |
| --- | ---: | ---: | ---: | ---: | ---: |
| NHI-contracted pharmacy names (Taiwan) | 10,327 | 2.2 / 3.4 | 0.2 / 2.2 | 4 ms | ~1 MB |
| Chinese Wikipedia article titles | 100,000 | 34 / 61 | 0.5 / 6.9 | 30 ms | ~4 MB |
| All university courses in Taiwan (name, teacher, department, school) | 144,712 | 131 / 270 | 6.3 / 72 | 159 ms | ~14 MB |
| Chinese Wikipedia article titles | 1,000,000 | 346 / 430 | 3.1 / 50 | 221 ms | ~27 MB |

- Call `createSearcher()` again when the list or its items change.
- Queries of only one or two keys match a very large number of items and are the slowest case;
  use `limit` and a short debounce.
- Reproduce with `node bench/scale.mjs --file one-item-per-line.txt`.

## Using it with a search box

- **Pass the raw input value.** Do not strip spaces: the space key is the first tone.
- **Keep searching while an input method is composing.** Bopomofo in the composing buffer matches
  directly, so results appear before the user commits a character.
- To keep your existing search logic, call `search()` only when your own search finds nothing.

## Limitations

- Only the Dachen (standard) keyboard layout.
- About 13,000 characters in the Big5 range; others match literally only.
- Short queries such as `kg` or `ux` are inherently ambiguous and may get a Zhuyin reading when
  the list has no literal result. Filter or label them using `kind`.
- Beyond a few million items, or when search must be shared across devices, a server-side
  search engine is still the better fit.

## License and credits

Code is [MIT](../LICENSE) and free for commercial use.

The bundled reading data is derived from [McBopomofo](https://github.com/openvanilla/McBopomofo)
(MIT); some readings originate from libtabe (BSD 3-Clause). Thanks to these projects for years of
curating Taiwanese Zhuyin readings.

Full license texts are in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) and are also embedded
in the data, so the notices stay with your bundle.
