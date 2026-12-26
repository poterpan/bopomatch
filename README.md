# BopoMatch

> **Wrong keyboard. Right results.** 打錯輸入法，也能找到。

專為台灣注音使用者設計的輕量文字搜尋匹配套件。使用者忘記切換輸入法，把「螺絲」打成 `xji6n`，
照樣找得到。純 TypeScript、零相依、內建讀音資料、離線運作。

> 開發中，尚未發布到 npm。

## 使用

```ts
import { search, match } from 'bopomatch';

const products = [
  { sku: 'HW-1001', name: 'M6 不鏽鋼六角螺絲' },
  { sku: 'FS-2001', name: '海釣魚鉤 10 入' },
];

search(products, 'xji6n', { keys: ['sku', 'name'] });
// → [{ item: { sku: 'HW-1001', … }, kind: 'phonetic', matches: [{ key: 'name', text: …, ranges: [[8, 10]] }], index: 0 }]

search(['第六教學大樓', '科技大樓'], 'dk ru4');   // 科技大樓（一聲照常按空白鍵）
search(['第六教學大樓', '科技大樓'], 'ㄎㄜ ㄐㄧˋ'); // 直接打注音符號也可以

match('不鏽鋼螺絲', 'xji6n'); // { kind: 'phonetic', ranges: [[3, 5]] }
match('不鏽鋼螺絲', 'abc');   // null
```

不需要初始化、不需要建索引、不連網。`search()` 每次都從你給的陣列現算，資料變了直接再呼叫一次。

## 能接住的輸入

| 輸入 | 例子（目標：螺絲） |
| --- | --- |
| 原文，忽略大小寫與全半形 | `螺絲` |
| 大千鍵位 | `xji6n` |
| 注音符號（輸入法組字中的內容） | `ㄌㄨㄛˊㄙ` |
| 最後一個音節還沒打完 | `xji6`、`xj` |
| 省略聲調 | `xjin` |
| 聲調按錯再補按（以最後一個為準） | `xji46n` |
| 不照順序按鍵、同一位置重按覆蓋 | `jxi6n`、`xuji6n` |
| 中英數混合 | `M6 xji6n`、`304 xjin` |

有打聲調就必須相符；多音字接受任一讀音。

## 匹配種類與排序

每筆結果帶有 `kind`，由好到差：

| `kind` | 意義 |
| --- | --- |
| `literal` | 原文包含查詢 |
| `phonetic` | 注音匹配，音節完整 |
| `partial` | 注音匹配，最後一個音節未完成 |
| `corrected` | 照輸入法組字規則重排後才匹配 |

`search()` 依 `kind` 排序，其次是整串連續命中優先於分散命中、命中整個欄位優先於從開頭命中，
其餘維持原本的順序。

## `m6` 是型號還是「魚」？

兩者的按鍵完全相同，單看字串分不出來。`search()` 預設（`phonetic: 'fallback'`）的作法是：
**清單裡有原文結果時只回傳原文結果，完全沒有時才用注音解讀。** 所以搜尋 `M6` 只會得到含 M6 的商品。

- `phonetic: 'always'`：原文結果之後一律附上注音結果。
- `phonetic: 'off'`：只做原文匹配。

`match()` 只看得到單一字串，沒有清單可以參考，所以 `match('魚鉤', 'm6')` 會命中。
要過濾清單請用 `search()`。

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

- 查詢以空白分隔，每個部分都要命中，可以落在不同欄位。
- `ranges` 是原始字串的 UTF-16 索引 `[start, end)`，可直接用來做高亮。
- 空查詢：`search()` 回傳全部項目，`match()` 視為符合。

`kind` 之後可能新增種類，判斷時請保留預設分支。

## 規劃中

- 同音字容錯：輸入法自動選到同音的錯字（把「科技」選成「顆技」）時仍能找到。
  會以新的 `kind` 與選項加入，預設行為不變。
- 讀音覆寫與補字、欄位權重、指定欄位只做原文匹配。

## 已知限制

- 鍵盤配置只支援大千式（標準注音）。
- 內建約 13,000 個 Big5 範圍的字；範圍外的罕用字、簡體字只能用原文匹配。
- 短查詢有天生的歧義：`kg`、`me` 這類字串在清單裡沒有原文結果時，可能得到注音解讀的結果。
  可以用 `kind` 過濾。
- 每次搜尋都重新處理整份清單。在 Apple Silicon、Node 24 上，3,000 筆 × 4 個欄位的 P95 約 14 ms；
  數萬筆的清單目前不適合逐鍵搜尋。

## 開發

```sh
npm install
npm test              # 測試
npm run typecheck
npm run build         # 輸出到 dist/
npm run build:dict    # 由釘選的上游資料重建內建詞庫
npm run size          # 打包後大小
npm run bench         # 效能
npm run playground    # 產生 playground/dist/index.html，直接用瀏覽器開啟
```

## 授權

程式碼以 [MIT](LICENSE) 授權。內建讀音資料轉換自 McBopomofo 小麥注音（MIT），
部分讀音的上游含 libtabe（BSD 3-Clause），詳見 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
