# flightwake 與 OKF

> [English](okf.md) | 繁體中文

[OKF](https://github.com/open-knowledge-format/open-knowledge-format)(Open Knowledge Format)是知識 bundle 的格式:一個放
Markdown 檔的資料夾,每個檔有 YAML frontmatter。flightwake 的檔案不是 OKF bundle——`.flightwake/` 保留自己的單檔 registry、
`[[連結]]`、`active` / `superseded` 與 `confidence`。flightwake 從 OKF 拿兩樣東西:

1. **觀念,用在 `TRAPS.md` 裡。** 坑條目可以帶 OKF 的出處、查證與時效欄位,寫法和 OKF 相同,flightwake 也照 OKF 的規則讀。
2. **單向輸出**,讓 OKF 的工具把一個 repo 的坑當成 v0.3 bundle 來讀。

兩者都是**實驗性**的:OKF 還沒到 1.0,次版本之間可能有不相容的改變,所以這些欄位和輸出都不在 [1.0 相容承諾](spec.md)內。
帶了這些欄位的條目無論如何都讀得到——讀取端會忽略不認得的欄位。flightwake 維持零依賴:它只讀這幾個欄位會用到的 YAML 寫法,
不是完整的 YAML。

## 逐版對照:flightwake 用到哪裡

| OKF | 那一版帶來的東西 | 在 `.flightwake/TRAPS.md` | 在輸出的 bundle |
|---|---|---|---|
| 0.1 | Markdown 加 frontmatter;`type`、`tags` | 條目的形狀(一個檔放很多條) | 一條一個檔,`type: Trap`、`tags` |
| 0.1 | `title`、`description` | `name`;根因那一行 | 由這兩者產生 |
| 0.1 | `resource`:concept 所描述資產的 URI | 不用:坑描述的是行為,不是資產 | — |
| 0.1 | `index.md`、`log.md` | 不用:只有一個檔,歷史在 git | 有 `index.md`;沒有 `log.md` |
| 0.1 | concept 之間的 Markdown 連結 | `[[名稱]]`,flightwake 自己的慣例 | `[[條目]]` 轉成 Markdown 連結 |
| 0.2 | `sources`,含 `id`、`title`、`author`、`usage_count`、`last_modified`、`usage_window`;`[^id]` 註腳 | 選填,寫法相同 | 照原樣;repo 裡的檔案或 commit 改寫成描述文字 |
| 0.2 | `generated: { by, at }` 與 `verified: [{ by, at }]`;trust tier | 選填,寫法相同;`traps stats` 會列出 tier | 照原樣;輸出程式不會自己加 |
| 0.2 | actor 寫法:`<工具>/<模型>`、`human:<代號>`、`team:`、`process:` | 用在上面那些欄位;寫法不對時 `traps stats` 會標出 | 照原樣 |
| 0.2 | `status`:`draft` / `stable` / `deprecated` | `active` / `superseded`;OKF 的三個字也讀得懂 | `stable` / `deprecated` / `draft` |
| 0.2 | `stale_after` | 選填;坑提示與 `traps stats` 會標出過期待查的條目 | 照原樣 |
| 0.2 | Attested Computation(`runtime`、`parameters`、`executor`、`attester`) | 不用:flightwake 沒有「算出來的數值」這種東西 | 沒有 |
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
- **`confidence` 不是 trust tier。** tier 說的是誰重新查證過這段文字;`confidence` 評的是根因有多確定,門檻不對稱
  (要論證「會壞」,`probable` 就夠;要論證「這樣做安全」,只能用 `confirmed`)。人審過的誤診仍然是誤診,所以兩個都留。

用到這些欄位的地方:

- `npx flightwake traps stats`——一行列出三個 tier 各幾條與過期待查的條數(registry 有用到這些欄位時才顯示);每條過期的各一行警告;
  用不上的東西各一行說明:缺 `by` 或 `at` 的查證、不是 actor 寫法的 `by`、讀不懂的時間、沒人定義過的 status。
  `--json`:每條有 `trust`、`verified`、`generatedBy`、`staleAfter`、`stale`,最上層有 `fieldNotes`。
- 坑提示(Claude Code 與 Codex)——過期的條目顯示成 `[confirmed, stale since 2027-03-01]`,並附一行說明採信前要先查。
- `/fw-trap` 與 `/fw-coldstart`——各欄位什麼時候寫、遇到過期的條目怎麼處理。

## 輸出(generate 這一側)

```bash
npx flightwake traps export --okf=okf            # 寫出 okf/index.md 與 okf/traps/*.md
npx flightwake traps export --okf=okf --dry-run  # 只說會改什麼
```

- `TRAPS.md` 仍是來源。它改了就再跑一次;同一份 `TRAPS.md` 永遠輸出同樣的檔,所以這個資料夾可以 commit、可以比對差異。
  不要改 concept 檔。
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
| 來源的 `resource` 是 repo 裡的檔案或 commit | `<repo> repository: <路徑>`——寫成描述文字,因為那個檔不在 bundle 裡 |
| 內文的 `[[名稱]]` | `<名稱>` 是條目時轉成 Markdown 連結(OKF 不把 wikilink 算作連結) |
| `confidence`、`type`、`discovered`、`paths`、`commands`、`retire_when` | `x-flightwake-confidence`、`x-flightwake-type`……(OKF 的讀取端會保留不認得的欄位) |

不捏造任何東西。條目沒有 `verified`,輸出也不會有——輸出程式不能替任何人背書——所以 OKF 的讀取端會把它看成 *unverified*,
意思是沒有人記下重新查證,不是內容不對。輸出程式也不會自己加任何時間。bundle 的 `index.md` 寫了 `x-flightwake-confidence`
和 trust tier 各自怎麼讀。

## 讀取 bundle(consume 這一側)

flightwake 沒有讀別人 bundle 的讀取器:那需要完整的 YAML 解析器,而 flightwake 沒有任何依賴。OKF 的 `okf-consume` skill 可以裝在
Claude Code、Codex 與 Antigravity(見 OKF repo 的 README),它讀這個輸出資料夾的方式和讀任何 bundle 一樣。
它的 `okf-generate` skill 是用來寫資料資產(資料表、指標、作業手冊)的 bundle——那是 flightwake 留給 OKF 的知識層。

2026-12-15 用這兩個 skill 所執行的腳本檢查過:

- 本 repo 自己的輸出:`validate.py --strict` 判定合規(45 個檔、0 錯誤、0 警告);`scan.py` 讀到 44 個 concept——20 條 active 的坑列為現行、
  24 條列為 deprecated,帶 `superseded_by` 的 18 條都找得到取代者。本 repo 的條目目前都還沒有 `verified`,所以 44 條都讀成 unverified。
- 一份用上所有欄位的範例 registry:合規,有一則預期中的警告(沒人定義過的 status 照原樣輸出)。`scan.py` 算出的 trust tier 與過期條目,
  和 `traps stats` 一致。

這兩個 skill 本身還沒有在真的 agent session 裡對輸出跑過。

在 repo 裡面,agent 直接讀 `.flightwake/TRAPS.md`,照 flightwake 自己的規則(`/fw-coldstart`):跳過 superseded 的條目、
順著 `superseded_by` 讀取代它的那條、`confirmed` 以下的一律當線索、過期待查的條目先查再採信。
