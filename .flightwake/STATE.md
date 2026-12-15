---
updated: 2026-12-15
updated_by: Claude Code (Fable 5.2)
latest_record: records/261215-okf-real-session-tests.md
health: green  # smoke 56 節全過(102 ok)、node --test 20 pass、mod 551 pass、validate --strict 兩處通過、doctor 0(2026-12-15 下午,各自單獨執行;tsc 沒跑——repo 裡沒有 TypeScript);本機版本號 0.20.0 但未 push、未發佈;Codex、agy、Windows 上都還沒驗
---
<!-- flightwake STATE — 永遠短、永遠新。新 session 的第一站。 -->
<!-- 規則:只寫「現在」與「下一步」;歷史去 records/,決策去 DECISIONS.md。 -->
<!-- 冷啟動契約:讀完本檔 + latest_record 必須能在 5 分鐘內安全接手。 -->

# 現在在哪

npm latest 仍是 **v0.19.0**(2026-11-11,[[261111-release-019]])。**本機 checkout 的版本號已改成 0.20.0(mod 0.6.0),沒有 push、沒有發佈**;
Kai 本機的全域安裝、測試 repo `/Users/Shared/fw-global-test` 與 `~/orca` 下 33 個 repo 已用這份 checkout 升到 0.20.0([[261215-okf-real-session-tests]])。
發佈前若再改 skill 或 hook,先讀 TRAPS `unreleased-changes-hide-behind-same-version`。

未發版的內容(CHANGELOG `[Unreleased]`):`update --all`、全域模式(`global install|update|uninstall`、`--global`)、1.0 的前置工作(R3–R7)、
TRAPS 的 OKF 0.2/0.3 欄位與 `traps export --okf`、`/fw-trap` 兩處修正。各自的 record:[[261115-update-all-global-probe]]、[[261117-global-mode]]、
[[261203-release-1.0-groundwork]]、[[261215-okf-02-03-in-traps]]、[[261215-okf-real-session-tests]]。

**方向**(2026-11-10 收窄,`docs/plans/narrow-and-launch.md`):守住 Markdown 核心與 TRAPS;fleet、面板、spend、roles、Orca 協作、Gemini CLI 是實驗性、進維護模式;
三家平台是 Claude Code、Codex、Antigravity(`agy`);新文字只寫 en 與 zh-TW。**1.0 的執行清單與勾選狀態在 `docs/plans/release-1.0.md`(以它為準)。**
更早的里程碑各有 record,從 `records/` 依日期讀。

**OKF 欄位在真 session 的結果**(2026-12-15,Claude Code、zh-TW、全域安裝):agent 照 `/fw-trap` 寫對 `generated` 與 `verified`,沒有擅自寫 `human:`;
過期提示(`stale since …`)確實送到 agent;上游 `okf-consume` skill 讀得懂 `traps export` 的輸出。

**展示網站**:四語 Astro 網站在 Cloudflare Pages(Direct Upload),內容停在 0.19.0;指令見 `website/README.md`,證據見 [[261111-a5-trap-check]]。

# 進行中(未完成勿刪)

- **1.0 執行中**:剩 R1(push、Snyk 重測、CHANGELOG 收版、發 0.20.0)、R2(Kai 在三家開新 session 驗全域模式;Claude Code 已有無頭 session 的部分證據)、
  R6 Windows CI 結果、R8 發 1.0——見 `docs/plans/release-1.0.md`。
- **OKF 欄位的設計等 Kai 逐項看**:欄位的具體寫法與呈現是實作者做的,Kai 只定了方向。[[261215-okf-real-session-tests]] 的發現 6 列了三項要決定:
  剛坐實的新條目顯示「沒查過」(本 repo 21 條全是)、`traps stats` 對還沒進 git 的新檔錨點也警告、發佈前 `npx flightwake` 仍是 0.19.0。
- **OKF 仍未驗**:英文版 skill、裝在 repo 裡的安裝、互動式 session、mod 絆線上的過期標記、Codex 與 agy。
- **實驗性功能的已知未驗**(不擋 1.0,`docs/spec.md`):F7 blocked 的直接觀察、`/fw-fleet` 四語輸出、spend 熱重載後「token 不明」;另有權限對話框按「否」不被記、Codex hook trust 的 bypass 對照。
- **小 bug 不修**(實驗性功能):面板「本 session」列寫死工作中(`features/panel.ts` 的 `isSelf ? 'working'`)。
- 慣例演進採讀取端容忍(DECISIONS 2026-07-18),容忍不了時再議遷移工具。

# 下一步入口

0. **[Kai] push 與 Snyk 重測**:本機 main 領先 origin 14 個 commit;push 後到 Snyk 的 Code analysis 按 Retest,確認 `.snyk` 生效;`bin/` 剩 5 個 Low(判斷誤報)要不要標 Ignore。push 之後才有 Windows CI 的結果(R6)。
0. **[Kai] 發 0.20.0**:CHANGELOG 收版 → GitHub Release(觸發 npm publish)。發佈前問 Kai。
0. **[Kai] 本機其餘 repo**:registry 裡 5 個不在 `~/orca` 的 repo 仍是 0.19.0,要升級就在本 repo 跑 `node bin/cli.mjs update --all`;已升級的 33 個 repo 變更都沒 commit。
0. **[Kai] 全域模式真 session 驗證(R2)**:在 `/Users/Shared/fw-global-test` 用 Claude Code(互動式)、Codex、agy 各開新 session,確認 skill 叫得到、收尾提醒只響一次。
   那個 repo 裡留有 2026-12-15 測試的結果,以及指向本機 checkout 的 `node_modules/.bin/flightwake`(發佈後可刪)。
0. **TRAPS 壓實**:現行 21 條,超過 20 條的門檻;先跑 `node bin/cli.mjs traps stats`,提議要具體到 Kai 一個字能放行。
1. **[Kai] 對外推廣**(計畫 C):2026-11-11 已發的清單與連結見 [[261111-release-019]]。接下來:Reddit 獨立經驗文要等帳號有 karma 或改用個人帳號。文案 Kai 本人寫,實作者只做事實核對、不改寫。
2. **[Kai]** 舊待決:flightwake-tower 的下落(DECISIONS 2026-09-28 寫在 `~/orca/flightwake-tower`,這台機器上找不到;輸出器已由核心的 `traps export` 取代);roles 座位設計對只有 AGENTS.md 的 repo 的影響;
   `~/.claude/projects` 下的 scratch session 資料夾是否刪除(2026-12-15 又多了 5 個,名稱含 `scratchpad`);`~/.codex/config.toml` 裡兩條 `/Users/Shared/fw-demo/shop-api` 的信任設定與 `/Users/Shared/fw-demo` 是否清掉(錄影用,備份 `config.toml.bak`)。
3. 未驗證平台:Windows(含 Intl 語系)、Linux Intl、Gemini CLI hook 真機。根目錄 plugin 補 icon(只影響官方目錄上架)。
4. 低優先:SCOPE+ 格式向使用者確認、向使用者要「最近重複踩到的 trap」驗證 confidence 三型、範例 repo。
