# Changelog

版本依 [Semantic Versioning](https://semver.org/lang/zh-TW/)。1.0 之前，次版號更新可能包含不相容的變更。
詞庫更新可能改變匹配結果或排序，會在這裡註明。

## 0.1.0 — 2026-12-27

第一個公開版本。

- `match(text, query)`：單一字串的匹配，回傳匹配種類與命中範圍。
- `search(items, query, options)`：清單搜尋，支援多欄位、依匹配品質排序、`limit`。
- 支援的輸入：原文、大千鍵位、注音符號、未完成的音節、省略聲調、聲調重按、
  不照順序按鍵與同槽位覆蓋、中英數混合。
- `phonetic` 選項：`fallback`（預設）、`always`、`off`。
- 內建詞庫 `mcbopomofo-be42b29-big5`：13,124 字、14,622 筆讀音，
  轉換自 McBopomofo 小麥注音的 Big5 範圍單字表，並由其詞組表補入 277 筆讀音。
