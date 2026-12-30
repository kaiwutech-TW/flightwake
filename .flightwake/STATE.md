---
updated: 2026-12-30
updated_by: Claude Code (Fable 5.2)
latest_record: records/261230-okf-checks-resource-log.md
health: green  # smoke 57 節全過(103 ok)、單元測試 32 pass、mod 551 pass、validate --strict 兩處通過、doctor 0(2026-12-30,各自單獨執行,都在 bc694a1 之後);CI 九個 job 全過,含 Windows 的 Node 22 與 24(只跑單元測試);tsc 沒跑——repo 裡沒有 TypeScript;Codex、agy 上還沒驗
---
<!-- flightwake STATE — 永遠短、永遠新。新 session 的第一站。 -->
<!-- 規則:只寫「現在」與「下一步」;歷史去 records/,決策去 DECISIONS.md。 -->
<!-- 冷啟動契約:讀完本檔 + latest_record 必須能在 5 分鐘內安全接手。 -->

# 現在在哪

**v0.20.0(mod 0.6.0)已在 2026-12-30 發佈**:GitHub Release `v0.20.0` 建在 `bc694a1`,`release.yml` 的 npm publish 成功(附 provenance)。
npm 的 latest 是 **0.20.0**(registry 時間 2026-12-30T15:14:55Z);`npx -y flightwake@0.20.0 --version` 回 0.20.0,`check list` 在空 repo 印出範例([[261230-okf-checks-resource-log]])。

0.20.0 的內容:`update --all`、全域模式(`global install|update|uninstall`、`--global`)、1.0 的前置工作(R3–R7)、TRAPS 的 OKF 0.2/0.3 欄位與
`traps export --okf`、`/fw-trap` 兩處修正,以及 OKF 剩下的三項——`.flightwake/CHECKS.md` 與 `npx flightwake check`(Attested Computation)、
坑的 `resource` 與 `check` 欄位、輸出裡的 `log.md` 與可單獨執行的執行/檢查程式。各自的 record:[[261115-update-all-global-probe]]、[[261117-global-mode]]、
[[261203-release-1.0-groundwork]]、[[261215-okf-02-03-in-traps]]、[[261215-okf-real-session-tests]]、[[261230-okf-checks-resource-log]]。

**方向**(2026-11-10 收窄,`docs/plans/narrow-and-launch.md`):守住 Markdown 核心與 TRAPS;fleet、面板、spend、roles、Orca 協作、Gemini CLI、OKF 的欄位與 `check` 是實驗性;
三家平台是 Claude Code、Codex、Antigravity(`agy`);新文字只寫 en 與 zh-TW。**1.0 的執行清單與勾選狀態在 `docs/plans/release-1.0.md`(以它為準)。**
更早的里程碑各有 record,從 `records/` 依日期讀。

**OKF 在真 session 的結果**(Claude Code、無頭):2026-12-15 驗了新欄位、過期提示與上游 `okf-consume` 讀輸出;2026-12-30 驗了 agent 用 `check run` 取得收尾證據、
用它重新查證過期的坑、登記的指令寫錯時不去改 CHECKS.md,以及 `okf-consume` 用 bundle 內附的程式執行並檢查。

**本機安裝**:全域安裝、`/Users/Shared/fw-global-test` 與 `~/orca` 下已是 0.20.0 的 32 個 repo 都用發佈前的 checkout 重新產生過(內容與發佈版相同的 skill 與 hook;變更都沒 commit)。
之後在兩次發版之間改 skill 或 hook,先讀 TRAPS `unreleased-changes-hide-behind-same-version`。本機 Node 是 26,支援的 22 與 24 只有 CI 在跑(TRAPS `local-node-26-hides-node-22-24-failures`)。

**展示網站**:四語 Astro 網站在 Cloudflare Pages(Direct Upload),內容停在 0.19.0;指令見 `website/README.md`,證據見 [[261111-a5-trap-check]]。

# 進行中(未完成勿刪)

- **1.0 執行中**:剩 R1 的收尾(Snyk 重測)、R2(Kai 在三家開新 session 驗全域模式;Claude Code 已有無頭 session 的部分證據)、
  R8 發 1.0——見 `docs/plans/release-1.0.md`。R6 的 Windows CI 已有第一份結果(單元測試在 Node 22 與 24 都過)。
- **OKF 的設計等 Kai 逐項看**:欄位的寫法、`check` 的輸出、CHECKS.md 的格式都是實作者做的,Kai 只定了方向(DECISIONS 2026-12-18、2026-12-30)。
  本 repo 的 `.flightwake/CHECKS.md` 六條也是實作者寫的,`check list` 標「沒人查過」。[[261215-okf-real-session-tests]] 發現 6 的前兩項仍待決定:
  剛坐實的新條目顯示「沒查過」(本 repo 22 條全是)、`traps stats` 對還沒進 git 的新檔錨點也警告。
- **OKF 仍未驗**:在 Windows 上實際下 `check run` 與 bundle 內附的程式(CI 只跑單元測試;不經 shell 啟動不了 `.cmd`,文件已寫)、Codex 與 agy、互動式 session、mod 絆線上的過期標記。
- **實驗性功能的已知未驗**(不擋 1.0,`docs/spec.md`):F7 blocked 的直接觀察、`/fw-fleet` 四語輸出、spend 熱重載後「token 不明」;另有權限對話框按「否」不被記、Codex hook trust 的 bypass 對照。
- **小 bug 不修**(實驗性功能):面板「本 session」列寫死工作中(`features/panel.ts` 的 `isSelf ? 'working'`)。
- 慣例演進採讀取端容忍(DECISIONS 2026-07-18),容忍不了時再議遷移工具。

# 下一步入口

0. **[Kai] Snyk 重測**:到 Snyk 的 Code analysis 按 Retest,確認 `.snyk` 生效;`bin/` 原有 5 個 Low(判斷誤報)要不要標 Ignore;新的 `bin/okf/run-argv.mjs` 用了 `spawn`,看它怎麼判。
   (CodeQL 在 push 之後沒有新警示;開著的 6 則都是 2026-10 建立的。)
0. **[Kai] 本機其餘 repo**:registry 裡還有 0.19.0 的 repo(`~/orca` 下 4 個、之外 4 個),在任一處跑 `npx flightwake update --all` 即可;已是 0.20.0 的 repo 變更都沒 commit。
0. **[Kai] 看 OKF 的設計與本 repo 的 `.flightwake/CHECKS.md`**(見「進行中」)。
0. **展示網站**:內容停在 0.19.0,要不要更新與部署由 Kai 決定(部署前問)。
0. **[Kai] 全域模式真 session 驗證(R2)**:在 `/Users/Shared/fw-global-test` 用 Claude Code(互動式)、Codex、agy 各開新 session,確認 skill 叫得到、收尾提醒只響一次。
   那個 repo 裡留有 2026-12-15 測試的結果,以及指向本機 checkout 的 `node_modules/.bin/flightwake`(發佈後可刪)。
0. **TRAPS 壓實**:現行 22 條,超過 20 條的門檻;先跑 `node bin/cli.mjs traps stats`,提議要具體到 Kai 一個字能放行。
1. **[Kai] 對外推廣**(計畫 C):2026-11-11 已發的清單與連結見 [[261111-release-019]]。接下來:Reddit 獨立經驗文要等帳號有 karma 或改用個人帳號。文案 Kai 本人寫,實作者只做事實核對、不改寫。
2. **[Kai]** 舊待決:flightwake-tower 的下落(DECISIONS 2026-09-28 寫在 `~/orca/flightwake-tower`,這台機器上找不到;輸出器已由核心的 `traps export` 取代);roles 座位設計對只有 AGENTS.md 的 repo 的影響;
   `~/.claude/projects` 下的 scratch session 資料夾是否刪除(2026-12-15 多了 5 個、2026-12-30 多了 3 個,名稱含 `scratchpad`);`~/.codex/config.toml` 裡兩條 `/Users/Shared/fw-demo/shop-api` 的信任設定與 `/Users/Shared/fw-demo` 是否清掉(錄影用,備份 `config.toml.bak`)。
3. 未驗證平台:Windows(含 Intl 語系)、Linux Intl、Gemini CLI hook 真機。根目錄 plugin 補 icon(只影響官方目錄上架)。
4. 低優先:SCOPE+ 格式向使用者確認、向使用者要「最近重複踩到的 trap」驗證 confidence 三型、範例 repo。
