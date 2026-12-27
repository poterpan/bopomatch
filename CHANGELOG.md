# Changelog

版本依 [Semantic Versioning](https://semver.org/lang/zh-TW/)。1.0 之前，次版號更新可能包含不相容的變更。
詞庫更新可能改變匹配結果或排序，會在這裡註明。

## 0.2.2 — 2026-12-27

- 英文 README 移到 `docs/README.en.md`，套件內只保留一份 `README.md`。
  目的是排查 npm 網站沒有顯示 README 的問題。程式與內建詞庫沒有變動。

## 0.2.1 — 2026-12-27

- 改由 GitHub Actions 以 npm Trusted Publishing 發布，套件附有來源證明（provenance）。
  程式與內建詞庫沒有變動。

## 0.2.0 — 2026-12-27

- 新的匹配種類 `homophone`：查詢裡的中文字與目標同音不同字（輸入法選到同音的錯字），
  至少兩個字、聲調相同才算。排在其他種類之後。
- `addReadings()`：補上內建詞庫沒有的字或念法。
- `keys` 可以是 `{ key, weight, phonetic }`：欄位權重，以及指定欄位只做原文匹配。
- `createSearcher()`：替大型清單建立索引後重複搜尋，結果與 `search()` 相同。
  十萬筆的 P95 由約 61 ms 降到約 7 ms，百萬筆由約 430 ms 降到約 50 ms。
- 給了 `limit` 時不再整批排序。

## 0.1.0 — 2026-12-27

第一個公開版本。

- `match(text, query)`：單一字串的匹配，回傳匹配種類與命中範圍。
- `search(items, query, options)`：清單搜尋，支援多欄位、依匹配品質排序、`limit`。
- 支援的輸入：原文、大千鍵位、注音符號、未完成的音節、省略聲調、聲調重按、
  不照順序按鍵與同槽位覆蓋、中英數混合。
- `phonetic` 選項：`fallback`（預設）、`always`、`off`。
- 內建詞庫 `mcbopomofo-be42b29-big5`：13,124 字、14,622 筆讀音，
  轉換自 McBopomofo 小麥注音的 Big5 範圍單字表，並由其詞組表補入 277 筆讀音。
