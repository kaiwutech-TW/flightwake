# flightwake and OKF

> English | [繁體中文](okf.zh-TW.md)

[OKF](https://github.com/open-knowledge-format/open-knowledge-format) (Open Knowledge Format) is a format for knowledge
bundles: a folder of Markdown files with YAML frontmatter. flightwake's files are not an OKF bundle — `.flightwake/` keeps
its own single-file registries, `[[links]]`, `active` / `superseded` and `confidence`. flightwake takes three things from OKF:

1. **The ideas, inside `TRAPS.md`.** A trap entry can carry OKF's provenance, trust and freshness fields, written the way
   OKF writes them, and flightwake reads them by OKF's rules.
2. **Attested Computations, as `CHECKS.md`.** The commands a repo sanctions for checking itself — its tests, a re-check of
   a trap — each with a contract, an executor that runs it and an attester that checks the receipt
   ([CHECKS.md and `flightwake check`](#checksmd-and-flightwake-check)).
3. **A one-way export**, so OKF tools can read a repo's traps and checks as a v0.3 bundle.

All three are **experimental**: OKF is before 1.0 and may change between minor versions, so these fields, `CHECKS.md`,
the `check` command and the export are outside the [1.0 compatibility promise](spec.md). An entry that carries the fields
stays readable either way — readers ignore fields they don't know. flightwake stays without dependencies: it reads only the
handful of YAML shapes these fields use, not YAML in general, and the executor and attester use Node's built-ins only.

## Where flightwake stands, version by version

| OKF | What that version brought | In `.flightwake/TRAPS.md` | In the export |
|---|---|---|---|
| 0.1 | Markdown with frontmatter; `type`, `tags` | The entry shape (many entries in one file) | One file per entry, `type: Trap`, `tags` |
| 0.1 | `title`, `description` | `name`; the root-cause line | Derived from those |
| 0.1 | `resource`: the URI of the asset a concept describes | Optional: the one outside thing a trap is about | As written, when it is a URI |
| 0.1 | `index.md`, `log.md` | Not used: one file, and git holds the history | `index.md`, and a `log.md` built from the dates the entries carry |
| 0.1 | Markdown links between concepts | `[[name]]`, flightwake's own convention | `[[entry]]` becomes a Markdown link |
| 0.2 | `sources`, with `id`, `title`, `author`, `usage_count`, `last_modified`, `usage_window`; `[^id]` footnotes | Optional, same shape | As written; a file or commit in the repo goes out as a descriptor |
| 0.2 | `generated: { by, at }` and `verified: [{ by, at }]`; trust tiers | Optional, same shape; `traps stats` shows the tier | As written; the exporter never adds one |
| 0.2 | Actors: `<tool>/<model>`, `human:<id>`, `team:`, `process:` | Used in those fields; `traps stats` flags anything else | As written |
| 0.2 | `status`: `draft` / `stable` / `deprecated` | `active` / `superseded`; OKF's three words are read too | `stable` / `deprecated` / `draft` |
| 0.2 | `stale_after` | Optional; the trap hint and `traps stats` mark a stale entry | As written |
| 0.2 | Attested Computation (`runtime`, `parameters`, `executor`, `attester`) | In `.flightwake/CHECKS.md`, not in TRAPS; a trap points at one with `check: <name>` | `computations/<name>.md`, with the executor and the attester under `references/flightwake/` |
| 0.3 | `superseded_by` | Yes — the name of the replacing entry | The path of that concept |
| 0.3 | Bundle metadata in the root `index.md` (`okf_version`, `title`, `description`, `license`), kept when regenerated | — | Written; frontmatter you add is kept |
| 0.3 | Extension keys named `x-<producer>-<name>` | — | `x-flightwake-*` |
| 0.3 | A path without a leading `/` resolves from its own file's folder | — | `/traps/<name>.md` in fields, relative links in bodies |
| 0.3 | Only verification events at or after `generated.at` give the trust tier | Yes | The reader applies it |
| 0.3 | A `status` nobody defined is not current | Yes: the entry stops hinting, `traps stats` flags it | The status goes out as written |
| 0.3 | An empty value is an absent key; one item stands for a list; a date alone is the start of that day, UTC | Yes | — |
| 0.3 | Dot files are outside a bundle; a `.md` without `type` is not a concept | — | Dot files in the folder are ignored |

## The fields in TRAPS.md

All optional, all written as OKF writes them. Each can sit on one line or as an indented block.

```yaml
generated: { by: "claude-code/opus-5.5", at: "2026-12-15T09:00:00Z" }
verified:
  - { by: "human:ada", at: "2026-12-16T02:00:00Z" }
  - { by: "codex/gpt-5.5", at: "2027-01-10T08:30:00Z" }
stale_after: "2027-03-01"
sources:
  - { id: "docs", resource: "https://example.com/hooks", title: "Hooks reference" }
```

- **`generated`** — who wrote the entry's current text, and when it last really changed. A typo fix does not move `at`.
- **`verified`** — one item per re-check that the entry still holds. Earlier items stay as history. Only items at or after
  `generated.at` count: when an agent rewrites an entry after a person checked it, the person has not read the new text.
- **Trust tier**, worked out from the items that count: none → *unverified*; only agents, teams or processes →
  *machine-confirmed*; at least one `human:<id>` → *human-reviewed*. An agent writes `human:` only when that person said,
  in the session, that they checked it themselves (`/fw-trap`).
- **`stale_after`** — due for a re-check on or after this instant. Stale does not mean false. A value that is not a date
  is never treated as fresh. Leave it out when no real date is known; a condition goes in `retire_when`.
- **`sources`** — outside material the entry derives from. The body cites one with a footnote, `[^docs]`.
- **`resource`** — `resource: "https://…"`, the URI of the one outside thing the trap is about (a vendor's API, a tool). Most
  traps have none. Files in the repo belong in `paths` and what the entry relies on belongs in `sources`; a value that is
  not a URI is not exported, and `traps stats` says so.
- **`check`** — `check: <name>`, the `CHECKS.md` entry whose command re-checks the trap (below). `traps stats` flags a name
  that matches no entry.
- **`confidence` is not the trust tier.** The tier says who re-checked the text. `confidence` rates how sure the root
  cause is, with its asymmetric bar (enough at `probable` to argue that something breaks; only `confirmed` to argue that
  something is safe). A human-reviewed misdiagnosis is still a misdiagnosis, so flightwake keeps both.

What uses them:

- `npx flightwake traps stats` — a line with the three tiers and the stale count (only when the registry uses these fields),
  a warning per stale entry, and a note for anything it could not use: an event without `by` or `at`, a `by` that is not an
  actor, a time it cannot read, a status nobody defined. `--json`: per entry `trust`, `verified`, `generatedBy`,
  `staleAfter`, `stale`; top level `fieldNotes`.
- The trap hint (Claude Code and Codex) — a stale entry shows as `[confirmed, stale since 2027-03-01]`, with a line saying
  to check it before relying on it.
- `/fw-trap` and `/fw-coldstart` — when to write each field, and what to do with a stale entry.

## CHECKS.md and `flightwake check`

`.flightwake/CHECKS.md` lists the commands a repo sanctions for checking itself. It is not installed: create it when the
repo has such a command (`npx flightwake check list` prints a starter entry when the file is missing). The file has the
same shape as `TRAPS.md` — frontmatter, then a body — and each entry is an OKF Attested Computation:

````markdown
---
name: unit-tests
runtime: argv
status: active
discovered: 2026-12-30
generated: { by: "human:ada", at: "2026-12-30T09:00:00Z" }
---
The parser and exporter tests.

#### Computation

```
node --test "test/unit/*.test.mjs"
```
````

- **`runtime: argv`** — the computation is one command line, started directly and never through a shell. Words split at
  spaces; `'…'` and `"…"` group words. Pipes, `&&`, `;`, redirects, `$VAR`, `$(…)`, backticks, globs, `~` and a leading
  `VAR=value` are refused rather than passed through — put a pipeline in a script and name the script. Inside quotes
  those characters are ordinary text (`$` and a backtick stay refused inside `"…"`), so `"test/unit/*.test.mjs"` reaches
  the program as written and the program may expand it itself. Another runtime can
  be written down and is exported, but flightwake does not run it. On Windows a `.cmd` or `.bat` shim (`npm`, `npx`) cannot
  be started without a shell: name `node` and the script instead.
- **`parameters`** — `{ name, type, required }` each, as OKF defines them. A whole word `${name}` in the command is
  replaced by the value, which becomes exactly one argument: it is never split, never pasted into another word, and an
  optional one that is not supplied drops the word. A caller can supply values and nothing else. Put `--` before a
  parameter when the program would read a value starting with `-` as an option.
- **`expect: { exit: 1, output: "text" }`** — flightwake's own key: when a run counts as a pass. Default: exit code 0. For a
  re-check of a trap, write it so that a pass means the trap still holds.
- `status`, `tags`, `generated`, `verified`, `stale_after` and `sources` mean what they mean in `TRAPS.md`. Here the trust
  tier describes the *definition*: who has looked at this command since it last changed.

```bash
npx flightwake check list                       # the entries, whether each can be run, the tier of its definition
npx flightwake check run unit-tests             # run it; pass or fail; whether what ran is the command in the file
npx flightwake check run unit-tests --receipt=receipt.json
npx flightwake check attest unit-tests --receipt=receipt.json [--value=pass|fail] [--at-head]
```

`check run` starts the command, keeps the last 64 KiB of its output, and prints the result, the commit it ran at, whether
anything was uncommitted, whether `CHECKS.md` itself has uncommitted changes, the tier of the definition, the attester's
verdict, and one line to copy into a record. It exits 0 only for an attested pass. It writes nothing unless `--receipt`
names a file. `check attest` checks a saved receipt against `CHECKS.md` as it is now.

What the attester checks, and what it cannot:

- **Provenance** — the command in the receipt is the entry's command with the receipt's parameters bound, word for word.
  A different command, an edited entry, or an extra word fails.
- **Fidelity** — the result about to be shown is the one the receipt's exit code and output give, and the output still
  matches its recorded hash.
- **`--at-head`** — the run was made at the current commit with nothing uncommitted. Off by default: tests are usually run
  before the commit that contains them, so the commit is reported, not required.
- It **cannot** tell a receipt written by hand from a real run. OKF's example attester re-reads the result from the
  warehouse by job ID; a local command has no such outside record. Attestation here catches the honest mistakes — another
  command, an old run, a changed definition, a result that was paraphrased — not a forged file. Likewise `verified` and
  attestation stay different things: one is about the definition, the other about a single run.

`check run` is the only flightwake command that starts something written in a repo file, and it does so only when someone
types it: no hook, install step or other command runs a check. The file is in git, so anyone who can commit can change a
command — the same trust as a `package.json` script. Read an entry before running it in a repo you do not know.

A trap names its re-check with `check: <name>`. After `check run <name>` reports an attested pass, `/fw-trap` adds
`verified: { by: "process:flightwake-check", at: … }` to the trap — a machine-confirmed re-check — and `/fw-record` copies
the record line into a record's evidence.

## Export (the "generate" side)

```bash
npx flightwake traps export --okf=okf            # writes okf/index.md, okf/log.md and okf/traps/*.md
npx flightwake traps export --okf=okf --dry-run  # says what would change
```

With a `CHECKS.md`, the export also writes `okf/computations/<name>.md` and, for `runtime: argv`,
`okf/references/flightwake/` — the executor and the attester as three plain `.mjs` files with no dependencies, the same
code `flightwake check` runs:

```bash
node references/flightwake/run-argv.mjs computations/unit-tests.md --cwd=<a checkout of the repo> > receipt.json
node references/flightwake/attest-argv.mjs computations/unit-tests.md receipt.json --value=pass
```

- `TRAPS.md` and `CHECKS.md` stay the source. Run the command again after they change; the same files always give the same
  bundle, so the folder can be committed and diffed. Don't edit the concept files.
- `log.md` is built only from the dates the entries carry — `discovered`, `generated.at`, each `verified` — never from git
  history or the clock, so it follows the same rule. The day an entry was superseded is written nowhere, so the log does
  not list it.
- The frontmatter of the exported `index.md` is yours: add a `license`, or a better `title` or `description`, and the
  next export keeps it (only `okf_version` follows the exporter).
- The folder must be new, empty, or an earlier export. A folder holding anything else is refused and nothing is written;
  a symbolic link is never followed. Only files the export wrote are ever replaced or removed.

| TRAPS entry | OKF v0.3 concept (`traps/<name>.md`) |
|---|---|
| (every entry) | `type: Trap` |
| `name` | `title`, and the file name |
| root cause line (or the first line of the body) | `description` |
| `tags` | `tags` |
| `status: active` / `superseded` / `draft` | `status: stable` / `deprecated` / `draft`; any other word goes out as written |
| `superseded_by: <name>` | `superseded_by: /traps/<name>.md` (left out when the name is not an entry) |
| `generated`, `verified`, `stale_after`, `sources`, `usage_window` | the same fields, as written |
| `resource` | `resource`, when it is a URI |
| `check: <name>` | `x-flightwake-check`, and a closing line linking to `computations/<name>.md` unless the body already links there |
| a source's `resource` that is a file or commit in the repo | `<repo> repository: <path>` — a descriptor, because the file is outside the bundle |
| `[[name]]` in the body | a Markdown link, when `<name>` is an entry (OKF does not count wikilinks as links) |
| `confidence`, `type`, `discovered`, `paths`, `commands`, `retire_when` | `x-flightwake-confidence`, `x-flightwake-type`, … (OKF readers keep keys they don't know) |

| CHECKS entry | OKF v0.3 concept (`computations/<name>.md`) |
|---|---|
| (every entry) | `type: Attested Computation` |
| `name`; `description`, or the first line of the body | `title`, and the file name; `description` |
| `runtime`, `parameters` | the same fields (`parameters` as JSON, which is YAML too, so the attester reads it without a YAML parser) |
| `runtime: argv` | `executor.resource`, `executor.receipt` and `attester.resource`, pointing into `references/flightwake/` |
| `expect` | `x-flightwake-expect` |
| the body, with its `Computation` heading and fenced block | the body — OKF finds the computation the same way |
| `status`, `tags`, `generated`, `verified`, `stale_after`, `sources` | as for a trap |

Nothing is invented. An entry without `verified` gets none — an export cannot vouch for anyone — so an OKF reader sees it
as *unverified*, which means nobody recorded a re-check, not that it is wrong. No time is ever added. The bundle's
`index.md` carries the rules for reading `x-flightwake-confidence` next to the trust tier.

## Reading a bundle (the "consume" side)

flightwake does not ship a reader for other people's bundles: that would need a full YAML parser, and flightwake has no
dependencies. OKF's `okf-consume` skill installs in Claude Code, Codex and Antigravity (see the OKF repository's README)
and reads the exported folder like any other bundle. Its `okf-generate` skill is for writing bundles about data assets
(tables, metrics, playbooks) — the knowledge layer flightwake leaves to OKF.

Checked on 2026-12-30 with the scripts those two skills run (OKF repository at `dfef2d1`):

- This repo's own export (45 traps, 6 checks): `validate.py --strict` reports it conformant (53 files, 0 errors,
  0 warnings); `scan.py` reads 51 concepts — 45 traps (21 current, 24 deprecated, the replacement resolved for the 18 that
  carry `superseded_by`) and 6 Attested Computations. None of this repo's entries carries `verified` yet, so all 51 read
  as unverified.
- A sample registry that uses every trap field above (2026-12-15): conformant, with one warning that is intended (a status
  nobody defined goes out as written). `scan.py` gives the same trust tiers and the same stale entry as `traps stats`.

In live Claude Code sessions (headless, one each): on 2026-12-15 `okf-consume` read an export and answered from it with
the right trust tiers; on 2026-12-30 it answered "do the tests pass right now" by running a bundle's `unit-tests`
computation with the bundled `run-argv.mjs`, unmodified, in a checkout of the source repo, checked the receipt with
`attest-argv.mjs` and reported the result as attested. Not tried: Codex, Antigravity, an interactive session, Windows.

Inside the repo, agents read `.flightwake/TRAPS.md` directly, by flightwake's own rules (`/fw-coldstart`): skip
superseded entries, follow `superseded_by`, treat anything below `confirmed` as a lead, and re-check a stale entry
before relying on it.
