<div align="center">

# BopoMatch

**Wrong keyboard. Right results.**<br>
打錯輸入法，也能找到。

[![npm](https://img.shields.io/npm/v/bopomatch?color=cb3837&logo=npm)](https://www.npmjs.com/package/bopomatch)
[![CI](https://github.com/poterpan/bopomatch/actions/workflows/ci.yml/badge.svg)](https://github.com/poterpan/bopomatch/actions/workflows/ci.yml)
![gzip size](https://img.shields.io/badge/gzip-49%20KiB-2ea44f)
![dependencies](https://img.shields.io/badge/dependencies-0-2ea44f)
![types](https://img.shields.io/badge/types-TypeScript-3178c6?logo=typescript&logoColor=white)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[English](docs/README.en.md) · [安裝](#安裝) · [使用](#使用) · [API](#api) · [大型清單](#大型清單) · [已知限制](#已知限制)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/poterpan/bopomatch/main/.github/assets/hero-dark.svg">
  <img src="https://raw.githubusercontent.com/poterpan/bopomatch/main/.github/assets/hero-light.svg" alt="在英文輸入法下按 x j i 6 n（注音 ㄌㄨㄛˊㄙ），仍然找到「不鏽鋼螺絲」" width="880">
</picture>

</div>

台灣使用者用注音打中文，常常忘記切換輸入法，搜尋框收到的就變成 `xji6n` 這樣的英數字串，一般的搜尋找不到任何東西，
只能刪掉、切輸入法、重打。BopoMatch 讓你的搜尋直接看懂這串按鍵。

它不是輸入法，也不會把按鍵「翻譯」成中文。它拿你**已經有的資料**去比對按鍵，所以同音字、專有名詞、商品名稱都不會漏。

## 特色

| | |
| --- | --- |
| **裝了就能用** | 內建讀音資料，不必初始化、不必建索引、不必下載字典 |
| **不干擾原搜尋** | 中文、英文、數字、貨號照常比對；有原文結果時不會混入注音解讀 |
| **懂打字習慣** | 省略聲調、打到一半、聲調重按、不照順序按鍵、選到同音的錯字，都接得住 |
| **輕量又快** | 零相依，打包後約 49 KiB（gzip）；3,000 筆約數毫秒，百萬筆建索引後也是數毫秒 |
| **離線** | 不連網、不呼叫 API、不蒐集查詢內容 |
| **到處能跑** | 瀏覽器、Node.js、Cloudflare Workers 等 Edge Runtime；附 TypeScript 型別 |

## 安裝

```sh
npm install bopomatch
```

## 使用

```ts
import { search, match } from 'bopomatch';

const products = [
  { sku: 'HW-1001', name: 'M6 不鏽鋼六角螺絲' },
  { sku: 'FS-2001', name: '海釣魚鉤 10 入' },
];

search(products, 'xji6n', { keys: ['sku', 'name'] });
// → [{ item: { sku: 'HW-1001', … }, index: 0, kind: 'phonetic',
//      matches: [{ key: 'name', text: 'M6 不鏽鋼六角螺絲', ranges: [[8, 10]] }] }]

search(['第六教學大樓', '科技大樓'], 'dk ru4');     // 科技大樓（一聲照常按空白鍵）
search(['第六教學大樓', '科技大樓'], 'ㄎㄜ ㄐㄧˋ'); // 直接打注音符號也可以

match('不鏽鋼螺絲', 'xji6n'); // { kind: 'phonetic', ranges: [[3, 5]] }
match('不鏽鋼螺絲', 'abc');   // null
```

`search()` 每次都從你給的陣列現算，資料變了直接再呼叫一次即可。

## 能接住的輸入

以目標「螺絲」（ㄌㄨㄛˊ ㄙ）為例：

| 輸入 | 例子 |
| --- | --- |
| 原文，忽略大小寫與全半形 | `螺絲` |
| 大千鍵位 | `xji6n` |
| 注音符號（輸入法組字中的內容） | `ㄌㄨㄛˊㄙ` |
| 最後一個音節還沒打完 | `xji6`、`xj` |
| 省略聲調 | `xjin` |
| 聲調按錯再補按（以最後一個為準） | `xji46n` |
| 不照順序按鍵、同一位置重按覆蓋 | `jxi6n`、`xuji6n` |
| 中英數混合 | `M6 xji6n`、`304 xjin` |
| 輸入法選到同音的錯字 | `羅絲`、`螺斯` |

有打聲調就必須相符；多音字接受任一讀音。

> [!NOTE]
> 「不照順序按鍵」比想像中常見。輸入法會把聲母、介音、韻母自動歸位，所以很多人習慣先按介音再按聲母而不自知。
> BopoMatch 用和輸入法相同的規則解讀按鍵。

## 匹配種類與排序

每筆結果帶有 `kind`，由好到差：

| `kind` | 意義 |
| --- | --- |
| `literal` | 原文包含查詢 |
| `phonetic` | 注音匹配，音節完整 |
| `partial` | 注音匹配，最後一個音節未完成 |
| `corrected` | 照輸入法組字規則重新解讀後才匹配 |
| `homophone` | 查詢裡的中文字與目標同音不同字（至少兩個字、聲調相同） |

`search()` 依 `kind` 排序，其次是整串連續命中優先於分散命中、命中整個欄位優先於從開頭命中，
其餘維持原本的順序。

`kind` 之後可能新增種類，判斷時請保留預設分支。

## `m6` 是型號還是「魚」？

兩者的按鍵完全相同，單看字串分不出來。`search()` 預設的作法是：
**清單裡有原文結果時只回傳原文結果，完全沒有時才用注音解讀。** 所以搜尋 `M6` 只會得到含 M6 的商品。

| `phonetic` 選項 | 行為 |
| --- | --- |
| `'fallback'`（預設） | 有原文結果就只回傳原文結果 |
| `'always'` | 原文結果之後一律附上注音結果 |
| `'off'` | 只做原文匹配 |

`match()` 只看得到單一字串，沒有清單可以參考，所以 `match('魚鉤', 'm6')` 會命中。
要過濾清單請用 `search()`。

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

- `items` 是字串陣列時可省略 `keys`；是物件陣列時必須指定。
- 查詢以空白分隔，每個部分都要命中，可以落在不同欄位。
- `ranges` 是原始字串的 UTF-16 索引 `[start, end)`，可直接用來做高亮。
- 空查詢：`search()` 回傳全部項目，`match()` 視為符合。

### 欄位設定

`keys` 的每一項可以是屬性名稱、取值函式，或帶設定的物件：

```ts
search(products, query, {
  keys: [
    { key: 'sku', phonetic: false },   // 貨號只做原文匹配，不會被當成注音
    { key: 'name', weight: 3 },        // 同種類的命中，品名優先
    'brand',
    (p) => p.tags,                     // 取值函式，可以回傳陣列
  ],
});
```

權重只影響同一種 `kind` 之內的先後，原文命中永遠排在注音命中之前。

### 補上讀音

內建詞庫沒收的字（罕用字、異體字、簡體字），或某個字在你的資料裡的特殊念法，可以在啟動時補上：

```ts
import { addReadings } from 'bopomatch';

addReadings({ 峯: 'ㄈㄥ', 啓: 'ㄑㄧˇ', 图: 'ㄊㄨˊ', 乐: ['ㄌㄜˋ', 'ㄩㄝˋ'] });
```

只會新增，不會移除內建的讀音。有任何一項不合法時會丟出錯誤，整批都不加入。

## 大型清單

`search()` 每次都重新處理整份清單，幾千到一兩萬筆時最簡單也夠快。清單更大又要逐鍵搜尋時，改用 `createSearcher()`：
它先替清單建立索引，搜尋時只比對可能命中的項目，結果與 `search()` 完全相同。

```ts
import { createSearcher } from 'bopomatch';

const searcher = createSearcher(courses, { keys: ['name', 'teacher', 'dept'] });
searcher.search('y xul4ru,6e.4', { limit: 20 }); // 資料結構
```

用公開資料集實測（Apple Silicon、Node 24，每格為 P50 / P95 毫秒）：

| 資料 | 筆數 | `search()` | `createSearcher()` | 建立索引 | 索引記憶體 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 健保特約藥局名稱 | 10,327 | 2.2 / 3.4 | 0.2 / 2.2 | 4 ms | 約 1 MB |
| 中文維基百科條目標題 | 100,000 | 34 / 61 | 0.5 / 6.9 | 30 ms | 約 4 MB |
| 全國大學課程（課名、教師、系所、校名） | 144,712 | 131 / 270 | 6.3 / 72 | 159 ms | 約 14 MB |
| 中文維基百科條目標題 | 1,000,000 | 346 / 430 | 3.1 / 50 | 221 ms | 約 27 MB |

- 清單或項目內容有變動時，重新呼叫 `createSearcher()` 即可。
- 只打了一兩個鍵的查詢會命中非常多筆，是最慢的情況；搭配 `limit` 與短暫的 debounce 使用。
- 自己重現：`node bench/scale.mjs --file 每行一筆的文字檔`。

## 搭配搜尋框

- **把輸入框的原始內容直接傳進來**，不要先去掉空白：空白鍵是注音的一聲。
- **輸入法組字期間不要暫停搜尋**。組字中的注音符號可以直接比對，使用者還沒選字就能看到結果。
- 想保留既有的搜尋邏輯時，可以只在既有搜尋沒有結果時才呼叫 `search()`。

## 已知限制

- 鍵盤配置只支援大千式（標準注音）。
- 內建約 13,000 個 Big5 範圍的字；範圍外的罕用字、簡體字只能用原文匹配。
- 短查詢有天生的歧義：`kg`、`ux` 這類字串在清單裡沒有原文結果時，可能得到注音解讀的結果。
  可以用 `kind` 過濾或在畫面上標示。
- 百萬筆以上、或需要跨裝置共用的搜尋，仍建議交給後端的搜尋引擎。

## 規劃中

其他鍵盤配置（倚天、許氏）、漢語拼音、相鄰鍵容錯等，會依實際需求再評估。歡迎開 issue 說明你的使用情境。

## 開發

<details>
<summary>指令一覽</summary>

需要 Node.js 22.18 以上（測試直接執行 TypeScript）。

```sh
npm install
npm test              # 測試
npm run typecheck
npm run build         # 輸出到 dist/
npm run build:dict    # 由釘選的上游資料重建內建詞庫
npm run size          # 打包後大小
npm run bench         # 效能（bench/scale.mjs 可測大型清單）
npm run playground    # 產生 playground/dist/index.html，直接用瀏覽器開啟
```

</details>

讀音有誤或想補充，請見 [CONTRIBUTING.md](CONTRIBUTING.md)。變更紀錄在 [CHANGELOG.md](CHANGELOG.md)。

## 授權與致謝

程式碼以 [MIT](LICENSE) 授權，可用於商業專案。

內建讀音資料轉換自 [McBopomofo 小麥注音](https://github.com/openvanilla/McBopomofo)（MIT），
部分讀音的上游含 libtabe（BSD 3-Clause）。感謝這些專案長年整理台灣的注音讀音資料。

授權條款全文在 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)，也已經放在內建資料裡，
所以打包進你的應用程式後聲明仍然隨附，不需要另外處理。
