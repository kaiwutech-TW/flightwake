<!-- flightwake TRAPS — the trap registry. Non-obvious facts that will bite again. -->
<!-- Entries use an OKF-style convention: frontmatter block + body; link entries with [[name]]. Newest on top. -->
<!-- Aging: when an entry no longer holds (feature merged/refactored), don't delete it — set status to superseded and point to the replacement; readers only trust active. -->
<!-- Evidence strength: confidence rates the **root cause**, not the symptom. **Asymmetric bar** — to argue
     "this breaks", probable is enough (being wrong just costs extra caution); to argue "this is safe",
     it must be confirmed (being wrong hits prod and your users directly). -->

# Trap Registry

---
name: {{kebab-case-slug}}
type: trap          # trap | gotcha | constraint
status: active      # active | superseded (don't delete — change this field and point the body at the [[replacement]] or record;
                    #   when another entry replaces this one, also add a line `superseded_by: <that entry's name>`)
confidence: suspected  # confirmed (controlled experiment: toggle the cause → symptom appears/disappears, at least twice;
                       #            for non-causal facts: exhaustive verification + a primary source you can point at)
                       # probable (consistent across several observations, but no control)
                       # suspected (single observation, or "the most likely explanation at the time")
                       # field absent = unknown (legacy entry); readers treat it as suspected
tags: [{{tags}}]
discovered: {{YYYY-MM-DD}}
paths: []          # optional: files this trap is about, as repo-relative globs — e.g. ["src/db/**", "*.sql"]
commands: []       # optional: commands this trap is about, as prefixes — e.g. ["npm run migrate"]. Empty is fine;
                   #   with the Claude Code mod, a matching edit or command shows this entry to the agent (once per session)
# Optional, written the way OKF writes them (leave out whatever you have nothing true to put in):
# generated: { by: "<tool>/<model> or human:<id>", at: "YYYY-MM-DDTHH:MM:SSZ" }   who wrote this text; when it last really changed
# verified: [{ by: "human:<id>", at: "YYYY-MM-DDTHH:MM:SSZ" }]   one item per re-check that the entry still holds
# stale_after: "YYYY-MM-DD"   due for a re-check on or after this day — only when a real date is known
# sources: [{ id: "docs", resource: "https://…", title: "…" }]   what the entry derives from; cite it in the body as [^docs]
# resource: "https://…"   the one outside thing the entry is about (a vendor API, a tool) — most entries have none
# check: <name>   the .flightwake/CHECKS.md entry that re-checks it (experimental; `npx flightwake check run <name>`)
---

**Symptom**: {{What you saw (error message / weird behavior) — this field is always fact; paste the error verbatim}}
**Root cause**: {{One sentence. confidence rates exactly this field}}
**Fix/workaround**: {{How to handle it. Below confirmed, write only a "workaround" — never a "fix", and never treat it as a rule}}
**Evidence**: {{commit/record link; confirmed must point at a controlled experiment}}
