# flightwake and OKF

> English | [繁體中文](okf.zh-TW.md)

[OKF](https://github.com/open-knowledge-format/open-knowledge-format) (Open Knowledge Format) is a format for knowledge
bundles: a folder of Markdown files with YAML frontmatter. flightwake's files are not an OKF bundle — `.flightwake/` keeps
its own single-file registry, `[[links]]`, `active` / `superseded` and `confidence`. flightwake takes two things from OKF:

1. **The ideas, inside `TRAPS.md`.** A trap entry can carry OKF's provenance, trust and freshness fields, written the way
   OKF writes them, and flightwake reads them by OKF's rules.
2. **A one-way export**, so OKF tools can read a repo's traps as a v0.3 bundle.

Both are **experimental**: OKF is before 1.0 and may change between minor versions, so these fields and the export are
outside the [1.0 compatibility promise](spec.md). An entry that carries the fields stays readable either way — readers
ignore fields they don't know. flightwake stays without dependencies: it reads only the handful of YAML shapes these
fields use, not YAML in general.

## Where flightwake stands, version by version

| OKF | What that version brought | In `.flightwake/TRAPS.md` | In the export |
|---|---|---|---|
| 0.1 | Markdown with frontmatter; `type`, `tags` | The entry shape (many entries in one file) | One file per entry, `type: Trap`, `tags` |
| 0.1 | `title`, `description` | `name`; the root-cause line | Derived from those |
| 0.1 | `resource`: the URI of the asset a concept describes | Not used: a trap describes behaviour, not an asset | — |
| 0.1 | `index.md`, `log.md` | Not used: one file, and git holds the history | `index.md`; no `log.md` |
| 0.1 | Markdown links between concepts | `[[name]]`, flightwake's own convention | `[[entry]]` becomes a Markdown link |
| 0.2 | `sources`, with `id`, `title`, `author`, `usage_count`, `last_modified`, `usage_window`; `[^id]` footnotes | Optional, same shape | As written; a file or commit in the repo goes out as a descriptor |
| 0.2 | `generated: { by, at }` and `verified: [{ by, at }]`; trust tiers | Optional, same shape; `traps stats` shows the tier | As written; the exporter never adds one |
| 0.2 | Actors: `<tool>/<model>`, `human:<id>`, `team:`, `process:` | Used in those fields; `traps stats` flags anything else | As written |
| 0.2 | `status`: `draft` / `stable` / `deprecated` | `active` / `superseded`; OKF's three words are read too | `stable` / `deprecated` / `draft` |
| 0.2 | `stale_after` | Optional; the trap hint and `traps stats` mark a stale entry | As written |
| 0.2 | Attested Computation (`runtime`, `parameters`, `executor`, `attester`) | Not used: flightwake holds no computed values | None |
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

## Export (the "generate" side)

```bash
npx flightwake traps export --okf=okf            # writes okf/index.md and okf/traps/*.md
npx flightwake traps export --okf=okf --dry-run  # says what would change
```

- `TRAPS.md` stays the source. Run the command again after it changes; the same `TRAPS.md` always gives the same files, so
  the folder can be committed and diffed. Don't edit the concept files.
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
| a source's `resource` that is a file or commit in the repo | `<repo> repository: <path>` — a descriptor, because the file is outside the bundle |
| `[[name]]` in the body | a Markdown link, when `<name>` is an entry (OKF does not count wikilinks as links) |
| `confidence`, `type`, `discovered`, `paths`, `commands`, `retire_when` | `x-flightwake-confidence`, `x-flightwake-type`, … (OKF readers keep keys they don't know) |

Nothing is invented. An entry without `verified` gets none — an export cannot vouch for anyone — so an OKF reader sees it
as *unverified*, which means nobody recorded a re-check, not that it is wrong. No time is ever added. The bundle's
`index.md` carries the rules for reading `x-flightwake-confidence` next to the trust tier.

## Reading a bundle (the "consume" side)

flightwake does not ship a reader for other people's bundles: that would need a full YAML parser, and flightwake has no
dependencies. OKF's `okf-consume` skill installs in Claude Code, Codex and Antigravity (see the OKF repository's README)
and reads the exported folder like any other bundle. Its `okf-generate` skill is for writing bundles about data assets
(tables, metrics, playbooks) — the knowledge layer flightwake leaves to OKF.

Checked on 2026-12-15 with the scripts those two skills run:

- This repo's own export: `validate.py --strict` reports it conformant (45 files, 0 errors, 0 warnings); `scan.py` reads 44
  concepts — the 20 active traps as current, 24 as deprecated, and the replacement resolved for the 18 that carry
  `superseded_by`. None of this repo's entries carries `verified` yet, so all 44 read as unverified.
- A sample registry that uses every field above: conformant, with one warning that is intended (a status nobody defined
  goes out as written). `scan.py` gives the same trust tiers and the same stale entry as `traps stats`.

The skills themselves have not been run in a live agent session against an export.

Inside the repo, agents read `.flightwake/TRAPS.md` directly, by flightwake's own rules (`/fw-coldstart`): skip
superseded entries, follow `superseded_by`, treat anything below `confirmed` as a lead, and re-check a stale entry
before relying on it.
