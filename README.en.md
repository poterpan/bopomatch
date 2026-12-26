# BopoMatch

> **Wrong keyboard. Right results.**

[繁體中文](README.md)

A lightweight, Zhuyin-aware search matching library for JavaScript and TypeScript.

People in Taiwan type Chinese with the Zhuyin (Bopomofo) keyboard layout. When they forget to
switch input methods, a search box receives `xji6n` instead of 螺絲 and finds nothing.
BopoMatch matches those keystrokes against the text you already have.

- Pure TypeScript, zero dependencies; runs in browsers, Node.js and edge runtimes
- Reading data is bundled: no setup, no index to build
- Fully offline; no network requests, no query collection
- About 47 KiB gzipped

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

## What it accepts

| Input | Example (target: 螺絲) |
| --- | --- |
| The text itself, ignoring case and full-width forms | `螺絲` |
| Dachen (standard Zhuyin) keys | `xji6n` |
| Bopomofo symbols, including text still being composed | `ㄌㄨㄛˊㄙ` |
| An unfinished last syllable | `xji6`, `xj` |
| Omitted tones | `xjin` |
| A corrected tone (the last tone key wins) | `xji46n` |
| Keys pressed out of order within a syllable, or overwritten | `jxi6n`, `xuji6n` |
| Mixed text, numbers and Zhuyin | `M6 xji6n`, `304 xjin` |

A typed tone must match. Characters with several readings accept any of them.
The space key is the first tone, so pass the raw input value without stripping spaces.

## Match kinds

Results carry a `kind`, best first: `literal` (the text contains the query), `phonetic`
(complete syllables), `partial` (last syllable unfinished), `corrected` (matched after
reinterpreting the keys the way an input method's composing buffer would).
More kinds may be added later; keep a default branch when switching on it.

## Is `m6` a model number or 魚?

The keystrokes are identical. By default (`phonetic: 'fallback'`) `search()` returns only
literal results when the list has any, and falls back to Zhuyin only when it has none.
Use `'always'` to append phonetic results, or `'off'` to disable them.
`match()` sees a single string and cannot make that call; use `search()` to filter a list.

## API

```ts
search<T>(items: readonly T[], query: string, options?: {
  keys?: (keyof T | ((item: T) => string | number | (string | number)[] | null | undefined))[];
  phonetic?: 'fallback' | 'always' | 'off';
  limit?: number;
}): { item: T; index: number; kind: MatchKind; matches: { key; text; ranges }[] }[]

match(text: string, query: string, options?: { phonetic?: 'always' | 'off' }):
  { kind: MatchKind; ranges: [start, end][] } | null
```

`ranges` are UTF-16 indices `[start, end)` into the original string.
Query parts separated by spaces must all match, possibly in different fields.

## Limitations

- Only the Dachen (standard) keyboard layout.
- About 13,000 characters in the Big5 range; others match literally only.
- Short queries such as `kg` are inherently ambiguous and may get a Zhuyin reading when the
  list has no literal result.
- The whole list is processed on every call: about 6 ms at P95 for 3,000 items × 4 fields
  (Apple Silicon, Node 24). Lists of tens of thousands are not suited to per-keystroke search yet.

## License

Code is [MIT](LICENSE). The bundled reading data is derived from
[McBopomofo](https://github.com/openvanilla/McBopomofo) (MIT); some readings originate from
libtabe (BSD 3-Clause). Full texts are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and
are also embedded in the data, so the notices stay with your bundle.
