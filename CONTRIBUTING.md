# 參與貢獻

歡迎回報問題與提出修改。

## 回報搜不到或誤中

請附上：目標文字、你實際按的鍵（或輸入框裡的字串）、預期與實際結果、作業系統與輸入法。
`npm run playground` 產生的頁面有「打字測試」，可以匯出按鍵紀錄。

## 讀音資料

內建詞庫由 `scripts/build-dictionary.mjs` 從釘選版本的上游資料產生，請不要直接修改
`src/data.generated.ts`。

- 讀音有誤或缺漏，優先回報給上游 [McBopomofo](https://github.com/openvanilla/McBopomofo)，
  之後更新釘選版本即可帶入。
- 要新增資料來源，必須是授權明確、允許改作與再散布、可用於商業用途的公開資料，
  並在 `data/sources.json` 記錄來源網址、固定版本、檔案 SHA-256 與授權，
  在 `THIRD_PARTY_NOTICES.md` 附上授權條款。
- 不接受來源不明的字典，也不接受禁止改作、限非商業或相同方式分享授權的資料。

## 程式

```sh
npm install
npm run typecheck && npm test
```

- 需要 Node.js 22.18 以上。
- 改動匹配行為時請補測試，並跑 `npm run size` 與 `npm run bench` 確認大小與效能。
- 執行期維持零相依。

提交的內容視為以本專案的 MIT 授權釋出。

## 發布（維護者）

1. 更新 `package.json` 的版本號與 `CHANGELOG.md`，合併進 `main`。
2. 推送對應的 tag，例如 `git tag v0.2.1 && git push origin v0.2.1`。
3. GitHub Actions 的 Release workflow 會跑完檢查後自動發布到 npm，不需要 token。
