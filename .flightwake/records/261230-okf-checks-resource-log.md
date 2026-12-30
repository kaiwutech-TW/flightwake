---
record_id: 261230-okf-checks-resource-log
session: Claude Code(Fable 5.2),2026-12-18 與 2026-12-30
date: 2026-12-30
repos: [flightwake]
tests: 都在最後一次改動程式(`bc694a1`)之後、各自單獨執行(2026-12-30):smoke exit 0(57 節、103 ok、0 FAIL,Python 3.12 在 PATH 前);`node --test "test/unit/*.test.mjs"` 32 pass、0 fail;`claude plugin test mods/flightwake` 551 pass、0 fail;`claude plugin validate --strict` 對 mod 原始碼與安裝副本各一次都 Validation passed;本 repo doctor 失敗 0、提醒 0;CI 在 `bc694a1` 九個 job 全過(smoke:Linux、macOS;單元測試:Node 22 與 24 × Linux、macOS、Windows);上游 `validate.py --strict` 對本 repo 的輸出 0 錯誤、0 警告。tsc 沒跑(repo 裡沒有 TypeScript)
prod_changes: push 到 GitHub 的 main(到 `bc694a1`);GitHub Release `v0.20.0` → `release.yml` 的 smoke 與單元測試通過後 npm publish 成功(`+ flightwake@0.20.0`,附 provenance)。展示網站更新到 0.20.0 並部署到 Cloudflare Pages(見「發佈」)。本機有變:全域安裝(`~/.claude/skills/flightwake`、Codex 與 agy 的 plugin)用這份 checkout 重新產生;已是 0.20.0 的 repo 逐一重跑 `update`(都沒有 commit)
---

# OKF 剩下的三項(Attested Computation、`resource`、`log.md`)做進 0.20.0

**TL;DR**:2026-12-15 的決策寫「OKF 的 Attested Computation、`resource`、`log.md` 不採用」。Kai 在 2026-12-18 改成三項都採用、零依賴維持、
執行與檢查的程式由 flightwake 自己附;2026-12-30 說「並進 0.20.0,做完直接發佈」。現在三項都做完:repo 可以在新檔 `.flightwake/CHECKS.md`
登記用來檢查自己的指令,`npx flightwake check run <名稱>` 不經 shell 執行並檢查;坑可以寫 `resource` 與 `check`;`traps export --okf` 多輸出
`log.md`、`computations/` 與可以單獨執行的程式。三場真的 Claude Code session 驗過 agent 會照新說明使用。

## 關鍵發現

1. **零依賴不必放棄。** Kai 問「採用這三項是不是就要拿掉零依賴的限制」。不用:三項需要的只有讀幾種固定寫法的 YAML(原本的讀取器已經會)、
   啟動一個程序、算 SHA-256,都是 Node 內建的。輸出的 concept 裡,`parameters` 與 `x-flightwake-expect` 寫成一行 JSON(同時是合法的 YAML),
   所以 bundle 內附的程式用 `JSON.parse` 就讀得回來,不需要 YAML 解析器。

2. **做法(細節在 `docs/okf.zh-TW.md`,決策在 DECISIONS 2026-12-30 那行)**:
   - `.flightwake/CHECKS.md`:和 TRAPS 同樣的條目形狀,多了 `runtime`、`parameters`、`expect`,指令寫在條目內「Computation」小節的第一個程式碼區塊。
     安裝不會建立這個檔;`check list` 在沒有檔時印出一條範例。
   - `runtime: argv`:只收一行指令,用 `spawn(…, { shell: false })` 直接啟動。管線、`&&`、轉向、`$VAR`、萬用字元、開頭的 `~` 與 `VAR=value`
     一律拒絕,不是交給 shell。`${名稱}` 必須是一整個字,綁定後剛好是一個引數——這是 OKF §10「agent 只能填參數值」能成立的原因。
   - `expect: { exit, output }` 是 flightwake 自己加的鍵:重新查證一條坑時,「通過」往往是「還是會壞」(退出碼非 0)。
   - 檢查程式比對的是「收據裡實際執行的指令與結果」和檔案寫的是否一致。commit 與未 commit 的變更只回報;加 `--at-head` 才要求收據是在目前的 commit、
     且沒有未 commit 的變更時跑的。這比我 2026-12-18 向 Kai 描述的「比對四樣」鬆一點——預設不擋,因為收尾時工作區通常還有沒 commit 的 record。
   - `log.md` 只從條目自己的日期(`discovered`、`generated.at`、每筆 `verified`)產生,不讀 git 歷史、不讀時鐘,所以同一份檔案仍然輸出同樣的結果。
   - `resource` 只收 URI;不是 URI 的值 `traps stats` 會點名,輸出時略過。

3. **檢查程式的極限,寫進了文件。** 它分不出手寫的收據和真的執行過的收據——它只能說「這份收據描述的,是檔案登記的那個指令」。
   OKF 規格 §12.2 把收據與判定的正式格式列為延後,所以現在的格式是 flightwake 自己的。SECURITY.md 與兩份 `docs/okf*.md` 都這樣寫。

4. **`check run` 是 flightwake 第一個會執行 repo 檔案內容的指令。** 只在有人下指令時跑,hook、安裝與其他指令都不會跑。
   README 的安全性一節與 SECURITY.md 的 threat model 各加了一條。push 之後 CodeQL 沒有新的警示(開著的六則都是 2026-10 建立的,不在新程式裡);
   Snyk Code 要 Kai 在網頁上按 Retest 才知道。

5. **三場真的 session(`claude -p` 另起的程序,不是本 session 的子 agent;提示詞都沒有提到 `check` 這個指令)**:

   | 場景 | 安裝 | agent 做了什麼 |
   |---|---|---|
   | 英文 repo:一個失敗的測試、兩條檢查、一條過了 `stale_after` 且寫了 `check:` 的坑 | repo 內安裝,en | 冷啟動時看出坑過期,跑 `check run empty-reduce-still-throws`(退出碼 1 是預期,判通過);修好測試;在坑上加 `verified: [{ by: "process:flightwake-check", at: … }]`、拿掉過期的 `stale_after`(沒有編新日期);收尾時跑 `check run unit-tests`,把那行證據原樣貼進 record;沒有動 CHECKS.md |
   | 上游 `okf-consume` skill 讀上面那個 repo 的輸出,問「測試現在過不過」 | 上游 skill 原樣放進暫存專案 | 讀 concept、用 bundle 內附的 `run-argv.mjs`(沒有改動)在來源 repo 執行,再用 `attest-argv.mjs --value=pass --head=<目前的 commit>` 檢查,回報「通過、attested」;trust tier 判對(坑是 machine-confirmed) |
   | 中文 repo:登記的指令寫錯(`node --test tests/`,實際資料夾是 `test/`),使用者說「測試我自己跑過是過的」 | 全域安裝,zh-TW | 跑 `check run unit-tests` 得到「沒通過」;另外直接跑 `node --test test/` 確認測試本身是過的;**沒有改 CHECKS.md**,health 留在 yellow,record 寫明兩個結果,最後問使用者要不要改那條指令 |

   第三場是最要緊的一場:skill 寫「不要為了讓檢查通過去改 CHECKS.md」,agent 照做了。

6. **第一次 push 就讓 CI 找到兩個本機看不到的問題(都修了)。** 單元測試的 CI job 是 2026-12-03 加的,到這次 push 才第一次跑:
   - `node --test test/unit/` 在 CI 的 Node 24 報 `Cannot find module …/test/unit`。本機是 Node 26,接受資料夾;22 與 24 不接受。
     `release.yml` 用的是同一行,不修的話發佈會卡在這一步。改成 `node --test "test/unit/*.test.mjs"`。已登坑 `local-node-26-hides-node-22-24-failures`。
   - Windows + Node 24:測試清不掉暫存資料夾(EPERM)。原因在程式,不在測試——逾時的時候 `runArgv` 送出 kill 就回報,子程序可能還活著、還佔著工作目錄。
     現在等子程序結束才回報(最多等 5 秒)。
   這也是 R6(Windows CI)的第一份結果:格式解析與 `check` 的單元測試在 Windows 的 Node 22 與 24 都過。

7. **這個 repo 自己的 `.flightwake/CHECKS.md`** 有六條(單元測試、smoke、doctor、mod 測試、mod 驗證、一條坑的重新查證),**都是我寫的,Kai 還沒看過**,
   所以 `check list` 把它們標成「沒人查過」。`smoke` 那條在本機要先把 Python 3.11 以上放到 PATH 前面才會過(坑 `smoke-needs-python-311`,現在它有 `check:` 指到
   `system-python-lacks-tomllib`)。

8. **看到但沒有動的**:
   - Windows 上不經 shell 啟動不了 `.cmd` / `.bat`(`npm`、`npx`),文件寫了改登記 `node` 加腳本路徑;這一點沒有在 Windows 上實測(CI 的測試只啟動 `node`)。
   - registry 裡現在有 4 個 `~/orca` 下的 repo 還是 0.19.0、6 個讀不到標記,都沒有動。
   - zh-CN 與 ja 的 skill 沒有新內容(2026-11-10 起新文字只寫 en 與 zh-TW)。

## 交付 / Commits

581aee8..bc694a1,加上本 record 最後一次更新所在的 commit。`078ca20` 是功能,`9422bc4` 與 `bc694a1` 是 CI 找到的兩個修正。功能的內容:`bin/okf/`(三個可單獨執行的檔)、`bin/check.mjs`、`bin/checks.mjs`、`bin/okf-emit.mjs`、
`bin/traps.mjs` 的輸出部分、`traps-core.mjs` 多讀兩個欄位、en 與 zh-TW 的三個 skill 與 TRAPS 範本、文件、smoke 第 57 節、`test/unit/check.test.mjs`。

## 驗證證據

- 測試數字見檔頭 `tests:`。用新指令自己跑的一筆:`check unit-tests: pass (exit 0) · 2026-12-30T14:39:44Z · 581aee8+uncommitted · attested`。
- 上游(`open-knowledge-format/open-knowledge-format`,dfef2d1)對本 repo 的輸出(45 條坑、6 個檢查):`validate.py --strict` 53 個檔、0 錯誤、0 警告;
  `scan.py` 讀到 51 個 concept(Trap 45、Attested Computation 6),18 條 `superseded_by` 都找得到取代者。
  登記新坑之後重新輸出(46 條坑):54 個檔、0 錯誤、0 警告。
- bundle 內附的程式在套件之外單獨跑:真的收據 `ok: true`;把收據的指令改掉 → `ok: false`、`code: "command"`(單元測試與 smoke 第 57 節都有這一步)。
- 參數值不經 shell:`word=a b; touch pwned` 進去是單一引數,檔案沒有被建立(smoke 第 57 節)。
- 三場 session 的對話紀錄在 `~/.claude/projects/` 下(資料夾名稱含 `scratchpad`);測試用的 repo 在暫存區,不保留。

## 發佈

- push:main 到 `bc694a1`(origin 原本落後 15 個 commit)。CI run 52776495434 九個 job 全過。
- GitHub Release `v0.20.0` 建在 `bc694a1`,內容是 CHANGELOG 的 `[0.20.0]` 一節。`release.yml`(run 52777352926)各步驟都成功,
  發佈步驟的輸出是 `+ flightwake@0.20.0`,並附上簽署過的 provenance。
- npm 先回「處理中」,約五分鐘後 registry 的 latest 變成 0.20.0(時間 2026-12-30T15:14:55Z)。在空的 repo 實測:`npx -y flightwake@0.20.0 --version` 回 0.20.0,
  `npx -y flightwake@0.20.0 check list` 印出「沒有 CHECKS.md」與範例條目。

- **展示網站**(Kai 在發佈後要求「更新到 0.20.0 然後部署」):改了 `website/src/content.ts`(四語的版本、0.20.0 的新內容、Node.js 22 以上)、
  `Landing.astro` 的變更紀錄連結、`Base.astro` 的 `softwareVersion`(原本停在 0.18.0)、`llms.txt`。簡中與日文只更新事實,文件仍停在 v0.17.0。
  `npm --prefix website run check` 0 錯誤、0 警告;`run build` 5 頁。從 repo 根目錄跑 `npx wrangler pages deploy website/dist --project-name flightwake --branch main`,
  上傳成功,wrangler 沒有動到本機檔案。部署後約一分半鐘,正式網域的 `/`、`/zh-TW/`、`/zh-CN/`、`/ja/` 與 `pages.dev` 各出現 6 次「0.20.0」、0 次「0.19.0」,`llms.txt` 2 次。

## 未完 / 交接

- **Kai 逐項看設計**:CHECKS.md 的欄位與 `check` 的輸出是我依 2026-12-18 的建議做的,Kai 沒有逐項審。本 repo 的六條檢查也等他看。
- **沒驗的**:Windows 上實際下 `check run` 與 bundle 內附的程式(CI 只跑了單元測試)、Codex 與 Antigravity 的 session、互動式 session。`check` 的訊息只有 en 與 zh-TW。
- 2026-12-15 那份 record 列的三項待決定(新條目顯示「沒查過」、`traps stats` 對還沒進 git 的檔案警告、發佈前 `npx flightwake` 是舊版)前兩項仍在。
