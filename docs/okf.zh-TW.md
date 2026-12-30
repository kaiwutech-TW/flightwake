# flightwake 與 OKF

> [English](okf.md) | 繁體中文

[OKF](https://github.com/open-knowledge-format/open-knowledge-format)(Open Knowledge Format)是知識 bundle 的格式:一個放
Markdown 檔的資料夾,每個檔有 YAML frontmatter。flightwake 的檔案不是 OKF bundle——`.flightwake/` 保留自己的單檔 registry、
`[[連結]]`、`active` / `superseded` 與 `confidence`。flightwake 從 OKF 拿三樣東西:

1. **觀念,用在 `TRAPS.md` 裡。** 坑條目可以帶 OKF 的出處、查證與時效欄位,寫法和 OKF 相同,flightwake 也照 OKF 的規則讀。
2. **Attested Computation,做成 `CHECKS.md`。** repo 登記用來檢查自己的指令(它的測試、某條坑的重查),每一條有合約、
   負責執行的執行程式,以及檢查收據的檢查程式(見 [CHECKS.md 與 `flightwake check`](#checksmd-與-flightwake-check))。
3. **單向輸出**,讓 OKF 的工具把一個 repo 的坑與檢查當成 v0.3 bundle 來讀。

三者都是**實驗性**的:OKF 還沒到 1.0,次版本之間可能有不相容的改變,所以這些欄位、`CHECKS.md`、`check` 指令和輸出都不在
[1.0 相容承諾](spec.md)內。帶了這些欄位的條目無論如何都讀得到——讀取端會忽略不認得的欄位。flightwake 維持零依賴:
它只讀這幾個欄位會用到的 YAML 寫法,不是完整的 YAML;執行程式與檢查程式只用 Node 內建的模組。

## 逐版對照:flightwake 用到哪裡

| OKF | 那一版帶來的東西 | 在 `.flightwake/TRAPS.md` | 在輸出的 bundle |
|---|---|---|---|
| 0.1 | Markdown 加 frontmatter;`type`、`tags` | 條目的形狀(一個檔放很多條) | 一條一個檔,`type: Trap`、`tags` |
| 0.1 | `title`、`description` | `name`;根因那一行 | 由這兩者產生 |
| 0.1 | `resource`:concept 所描述資產的 URI | 選填:這條坑所講的那一個外部東西 | 是 URI 時照原樣 |
| 0.1 | `index.md`、`log.md` | 不用:只有一個檔,歷史在 git | 有 `index.md`,以及依條目自己帶的日期組出來的 `log.md` |
| 0.1 | concept 之間的 Markdown 連結 | `[[名稱]]`,flightwake 自己的慣例 | `[[條目]]` 轉成 Markdown 連結 |
| 0.2 | `sources`,含 `id`、`title`、`author`、`usage_count`、`last_modified`、`usage_window`;`[^id]` 註腳 | 選填,寫法相同 | 照原樣;repo 裡的檔案或 commit 改寫成描述文字 |
| 0.2 | `generated: { by, at }` 與 `verified: [{ by, at }]`;trust tier | 選填,寫法相同;`traps stats` 會列出 tier | 照原樣;輸出程式不會自己加 |
| 0.2 | actor 寫法:`<工具>/<模型>`、`human:<代號>`、`team:`、`process:` | 用在上面那些欄位;寫法不對時 `traps stats` 會標出 | 照原樣 |
| 0.2 | `status`:`draft` / `stable` / `deprecated` | `active` / `superseded`;OKF 的三個字也讀得懂 | `stable` / `deprecated` / `draft` |
| 0.2 | `stale_after` | 選填;坑提示與 `traps stats` 會標出過期待查的條目 | 照原樣 |
| 0.2 | Attested Computation(`runtime`、`parameters`、`executor`、`attester`) | 寫在 `.flightwake/CHECKS.md`,不在 TRAPS;坑用 `check: <名稱>` 指過去 | `computations/<名稱>.md`,執行程式與檢查程式放在 `references/flightwake/` |
| 0.3 | `superseded_by` | 有——寫取代它的條目名稱 | 那個 concept 的路徑 |
| 0.3 | 根 `index.md` 的 bundle 資訊(`okf_version`、`title`、`description`、`license`),重新產生時要保留 | — | 會寫;你加的 frontmatter 會保留 |
| 0.3 | 自訂欄位命名為 `x-<producer>-<name>` | — | `x-flightwake-*` |
| 0.3 | 不以 `/` 開頭的路徑,從所在檔案的資料夾算起 | — | 欄位寫 `/traps/<名稱>.md`,內文用相對連結 |
| 0.3 | 只有時間在 `generated.at` 之後(含同時)的查證才算進 trust tier | 有 | 由讀取端套用 |
| 0.3 | 沒人定義過的 `status` 不算現行 | 有:這條不再被提示,`traps stats` 會標出 | status 照原樣輸出 |
| 0.3 | 空值等於沒寫;單一項目等於一項的清單;只寫日期代表那天的 UTC 零時 | 有 | — |
| 0.3 | 以 `.` 開頭的檔不屬於 bundle;沒有 `type` 的 `.md` 不是 concept | — | 資料夾裡以 `.` 開頭的檔會略過 |

## TRAPS.md 裡的欄位

全部選填,寫法和 OKF 相同。每個欄位可以寫成一行,也可以寫成縮排的區塊。

```yaml
generated: { by: "claude-code/opus-5.5", at: "2026-12-15T09:00:00Z" }
verified:
  - { by: "human:ada", at: "2026-12-16T02:00:00Z" }
  - { by: "codex/gpt-5.5", at: "2027-01-10T08:30:00Z" }
stale_after: "2027-03-01"
sources:
  - { id: "docs", resource: "https://example.com/hooks", title: "Hooks reference" }
```

- **`generated`**——現在這份內容是誰寫的、上次實質改動的時間。改錯字不會動 `at`。
- **`verified`**——每次重新查證這條仍然成立,就加一筆。舊的留著當歷史。只有時間在 `generated.at` 之後(含同時)的才算數:
  人查過之後 agent 又改寫了條目,那個人並沒有讀過新的文字。
- **trust tier**,由算數的那幾筆得出:一筆都沒有 → *unverified*;只有 agent、團隊或程序 → *machine-confirmed*;
  至少一筆 `human:<代號>` → *human-reviewed*。agent 只有在本人於該 session 親口說他自己查過時,才能寫 `human:`(`/fw-trap`)。
- **`stale_after`**——這個時間起該重新查證。過期不代表內容錯了。讀不懂的值一律不當成「還沒過期」。不知道確切日期就不要填;
  是「條件」的寫在 `retire_when`。
- **`sources`**——這條所依據的外部資料。內文用註腳 `[^docs]` 引用。
- **`resource`**——`resource: "https://…"`,這條坑所講的那一個外部東西(某廠商的 API、某個工具)的 URI。多數坑沒有。
  repo 裡的檔案寫在 `paths`,這條所依據的資料寫在 `sources`;不是 URI 的值不會輸出,`traps stats` 會標出來。
- **`check`**——`check: <名稱>`,`CHECKS.md` 裡用來重查這條坑的條目(見下一節)。名稱對不到條目時 `traps stats` 會標出來。
- **`confidence` 不是 trust tier。** tier 說的是誰重新查證過這段文字;`confidence` 評的是根因有多確定,門檻不對稱
  (要論證「會壞」,`probable` 就夠;要論證「這樣做安全」,只能用 `confirmed`)。人審過的誤診仍然是誤診,所以兩個都留。

用到這些欄位的地方:

- `npx flightwake traps stats`——一行列出三個 tier 各幾條與過期待查的條數(registry 有用到這些欄位時才顯示);每條過期的各一行警告;
  用不上的東西各一行說明:缺 `by` 或 `at` 的查證、不是 actor 寫法的 `by`、讀不懂的時間、沒人定義過的 status。
  `--json`:每條有 `trust`、`verified`、`generatedBy`、`staleAfter`、`stale`,最上層有 `fieldNotes`。
- 坑提示(Claude Code 與 Codex)——過期的條目顯示成 `[confirmed, stale since 2027-03-01]`,並附一行說明採信前要先查。
- `/fw-trap` 與 `/fw-coldstart`——各欄位什麼時候寫、遇到過期的條目怎麼處理。

## CHECKS.md 與 `flightwake check`

`.flightwake/CHECKS.md` 列出 repo 登記用來檢查自己的指令。安裝時不會建立這個檔:repo 有這種指令時再建
(檔案不存在時,`npx flightwake check list` 會印出一條範例)。格式和 `TRAPS.md` 相同——frontmatter 加內文——
每一條就是一個 OKF 的 Attested Computation:

````markdown
---
name: unit-tests
runtime: argv
status: active
discovered: 2026-12-30
generated: { by: "human:ada", at: "2026-12-30T09:00:00Z" }
---
解析器與輸出程式的測試。

#### Computation

```
node --test "test/unit/*.test.mjs"
```
````

- **`runtime: argv`**——計算是一行指令,直接啟動,不經 shell。以空白分字;`'…'` 與 `"…"` 把幾個字合成一個。
  管線、`&&`、`;`、轉向、`$VAR`、`$(…)`、反引號、萬用字元、`~` 和開頭的 `VAR=value` 一律拒絕,不會悄悄原樣傳下去——
  要用管線就寫成腳本,再登記那支腳本。引號裡面這些字元只是普通文字(`"…"` 裡的 `$` 與反引號仍然拒絕),
  所以 `"test/unit/*.test.mjs"` 會原樣交給程式,由程式自己展開。其他 runtime 可以寫、也會輸出,但 flightwake 不執行。
  在 Windows 上,`.cmd` 或 `.bat` 的轉接檔(`npm`、`npx`)不經 shell 無法啟動:請改登記 `node` 加腳本路徑。
- **`parameters`**——每一項是 `{ name, type, required }`,和 OKF 的定義相同。指令裡整個字是 `${名稱}` 時會換成傳入的值,
  而且剛好是一個引數:不會被拆開,不會拼進別的字;選填的參數沒給時,那個字直接拿掉。呼叫的人只能給值,不能改別的。
  程式會把 `-` 開頭的值當成選項時,在參數前面放 `--`。
- **`expect: { exit: 1, output: "文字" }`**——flightwake 自己的欄位:什麼樣的執行結果算通過。預設是退出碼 0。
  坑的重查要寫成「通過代表這條坑仍然成立」。
- `status`、`tags`、`generated`、`verified`、`stale_after`、`sources` 的意思和在 `TRAPS.md` 裡一樣。在這裡 trust tier
  說的是**定義**:這行指令上次改動之後,有誰看過。

```bash
npx flightwake check list                       # 列出條目、能不能執行、定義的 tier
npx flightwake check run unit-tests             # 執行;通過或沒通過;實際執行的是不是檔案裡那一行
npx flightwake check run unit-tests --receipt=receipt.json
npx flightwake check attest unit-tests --receipt=receipt.json [--value=pass|fail] [--at-head]
```

`check run` 啟動指令、保留輸出的最後 64 KiB,然後印出:結果、執行時所在的 commit、當時有沒有未 commit 的變更、
`CHECKS.md` 本身有沒有未 commit 的變更、定義的 tier、檢查程式的判定,以及一行可以原樣抄進 record 的文字。
只有「通過且檢查合格」才回傳 0。除非用 `--receipt` 指定檔案,否則什麼都不寫。`check attest` 拿存下來的收據和
現在的 `CHECKS.md` 比對。

檢查程式查什麼、查不到什麼:

- **來源**——收據裡的指令,就是條目的指令加上收據裡的參數,逐字相同。換了指令、改過條目、多一個字,都不合格。
- **忠實**——要顯示的結果,就是收據的退出碼與輸出算出來的結果;輸出也還符合它記下的雜湊。
- **`--at-head`**——那次執行是在現在這個 commit、而且當時沒有未 commit 的變更。預設不開:測試通常在包含它的那個
  commit 之前就跑了,所以 commit 只回報、不強制。
- 它**分不出**收據是手寫的還是真的跑出來的。OKF 範例裡的檢查程式會用工作編號回資料倉儲重讀結果;本機的指令沒有
  這種外部紀錄。這裡的檢查抓得到的是無心的錯——跑了別的指令、拿舊結果、定義改過、結果被轉述——抓不到刻意偽造的檔案。
  同理,`verified` 和這裡的檢查仍是兩回事:一個講定義,一個講某一次執行。

`check run` 是 flightwake 唯一會啟動「repo 檔案裡寫的東西」的指令,而且只在有人下這個指令時才啟動:hook、安裝步驟
和其他指令都不會執行檢查。這個檔在 git 裡,能 commit 的人就能改指令——信任程度和 `package.json` 的 script 一樣。
在不熟的 repo 裡,先讀過條目再執行。

坑用 `check: <名稱>` 指出自己的重查。`check run <名稱>` 回報「通過且檢查合格」之後,`/fw-trap` 會在那條坑加上
`verified: { by: "process:flightwake-check", at: … }`(機器查過),`/fw-record` 則把那一行紀錄文字抄進 record 的證據。

## 輸出(generate 這一側)

```bash
npx flightwake traps export --okf=okf            # 寫出 okf/index.md、okf/log.md 與 okf/traps/*.md
npx flightwake traps export --okf=okf --dry-run  # 只說會改什麼
```

有 `CHECKS.md` 時,還會寫出 `okf/computations/<名稱>.md`;`runtime: argv` 的條目另外附上 `okf/references/flightwake/`——
執行程式與檢查程式,三個沒有任何依賴的 `.mjs` 檔,和 `flightwake check` 跑的是同一份程式:

```bash
node references/flightwake/run-argv.mjs computations/unit-tests.md --cwd=<原 repo 的 checkout> > receipt.json
node references/flightwake/attest-argv.mjs computations/unit-tests.md receipt.json --value=pass
```

- `TRAPS.md` 與 `CHECKS.md` 仍是來源。它們改了就再跑一次;同樣的檔永遠輸出同樣的 bundle,所以這個資料夾可以 commit、
  可以比對差異。不要改 concept 檔。
- `log.md` 只用條目自己帶的日期組成——`discovered`、`generated.at`、每一筆 `verified`——不看 git 歷史,也不看執行當下的時間,
  所以同樣守這條規則。條目哪一天被標成 superseded 沒有寫在任何地方,log 裡不會列出。
- 輸出的 `index.md` 的 frontmatter 歸你:可以加 `license`,或改 `title`、`description`,下次輸出會保留(只有 `okf_version` 跟著輸出程式走)。
- 資料夾必須是新的、空的,或上次輸出的那個。裡面有別的東西就拒絕、什麼都不寫;符號連結一律不跟隨。只有這個指令寫出的檔會被覆蓋或移除。

| TRAPS 條目 | OKF v0.3 concept(`traps/<名稱>.md`) |
|---|---|
| (每一條) | `type: Trap` |
| `name` | `title`,以及檔名 |
| 根因那一行(沒有就取內文第一行) | `description` |
| `tags` | `tags` |
| `status: active` / `superseded` / `draft` | `status: stable` / `deprecated` / `draft`;其他的字照原樣輸出 |
| `superseded_by: <名稱>` | `superseded_by: /traps/<名稱>.md`(名稱不是條目時不輸出) |
| `generated`、`verified`、`stale_after`、`sources`、`usage_window` | 同名欄位,照原樣 |
| `resource` | 是 URI 時輸出 `resource` |
| `check: <名稱>` | `x-flightwake-check`;內文沒有連過去時,結尾加一行連到 `computations/<名稱>.md` |
| 來源的 `resource` 是 repo 裡的檔案或 commit | `<repo> repository: <路徑>`——寫成描述文字,因為那個檔不在 bundle 裡 |
| 內文的 `[[名稱]]` | `<名稱>` 是條目時轉成 Markdown 連結(OKF 不把 wikilink 算作連結) |
| `confidence`、`type`、`discovered`、`paths`、`commands`、`retire_when` | `x-flightwake-confidence`、`x-flightwake-type`……(OKF 的讀取端會保留不認得的欄位) |

| CHECKS 條目 | OKF v0.3 concept(`computations/<名稱>.md`) |
|---|---|
| (每一條) | `type: Attested Computation` |
| `name`;`description`,沒有就取內文第一行 | `title` 與檔名;`description` |
| `runtime`、`parameters` | 同名欄位(`parameters` 寫成 JSON——它同時是合法的 YAML——檢查程式不必帶 YAML 解析器就讀得了) |
| `runtime: argv` | `executor.resource`、`executor.receipt` 與 `attester.resource`,指向 `references/flightwake/` |
| `expect` | `x-flightwake-expect` |
| 內文,含 `Computation` 標題與程式碼區塊 | 內文——OKF 也是這樣找計算的 |
| `status`、`tags`、`generated`、`verified`、`stale_after`、`sources` | 和坑相同 |

不捏造任何東西。條目沒有 `verified`,輸出也不會有——輸出程式不能替任何人背書——所以 OKF 的讀取端會把它看成 *unverified*,
意思是沒有人記下重新查證,不是內容不對。輸出程式也不會自己加任何時間。bundle 的 `index.md` 寫了 `x-flightwake-confidence`
和 trust tier 各自怎麼讀。

## 讀取 bundle(consume 這一側)

flightwake 沒有讀別人 bundle 的讀取器:那需要完整的 YAML 解析器,而 flightwake 沒有任何依賴。OKF 的 `okf-consume` skill 可以裝在
Claude Code、Codex 與 Antigravity(見 OKF repo 的 README),它讀這個輸出資料夾的方式和讀任何 bundle 一樣。
它的 `okf-generate` skill 是用來寫資料資產(資料表、指標、作業手冊)的 bundle——那是 flightwake 留給 OKF 的知識層。

2026-12-30 用這兩個 skill 所執行的腳本檢查過(OKF repo 在 `dfef2d1`):

- 本 repo 自己的輸出(45 條坑、6 個檢查):`validate.py --strict` 判定合規(53 個檔、0 錯誤、0 警告);`scan.py` 讀到 51 個 concept——
  45 條坑(21 條現行、24 條 deprecated,帶 `superseded_by` 的 18 條都找得到取代者)與 6 個 Attested Computation。
  本 repo 的條目目前都還沒有 `verified`,所以 51 個都讀成 unverified。
- 一份用上所有坑欄位的範例 registry(2026-12-15):合規,有一則預期中的警告(沒人定義過的 status 照原樣輸出)。`scan.py` 算出的 trust tier
  與過期條目,和 `traps stats` 一致。

真的 Claude Code session(無頭,各一次):2026-12-15 `okf-consume` 讀了一份輸出,回答時的 trust tier 正確;2026-12-30 它回答
「測試現在過不過」的方式,是用 bundle 內附的 `run-argv.mjs`(沒有改動)在來源 repo 的 checkout 裡執行 `unit-tests` 這個 computation,
再用 `attest-argv.mjs` 檢查收據,並回報結果是 attested。沒試過:Codex、Antigravity、互動式 session、Windows。

在 repo 裡面,agent 直接讀 `.flightwake/TRAPS.md`,照 flightwake 自己的規則(`/fw-coldstart`):跳過 superseded 的條目、
順著 `superseded_by` 讀取代它的那條、`confirmed` 以下的一律當線索、過期待查的條目先查再採信。
