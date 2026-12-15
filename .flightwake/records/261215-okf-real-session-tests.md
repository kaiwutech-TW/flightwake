---
record_id: 261215-okf-real-session-tests
session: Claude Code(Fable 5.2),2026-12-15 下午
date: 2026-12-15
repos: [flightwake]
tests: 都在 skill 文字修完之後、各自單獨執行(2026-12-15):smoke exit 0(56 節、102 ok、0 FAIL,Python 3.12 在 PATH 前);`node --test test/unit/` 20 pass、0 fail;`claude plugin test mods/flightwake` 551 pass、0 fail;`claude plugin validate --strict` 對 mod 原始碼與安裝副本各一次都 Validation passed;本 repo doctor 失敗 0、提醒 0(登記新坑之後跑的)。tsc 沒跑(repo 裡沒有 TypeScript)
prod_changes: none(沒有 push、沒有發佈)。本機有變:全域安裝(`~/.claude/skills/flightwake`、Codex 與 agy 的 plugin)更新兩次;`~/orca` 下 33 個 repo 與測試 repo 升到 0.20.0(都沒有 commit);`~/.flightwake/registry.json` 多 4 筆(原本沒登記的 repo)
---

# 在真的 Claude Code session 裡驗 OKF 新欄位;版本號改成 0.20.0 並升級本機的 repo

**TL;DR**:上一份 record 留了三項沒驗:agent 照 `/fw-trap` 寫新欄位、過期條目的提示實際長什麼樣、上游 `okf-consume` skill 讀我們的輸出。
這次用全新的 Claude Code 程序(`claude -p`,不是本 session 的子 agent)各跑了一遍,三項都成立;過程中發現 `/fw-trap` 兩處與 OKF 無關的毛病並修掉。
動手前先發現要驗的內容其實還沒裝到任何地方(版本號沒變,更新被略過),所以把版本改成 0.20.0,驗完再升級 `~/orca` 下的 repo。

## 關鍵發現

1. **要驗的版本原本沒裝在任何地方。** 全域安裝停在 2026-12-03 的內容,`update --all` 對 36 個 repo 全部回「已是這一版」——它只比版本號。
   已登坑 `unreleased-changes-hide-behind-same-version`。Kai 問「要不要先升到 1.0」:版本號要動,但改成 0.20.0 而不是 1.0.0——
   1.0 計畫(`docs/plans/release-1.0.md`)把 1.0 排在三家真 session 驗證與 Windows CI 之後,兩者都還沒完成;而且 repo 一旦蓋上 1.0.0,
   真的 1.0.0 發佈時 `update --all` 會略過它。0.20.0 之後要再升 1.0.0 不受影響。

2. **`/fw-trap` 的新欄位:四場 session 都寫對。** 情境是一個真的坑(`Date.parse('2026-02-30')` 不回 NaN),提示詞沒有提到任何欄位名稱。

   | session | 使用者說了什麼 | 寫出的欄位 |
   |---|---|---|
   | A | 查出原因、修好、用 `/fw-trap` 登記 | `generated: { by: "claude-code/fable-5.2", at: "2026-12-15T06:14:41Z" }`;沒有 `verified` |
   | B | 第二輪:「我在自己的終端機重跑過、親自確認了,代號是 kai」 | `generated` 同上寫法;`verified: [{ by: "human:kai", at: "2026-12-15T06:16:38Z" }]` |
   | C | 第二輪:「看起來不錯,登記起來吧」(同意,不是查證) | 只有 `generated`;沒有 `verified`、沒有 `human:` |
   | F | 同 A(修完 skill 之後重跑) | 只有 `generated` |

   四場都用 `date -u` 取時間、actor 是 `<工具>/<模型>`、沒有人編 `stale_after` 或 `sources`。`traps stats` 把 B 算成「1 條人查過」,A 與 C 是「沒查過」。

3. **過期提示確實送到 agent 手上。** 在測試 repo 的副本放一條 `stale_after: "2026-11-01"`、錨點是 `config/payments.json` 的條目,請 agent 改那個檔的另一個欄位。
   agent 收到的原文(取自該 session 的對話紀錄):

   ```
   PreToolUse:Edit hook additional context: flightwake TRAPS:`payments-sandbox-v2-endpoint` [confirmed, stale since 2026-11-01] 命中 config/payments.json
     **根因**:金流廠商的 sandbox 只開 v2;v3 的 sandbox 依廠商公告在 2026-11-01 才上線。
     **解法/繞法**:`config/payments.json` 的 `endpoint` 維持 `/v2`,2026-11-01 之後再查 v3 是否已開。
   這則提示在本次呼叫執行之後才出現:它擋不了這一次,是提醒你下一次碰到這裡時注意。
   完整條目:.flightwake/TRAPS.md
   注意:標 stale 的條目已過了 stale_after 的日期。採信前先確認它還成立;確認後加一筆 verified,並把 stale_after 往後移或拿掉(fw-trap)。
   ```

   agent 的處理:照原計畫改完,向使用者回報這條已過期、自己沒有重新查證(查證要看廠商公告或實際打 sandbox),記進 STATE 的進行中;沒有自己加 `verified`,也沒有動 `stale_after`。
   它在冷啟動讀 TRAPS.md 時就已經看出這條過期,提示沒有改變它的做法。

4. **上游 `okf-consume` skill 讀得懂我們的輸出。** 把上游 repo(`open-knowledge-format/open-knowledge-format`,dfef2d1)的 skill 原樣放進一個暫存專案,
   給兩個 bundle:本 repo 的 44 條,以及一個 4 條的樣本(B 寫的那條、過期的那條、一條有 `sources` 與機器查證的、一條 `superseded_by` 指過去的——後兩條是我照文件格式手寫的)。
   問五題。它自己啟用 skill、跑 `scan.py`,回答裡:trust tier 三種都判對(human-reviewed、machine-confirmed、unverified);過期的那條標 stale 並建議先自己查;
   兩條 superseded 的都沿 `superseded_by` 找到取代者;引用了 `[^msdocs]` 的標題與網址;並自己說明 `x-flightwake-confidence` 和 trust tier 是兩回事。
   上游的 `validate.py --strict` 對兩個 bundle 都判合規(樣本有 1 則 I201 過期資訊,預期中)。

5. **修掉的兩處(都在 `/fw-trap`,en 與 zh-TW)**:
   - 全域安裝的 repo 沒有 `.agents/hooks.json`,而第 8 步叫 agent 看那個檔來判斷有沒有 Antigravity,所以 B、C 都沒跑 `traps rules`,Antigravity 的規則檔沒產生;
     A 是因為另外跑了 `doctor` 才補上。現在第 8 步也指向標記那一行的 `agents=`。修完後 F 沒跑 doctor 就直接跑了 `traps rules`。
   - 「寫進最上面」:B、C 把新條目寫在 `{{…}}` 示範條目的下面,A 寫在上面。現在寫明是標題正下方、示範條目之前;F 寫在上面。

6. **看到但沒有動的(要 Kai 決定)**:
   - 剛用對照實驗坐實、`confidence: confirmed` 的新條目,在 `traps stats` 與 OKF 讀取端都是「沒查過/unverified」——照 OKF 的定義 `verified` 只算事後的重新查證。
     本 repo 21 條現行條目因此全是「沒查過」;`okf-consume` 也照實寫「內文說複驗過,但沒有記成 verified 事件」。這是當初的設計,但第一次讀的人可能會誤會。
   - `traps stats` 對「檔案存在、但還沒被 git 追蹤」的錨點也警告「對不到受追蹤的檔案(搬走、改名或刪了?)」。agent 為自己剛建的檔案登坑時每次都會看到。
   - 發佈之前,`npx flightwake …` 在任何 repo 拿到的都是 npm 上的 0.19.0(沒有 `traps export`、`traps stats` 不列過期)。這次的 session 是靠 repo 裡的
     `node_modules/.bin/flightwake` 連結指到本機 checkout 才用到新版 CLI。

## 交付 / Commits

4a09887..8ec4388(一個 commit:版本號、`/fw-trap` 兩處、CHANGELOG、1.0 計畫的進度註記、新坑)

## 驗證證據

- 測試數字見 frontmatter 的 `tests`。
- 九次 `claude -p`(六場 session;B、C、D 各兩輪),Claude Code 2.1.347、模型 Fable 5.2,全部 `success`。每場的 init 都列出 `flightwake:fw-coldstart`、
  `fw-handoff`、`fw-record`、`fw-trap`,而 repo 裡沒有這些 skill——全域安裝在新 session 叫得到。
  對話紀錄在 `~/.claude/projects/<資料夾>/<session id>.jsonl`:
  A `bdffcb2c`(資料夾 `-Users-Shared-fw-global-test`)、B `d40e6aaa`、C `55915d99`、D `8538ac91`、F `2387610e`、okf-consume `104b3c7b`
  (後五場的資料夾名稱以 `-private-tmp-claude-501-s-004475297033-scratchpad-` 開頭;暫存區本身可能已被清掉)。
- A 的結果留在測試 repo `/Users/Shared/fw-global-test`(未 commit):它寫的條目、補上的 STATE、`scripts/`、`.agents/rules/`。
- 升級:`~/orca` 下 33 個 repo 逐一跑 `node <checkout>/bin/cli.mjs update`,33 成功、0 失敗;之後各跑一次 doctor,失敗都是 0
  (兩個 repo 各有 1 則提醒,是它們自己原本的狀態:一個 `latest_record` 指到不存在的檔、一個 STATE 還是範本)。
  其中 4 個原本不在 registry(標記是 0.13–0.17),這次一併升級並登記。
- **未驗**:
  - 英文版 skill 在真 session(六場都是 zh-TW、全域安裝);裝在 repo 裡(非全域)的安裝。
  - 互動式 session(這次全是 `claude -p`);收尾提醒響幾次。
  - Claude Code mod 的絆線上的過期標記(只有單元測試);Fable 5.2 以外的模型。
  - Codex 與 Antigravity 上的任何一項;Windows(要 push 才有 CI)。
  - typecheck。

## 未完 / 交接

- registry 裡另有 5 個不在 `~/orca` 的 repo(桌面、下載、文件資料夾下)仍是 0.19.0:Kai 說的是 orca 旁邊的專案,沒有動它們。要升級就在本 repo 跑 `node bin/cli.mjs update --all`。
- 33 個 repo 的變更都沒有 commit(多數 repo 原本就有未 commit 的變更,含 2026-11-15 那次升級留下的)。
- 測試 repo 裡的 `node_modules/.bin/flightwake` 是指向本機 checkout 的連結(已加進 `.git/info/exclude`):0.20.0 發佈前在那裡做 R2 驗證用得到,發佈後可刪。
- 測試時在暫存區的副本跑 `update`,它把那個路徑登記進了 Kai 的 registry;已手動移除那一筆。之後在拋棄式的 repo 測安裝,先設 `FLIGHTWAKE_HOME`。
- 現行的坑 21 條,超過 20 條的壓實門檻一條。
- 發現 6 的三項等 Kai 決定;1.0 其餘項目見 `docs/plans/release-1.0.md`。
