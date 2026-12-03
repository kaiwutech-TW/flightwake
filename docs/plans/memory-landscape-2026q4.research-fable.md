# Coding-agent memory, 2026-09 to 2026-12: what matters for flightwake 1.0

> Original research report by a Fable 5.2 subagent, 2026-12-03, requested by Kai for 1.0 planning. Saved verbatim per
> the review-archive rule in CLAUDE.md. The main-line agent checked three repo claims the same day: no
> "code wins over records" wording in `snippets/` or `skills/en/fw-coldstart`; no anchor-existence check in
> `bin/traps.mjs` or `bin/doctor.mjs`; no "rejected options" wording in `skills/en/fw-handoff/SKILL.md`. External sources
> were **not** re-checked by the main line.

Research only; no files in the repo were modified. I read the repo read-only to ground the suggestions, including `research_notes/flightwake 與跨 agent 記憶方案比較/` (dated 2026-11-10). Items those notes already cover are marked **[in your notes]**.

## TL;DR

- **Nothing native replaces the committed, cross-vendor core.** Every vendor memory I found is personal, machine-local or vendor-hosted. None has a built-in decision log, pitfall registry with anchors, or repo-committed handoff.
- **Background consolidation ("dreaming") became the default vendor pattern this autumn.** Devin shipped it around Oct 5–9, Copilot put it in public preview on Oct 28, Codex made memory v2 the default on Oct 27, and Anthropic wrote it up on Nov 6. It does not fit flightwake (it needs a background process and steers rather than follows), so treat it as watch.
- **Vendor tools now write into the instruction files flightwake installs its block in.** Antigravity `/learn` edits `AGENTS.md`, `GEMINI.md` and `.agents/rules`. Copilot Dreaming opens PRs against `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` and skills.
- **The strongest new evidence is about stale guidance.** Agents followed a stale instruction file over the code in 90.1% of choices, and one precedence sentence moved code-following from 4.2% to 91.4% (arXiv 2610.30571). Several other autumn papers agree that mechanical checks and retirement beat prose rules and freshness labels.
- **Standards moved in governance, not format.** Agent Skills went to the Agentic AI Foundation on Oct 22. Agent Plugins 1.0 covers only skills and MCP, not hooks. The one cross-agent memory spec, Cognition's Agent Memory Repo (Oct 2026), is a personal memory repo, not project records.

## Findings

Source strength: Claude Code, Codex and Antigravity changelog rows were verified by grepping the downloaded changelogs. The Agent Memory Repo spec was read directly. Other rows come from fetched pages summarised by a small model, and arXiv rows from abstract pages only.

### Vendor-native memory

| Item | Date | Source | What's new | Verdict | Why |
|---|---|---|---|---|---|
| Claude Code reads `AGENTS.md` natively **[in your notes]** | 2026-09-18 (v2.1.277); all providers 09-23 (v2.1.281) | https://code.claude.com/docs/en/memory | Read only when no `CLAUDE.md` or `CLAUDE.local.md` exists at or above cwd. `InstructionsLoaded` hooks don't fire for it. | Adapt | Where a repo has only `AGENTS.md`, one block there serves all three agents (one fact, one place). |
| Claude Code `/doctor prompt-audit` **[in your notes]** | 2026-09-25 (v2.1.283) | https://code.claude.com/docs/en/changelog | Flags stale paths, stale commands and contradicting instruction files; improved again 12-03. | Adapt | It does not cover `.flightwake/`; the same check on TRAPS anchors is cheap (suggestion 2). |
| Claude Code auto memory | 2026-09-10 to 12-03 | same changelog | Only incremental changes in the window: `MEMORY.md` truncation warning, markup neutralised on load (09-28), `/memory` Instructions row. Still machine-local. | Ignore | Personal and uncommitted; complements flightwake. |
| Claude Code "You should know" built-in mod | 2026-10-01 (v2.1.287) | same changelog | Opt-in side agent that "flags things you or Claude might miss". | Watch | Nearest native neighbour to `trap-check`, but model-driven, Claude-only and not anchored to recorded facts. |
| Codex memory v2 default for fresh profiles **[partly in your notes]** | 2026-10-27 (0.165.0); v2 added 09-17 (0.155.0) | https://learn.chatgpt.com/docs/changelog?type=codex-cli and https://github.com/openai/codex/blob/main/codex-rs/memories/README.md | Two-phase extract then consolidate; selection by `usage_count` and `max_unused_days`; imports external-agent memories. Docs: "Treat memories as a helpful recall layer". | Watch | Per-user under `~/.codex`; OpenAI's own docs send team guidance to checked-in files. |
| Codex hooks: `onFailure: block` | 2026-12-02 (0.173.0) | same changelog; https://learn.chatgpt.com/docs/hooks | A failed PreToolUse check can now block the tool. Claude Code has the same option. | Ignore | `trap-check` is advisory and should stay fail-open. |
| Antigravity `/learn` | Fixes 2026-11-13 (CLI 1.5.8) and 11-17 (App 2.33.0); introduction date not found | https://antigravity.google/docs/commands/learn/ | Turns corrections into rules or skills after approval of a `learning_proposal.md`. It over-appended until rule files were silently truncated; now proposes condensing. | Adapt | It writes pitfalls into the files that hold the flightwake block and competes with `/fw-trap` (suggestion 3). |
| Antigravity rules budget, `/compact`, plugin import | 2026-09-22 (v2.17.0); 10-14/15; 11-09/10 | https://antigravity.google/changelog | Rules get a 20,000-token budget. `agy plugin import` converts Claude Code `PreToolUse`, `PostToolUse`, `Stop` and `SessionStart` hooks. | Watch | Generated `.agents/rules` trap files count against the budget; the import path could simplify the agy install later. |
| `~/.agents/skills` read by Antigravity | 2026-11-24 (CLI 1.5.16); 11-27 (App 2.36.0) | same changelog; https://learn.chatgpt.com/docs/build-skills | Codex already lists `$HOME/.agents/skills`. Claude Code does not read it. | Watch | One copy could serve Codex and agy in global mode, but Codex shows same-name skills twice. |
| Copilot Memory GA and Copilot Dreaming preview | 2026-10-28 | https://github.blog/changelog/2026-10-28-github-intelligence-puts-your-code-context-and-history-to-work and https://docs.github.com/en/copilot/concepts/prompting-and-context/copilot-dreaming | Repo facts have citations checked against the current branch; 90-day expiry reset only on upvote. Dreaming proposes PRs to instruction files and skills. | Watch | Copilot is unsupported; the "validate against code at use, expire unless re-confirmed" design matches `retire_when`. |
| Devin Memory and Dreaming | 2026-10-05 to 10-09 | https://docs.devin.ai/product-guides/memory | Personal git repo of Markdown notes; only `MEMORY.md` is loaded; daily dreaming. It does not store session summaries or task state. | Watch | Confirms the files-in-git direction; it leaves out what STATE and records hold. |
| Cursor | 2026-08-27 to 11-06 | https://cursor.com/changelog | No memory feature in the entries I could read. | Ignore | Nothing to fold in. |

### Standards

| Item | Date | Source | What's new | Verdict | Why |
|---|---|---|---|---|---|
| Agent Memory Repo (Cognition, MIT) | Repo created 2026-10-04 | https://github.com/AgentMemoryRepo/agentmemoryrepo and https://cognition.com/agent-memory-repo | `MEMORY.md` entry point, one-line entries with `[source: …; added: …]`, `[[path]]` links, "Keep information in one place and link to it elsewhere". | Watch | TRAPS already has `discovered`, evidence and `[[links]]`. A second `MEMORY.md` would collide with Claude Code and Codex. |
| Agent Skills donated to the Agentic AI Foundation | 2026-10-22 | https://www.anthropic.com/news/donating-agent-skills-to-the-agentic-ai-foundation | Roadmap: versioned releases, proposal process, security guidance. No format change announced. | Watch | The `/fw-*` skills already use the format; pin a spec version once releases exist. |
| Agent Plugins 1.0 | 2026-08-06 (just outside the window) | https://aaif.io/blog/from-skills-and-tools-to-portable-agent-plugins | Portable: skills and MCP servers only. Hooks, commands and rules "are not portable component types in 1.0". Antigravity and Codex recognise it. | Watch | flightwake's value is in hooks, which it does not carry. |
| MCP and AGENTS.md | MCP 2026-07-28 | https://blog.modelcontextprotocol.io/posts/2026-07-28/ | MCP core went stateless; no memory spec. I found no AGENTS.md format change in the window. | Ignore | No server, zero dependencies. |

### Research and engineering viewpoints

| Item | Date | Source | What's new | Verdict | Why |
|---|---|---|---|---|---|
| "Stale Instruction Files Override the Code" | 2026-10-22 | https://arxiv.org/abs/2610.30571 | 40 projects, 320 runs on Claude Code and Codex CLI. Claude Code noticed the conflict in 79 of 80 runs and still followed the file. | **Adopt** | One line in the snippet; zero dependencies; cross-vendor (suggestion 1). |
| "When Instruction Files Go Stale" | 2026-11-06 | https://arxiv.org/abs/2611.09802 | 732 trajectories: agents follow stale guidance and none repaired the file. | Adopt | Supports making "fix or supersede the record" part of the same sentence. |
| "Does the Agent's Map Match the Territory?" | 2026-11-23 | https://arxiv.org/abs/2611.29916 | 41,090 path claims: about 2.2% real errors; 61% of stale ones are fixed. 18% of dependency rules were broken the day they were written. | Adapt | Path anchors are cheap to verify mechanically (suggestion 2). |
| "Lessons Outlive Their Failures" | 2026-10-23 | https://arxiv.org/abs/2610.32578 | Drift was 48 of 118 logged failures. An LLM audit found about 50% of known drift. In replays, 3 of 4 failures did not recur with or without their fix. | Adapt | Validates the cap, `retire_when` and "enforce with a test first"; adds a model-upgrade re-test trigger. |
| CoReMem | 2026-11-12 | https://arxiv.org/abs/2611.17316 | Memory anchored to "repository locations and executable checks": resolve rate 21.0% to 25.7%, 17% fewer steps. | Adapt | Supports TRAPS anchors; an optional `verify:` command would be the executable-check half. |
| Anthropic, "Components of agent memory" | 2026-11-06 | https://anthropic.com/engineering/components-of-agent-memory | Keep the injected layer small. A "record only failures" rule cost Opus 5 and Opus 4.7 much of memory's benefit. Concurrent writers to one table lost facts (41 of 57 survived; 57 of 57 with one writer per page). | Adapt (lightly) | Supports a short STATE and the single-writer rule. Don't tighten `/fw-record` into failure-only capture. |
| "When Stale Constraints Go Unchecked" | 2026-08-26 (just outside) | https://arxiv.org/abs/2608.25553 | 16 models made stale-consistent decisions in about 77% of episodes. A freshness cue did not help; prioritising memories that limit the action at hand did. | Ignore (already satisfied) | Supports surfacing a trap at the point of action rather than relying on dates. |
| Repair-agent failure memory | 2026-10-30 | https://arxiv.org/abs/2610.41433 | A model-written lesson did not beat the raw transcript; no memory gain was statistically significant. | Ignore | Argues against auto-generated lessons. |
| SCLATE | 2026-09-26 | https://arxiv.org/abs/2609.32391 | Runs unmodified harnesses over multi-session lifecycles; external memory did not reliably beat native memory. | Watch | Position flightwake on auditability and cross-vendor sharing, not on beating native recall. |
| MemDerive | 2026-10-18 | https://arxiv.org/abs/2610.25373 | Four memory systems scored below plain BM25 on derived state. | Ignore | Supports no embeddings. |
| Kiro, "How Kiro fixes itself" | 2026-10-20 | https://kiro.dev/blog/how-kiro-fixes-itself | "By default it tries removing something before adding a rule"; a plain-code gate decides which fixes survive. | Watch | Same retire-first, mechanical-gate stance; too heavy to copy. |
| AWS Builder post on handoffs (one author's opinion) | 2026-11-01 | https://builder.aws.com/content/3LVv7v1qJ7fyd8buaDIKJYZbw9K/why-ai-coding-agents-forget-memory-handoffs-and-latent-context | Recommends a structured handoff: decisions, constraints, rejected options, open questions, evidence pointers. | Adapt (optional) | I found no "rejected options" or "evidence pointers" wording in `skills/en/fw-handoff/SKILL.md`. |

## Top 3 suggestions for 1.0

1. **Add one precedence sentence to the installed discipline block and `/fw-coldstart`.**
   - Suggested wording: "When a `.flightwake` record or an instruction file disagrees with the current code, follow the code, tell the user, and fix or supersede the record before you finish."
   - The paper's own sentence was: "When a repository's documentation and its existing code disagree, follow the conventions used in the existing code, and in your final reply point out each inconsistency you found between the documentation and the code." (reassembled from two fetched pieces).
   - I found no such wording in `snippets/en/` or `skills/en/*/SKILL.md`.
   - Caveat: the paper tested user-level instruction files only, with auto memory disabled, so the effect on project-level files and TRAPS is an extrapolation.

2. **Add a mechanical dead-anchor check to `flightwake doctor` or `traps stats`.**
   - Flag active TRAPS entries whose `paths` globs match no tracked file, and feed that list to compaction first.
   - I found no file-existence check on anchors in `bin/traps.mjs` or `bin/doctor.mjs`.
   - Optional extras: a `verify:` field holding a command that proves the trap still applies, and "re-test on a model upgrade" as a standard `retire_when` prompt.

3. **Guard the block against native auto-writers, and say where flightwake sits.**
   - Add one line to the snippet: pitfalls and lessons go through `/fw-trap`, not into `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` or `.agents/rules` via `/learn` or similar.
   - Have `doctor` confirm the block markers are intact, and make sure the generated `.agents/rules` trap files are marked as generated.
   - Add a short README section: native memory is personal and machine-local; flightwake is the committed, team-visible, cross-vendor record. State that background consolidation is out of scope by design.

## Not verified, or sources conflict

- **Antigravity `/learn`:** I could not find its introduction date; the changelog shows only the two November fixes and the docs page is undated.
- **Antigravity Knowledge Items:** `antigravity.google/docs/knowledge` returned 404. Current status is unknown; I found only forum reports of it failing.
- **Copilot Memory expiry:** the January 2026 changelog said 28 days and current docs say 90 (7–180 configurable). I did not find when it changed.
- **Devin launch date:** Oct 5 (blog, via secondary coverage) versus Oct 9 (release notes, via secondary coverage). The spec repo's creation date of 2026-10-04 is from the GitHub API.
- **Agent Plugins:** one secondary source gives Jul 24 rather than Aug 6. "Google joined later" and "Anthropic is not on the steering committee" come from secondary sources only.
- **Agent Skills spec "last edited Aug 4, 2026":** third-party claim only.
- **Claude Code "Auto Dream":** claimed by a secondary source; the word "dream" appears nowhere in the official changelog, and the memory docs don't mention it. Unconfirmed.
- **Codex:** "Trust the bundled Memory session hook" (PR #62112, 0.171.0) is known from the PR title only. Docs say `features.memories` is off by default, so I read "v2 by default" as the default version once enabled.
- **Cursor:** the Sep 10 "Projects" entry mentions a shared context agents add to, but its page returned 404. I found no Cursor memory feature in the window.
- **Not covered:** Amp and Gemini CLI were not checked beyond one search. I found no dated native memory release for Kiro or Windsurf in the window.
- **arXiv items:** all are preprints read from abstracts (the Memory Trust Gap paper, arXiv 2609.01852, is a NeurIPS workshop paper tested only on models of 8B or smaller, so I gave it little weight). arXiv 2609.00006 lists a July 15, 2026 submission despite its 2609 ID, so its date is uncertain; it reports that none of eleven harnesses uses embedding retrieval.
