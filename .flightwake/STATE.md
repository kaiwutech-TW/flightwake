---
updated: 2026-12-15
updated_by: Claude Code (Fable 5.2)
latest_record: records/261215-okf-02-03-in-traps.md
health: green  # smoke 56 節全過、node --test 20 pass、mod 551 pass、validate --strict 兩處通過、doctor 0(2026-12-15,各自單獨執行;tsc 沒跑——repo 裡沒有 TypeScript);未 push;OKF 新欄位與全域模式都還沒在真 session 驗;Windows CI 未跑
---
<!-- flightwake STATE — 永遠短、永遠新。新 session 的第一站。 -->
<!-- 規則:只寫「現在」與「下一步」;歷史去 records/,決策去 DECISIONS.md。 -->
<!-- 冷啟動契約:讀完本檔 + latest_record 必須能在 5 分鐘內安全接手。 -->

# 現在在哪

npm latest 是 **v0.19.0**(2026-11-11,mod 0.5.0;發佈證據見 [[261111-release-019]]):不裝 mod 也有坑提示(Claude Code、Codex)、agy 的坑規則檔、Claude Code plugin 市集、`--version` 修正。前一版 v0.18.0([[261110-release-018]])、v0.17.0([[261011-fleet-console]])。之前的版本與里程碑各有 record,從 `records/` 依日期讀:0.16.0 [[261011-fleet-and-setup-flow]]、0.17.0 [[261011-mod-side-panel]]、真機驗證 [[261019-console-realmachine]]、traps similar/stats [[261026-traps-similar-and-trips]]、max review 修正 [[261026-review-fixes]]。

**2026-11-10 方向收窄**(計畫 `docs/plans/narrow-and-launch.md`,決定見 DECISIONS 同日五條):守住 Markdown 核心與 TRAPS;fleet、面板、spend、roles 進維護模式;Antigravity(`agy`)成為第三家平台、Gemini CLI 降級保留;zh-CN 與 ja 停在現版;研究報告留在本機 `reports/`、`research_notes/`(不進版控)。

**已完成**(詳見 [[261110-narrow-a1-a2-tripwire]]、[[261110-narrow-a3-a10]]、[[261110-narrow-b3-a5-draft]]):A1 mod 測試回綠(測試 kit 改變,TRAPS 升 confirmed)、A2 agy 平台(`--agents=…,agy`)、絆線在 Bash 只對指令前綴與寫入的路徑提示;A3 TRAPS 壓實(Kai 放行):32 → 20 條 active、只剩 `unquoted-heredoc-runs-backticks` 無錨點(寫了理由);A7 `/fw-trap` 入選門檻與 `retire_when`;A8 npm 關鍵字;A10 維護模式標示(含 setup 清單上的 roles 與 Orca)、zh-CN/ja 標明停在 v0.17.0;B3 證據頁 `docs/evidence.md`;A5 設計稿 `docs/plans/tripwire-hook.md`;agy 真機探針 P1–P8 全部成立,hook 指令不必改([[261110-agy-probe]])。以上連同 10-19、10-26 的修正都已隨 0.18.0 發佈。B1 README 第一屏改成 Kai 選的「交接」句,安裝細節搬到 `docs/install.md`;A5 設計經 Codex 審查,Claude Code 上沒有「執行前提示」(DECISIONS 2026-11-10)([[261110-release-018]])。

**2026-11-11**([[261111-a5-trap-check]]):B5 GitHub 描述與 topics、B4 網站改版部署(Kai 確認);B2 示範旁白稿 `docs/plans/demo-video.md`。**A5**:Codex 探針顯示兩家都是工具跑完才讀到提示;TRAPS 解析收成一份 `traps-core.mjs`;新的 PreToolUse hook `trap-check.mjs` 給 Claude Code 與 Codex(不需 mod),每 session 一次的紀錄在 `<base>/hints`;真機驗過 mod 不重複提示([[261111-release-019]])。**A6**([[261111-a6-agy-rules]]):agy 的 `glob` 規則實測不載入,改用 `model_decision` 規則 `.agents/rules/flightwake-trap-*.md`(`npx flightwake traps rules`,init/update 重產);agy 在改檔前就讀了坑。**A9**([[261111-a9-plugin]]):repo 根目錄就是 Claude Code plugin,市集指向 npm 套件,`init --plugin`。A5/A6/A9 都隨 0.19.0 發佈。**B2 示範影片完成**:橫式 v3 與直式各中英文，在 Kai 桌面 `~/Desktop/計畫案/影片製作/粗剪/`,做法見 `docs/plans/demo-video.md`。

**2026-11-15**([[261115-update-all-global-probe]]):`npx flightwake update --all [--dry-run]`(未發版,CHANGELOG `[Unreleased]`)照 registry 升級所有 repo,已在 Kai 本機 29 個 repo 實跑(變更待各自 commit)。計畫 B 全域模式:探針證實三家都有 plugin 系統;Codex 的 plugin hook 每次更新都要重新信任,所以 Codex 只放 skill(`docs/plans/global-mode.md`,DECISIONS 2026-11-15 兩條,TRAPS `codex-plugin-hook-trust-covers-whole-plugin`)。

**2026-11-17**([[261117-global-mode]]):**全域模式實作完成(未發版)**:`npx flightwake global install|update|uninstall` 與 `init/update --global|--no-global`;Claude Code 改走 `~/.claude/skills/flightwake`(skills-dir plugin,DECISIONS 2026-11-17)、Codex 本機 marketplace 只放 skill、agy `plugin install`;三家真 CLI 在隔離 home 驗過。TRAPS 壓實 22 → 20(Kai 放行)。

**2026-12-03**([[261203-snyk-and-1.0-research]]):Snyk(GitHub 匯入)只看 npm 套件會裝到的東西——停用 `website/package.json` 專案、根目錄 `.snyk` 排除非發佈資料夾(DECISIONS 同日);網站升到 astro 7.4.14(npm audit 0,建置結果不變、未重新部署)。1.0 外部研究存於 `docs/plans/memory-landscape-2026q4.research-fable.md`。

**2026-12-03 下午**([[261203-release-1.0-groundwork]]):Kai 同意 1.0 計畫,**執行清單與勾選狀態在 `docs/plans/release-1.0.md`**(以它為準)。已完成 R3–R7 與 setup「放進 repo」題;全域模式已裝在 Kai 本機(測試 repo `/Users/Shared/fw-global-test`)。

**2026-12-13 與 12-15**([[261215-okf-02-03-in-traps]],未發版,CHANGELOG `[Unreleased]`):OKF 出了 0.3,Kai 決定維持零依賴並把 0.2、0.3 的觀念補進 TRAPS(DECISIONS 2026-12-13、2026-12-15)。坑條目可選填 `superseded_by`、`generated`、`verified`、`stale_after`、`sources`(寫法和 OKF 相同);`traps stats` 列出 trust tier、過期待查的條目與讀不懂的欄位;坑提示把過期的條目標成 `stale since …`;`status` 沒定義過的值不再算 active;`npx flightwake traps export --okf=<資料夾>` 把坑輸出成 OKF 0.3 bundle。新欄位與輸出都列實驗性(`docs/spec.md`);逐版對照表與不採用的三項在 `docs/okf.zh-TW.md`。

**展示網站**:四語 Astro 網站在 Cloudflare Pages(Direct Upload),2026-11-11 改版並於 0.19.0 再部署：交接句與安裝指令在首屏、`/` 改英文(繁中在 `/zh-TW/`);證據見 [[261111-a5-trap-check]],指令見 `website/README.md`。2026-11-11 開了 Cloudflare Web Analytics(Pages 專案的開關，Cloudflare 部署時自動插入 beacon,不用 cookie;數字在 Pages 專案 →「指標」→ Web Analytics)。

# 進行中(未完成勿刪)

- **1.0 執行中**:剩 R1(push、Snyk 重測、發 0.20.0)、R2(Kai 在三家開新 session 驗全域模式)、R6 Windows CI 結果、R8 發 1.0——見 `docs/plans/release-1.0.md`。
- **OKF 欄位還沒在真 session 驗過**(清單在 [[261215-okf-02-03-in-traps]] 的「未驗」):agent 照 `/fw-trap` 寫新欄位、過期標記實際出現、上游 `okf-consume` skill 讀我們的輸出、Codex 與 agy。欄位的具體設計是實作者做的,Kai 只定了方向、還沒逐項看過。
- **實驗性功能的已知未驗**(不擋 1.0,`docs/spec.md`):F7 blocked 的直接觀察、`/fw-fleet` 四語輸出、spend 熱重載後「token 不明」;另有權限對話框按「否」不被記、Codex hook trust 的 bypass 對照。
- **小 bug 不修**(實驗性功能):面板「本 session」列寫死工作中(`features/panel.ts` 的 `isSelf ? 'working'`)。
- 慣例演進採讀取端容忍(DECISIONS 2026-07-18),容忍不了時再議遷移工具。

# 下一步入口

0. **[Kai] push 與 Snyk 重測**:本機 main 領先 origin 12 個 commit;push 後到 Snyk 的 Code analysis 按 Retest,確認 `.snyk` 生效;`bin/` 剩 5 個 Low(判斷誤報)要不要標 Ignore。
0. **OKF 真 session 實測**:在 `/Users/Shared/fw-global-test` 開新 session,請 agent 用 `/fw-trap` 登記一條坑,再放一條已過期的條目去碰它;可以和下面第 3 項(全域模式驗證)一起做。**[Kai]** DECISIONS 2026-09-28 寫 flightwake-tower 在 `~/orca/flightwake-tower`,2026-12-13 這台機器上找不到——它的輸出器已由核心的 `traps export` 取代,跨 repo 查詢若還要,請告知它在哪。
0. **1.0 計畫**:照 `docs/plans/release-1.0.md` 的未勾選項續做。
1. **[Kai] 對外推廣**(計畫 C):2026-11-11 已發 YouTube 四支、README 與網站影片、X 串文、Reddit 兩個每週串的留言、Threads、IG Reel、FB 專頁 Reel(連結見 [[261111-release-019]])。接下來:Reddit 獨立經驗文要等帳號有 karma 或改用個人帳號。文案 Kai 本人寫，實作者只做事實核對、不改寫。
2. **[Kai]** 舊待決:roles 座位設計對只有 AGENTS.md 的 repo 的影響、`~/.claude/projects` 下的 scratch session 資料夾是否刪除;`~/.codex/config.toml` 裡兩條 `/Users/Shared/fw-demo/shop-api` 的信任設定與 `/Users/Shared/fw-demo` 是否清掉(錄影用，備份 `config.toml.bak`)。
3. **[Kai] 全域模式真 session 驗證**:在 `/Users/Shared/fw-global-test` 用 Claude Code、Codex、agy 各開新 session,確認 skill 叫得到、收尾提醒只響一次(已於 2026-12-03 本機實裝)。
4. 未驗證平台:Windows(含 Intl 語系)、Linux Intl、Gemini CLI hook 真機。根目錄 plugin 補 icon(只影響官方目錄上架)。
5. 低優先:SCOPE+ 格式向使用者確認、向使用者要「最近重複踩到的 trap」驗證 confidence 三型、範例 repo。
