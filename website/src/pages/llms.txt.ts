import type { APIRoute } from 'astro';

export const GET: APIRoute = () => {
  const site = import.meta.env.SITE || 'https://flightwake.kaiwu.com.tw';
  const url = (path: string) => new URL(path, site).toString();
  const body = `# flightwake

> Hand this repo to another person or another agent, and they can see how it was built: what was done, why each choice was made, and which traps were found.

- English: ${url('/')}
- 繁體中文: ${url('/zh-TW/')}
- 简体中文: ${url('/zh-CN/')}
- 日本語: ${url('/ja/')}
- Source and README: https://github.com/kaiwutech-TW/flightwake
- Installation details: https://github.com/kaiwutech-TW/flightwake/blob/main/docs/install.md
- Evidence (this repo's own records, decisions and traps): https://github.com/kaiwutech-TW/flightwake/blob/main/docs/evidence.md
- Multi-agent workflow: https://github.com/kaiwutech-TW/flightwake/blob/main/docs/multi-agent.md

Install with \`npx flightwake setup\` inside a git repository (Node.js 22+). flightwake keeps STATE, DECISIONS, TRAPS and records as Markdown in git. Claude Code, Codex and Antigravity (agy) each get the four skills (fw-coldstart, fw-record, fw-trap, fw-handoff) and a Stop hook that reminds the agent to wrap up when STATE falls behind the commits. Gemini CLI is kept for enterprise and API-key users (experimental).

The current published npm release is 0.20.0 (2026-12-30). New in 0.20.0: \`npx flightwake global install\` keeps one copy of the skills per user for Claude Code, Codex and Antigravity instead of one in every repo; \`npx flightwake update --all\` upgrades every registered repo; TRAPS entries can carry who wrote them, who re-checked them and when, and when they are due for another check (\`generated\`, \`verified\`, \`stale_after\`, \`sources\`, \`superseded_by\`), and \`npx flightwake traps export --okf=<dir>\` writes them as an Open Knowledge Format v0.3 bundle; the experimental \`.flightwake/CHECKS.md\` lists the commands a repo sanctions for checking itself, which \`npx flightwake check run <name>\` starts without a shell and attests. Every install gets a trap check for Claude Code and Codex (no mod needed): when a tool call edits a file or runs a command anchored in TRAPS, the entry's root cause and workaround arrive with the tool result, for the next step; it never blocks. For Antigravity, \`npx flightwake traps rules\` turns anchored entries into \`.agents/rules/\` files (model_decision) that agy reads before editing a matching file. Claude Code can also install flightwake as a plugin: \`/plugin install flightwake --marketplace kaiwutech-TW/flightwake\`. Antigravity support arrived in 0.18.0 (verified on agy CLI 1.5.3). Gemini CLI, fleet, the side panel, spend, roles, the Orca block and the OKF fields and \`check\` command are experimental: they keep working but are outside the 1.0 compatibility promise (docs/spec.md in the repository). Simplified Chinese and Japanese docs stay at v0.17.0. Consult the repository and npm for the current release status.
`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
