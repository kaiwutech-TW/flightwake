# flightwake 1.0 compatibility promise

From 1.0.0 on, flightwake follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html): what this page lists as
**stable** changes incompatibly only in a new major version. Anything not listed here — and everything under
[Experimental](#experimental-not-covered) — may change in a minor release. (繁體中文摘要在文末。)

"Compatible" means: a repo installed by any 1.x keeps working with a later 1.x — `update` upgrades it in place, and the
files people and agents wrote stay readable. flightwake reads older formats leniently (DECISIONS 2026-07-18) rather than
migrating them.

## Stable

### Files under `.flightwake/` (written by people and agents)

| File | What stays the same |
|---|---|
| `STATE.md` | YAML frontmatter with `updated`, `updated_by`, `latest_record` (a path under `records/`, or `none`) and `health` (`green` / `yellow` / `red`, optional `# comment`). The body is free Markdown. |
| `records/YYMMDD-slug.md` | One file per record, named by date and slug. Frontmatter `record_id`, `session`, `date`, `repos`, `tests`, `prod_changes`. Handoffs are `records/YYMMDD-slug-CONTEXT.md`. |
| `DECISIONS.md` | Append-only Markdown table `Date \| Decision \| Why \| Re-evaluate when`, newest first. A superseded row keeps its place and starts its decision cell with `[superseded→<date>]`. |
| `TRAPS.md` | Entries of `---` frontmatter + body. Fields: `name` (kebab-case, unique), `type` (`trap` / `gotcha` / `constraint`), `status` (`active` / `superseded`), `confidence` (`confirmed` / `probable` / `suspected`; absent = unknown), `tags`, `discovered`, optional `paths` (repo-relative globs), `commands` (command prefixes), `retire_when`, `superseded_by` (the `name` of the entry that replaces a superseded one). Entries are never deleted; compaction changes `status`. OKF's status words are read too (`stable` = active, `deprecated` = superseded, `draft` = current); any other `status` is not current: the entry stops hinting and `traps stats` flags it. |
| `hooks/` | Framework-owned: `update` overwrites it. |

New optional fields may be added in a minor version; readers ignore fields they don't know.

### Instruction-file block

The obligation table lives between `<!-- flightwake:begin v<version> lang=<lang>[ profile=notes][ global=1 agents=<list>] -->`
and `<!-- flightwake:end -->` in `CLAUDE.md`, `AGENTS.md` or `GEMINI.md` (`CLAUDE.local.md` for `--private`). Everything
inside the block belongs to flightwake and is rewritten by `update`; everything outside it is yours and is never touched.
New attributes may be added to the begin line. The `--private` exclude block in `.git/info/exclude` is wrapped the same
way with `# flightwake:begin … / # flightwake:end`.

### Command line

- Commands: `setup`, `init` (and a bare `npx flightwake`), `update` (including `--all`), `doctor`, `uninstall [--purge]`,
  `global install|update|uninstall`, `traps similar|stats|forget|rules`, `--version`.
- Flags: `--lang`, `--agents` (`claude`, `codex`, `agy`), `--profile`, `--private`, `--statusline`, `--mod`, `--force`,
  `--git-init`, `--plugin`, `--global` / `--no-global`, `--dry-run` where documented.
- Exit codes: 0 = done, 1 = refused or failed with nothing half-written (`doctor`: 1 = a failure was found), 130 = interrupted.
- `traps stats --json` and `traps similar --json` keep their top-level `version: 1` shape; new keys may be added.

### Hooks

- The Stop hook (`state-check.mjs`) reminds when `STATE.md` is 3 or more human commits behind `HEAD` (`--threshold=N`), or
  when STATE says `health: green` but the latest record has no `tests:` line. It never hard-blocks a session, and any
  error passes silently. `--ci` exits 1 on the staleness condition.
- The PreToolUse hook (`trap-check.mjs`) only adds a hint; it never blocks a tool.
- Hooks run with Node and `git` only, no network.

### Installation guarantees

Zero runtime dependencies; writes stay inside the fixed scope listed in the README's Security section; nothing is written
through a symbolic link or outside the repo; a refused preflight writes nothing.

### Platforms

Claude Code, Codex and Antigravity (`agy`), on macOS and Linux, Node ≥ 22. Windows is tested in CI for the parts covered by
`node --test`; see the CHANGELOG for its current status.

## Experimental (not covered)

These work and get fixes, but may change or be removed in a minor version:

- Gemini CLI as a platform (`--agents=gemini`).
- `fleet`, the side panel / fleet console, `spend` and the role guard in the Claude Code mod.
- `roles` (`npx flightwake roles …`, `fw-roles`).
- The Orca collaboration block (`--orca`).
- The OKF fields in TRAPS entries (`generated`, `verified`, `stale_after`, `sources`, `resource`, `check`), and what
  `traps stats` and the trap hint say about them; `.flightwake/CHECKS.md`, the `check` command (`list`, `run`, `attest`),
  its `argv` runtime and the receipt and verdict it prints; `traps export --okf=<dir>` and the files it writes
  ([docs/okf.md](okf.md)). OKF itself is before 1.0. Entries that carry the fields stay readable: unknown fields are ignored.
- The wording of every message, prompt and skill text (they are for people and agents, not for parsing).

---

## 繁體中文摘要

1.0.0 起照語意化版本:上面「Stable」列的東西只在主版本號變動時才會有不相容的改變。穩定的範圍是:`.flightwake/` 五種檔案的格式
(STATE frontmatter、record 檔名與 frontmatter、DECISIONS 表格與 superseded 寫法、TRAPS 欄位;TRAPS 的 `status` 也讀得懂 OKF 的 `stable` / `deprecated` / `draft`,其他沒定義過的值不算現行)、說明檔裡 `flightwake:begin/end` 標記區塊
(區塊內歸 flightwake,區塊外歸你)、CLI 指令與旗標與退出碼、兩個 hook 的行為(Stop 在 STATE 落後 3 個以上 commit 或 green 卻沒有 tests 證據時提醒、不硬擋;PreToolUse 只提示不擋)、
安裝的寫入範圍,以及 Claude Code、Codex、agy 三個平台(macOS、Linux,Node ≥ 22)。新增欄位或屬性可以在次版本出現,讀取端會忽略不認得的。

**實驗性、不在承諾內**:Gemini CLI、mod 裡的 fleet/面板/spend/角色守門、`roles`、Orca 協作區塊、TRAPS 條目裡 OKF 的欄位(`generated`、`verified`、`stale_after`、`sources`、`resource`、`check`)、`.flightwake/CHECKS.md` 與 `check` 指令(`list`、`run`、`attest`,含 `argv` 的執行規則、收據與判定的格式)、`traps export --okf`(OKF 本身還沒到 1.0;帶這些欄位的條目照樣讀得到),以及所有訊息與 skill 的文字。
它們照常可用、會修問題,但次版本就可能改或拿掉。
