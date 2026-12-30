# Changelog

All notable changes to this project are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Releases before 0.7.1 predate the public launch and were never published; the history starts there.

## [Unreleased]

## [0.20.0] — 2026-12-30

### Fixed
- `/fw-trap` (en, zh-TW) skipped `npx flightwake traps rules` in a `--global` repo: it told the agent to look for
  `flightwake-state-check` in `.agents/hooks.json`, a file a `--global` repo does not have, so Antigravity never got the rule
  file for a new trap unless someone ran `doctor`. The step now also names the `agents=` list on the `flightwake:begin` line.
  Seen in two of three real Claude Code sessions on 2026-12-15; a fourth session with the new text ran the command.
- `/fw-trap` (en, zh-TW) says where "the top" of TRAPS.md is: under the heading, above every entry, the `{{…}}` example
  included. Two of three sessions had put the new entry below the example.

### Changed
- README (en, zh-TW): the OKF link points at the spec's current home (`open-knowledge-format/open-knowledge-format`, v0.3),
  and the paragraph no longer calls `[[links]]` an OKF convention — OKF 0.3 counts only standard Markdown links.
- **A TRAPS `status` nobody defined is no longer treated as active** (OKF 0.3): an entry whose status is not `active`,
  `superseded` or one of OKF's words (`stable`, `deprecated`, `draft`) stops hinting, and `traps stats` flags it. Before,
  anything other than `superseded` counted as active, so a `status: resolved` kept hinting.
- **Node ≥ 22** (`engines`): Node 18 and 20 are end-of-life. `doctor` warns on 18–21 instead of passing.
- Gemini CLI, `fleet`, the side panel, `spend`, the role guard, `roles` and the Orca block are labeled **experimental**:
  they keep working and get fixes, but are outside the 1.0 compatibility promise.

### Added
- **TRAPS entries can say what replaced them: `superseded_by: <name>`** (optional, on a `status: superseded` entry; the idea
  comes from OKF 0.3). Until now the replacement was only a `[[link]]` in the body. `traps stats` warns when the name
  matches no entry, when following it loops, or when the entry is still active (`--json`: `brokenSupersededBy`);
  `traps similar` shows where a superseded candidate points. `/fw-trap` and the TRAPS template (en, zh-TW) mention the
  field, and `/fw-coldstart` says to read the replacement. Older readers ignore it; entries without it read as before.
- **TRAPS entries can carry OKF's provenance, trust and freshness fields** (optional, experimental; OKF 0.2 and 0.3):
  `generated: { by, at }` (who wrote the current text, and its last real change), `verified: [{ by, at }]` (each re-check
  that the entry still holds), `stale_after` (due for a re-check from this day) and `sources` (what the entry derives
  from; cite as `[^id]`). They are written the way OKF writes them, on one line or as an indented block, and read by OKF's
  rules: only re-checks at or after `generated.at` count, only `human:<id>` makes an entry human-reviewed, and a
  `stale_after` that is not a date is never fresh. `traps stats` shows the trust tiers and stale entries and names
  anything it could not use (`--json`: `trust`, `verified`, `generatedBy`, `staleAfter`, `stale`, `fieldNotes`); the trap
  hint in Claude Code and Codex marks a stale entry (`[confirmed, stale since …]`). `/fw-trap` and `/fw-coldstart`
  (en, zh-TW) say when to write each field — an agent writes `human:` only when that person said they checked it
  themselves. `confidence` stays what it was: it rates the root cause, not who looked. Still zero dependencies: the
  reader handles the few YAML shapes these fields use. `docs/okf.md` has a version-by-version table.
- **`traps export --okf=<dir>`: the trap registry as an OKF v0.3 bundle** (experimental, outside the 1.0 promise) —
  `index.md` plus one concept per entry, so OKF tools such as the `okf-consume` skill can read a repo's traps. One way:
  TRAPS.md stays the source, and the same TRAPS.md gives the same files. `active` / `superseded` map to `stable` /
  `deprecated`, `superseded_by` to the concept's path, `[[entry]]` to a Markdown link; `generated`, `verified`,
  `stale_after` and `sources` go out as the entry wrote them; `confidence`, `paths`, `commands` and the rest travel as
  `x-flightwake-*`. Nothing is invented: an entry without `verified` gets none, and no time is added. Frontmatter you add
  to the exported `index.md` (a `license`, a title) is kept on the next export. The folder must be new, empty or an
  earlier export. Checked with the OKF repository's own `validate.py` and `scan.py`. See `docs/okf.md`.
- **`.flightwake/CHECKS.md` and `npx flightwake check`: OKF's Attested Computations** (experimental, outside the 1.0
  promise). An optional registry, in the same entry shape as TRAPS.md, of the commands a repo sanctions for checking itself
  — its tests, a re-check of a trap. `check run <name>` starts the entry's one command and reports pass or fail, the commit
  it ran at, whether anything was uncommitted, whether `CHECKS.md` itself has uncommitted changes, who has looked at the
  definition, and one line to copy into a record; `check attest` checks a saved receipt against the file; `check list`
  shows the entries and why one cannot be run. The command is started directly, never through a shell (`runtime: argv`):
  pipes, `&&`, redirects, `$VAR`, globs and `~` are refused rather than passed through, and a `${name}` parameter becomes
  exactly one argument. `expect: { exit, output }` says what a pass looks like, so a re-check of a trap can pass on a
  non-zero exit. The attester compares what ran with what the file says; it cannot tell a hand-written receipt from a real
  run, and the docs say so. `check run` is the only flightwake command that runs something written in a repo file, and only
  when typed — no hook or install step does. Nothing is written unless `--receipt=<file>` names a file. The file is not
  installed; create it when there is a command worth listing (`check list` prints a starter entry).
- **TRAPS entries: `resource` and `check`** (optional, experimental). `resource: "https://…"` is OKF's URI of the one
  outside thing a trap is about; `check: <name>` names the CHECKS.md entry that re-checks it. `traps stats` flags a
  `resource` that is not a URI and a `check` that matches no entry (`--json`: `resource`, `check` per entry). `/fw-trap`,
  `/fw-record`, `/fw-coldstart` and the TRAPS template (en, zh-TW) mention them: after an attested pass, `/fw-trap` adds
  `verified: { by: "process:flightwake-check", … }`, and `/fw-record` takes its test evidence from `check run`.
- **`traps export --okf` writes more of OKF**: a `log.md` built only from the dates the entries carry (`discovered`,
  `generated.at`, each `verified`) — never from git history or the clock, so the same files still give the same bundle;
  `resource`; and, with a CHECKS.md, one `computations/<name>.md` per check (`type: Attested Computation`) plus
  `references/flightwake/`, the executor and the attester as three dependency-free `.mjs` files that run from the bundle
  alone. A trap with a `check` links to its computation. The folder check now covers the new folders the same way: only
  files an export wrote are replaced or removed.
- **The obligation block gets two lines** (en, zh-TW): when a `.flightwake` record or an instruction file contradicts the
  current code, follow the code, tell the user, and fix or supersede the record; and pitfalls go through `/fw-trap`, not
  into instruction files through `/learn` or similar tools. `/fw-coldstart` has the same rule as a red line.
- **`traps stats` names stale anchors**: an active entry whose `paths` match no file git tracks is listed for re-checking
  (`--json`: `deadAnchors`, `deadPaths`). Paths outside the repo (absolute or `~`) are not judged.
- **`traps stats` counts Claude Code and Codex sessions without the mod**: the trap check hook's hint records (which
  entries a session was shown) are read as trips, merged with the mod's trip files per session. Antigravity and Gemini CLI
  sessions still record nothing.
- **`docs/spec.md`: what 1.0 promises to keep compatible** — the `.flightwake/` file formats, the marker block, the
  commands, flags and exit codes, the two hooks' behavior and the install scope — and what is experimental.
- Unit tests for those formats (`node --test "test/unit/*.test.mjs"`, no dependencies); CI runs them on Linux, macOS and Windows with
  Node 22 and 24.
- **`doctor` fails on a broken marker block** (a missing end line or a duplicated block), which another tool editing the
  instruction file can cause and `update` can't repair.
- **`setup` asks whether to put flightwake in the repo** (default yes). The question says that in a public repo the
  records, decisions and traps under `.flightwake/` are public too; answering 2 keeps them on this machine (same as
  `--private`, which now answers this question instead of being flag-only).
- **`npx flightwake update --all [--dry-run]`** upgrades every repo in `~/.flightwake/registry.json` in one go, from any
  folder. Each repo runs its own `update` (same options, same preflight); folders that are gone, folders without a
  flightwake marker and repos already on this version are skipped. An instruction or settings file that had uncommitted
  changes and was changed by the update is named; nothing is committed. Exits 1 when any repo's update fails.
- **Global install: `npx flightwake global install|update|uninstall`** keeps the skills and hooks once per user, through
  each platform's own plugin system — Claude Code loads `~/.claude/skills/flightwake/` by itself, Codex gets a local
  marketplace (`flightwake@flightwake-global`, skills only), Antigravity gets `agy plugin install` (skills and the Stop
  hook). `init --global` / `update --global` leave out (and remove) the repo copies the global install covers on this
  machine; Codex's hooks stay in `.codex/hooks.json`, whose trust survives updates. A machine without the global install
  gets the repo copies back on `update`; `--no-global` returns to a repo install. `update --all` refreshes an older global
  install first. See `docs/install.md`.
- The next-step hint after `init --global` no longer names `.claude` (which a global install doesn't create); one missing
  path made the whole `git add` fail.
- The wrap-up reminder run from the Antigravity plugin stays quiet in a repo that registers its own copy in
  `.agents/hooks.json`, so a repo with both is reminded once.

## [0.19.0] — 2026-11-11

### Added
- **Trap check for Claude Code and Codex, without the mod.** Every install now gets `.flightwake/hooks/trap-check.mjs`
  as a `PreToolUse` hook (`.claude/settings.json`: Edit, Write, NotebookEdit, Bash; `.codex/hooks.json`: Bash,
  apply_patch). When a call edits a file matching an active TRAPS entry's `paths`, runs a command starting with one of
  its `commands`, or writes such a path through the shell (or an apply_patch header names one), the entry's root cause and
  workaround reach the agent with the tool result. It never blocks; read-only commands that merely mention a path stay
  quiet. Both hosts deliver the hint after the call ran — measured on Codex 0.167.0 with a nonce probe, and stated by the
  Claude Code hooks reference — so it is for the next step, not a gate on this one (`docs/plans/tripwire-hook.probe.md`).
  Each entry is shown once per session per repo, through a best-effort record in `<base>/hints` (0700 folder that
  `init` / `update` create, 0600 files, keys only); `fleet --prune` removes old records. `FLIGHTWAKE_TRIPWIRE=off`
  silences it, and in Claude Code so does the mod's `"tripwire": false`. Measured at about 80 ms per matching call.
- **Antigravity gets the traps too, before the edit.** Its hooks cannot add context, so the entries with `paths` become
  `.agents/rules/flightwake-trap-<name>.md` with `trigger: model_decision`: only a one-line description naming the paths
  stays in context, and agy reads the rule when it is about to touch those files. In our probe (agy CLI 1.5.3 / 1.5.5) agy
  read the rule before an unprompted edit of a matching file and skipped it for an unrelated one; a `glob` rule never
  loaded. New `npx flightwake traps rules [--dry-run]`; `init` / `update` regenerate the files when agy is set up,
  `/fw-trap` runs it after writing an entry, `doctor` flags stale files, `uninstall` removes them. Only files carrying
  the generated marker are written or removed. (`docs/plans/agy-rules.md`)
- **Claude Code plugin from flightwake's own marketplace**: `/plugin install flightwake --marketplace kaiwutech-TW/flightwake`.
  The repository root is the plugin (`.claude-plugin/plugin.json` points the skills at `skills/en/`; `hooks/hooks.json` adds the
  Stop reminder and the trap check), and the marketplace entry installs the published npm package, so the plugin is always
  a released version. New `init --plugin` writes `.flightwake/` and the obligation table without `.claude/skills/` or the
  Claude Code hooks; the marker remembers it. In a repo that also has the npx install, the plugin's hooks stay quiet and
  `doctor` names the duplicate. `/fw-coldstart` offers to set flightwake up when `.flightwake/` is missing. English only.
- **One TRAPS core.** The parser, globs, shell reader and matchers now live in
  `mods/flightwake/hooks/lib/traps-core.mjs`, used by the mod, the CLI and the trap check (copied next to it). The two
  mirrored parsers are gone.

### Changed
- **Mod tripwire and the trap check coexist**: the mod leaves out what the trap check already showed for the same call.
- **Codex hook entries are appended last and never rewritten.** Codex keys hook trust by position and content and
  silently stops running an entry that changed; `update` only refreshes the scripts. `doctor` names `/hooks` → "needs
  review" as the place to look.

### Fixed
- **`npx flightwake --version` installed instead of printing the version.** It fell through to the default command
  (`init`). Now `--version`, `-v` and `version` print the version and stop. `init`, `update`, `setup`, `uninstall`
  and `doctor` refuse a flag they do not know, before reading or writing anything, so a typo such as `--privat` no longer
  installs without the option it meant. A bare `npx flightwake` and flags without a command still run `init`.

## [0.18.0] — 2026-11-10

### Added
- **Antigravity (`agy`) is a supported platform** (`--agents=…,agy`; listed before Gemini CLI in `setup`). It reads
  `AGENTS.md`, so it shares the Codex obligation table (Codex's `$fw-…` form when Codex is set up too, plain skill
  names when agy is alone, with a line for each tool). Skills go to `.agents/skills/fw-*`. The wrap-up reminder is a
  `flightwake-state-check` Stop hook in `.agents/hooks.json`, merged with your own hooks and removed alone on
  `uninstall`. The check script answers Antigravity's Stop with `decision: "continue"`, finds the repo from
  `workspacePaths`, and reminds at most once per conversation per HEAD commit (Antigravity passes no loop guard).
  `update` keeps an agy-only repo agy-only; `doctor` checks the hook. Verified in agy CLI 1.5.3: the hook loads after
  the folder-trust prompt, reminds once and the agent keeps working, and agy runs all four skills unprompted where the
  obligation table says to (`docs/plans/agy.probe.md`).
- **`npx flightwake traps similar`** checks a new TRAPS entry against the existing ones before it is written (name,
  tags, paths, commands and the symptom text, read from stdin so a pasted symptom is never run by the shell; local and
  deterministic, threshold 0.40). `/fw-trap` now runs it first and asks for a choice when it finds candidates: update
  the existing entry, supersede it, or record a new one with a line on why it differs. An entry with the same name is
  always listed.
- **`npx flightwake traps stats`** lists the active entries with whether each one is anchored (`paths` / `commands`)
  and in how many sessions the mod's tripwire recorded it. `/fw-coldstart`'s compaction proposal now starts from this
  data. It says so plainly when there is no trip data, and never counts an unanchored entry as unused.
- **`npx flightwake traps forget [--dry-run]`** removes this repo's trip records only. `fleet --prune` also prunes old
  trip files.
- **Mod: trip records.** A trap is recorded at most once per session per repo, and only when an Edit/Write target
  matches its `paths` or a Bash command starts with one of its `commands` (a path merely mentioned in a shell command
  still hints but is not recorded; refused calls are not recorded). Records go to `<base>/trips/<session id>.json`,
  merged with what is already there (a resumed session keeps its records), under the session file's refusal rules,
  and only into a `trips` folder that is private (0700). `init` / `update` create or tighten that folder when the mod
  is installed. New switch `trips`; when unset it follows `fleet`. Hints are unchanged.

### Changed
- **Maintenance mode for fleet, the side panel, spend, the role guard and roles**: compatibility fixes only. The
  memory features (STATE injection, band, flight log, tripwire) are still developed. See DECISIONS 2026-11-10.
- **Simplified Chinese and Japanese stay at v0.17.0.** They are still installable; docs and skills in those languages
  are no longer updated and say so at the top. English and Traditional Chinese are kept in sync.
- **`/fw-trap` asks two questions before writing**: would the next person still step in this if the entry did not
  exist, and could it be a test, lint rule or script check instead? Only what cannot be enforced becomes a trap. New
  optional field `retire_when` says when an entry can be superseded; compaction reads it first.
- **Mod tripwire: a Bash command hints only for what it aims at.** A command prefix matching `commands`, or a path the
  command writes (output redirection, `cp`/`mv`/`tee`/`rm`, `sed -i`) matching `paths`. A path it only reads or
  mentions (`cat db/x.sql`, `grep … db/`, `git diff -- db/`) no longer brings a hint, so reading code stops costing
  context. Writes through the shell now also count as trips. Hint and trip record follow one rule.
- **Gemini CLI is kept for enterprise / API-key users.** Google stopped serving individual plans on 2026-06-18;
  `--agents=gemini` and existing installs work as before, and `update` never switches them to agy.

### Fixed
- **Mod tests pass again on current Claude Code (546/546 on 2.1.321).** Since 2.1.310 the test kit runs the hooked
  `tool.check` itself before a test's tool call, as for a background subagent, and denies an ask nobody answers. The
  fleet tests answered every check with `ask`, so 25 calls were denied before they started. The test harness now
  allows that gate and keeps its verdict for the permission dialog it plays. Test-only; the mod itself is unchanged.
- **Fleet console "Wrap up" could report "sent" for a Codex command that was never submitted**, and a second press
  during the check sent it again. The panel now reads back only Codex tabs, says when it cannot confirm the command
  went through, and ignores a second press while one is in progress.
- **`/fw-fleet` resume command** was mis-escaped for folders whose name contains a single quote, and the session a
  resume toast named could be hidden by the ended-rows cap. Both fixed.
- **Fleet console "Wrap up" on Codex never submitted.** Codex's `$` skill picker took the Enter sent with `$fw-record`,
  leaving it in the input box. The panel now reads the box back once and presses Enter again only when it still holds
  exactly that command.
- **Resume hint toast was cut off.** The toast box is about 40 columns wide, so the session id lost its tail and the
  command could not be copied. The toast now names the session's short id and points to `/fw-fleet`, which prints the
  full resume command.

## [0.17.0] — 2026-10-11

### Added
- **Side panel** (mod 0.3.0, feature `panel`, on by default but opens only when asked). `/fw-panel` opens a pane beside
  the transcript with STATE (health, lag, context, the "In progress" and "Next entry points" items), this session's flight
  log and cost, and the other live sessions (blocked first). Once opened it reopens in later sessions until you close it;
  the choice is one yes/no in the mod's own plugin store. It exists because the band hides itself under the bottom gauge,
  which left nothing of the mod on screen. `/fw-mod` lists it as the eighth switch.
- **Panel "Watch" block**: context at 80%+ (wrap up), why health is not green, uncommitted files, the latest record's
  "Unfinished / Handoff" items, and more than 20 active TRAPS entries. Other sessions show their seat role and get a
  second line when their context is at 80%+ or they run another flightwake / mod version.
- **Fleet console** in the side panel, inside Orca: every agent terminal Orca has — Claude Code and Codex — as one card
  per repo (blocked first), with that repo's health and flightwake version (read-only from its own `.flightwake/`),
  each agent's task title, role, state and a context bar. **Go** switches to the tab; **Wrap up** (idle agents only,
  confirmed each time, re-checked before sending) types `/fw-record` or `$fw-record` into it. Runs `orca terminal list`
  every 10 s only while the pane is open; outside Orca the fleet falls back to the Claude Code sessions' own reports.
  States of agents without a fleet file are read from the tab title and recent output (a heuristic, labelled as such).
- **Session file fields** (additive, `flightwake.session/1`): `context` (`{percent}`), `role` (the seat role id) and
  `fwVersion` (the install version from the marker).

### Fixed
- The empty `/fw-fleet` message named the current mod version as the minimum; it now names 0.2.0, when fleet shipped.

## [0.16.0] — 2026-10-11

### Added
- **Showcase website** at https://flightwake.kaiwu.com.tw/ (four languages, picks the browser language on first visit,
  a real anonymised two-repo multi-agent case); source under `website/`, linked from the README and the GitHub page.
- **Tokens and API-equivalent cost** (mod 0.2.0, feature `spend`, on by default). The band's last field and a line in
  `/fw-mod` show `1.2M tok · ≈$4.99`; `/fw-cost` prints the breakdown (uncached input / cache write / cache read / output,
  the number of API responses counted, the model). Cost is Claude Code's own ledger (the `/cost` figure at API list prices;
  on a subscription it is not a bill), taken from the engine's `session.measure` event after every turn. Tokens are summed
  from the session transcript under `~/.claude/projects/`, once per API response (one response spans several transcript
  lines sharing `message.id`); subagents keep their own transcripts and are not included. Null when unknown, never zero.
- **Bottom gauge (`statusline.mjs`)** shows the same field (`tokens` from the transcript Claude Code hands it, `≈$` from
  `cost.total_cost_usd` on stdin), so the band stays quiet when the gauge is the effective status line, as before.
- **Session fleet** (mod 0.2.0, feature `fleet`, on by default). Each interactive session reports working/blocked/idle/ended
  to `~/.flightwake/sessions/<id>.json` (blocked only from an unanswered permission dialog or an
  AskUserQuestion/ExitPlanMode in flight); `/fw-fleet`, `npx flightwake fleet [--json] [--prune]`, a `⛔` field on the
  bottom gauge, and a one-time `claude --resume` hint after an unclean death. `FLIGHTWAKE_HOME` (absolute only) moves the
  folder; nothing is written for `-p` / SDK runs, when the folder would be inside the repo (re-checked after a `/cd`), or
  when it is a flightwake records folder or lies in any git repo or flightwake root (a repo installed at `$HOME`; judged by
  real path too, and refused when a check cannot be answered). The file format
  (`flightwake.session/1`, additive-only) is documented for other tools under "Fleet file contract" in `docs/mod.md`.
  `init --mod`, `update --mod` and setup's add path create the folder with mode 0700 (never inside a repo; setup lists it
  before Proceed); `uninstall` and `--purge` keep it, even when it
  lies inside the `.flightwake/` being purged; `fleet --prune` is the only delete, deletes only flightwake session files
  (never another tool's JSON), refuses when the folder lies inside a repo, and re-reads each file's mtime right before
  deleting it. A resume command is offered for stale sessions and ended ones (except after `/clear` / `/resume`)
  whose own transcript still exists; a transcript path a record names is used only when it is that session's transcript
  under `~/.claude/projects/`.
- **setup preselects the language** from the terminal locale (`LC_ALL` → `LC_MESSAGES` → `LANG`, the OS locale via Intl
  only when none is set; `C`/`POSIX` = English) and shows where the guess came from, plus a
  `lang=… · agents=… · add-ons=… · profile=…` line before the path list; `init`/`update` never guess.
- **setup on an installed repo** can *upgrade and add add-ons* (adds only; same path as `update --statusline/--mod/--orca`).
- **`update` and `init` end with one line** naming applicable add-ons that are not installed, with `npx flightwake setup`
  or the direct `update --…` / `roles install` command; nothing is added automatically. An `orca` found only on PATH (it
  may be GNOME's screen reader) is not named.

### Changed
- **The mod's write invariant is restated:** it never writes inside the repo or your records; its only write is the
  session fleet file `<base>/sessions/<id>.json` outside the repo (refused when `<base>` resolves inside the repo, is a
  records folder or lies in any git repo or flightwake root; never through a symlink, never over a file that is not a
  flightwake session file). The read scope gains `<base>/sessions/*.json`, a check that another session's transcript
  exists (existence only), existence probes for `<base>/STATE.md` and for `.git` and `.flightwake/STATE.md` on `<base>`
  and the folders above it, and where the repo root and `<base>/sessions` really land (a `stat` that follows links).
- **setup add-ons are one list** with recommended defaults (mod when Claude Code is picked and new enough; bottom gauge
  only when neither you nor the repo has a status line; Orca only inside Orca; roles never) — was four yes/no questions,
  all No; Enter keeps the marked ones, numbers/names pick exactly those, `0` none; a `--statusline` / `--mod` / `--orca`
  flag always reaches the install (which says why when it can't apply); leaving an installed repo as it is exits 0.
- **init's language hint** names the detected locale and suggests `npx flightwake update --lang=…`.
- **mod next steps** say to restart an already-open Claude Code session from the repo root, then `/fw-mod`.

### Fixed
- Mod tests on Claude Code 2.1.294: `turn.complete` now holds the hook result to `{ text }` and the input to `{ answer, … }`
  (acceptance test 4 was red on an untouched checkout; the engine stub and the call are updated).
- `update --mod` printed none of the mod's next steps and skipped the 0700 session fleet folder.
- the 'bottom gauge not installed' hint suggested `init --statusline`, and the language hint `init --lang=…` — on a
  `--private` install, following them wrote the shared `.claude/settings.json`. The non-TTY `setup` message on an
  installed repo, the hand-edit overwrite warning and doctor's inconsistent-install hint now point at `update` too.
- a `--private` install with no marker (every Claude instruction file tracked) forgot its language: the next `update`
  re-rendered it in English. The `.git/info/exclude` header now carries `lang=` next to `profile=`; a header written
  before that is read back from the language stamped into `.flightwake/hooks/state-check.mjs`.
- the cross-repo registry followed a relative `HOME` into the repo being installed (`relhome/.flightwake/registry.json`),
  and an empty `FLIGHTWAKE_HOME` put `registry.json` in the working directory.
  It now uses the session fleet's base (an absolute `FLIGHTWAKE_HOME`, else an absolute `HOME`) and is skipped with a
  notice when there is none.

## [0.15.0] — 2026-10-05

### Added
- **`npx flightwake setup` — guided install.** Interactive (needs a terminal; without one it explains and exits 1).
  Checks git is installed, then that the directory is a repo (offers `git init`, default No, run only after the final
  confirmation). If flightwake is already installed it only offers an in-place upgrade (`update`) or leaving. Then asks
  language, agents (detected ones offered; with no instruction file at all it asks which tools you use, multi-select,
  nothing preselected), optional add-ons (each default No: the bottom gauge — only if Claude Code is selected; roles — installs
  only the `fw-roles` skill; Orca collaboration — only if Orca is detected) and repo type (code / notes), shows every path it
  will write and asks `Proceed? [Y/n]` (Enter installs), installs through the same path as `init`, then runs `doctor` and
  prints next steps.
  Flags on the command line answer their question; `--private` is flag-only and never asked. Ctrl-C, EOF, or declining before
  the final confirmation writes nothing. `npx flightwake` (no command) and `init` are unchanged and never ask questions —
  the non-interactive form for automation, agents, CI and advanced users.
- **`npx flightwake doctor` — read-only install check** (no network, writes nothing). Checks git and git root, Node ≥18,
  `.flightwake/`, STATE (unfilled template fields are a warning), `latest_record`, marker blocks and their
  version/lang/profile consistency, skills, hook registration (valid JSON, exact command, correct event — Stop for Claude
  Code/Codex, AfterAgent for Gemini CLI — no duplicates, script exists), whether `--private` excludes are in effect, and
  optional add-ons. Prints ok / warning / fail per line; exits 1 on any failure. It verifies install structure only, not
  that hooks fire at runtime (Codex path trust can't be checked — printed as a hint).
- **`--profile=code|notes`** (default `code`). `notes` is a trimmed obligation table for non-code repos: it drops "tests green
  + typecheck clean", "prod verification evidence" and the schema/prod wrap-up trigger, and keeps cold start, decisions,
  traps, handoff, the ≥3-commit wrap-up, confirming destructive operations, and an honest STATE at session end. Same files are
  installed. Stored in the marker (`profile=notes`); `update` keeps it, `update --profile=code` switches back.
- **`--orca` — opt-in Orca collaboration add-on** (also a `setup` question). A marked block in each active platform's
  instruction file telling agents to use visible Orca tabs, not hidden background runs, for cross-agent discussion and review,
  plus the one-writer review protocol. `uninstall` removes it; `update` refreshes it only where installed.
- **`init --git-init`** creates the git repo when the directory isn't one (explicit flag only).
- **`flightwake-mod` — opt-in Claude Code mod** (`init --mod`, or a `setup` question asked only when Claude Code is
  picked, default No). A plugin of function hooks, installed into `.claude/skills/flightwake-mod/` (only its manifest,
  `hooks/` and `types/`), which Claude Code ≥2.1.287 loads by itself as `flightwake-mod@skills-dir` once the folder's
  trust prompt is accepted and the session starts at the repo root. Five features, each with its own switch: STATE in the
  system prompt at session start, a quiet status band above the prompt, a session flight log (`/fw-log`), TRAPS tripwire
  hints from the new optional `paths` / `commands` fields, and an off-by-default role guard for `deny-write` paths (not a
  security boundary; turned on per person in `/config` or user settings — the installer can't). Reads `.flightwake/` and
  git only, never writes your records. Skipped with a note when Claude Code is not among the agents; `update` refreshes it
  only where installed and keeps files you added there; `uninstall` removes only the files it shipped (and folders left
  empty), keeping and listing anything you added; `--private` excludes it. `doctor` reports
  it (manifest, hooks modules, shipped files, version vs the package, `claude --version` when readable) and prints what it
  can't see (folder trust, starting at the repo root). Guide: `docs/mod.md` (four languages).
  `/fw-mod` (read-only) shows each feature as on / off / idle, why, and how to make it take effect, plus the mod version,
  language and profile. Without the bottom gauge the band is always shown with the context percentage (it stands in for the
  gauge); with the gauge it stays quiet. `/fw-log` lists files changed through shell commands in a separate, "inferred"
  section and shows local time with UTC; a test run chained with other commands gets a one-time note to run it on its own.

### Changed
- `fw-record`: when `/fw-log` exists (the Claude Code mod), its output is the basis for `tests:` evidence and the change list;
  entries it marks unknown are judged by hand, never counted as passed. `fw-trap` and the TRAPS template document the optional
  `paths` / `commands` fields (leave them empty when unsure). Four languages.
- `init` and `setup` now check that git is installed first, with per-platform install hints — also when a `.git` directory exists.
- `fw-coldstart` handles a never-filled STATE: it writes the first STATE from the repo, and health is never guessed green
  (yellow unless something was verified this session). The READMEs and workflow docs now say to run `fw-coldstart` after
  install instead of initializing STATE with `fw-record`.
- `init` (and `setup`) now end by pointing at `fw-coldstart` for the first STATE, instead of hand-editing STATE.
- `fw-record`'s description and the record template's trigger line read "≥3 commits / session wrap-up / (code repos)
  schema or prod", so notes repos aren't told to wrap up on schema/prod changes.
- `roles` (install) under a `--private` install now adds `fw-roles` to the exclude block, and `update` keeps it there —
  before, the copied skill showed up in `git status`.

### Fixed
- `uninstall` (and `roles remove` for fw-roles) removes only the files flightwake shipped in each skill folder and the mod
  folder; a directory sitting where a shipped file was is never deleted recursively, and anything else in there (your
  files) is kept and listed. Previously a whole skill folder was deleted, including files you had added.
- `/fw-log`'s shell-inferred list only names paths it can confirm: option values (e.g. `sed -e` scripts) are never taken
  for paths, relative paths are not guessed after an uncertain `cd`, paths outside the repo are dropped, and a path is
  listed only if git reports it as changed afterwards.
- `setup` in a real terminal: lines holding a typed answer could vanish from the screen (seen in Orca's terminal). setup now
  reads lines from a cooked tty — plain prompts, no cursor movement or erase sequences — so every question and answer stays.
- `init`/`setup` no longer tell an existing install to "run fw-coldstart — it writes the first STATE" when STATE is already
  filled in; the next step is then just the commit. `latest_record: none` is the one canonical "no record yet" (fw-coldstart
  writes it); `doctor` treats it — and any value while `records/` is empty — as information, not a warning.
- A `--private` install for Claude Code (its table in `CLAUDE.local.md`) followed by `update` fell back to Codex: it created
  `AGENTS.md`, `.agents/skills`, `.codex/hooks.json`, and dropped `CLAUDE.local.md` from the exclude block, so it showed up in
  `git status`. A `CLAUDE.local.md` carrying the flightwake marker now counts as Claude Code (the bug is also in 0.14.0).
- **Writes never go through a symlink or land outside the repo** (pre-existing): a framework file symlinked to
  `../STATE.md` let `update` overwrite STATE. init / update / setup / `roles install` now preflight the whole install
  (core and roles through one guarded writer): if any required path is a symlink, resolves outside the repo or goes through
  a dangling symlink, they stop before writing anything, list the paths and exit 1. A run that still stops part-way never
  prints ✅; setup doesn't claim success when doctor fails. A symlinked or broken `~/.flightwake/registry.json` stays a
  notice (best-effort, exit 0).
- Writes replace files atomically (temp file + rename) instead of overwriting in place, so a framework file that is a
  hardlink to STATE can't overwrite STATE. The replaced file keeps its existing mode (a 0600 `settings.local.json` stays
  0600; the temp file is never looser than the original). `uninstall` and `roles remove / apply / assign` go through the same guarded,
  preflighted writer (cross-repo roles are protected per target repo); a path of the wrong type (`.claude` is a file)
  stops before writing; files that would be skipped anyway (tracked under `--private`) no longer trigger a refusal.
- `--private` refuses up front when privacy can't take effect — an artifact is already tracked (e.g. `.flightwake/`) or
  `.git/info/exclude` can't be written — instead of installing and printing ✅ (main warned and exited 0).
- Agent names (`--agents`, setup's tool question) only accept claude / codex / gemini — inherited names like
  `constructor` or `__proto__` were accepted before.
- `doctor`: under `--private`, the paths that must be ignored are derived from what is installed (deleting `.flightwake/`
  from the exclude block now fails); platforms are derived from installed hook files too (a deleted marker no longer hides a
  broken `.codex/hooks.json`); hooks must match event, `type: "command"` and command; malformed settings are reported item by
  item instead of crashing.
- `--private --orca` no longer appends the Orca block to a git-tracked instruction file (Claude → `CLAUDE.local.md`,
  unless that is tracked too; Codex/Gemini → skipped with a warning).
- The git check applies to `init` and `setup` only; `uninstall` works again on a repo whose git binary is missing.
- `fw-coldstart`: after filling an uninitialized STATE, a repo with any history still goes through the normal takeover steps.

### Documentation
- READMEs (en / zh-TW / zh-CN / ja): `setup` is the primary install entry, `init` is documented as the non-interactive form;
  new `doctor`, `--profile=notes`, Orca and `--git-init` sections; the Security "Fixed write scope" list now includes
  `~/.flightwake/registry.json`, the opt-in Orca block and `fw-roles` skill, and names `git init` as the one exception to
  "only copies files".
- Claude Code mod guide `docs/mod.md` (en / zh-TW / zh-CN / ja); READMEs: the mod in `setup`'s add-on list, a `--mod`
  section, and `.claude/skills/flightwake-mod/` in the fixed write scope (plus `doctor`'s read-only `claude --version`).

## [0.14.0] — 2026-09-28

### Added
- **`flightwake roles` — opt-in team roles that survive `/clear` (preview, en + zh-TW).** Never installed by
  `init`. `roles` installs a `fw-roles` skill in which the agent itself scans the project, recommends 3–5 roles
  from nine presets (pm, tech-lead, coder, reviewer, qa, researcher, plus conditional release, security, designer —
  each with an explicit **Never** list aimed at a documented failure mode: loosening tests to get green, self-review,
  dispatching without "done when", claiming "live" before verification), shows
  a preview, and takes customizations in conversation into one human-edited `.flightwake/ROLES.md`.
  `roles apply [--dry-run]` renders each role into the instruction file its agent reads at every session start
  (Claude Code → `CLAUDE.md`, Codex → `AGENTS.md`, Gemini CLI → `GEMINI.md`), inside
  `<!-- flightwake-roles:begin/end -->` markers at the top of the file — no hook, no trust prompt. A team may
  span repos: one ROLES.md, and apply writes into every repo it names (member repos find the source again from
  the block's `src=`). Routing key is (folder, agent): two roles on the same agent in one folder are refused.
  `roles remove` and `uninstall` strip the blocks and the skill; ROLES.md is user data and is kept; `update`
  refreshes the skill only where it is already installed.
- **Seats and on-call roles.** An optional `## seats` table (`| repo | vendor | role |`) decides who sits where; a role
  without a seat is **on call** and costs no seat. `roles apply` generates every on-call role as a native agent definition in
  each seated (repo, vendor) — `.claude/agents/fw-<id>.md`, `.codex/agents/fw-<id>.toml` — so a seated agent can spawn
  `fw-security` directly (seated roles get no native copy, so no seat can spawn another seat's job and bypass the
  review split), and `roles card <id>` prints any role as a dispatch card for a cross-vendor worker
  (stdout only; on error nothing on stdout and a non-zero exit, so a worker is never dispatched without its role).
  Seat blocks now say they are the *main session's* role and that an explicit card overrides them for that task.
  `### When to call` in a role feeds every seat's team list. `roles assign <repo>:<vendor> <id> [--add] [--dry-run]`
  edits exactly one seats cell and re-applies (legacy files without a table are asked to migrate first).
- **Ownership manifest.** `.flightwake/roles-manifest.json` records every generated output with a hash; apply rewrites or
  removes only output that still matches, so a same-named user file, a hand-edited generated file, or another team's
  output is reported as a conflict and nothing is written. A role or a whole repo leaving ROLES.md is cleaned up.
- Roles are documented and generated as **guidance, not permissions**: in testing, a Codex custom agent defined as
  read-only still wrote files when spawned from a writable session, so nothing claims enforcement.

## [0.13.0] — 2026-09-02

### Added
- **Codex and Gemini CLI get the skills and the wrap-up hook, not just the obligation table.** Until now
  `--agents=codex` (or a repo that only had AGENTS.md) received a table that said "run `/fw-coldstart`" — a
  Claude Code slash command Codex cannot see — while the four skills were only ever copied into `.claude/skills/`.
  init/update now install, per detected platform: the skills into `.agents/skills/fw-*` (read by both Codex and
  Gemini CLI) alongside `.claude/skills/`; the STATE staleness check as a Stop hook in `.codex/hooks.json` and
  as an AfterAgent hook in `.gemini/settings.json` (same script — it answers `block` to Claude/Codex and `deny`
  to Gemini, which is that host's spelling of the same thing); and the obligation table in each platform's
  dialect (`/fw-…` for Claude Code, `$fw-…` for Codex, bare skill names for Gemini), with a one-line note on
  where the skills and hook live. `uninstall` reverses all of it and leaves other skills/hooks in those trees
  untouched. The `.flightwake/` data layer was always shared; what an agent could *do* with it was not.
  Field-verified on Codex 0.147.0: the four skills are discovered from `.agents/skills/`, and the Stop hook's
  reason arrives as the continuation prompt when STATE lags. The Gemini CLI hook follows the published hooks
  reference and is not yet field-verified.
- **`docs/multi-agent.md`** (en + zh-TW): how several models share one repo's flightwake memory — what init
  installs per platform, each tool's skill syntax, the wrap-up → commit → cold-start loop, what is deliberately
  *not* shared, and the rules for two agents open on the same checkout.
- **Cross-repo registry**: init/update record the repo path in `~/.flightwake/registry.json` (uninstall removes
  it) so read-only cross-repo tools such as [flightwake-tower](https://github.com/kaiwutech-TW/flightwake-tower)
  can find every installed repo. Best-effort: a registry problem never fails an install, and a corrupt registry is
  left in place rather than clobbered. `FLIGHTWAKE_HOME` relocates it (the smoke test uses this for isolation).

### Changed
- The hook's reminder says "run fw-record" instead of "/fw-record": the same message now reaches three hosts
  with three invocation syntaxes.

## [0.12.0] — 2026-08-05

### Added
- **TRAPS entries carry a `confidence` on their root cause** — `confirmed` (controlled experiment: toggle the
  cause, symptom follows, at least twice) / `probable` (repeat observations, no control) / `suspected` (single
  observation, or the most likely explanation at the time). Motivated by a real failure mode: the registry's most
  expensive defect is not a missing entry but a misdiagnosis recorded as settled fact — readers cannot distinguish
  a nailed root cause from the best guess at the time, and following a wrong one costs more than an empty registry.
  Three rules ship with it: the symptom field is always fact (confidence rates the root cause only); below
  `confirmed` the remedy is written as a *workaround* and never treated as a rule; and the bar is **asymmetric** —
  `probable` suffices to argue "this breaks", while "this is safe" requires `confirmed`, because that error reaches
  prod and end users.
- `fw-coldstart` now reads TRAPS **before acting in a trap's territory**, not only after a weird symptom shows up —
  by the time the symptom appears the trap has already been stepped in.
- `fw-handoff` Scope now requires one line of **acceptance** — what counts as done, stated observably (which
  number must match what, what appears on which screen, which test goes green). The section already pinned down
  what is in and out of scope but never what "finished" looks like, so the receiving session had to invent a
  definition — usually a looser one.
- **`fw-record` now routes unfinished work to the right exit** — loose ends the next session can pick up in
  passing stay in the record's unfinished section; a multi-session build being paused is redirected to
  `/fw-handoff` (the record keeps only a pointer). The boundary between the two exits was never stated, which is
  why handoffs went unwritten in practice (this very repo: 23 records, 0 CONTEXTs). The workflow guide's
  wrap-up-or-stop section gained the boundary rule and a worked four-section CONTEXT example (en + zh-TW).

### Compatibility
- **Backward compatible.** The field is optional; existing entries without it are treated as `unknown`, which
  readers handle exactly like `suspected`. No migration required, and `update` does not rewrite user data
  (STATE/DECISIONS/TRAPS/records are never overwritten).

## [0.11.0] — 2026-07-27

### Added

- **Installed content now ships in four languages** — `--lang=en|zh-TW|zh-CN|ja`. Templates, the four skills,
  the CLAUDE.md snippet, the status-line gauge, and all CLI/hook output follow the chosen language; previously
  only English and Traditional Chinese were installable while the README already existed in four.
  There is deliberately **no auto-detection**: a terminal's `LANG` and the OS locale routinely disagree, and a
  confident wrong guess is worse than a stated default. `init` now points at the alternatives when it defaults
  to English, and every README's install section carries a copy-paste table.
- **Overwritten local edits are named.** When `--force`/`update` replaces a framework-owned file that was
  edited locally, each file is listed instead of vanishing silently. Flagged only when the install is already
  at the same version *and* language — across a version or language change content legitimately differs.
- The status line shows the installed flightwake version, in dim text, as its first field
  (hidden when running from an unstamped source checkout).

### Fixed

- **STATE staleness now counts human commits only.** Bot commits (`dependabot[bot]`, `renovate[bot]`, …)
  are excluded from both the Stop-hook/CI check and the status-line gauge. A dependency bump never makes
  STATE wrong, and a bot's own PR could never satisfy the gate — an unsatisfiable check just trains everyone
  to ignore red.

### Changed

- Dependabot groups `github/codeql-action/*` into a single PR. The sub-actions must run at the same version,
  so splitting them across PRs made every one of them fail CI on its own.

## [0.10.0] — 2026-07-23

An external-evaluation-driven release: the neighbouring ecosystem was surveyed (auto-capture memory,
spec/task-first frameworks, markdown conventions), the retrospective × git-native × zero-dependency ×
hard-guard quadrant confirmed unoccupied, and the three real gaps the evaluation surfaced closed.

### Added

- **`health: green` now needs evidence.** The Stop hook and `--ci` gain a second check: STATE claiming green
  while the latest record carries no test evidence (empty `tests:` frontmatter) gets a nag. Detection is
  frontmatter-presence only — no prose judgement — and in CI it is a warning, never a gate.
- **Cross-repo traps stop biting twice.** `fw-trap` judges a trap's scope: platform/language-layer traps are
  registered in the repo's TRAPS *and* saved to user-level memory, so other repos get the warning too.
- **README opens with a live demo** — a real ~30-second cold start recorded on this repo.

### Changed

- The honest edges of the reminder net are documented in all four README editions: the lag check counts
  commits, so a session that commits nothing, or a squash/rebase flow, slips under it.

## [0.9.0] — 2026-07-19

The full-i18n release.

### Added

- **English by default.** `npx flightwake init` installs English templates, skills, and CLI/hook output.
  Traditional Chinese remains fully supported via `--lang=zh-TW`; existing (pre-0.9, all zh-TW) installs are
  detected and keep their language on update.
- **`npx flightwake update`** — in-place upgrade that re-detects language, status line, and private mode, and
  refreshes only framework-owned files. User data is never touched.
- **Update hint in the gauge** (`→ v0.9.1 available: npx flightwake update`), shown only when nothing more
  urgent is. Anonymous npm-registry GET at most once per 24h, cached in the OS temp dir, always backgrounded.
  Opt out with `FLIGHTWAKE_NO_UPDATE_CHECK=1`.
- `docs/workflow.md`, the stage-by-stage playbook, English-first with a zh-TW edition.

### Fixed

- Status line TTY guard — manual runs no longer hang waiting on stdin.

## [0.8.2] — 2026-07-18

### Fixed

- **Correct context-window size on 1M-context models.** The gauge reads `context_window` from Claude Code's
  status-line stdin instead of assuming 200k; on Fable 5-class sessions it had over-reported usage roughly 5×
  (63% shown for an actual 12.7%). Falls back to the 200k estimate on older Claude Code versions.
- `init` now states that the status line is opt-in and that `--statusline` adds it.

## [0.8.1] — 2026-07-18

### Added

- The status line names the next command for the current state: session just started → `/fw-coldstart`;
  STATE ≥3 commits behind → `/fw-record`; context running hot → `/fw-record → /clear → /fw-coldstart`;
  all healthy → silence.

## [0.8.0] — 2026-07-18

### Added

- **`npx flightwake init --statusline`** — a persistent gauge in Claude Code: health colour, STATE staleness,
  context usage. Never overwrites an existing status line.
- GSD migration guide in all four README editions.

## [0.7.2] — 2026-07-18

First public release. ✈️

### Added

- Open-sourced with gaps 1–7 closed: de-identification guard, superseded lifecycle, multi-platform install,
  `--private` local mode, `uninstall`, CI-side STATE check, monorepo policy.
- README in four languages (EN primary · 繁中 · 简中 · 日本語).
- Published via npm Trusted Publishing (OIDC + provenance).

## [0.7.1] — 2026-07-18

Initial npm publish; superseded within the day by 0.7.2.

[Unreleased]: https://github.com/kaiwutech-TW/flightwake/compare/v0.20.0...HEAD
[0.20.0]: https://github.com/kaiwutech-TW/flightwake/releases/tag/v0.20.0
[0.19.0]: https://github.com/kaiwutech-TW/flightwake/releases/tag/v0.19.0
[0.18.0]: https://github.com/kaiwutech-TW/flightwake/releases/tag/v0.18.0
[0.17.0]: https://github.com/kaiwutech-TW/flightwake/releases/tag/v0.17.0
[0.16.0]: https://github.com/kaiwutech-TW/flightwake/releases/tag/v0.16.0
[0.15.0]: https://github.com/kaiwutech-TW/flightwake/releases/tag/v0.15.0
[0.14.0]: https://github.com/kaiwutech-TW/flightwake/releases/tag/v0.14.0
[0.13.0]: https://github.com/kaiwutech-TW/flightwake/releases/tag/v0.13.0
[0.11.0]: https://github.com/kaiwutech-TW/flightwake/releases/tag/v0.11.0
[0.10.0]: https://github.com/kaiwutech-TW/flightwake/releases/tag/v0.10.0
[0.9.0]: https://github.com/kaiwutech-TW/flightwake/releases/tag/v0.9.0
[0.8.2]: https://github.com/kaiwutech-TW/flightwake/releases/tag/v0.8.2
[0.8.1]: https://github.com/kaiwutech-TW/flightwake/releases/tag/v0.8.1
[0.8.0]: https://github.com/kaiwutech-TW/flightwake/releases/tag/v0.8.0
[0.7.2]: https://github.com/kaiwutech-TW/flightwake/releases/tag/v0.7.2
[0.7.1]: https://www.npmjs.com/package/flightwake/v/0.7.1
