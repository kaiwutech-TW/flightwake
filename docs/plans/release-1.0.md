# flightwake 1.0 執行計畫

> 2026-12-03 Kai 同意:照這份順序做完再發 1.0(DECISIONS 同日)。來源:本 session 的 1.0 盤點(record
> [[261203-snyk-and-1.0-research]])與 Fable 的外部研究 `docs/plans/memory-landscape-2026q4.research-fable.md`。
> 每一項做完就在本檔把 `[ ]` 改成 `[x]` 並附 commit;跨 session 交接看這裡。

## 已定案(不再重議)

- 維護模式功能(fleet、spend、roles、Orca 協作、Gemini CLI)進 1.0 時**標成實驗性**,不在相容承諾內。
- setup **不推薦**全域模式,只用 `--global` 開。
- setup 新裝時問「要不要放進 repo」,預設放進,說明提醒公開 repo(2026-12-03 已做)。
- 新文字只寫 en 與 zh-TW(2026-11-10)。
- `engines` 改成 `node >=22`:Node 18 與 20 都已停止維護(20 在 2026-04-30),1.0 不承諾已停止維護的執行環境。

## 步驟

### R1 發 0.20.0
- [x] smoke 全綠(含 setup 新題目;71fa307 時 56 節、102 ok)
- [x] push(2026-12-30,到 `bc694a1`)
- [ ] Snyk 的 Code analysis 按 Retest,確認 `.snyk` 生效(Kai,網頁操作)
- [x] 版本 0.20.0、CHANGELOG 收版 → GitHub Release(觸發 `release.yml`:smoke 綠了才 npm publish)。2026-12-30 發佈(Kai 當天放行)。
  - 2026-12-30:Kai 說「把 OKF 那三項並進 0.20.0,做完直接發佈」。三項(`CHECKS.md` 與 `check`、`resource`、`log.md`)已做完,CHANGELOG 已收成 `[0.20.0] — 2026-12-30`([[261230-okf-checks-resource-log]])。
  - 2026-12-15:版本號已在本機改成 0.20.0(mod 0.6.0),CHANGELOG 還沒收版、沒有 push、沒有發佈。Kai 本機 `~/orca` 下 33 個 repo、測試 repo 與全域安裝已用這份 checkout 升到 0.20.0——之後到發佈前若再改 skill 或 hook,見 TRAPS `unreleased-changes-hide-behind-same-version`。

### R2 全域模式真 session 驗證(Kai 已同意在本機裝)
- [x] 備份 `~/.codex/config.toml` → 從 repo 跑 `node bin/cli.mjs global install`(npm 上的 0.19.0 沒有這個指令)
- [x] 對一個測試 repo 跑 `update --global`(實際用新 repo `init --global`:`/Users/Shared/fw-global-test`;順手修了 `init --global` 的 git add 提示)
- [ ] Kai 在 Claude Code、Codex、agy 各開新 session:`/fw-*` skill 叫得到;Claude Code 與 agy 的收尾提醒只響一次
  - 2026-12-15:Claude Code 這一半有了部分證據——六場無頭的新 session(`claude -p`)裡 `flightwake:fw-*` 四個 skill 都載入、叫得到,全域的坑提示 hook 有觸發([[261215-okf-real-session-tests]])。收尾提醒響幾次沒看;互動式 session、Codex、agy 仍未驗。
- [ ] 結果寫進 record;未驗的平台在文件標明

### R3 外部研究的三個小改動
- [x] 義務區塊(en、zh-TW)與 `/fw-coldstart`:「紀錄或說明檔與目前程式碼不一致時,以程式碼為準、告訴使用者,收尾前修正或取代那筆紀錄」
- [x] `doctor` / `traps stats`:active 的 TRAPS 條目其 `paths` 對不到任何受追蹤的檔案 → 標出,壓實時優先處理
- [x] 義務區塊加「坑一律走 `/fw-trap`,不要用 `/learn` 之類的工具寫進說明檔」;`doctor` 檢查標記區塊頭尾完整;README 加一段定位(各家內建記憶是個人、本機的;flightwake 是進 repo、團隊共用、跨廠牌的紀錄;背景整理刻意不做)

### R4 實驗性功能標示
- [x] README、`docs/install*.md`、setup 清單、`--help`:fleet、spend、roles、Orca、Gemini CLI 標「實驗性(不在 1.0 相容承諾內)」
- [x] STATE「仍未驗」裡屬於這些功能的項目(F7 blocked、`/fw-fleet` 四語、spend token 不明)改列為實驗性功能的已知未驗,不擋 1.0

### R5 相容承諾的範圍:`docs/spec.md` + 格式測試
- [x] `docs/spec.md`:1.0 承諾不改壞的東西——`.flightwake/` 五種檔案的格式(STATE frontmatter、record frontmatter、DECISIONS 表格、TRAPS 條目欄位)、標記區塊格式、CLI 指令與旗標、hook 的輸入輸出;以及不承諾的(實驗性功能、訊息文字)
- [x] 格式解析的單元測試:`node --test`(內建,零依賴),涵蓋 `traps-core` 的解析與 marker 偵測;也是 Windows CI 能跑的部分

### R6 平台
- [x] `engines` 改 `>=22`,doctor 的 Node 版本檢查同步
- [x] CI 加 `windows-latest`:跑 R5 的 `node --test`(smoke 是 bash,不在 Windows 跑);發現的 Windows 問題修掉或寫進文件
  - 2026-12-30 第一次跑:Node 22 與 24 都過。過程中修了兩處——測試指令的寫法(Node 22、24 不接受資料夾)與 `check` 逾時後太早回報(Windows 清不掉暫存資料夾);見 [[261230-okf-checks-resource-log]]。

### R7 TRAPS 觸發紀錄不限 mod
- [x] 不裝 mod 的 `trap-check` hook(Claude Code、Codex)也記觸發:做法是 `traps stats` 直接讀 hook 已在寫的 `<base>/hints` 紀錄(每 session 每條一次),與 mod 的 trips 依 session 合併;不另開寫入路徑
- [x] agy 沒有對應的工具前 hook → 文件寫明 agy 不記觸發

### R8 發 1.0.0
- [ ] smoke 與單元測試全綠、doctor 失敗 0
- [ ] 版本 1.0.0、CHANGELOG(含相容承諾說明與實驗性清單)、README、網站文字更新並重新部署(部署前問 Kai)
- [ ] GitHub Release → npm publish(**發佈前問 Kai**);Snyk 重測
