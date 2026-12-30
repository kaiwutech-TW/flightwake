#!/usr/bin/env node
/**
 * flightwake CLI — `npx flightwake setup` (guided, interactive) or `npx flightwake init [flags]` (non-interactive;
 * also what a bare `npx flightwake` runs). Run at the target repo root: installs .flightwake/ templates + 4 skills
 * + Stop hook, and appends the trigger-obligation table to detected agent instruction files
 * (CLAUDE.md/AGENTS.md/GEMINI.md; override with --agents). Each detected platform gets the skills and the
 * wrap-up hook in its own dialect: Claude Code → .claude/skills + .claude/settings.json (`/fw-…`);
 * Codex → .agents/skills + .codex/hooks.json (`$fw-…`); Antigravity (agy) → .agents/skills + .agents/hooks.json, reading
 * AGENTS.md; Gemini CLI (enterprise / API key) → .agents/skills + .gemini/settings.json.
 * Pure file copying, cross-platform (Node ≥22). User data (STATE/DECISIONS/TRAPS) is never overwritten;
 * framework-owned files (skills/hooks/TEMPLATE/CLAUDE.md snippet) are not overwritten by default — --force updates them.
 * `update` = re-detect the existing install's options (lang/statusline/private/profile) and force-refresh framework files;
 * installed add-ons are refreshed, --statusline/--mod/--orca add one (a bare update never adds), and it ends with one
 * line naming the applicable add-ons that are not installed (printAddonNotice; printed only here, never asks).
 * The install itself lives in install.mjs (one code path for init, update and setup); setup.mjs only resolves
 * options by asking; doctor.mjs is read-only.
 */
import { existsSync, readFileSync, readdirSync, statSync, rmdirSync, lstatSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { runRoles, removeRoleArtifacts } from './roles.mjs';
import { removeShippedTree } from './remove.mjs';
import { runFleet, fleetBase, isWithin, realish } from './fleet.mjs';
import { runTraps, tripFilesFor, tripsDir, forgetTrips, AGY_RULES_REL, AGY_RULE_PREFIX, AGY_RULE_MARK } from './traps.mjs';
import {
  LANGS, PROFILES, GROUPS, PLATFORMS, AGY_HOOKS_REL, AGY_HOOK_NAME, isAgentName, INSTRUCTION_CANDIDATES, ORCA_BLOCK_RE, MOD_REL, modShips, modSrc, noJunk, makeM, gitAvailable, repoState, excludePath,
  addPrivateExcludes, gitMissingMessage, monorepoMessage, notRepoMessage, detectInstall, resolveOptions, install,
  printNext, unregisterRepo, createWriter, refusalReport, incompleteReport, readMarkers,
  detectLocale, detectOrcaSource, addonStatus, printAddonNotice, printModNotes,
} from './install.mjs';
import { runDoctor, stateUnfilled } from './doctor.mjs';
import { runCheck } from './check.mjs';
import { runSetup, readlineIO, realContext } from './setup.mjs';

const FW_SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const TARGET = process.cwd();
const args = process.argv.slice(2);
const cmd = args.find((a) => !a.startsWith('-')) ?? 'init';
const VERSION = JSON.parse(readFileSync(join(FW_SRC, 'package.json'), 'utf8')).version;
const COMMANDS = ['init', 'update', 'uninstall', 'roles', 'doctor', 'setup', 'fleet', 'traps', 'check', 'global'];

const log = (s) => console.log(s);
/** Exit once stdout has drained: on a pipe stdout is asynchronous, and process.exit right after a large write (fleet /
 *  traps --json) would cut it off. The empty write's callback runs after every write queued before it; a reader that
 *  went away (`| head`, `| grep -q`: EPIPE) just ends the wait. Never returns. */
const exitAfterFlush = async (code) => {
  await new Promise((resolve) => {
    process.stdout.on('error', () => resolve());
    try { process.stdout.write('', () => resolve()); } catch { resolve(); }
  });
  process.exit(code);
};

// --version / -v: print and stop. Before 0.19.0 it fell through to the default command and ran init.
if (args.includes('--version') || args.includes('-v') || cmd === 'version') {
  log(VERSION);
  process.exit(0);
}

// update --all: run `update` in every registered repo (bin/update-all.mjs). Runs from any folder, before repo detection;
// takes only --dry-run and --lang= (its own output) — per-repo options such as --mod are never applied to every repo at once.
if (cmd === 'update' && args.includes('--all') && !args.includes('--help') && !args.includes('-h')) {
  const bad = args.filter((a) => a.startsWith('-') && !['--all', '--dry-run'].includes(a) && !a.startsWith('--lang='));
  if (bad.length) {
    log(`⚠️  update --all: flag not recognized here: ${bad.join(' ')} — nothing was written (available: --dry-run --lang=…; add-ons and language switches are per repo: run \`npx flightwake update …\` inside that repo)`);
    process.exit(1);
  }
  const allLang = args.find((a) => a.startsWith('--lang='))?.slice(7);
  if (allLang && !LANGS.includes(allLang)) { log(`⚠️  --lang not recognized: ${allLang} (available: ${LANGS.join(', ')})`); process.exit(1); }
  let markerLang = null;
  try { markerLang = readMarkers(TARGET).find((m) => !m.orphanOrca)?.lang ?? null; } catch {}
  const { runUpdateAll } = await import('./update-all.mjs');
  const code = runUpdateAll({ args, cli: fileURLToPath(import.meta.url), version: VERSION, M: makeM(allLang ?? markerLang ?? 'en'), log });
  await exitAfterFlush(code);
}

// global install|update|uninstall (bin/global.mjs): per-user plugins for Claude Code, Codex and agy. Runs from any folder.
if (cmd === 'global' && !args.includes('--help') && !args.includes('-h')) {
  const bad = args.filter((a) => a.startsWith('-') && !['--dry-run'].includes(a) && !a.startsWith('--lang=') && !a.startsWith('--agents='));
  if (bad.length) { log(`⚠️  global: flag not recognized: ${bad.join(' ')} — nothing was written (available: --dry-run --lang=… --agents=claude,codex,agy)`); process.exit(1); }
  const { runGlobal } = await import('./global.mjs');
  await exitAfterFlush(runGlobal({ args, fwSrc: FW_SRC, version: VERSION, log }));
}

// Commands that install or remove reject a flag they do not know, before anything is read or written: a typo such as
// --privat would otherwise install without the option it meant. roles, fleet and traps check their own flags.
const KNOWN_FLAGS = {
  install: ['--force', '--private', '--statusline', '--orca', '--mod', '--plugin', '--global', '--no-global', '--git-init', '--lang=', '--profile=', '--agents='],
  uninstall: ['--purge', '--lang='],
  doctor: ['--lang='],
};
const flagsFor = { init: 'install', update: 'install', setup: 'install', uninstall: 'uninstall', doctor: 'doctor' }[cmd];
if (flagsFor && !args.includes('--help') && !args.includes('-h')) {
  const known = KNOWN_FLAGS[flagsFor];
  const bad = args.filter((a) => a.startsWith('-') && !known.some((k) => (k.endsWith('=') ? a.startsWith(k) : a === k)));
  if (bad.length) {
    log(`⚠️  ${cmd}: flag not recognized: ${bad.join(' ')} — nothing was written (available: ${known.map((k) => (k.endsWith('=') ? `${k}…` : k)).join(' ')}; npx flightwake --help)`);
    process.exit(1);
  }
}

if (!COMMANDS.includes(cmd) || args.includes('--help') || args.includes('-h')) {
  log(`flightwake — usage:
  npx flightwake setup [flags]     guided install: asks a few questions, shows every path it will write, then installs
  npx flightwake init [flags]      non-interactive install (a bare \`npx flightwake\` does the same; never asks anything)
  npx flightwake update | doctor | uninstall [--purge] | roles [install|apply [--dry-run]|card <id>|assign <repo>:<vendor> <id> [--add] [--dry-run]|remove]
  npx flightwake fleet [--json] [--all] [--root=<path>] [--prune [--days=N] [--dry-run]]   (runs anywhere; needs no repo)
  npx flightwake update --all [--dry-run]   run update in every repo in ~/.flightwake/registry.json (runs anywhere)
  npx flightwake global install [--lang=…] [--agents=claude,codex,agy] [--dry-run] | global update | global uninstall
                                   the skills and hooks once per user (each platform's own plugin system); then
                                   init --global / update --global in a repo leaves its own copies out (runs anywhere)
  npx flightwake --version         print the installed version
  npx flightwake traps similar --name='<slug>' [--tags='…'] [--paths='…'] [--commands='…'] [--json] <<'EOF' … EOF | traps stats [--json] [--days=N] | traps forget [--dry-run] | traps rules [--dry-run] | traps export --okf=<dir> [--dry-run]
  npx flightwake check list [--json] | check run <name> [param=value …] [--json] [--receipt=<file>] [--timeout=<seconds>] | check attest <name> --receipt=<file> [--value=pass|fail] [--at-head]
  Run at the target repo root.
  setup       interactive (needs a terminal): the language question starts on your terminal locale (LC_ALL / LC_MESSAGES / LANG);
              add-ons are one list with the recommended ones marked * (Enter keeps them, numbers pick exactly those, 0 = none);
              on an installed repo: upgrade in place, upgrade and add add-ons, or leave. Flags answer their question; --private answers "put it in the repo?"
  init        flags: --force updates existing skills/hooks/snippets; --lang=en|zh-TW|zh-CN|ja picks the language of installed
              content and CLI output (default en — never guessed; init prints the switch command when your terminal locale is another language);
              --private keeps records local, out of git (.git/info/exclude + settings.local.json);
              --statusline installs the bottom gauge (health / STATE lag / context usage; never overwrites an existing statusline);
              --agents=claude,codex,agy,gemini picks the platforms to set up (auto-detected by default; agy = Antigravity, which
              reads AGENTS.md; gemini = Gemini CLI, now for enterprise / API-key users);
              --profile=code|notes picks the obligation table (notes drops the tests/typecheck and schema/prod duties; default code);
              --orca adds the Orca collaboration block (opt-in add-on); --git-init creates the git repo first when there is none;
              --plugin: flightwake came as the Claude Code plugin — skip .claude/skills and the Claude Code hooks (the plugin has them);
              --global: the skills and hooks come from \`npx flightwake global install\` for the platforms it covers on this
              machine — the repo's own copies are left out (removed on update; Codex's hooks stay in .codex/hooks.json);
              --no-global switches a --global repo back to a repo install;
              --mod installs the Claude Code mod into .claude/skills/flightwake-mod (opt-in; needs Claude Code 2.1.287+; skipped without claude)
  update      re-install with the options detected from the existing install (lang / statusline / private / profile) — the in-place upgrade; never asks.
              Installed add-ons are refreshed; --statusline / --mod / --orca add that add-on, --lang=… / --profile=… switch it
              (roles: npx flightwake roles install). Ends with one line naming add-ons that apply here but are not installed.
              --all: the same update in every registered repo (skips missing folders, unmarked ones and repos already on this
              version; names instruction/settings files that had uncommitted changes and were changed; never commits); --dry-run lists them first
  doctor      read-only check of the install structure (git, STATE, markers, skills, hooks, private excludes, add-ons); exit 1 on any failure
  uninstall   reverse-remove framework files and marker blocks; keeps .flightwake/ user data unless --purge
  roles       opt-in add-on: install the fw-roles skill; apply renders .flightwake/ROLES.md — seats into CLAUDE.md/AGENTS.md/GEMINI.md,
              on-call (unseated) roles into native agents (.claude/agents, .codex/agents); card prints a dispatch card; assign changes a seat;
              remove strips this repo's role output (ROLES.md kept). Roles are guidance, not permissions
  fleet       read-only list of Claude Code sessions reporting to ~/.flightwake/sessions (blocked first); --json for tools; --all; --root=<path>; --prune [--days=N] [--dry-run] deletes ended/stale session files and trip files (<base>/trips) not updated in N days (default 7)
  traps       similar scores existing .flightwake/TRAPS.md entries against one you are about to add (run by /fw-trap before writing;
              pick update in place / supersede / record new; the text comes from stdin — pass it with a quoted heredoc, never "…");
              stats shows how many sessions tripped each active entry (Claude Code and Codex sessions), anchored vs unanchored,
              for compaction proposals; both read only. forget [--dry-run] removes this repo's entries from <base>/trips (other repos' kept);
              rules [--dry-run] writes .agents/rules/flightwake-trap-*.md (Antigravity model_decision rules) from the entries with paths;
              export --okf=<dir> [--dry-run] writes TRAPS.md (and CHECKS.md, when there is one) as an Open Knowledge Format v0.3 bundle (experimental; one way, regenerate after they change)
  check       experimental: .flightwake/CHECKS.md lists the commands this repo sanctions for checking itself (its tests, a re-check of a trap).
              run starts one entry's command directly — no shell, so no pipes, &&, redirects or $VAR — and reports pass or fail, the commit it ran at,
              and whether what ran is the command in the file; it is the only flightwake command that runs something written in a repo file, and only
              when you type it. attest checks a saved receipt against the file. Nothing is written unless --receipt names a file`);
  process.exit([...COMMANDS, 'help'].includes(cmd) ? 0 : 1);
}

// ── fleet: read-only (bin/fleet.mjs); dispatched before any git or repo detection, so it runs from any folder.
//    Language: --lang= (checked by fleet.mjs) > the cwd's install marker (files only, no git) > English ──
if (cmd === 'fleet') {
  let markerLang = null;
  try { markerLang = readMarkers(TARGET).find((m) => !m.orphanOrca)?.lang ?? null; } catch {}
  await exitAfterFlush(await runFleet({ args, lang: markerLang ?? 'en' }));
}
// ── traps (bin/traps.mjs), dispatched the same way: reads <cwd>/.flightwake/TRAPS.md and <base>/trips, no git;
//    only `traps forget` writes (this repo's entries in <base>/trips) ──
if (cmd === 'traps') {
  let markerLang = null;
  try { markerLang = readMarkers(TARGET).find((m) => !m.orphanOrca)?.lang ?? null; } catch {}
  await exitAfterFlush(await runTraps({ args, lang: markerLang ?? 'en', cwd: TARGET }));
}

// ── check (bin/check.mjs): reads <cwd>/.flightwake/CHECKS.md; `check run` starts the one command an entry holds ──
if (cmd === 'check') {
  let markerLang = null;
  try { markerLang = readMarkers(TARGET).find((m) => !m.orphanOrca)?.lang ?? null; } catch {}
  await exitAfterFlush(await runCheck({ args, lang: markerLang ?? 'en', cwd: TARGET }));
}

const flagValue = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const langArg = flagValue('lang');
if (langArg && !LANGS.includes(langArg)) {
  log(`⚠️  --lang not recognized: ${langArg} (available: ${LANGS.join(', ')})`);
  process.exit(1);
}
const profileArg = flagValue('profile');
if (profileArg && !PROFILES.includes(profileArg)) {
  log(`⚠️  --profile not recognized: ${profileArg} (available: ${PROFILES.join(', ')})`);
  process.exit(1);
}
const agentsArg = flagValue('agents');
const wanted = agentsArg !== undefined ? agentsArg.split(',').map((s) => s.trim()).filter(Boolean) : null;
if (wanted) {
  const bad = wanted.filter((w) => !isAgentName(w));
  if (bad.length) { log(`⚠️  --agents not recognized: ${bad.join(', ')} (available: ${PLATFORMS.join(', ')})`); process.exit(1); }
}
const flags = {
  force: args.includes('--force'),
  private: args.includes('--private'),
  statusline: args.includes('--statusline'),
  orca: args.includes('--orca'),
  mod: args.includes('--mod'),
  plugin: args.includes('--plugin'),
  global: args.includes('--global'),
  noGlobal: args.includes('--no-global'),
  gitInit: args.includes('--git-init'),
  lang: langArg,
  profile: profileArg,
  agents: wanted,
};

// Reading the existing install needs no git (files only; the exclude lookup falls back to .git/info/exclude)
const det = detectInstall(TARGET);
// Language: explicit flag > existing install's language > English
const LANG = langArg ?? det.lang ?? 'en';
const M = makeM(LANG);

// ── setup: interactive only. No TTY → explain and fail, never guess answers (agents/CI use init + flags) ──
if (cmd === 'setup') {
  if (!process.stdin.isTTY) {
    // An installed repo gets the add-only update form: init flags would drop --private (resolveOptions inherits it on
    // update only) and write the shared .claude/settings.json
    if (det.installed) log(M({
      en: '⚠️  setup is interactive and needs a terminal (stdin is not a TTY).\n    flightwake is already installed here. For scripts, agents and CI: npx flightwake update (in-place upgrade; add an add-on with --statusline / --mod / --orca, roles: npx flightwake roles install) — it keeps your current options, --private included',
      'zh-TW': '⚠️  setup 是互動式,需要終端機(stdin 不是 TTY)。\n    這裡已經安裝了 flightwake。腳本、agent 與 CI 請用:npx flightwake update(就地升級;加裝附加元件用 --statusline / --mod / --orca,角色:npx flightwake roles install)— 會沿用現有選項,包含 --private',
      'zh-CN': '⚠️  setup 是交互式,需要终端(stdin 不是 TTY)。\n    这里已经安装了 flightwake。脚本、agent 与 CI 请用:npx flightwake update(就地升级;加装附加组件用 --statusline / --mod / --orca,角色:npx flightwake roles install)— 会沿用现有选项,包含 --private',
      ja: '⚠️  setup は対話式で、端末が必要です(stdin が TTY ではありません)。\n    ここには flightwake がインストール済です。スクリプト・agent・CI では:npx flightwake update(その場で更新。アドオンの追加は --statusline / --mod / --orca、ロールは npx flightwake roles install)— 今のオプションは --private も含めてそのまま',
    }));
    else log(M({
      en: '⚠️  setup is interactive and needs a terminal (stdin is not a TTY).\n    For scripts, agents and CI use the non-interactive form, e.g.: npx flightwake init --lang=en --statusline',
      'zh-TW': '⚠️  setup 是互動式,需要終端機(stdin 不是 TTY)。\n    腳本、agent 與 CI 請改用非互動的 init 加旗標,例如:npx flightwake init --lang=zh-TW --statusline',
      'zh-CN': '⚠️  setup 是交互式,需要终端(stdin 不是 TTY)。\n    脚本、agent 与 CI 请改用非交互的 init 加旗标,例如:npx flightwake init --lang=zh-CN --statusline',
      ja: '⚠️  setup は対話式で、端末が必要です(stdin が TTY ではありません)。\n    スクリプト・agent・CI では非対話の init とフラグを使ってください。例:npx flightwake init --lang=ja --statusline',
    }));
    process.exit(1);
  }
  const io = readlineIO();
  const code = await runSetup({ io, flags, ctx: realContext({ target: TARGET, fwSrc: FW_SRC, version: VERSION }) });
  io.close();
  process.exit(code);
}

// ── doctor: read-only; reports git/repo problems as findings instead of bailing out ──
if (cmd === 'doctor') process.exit(runDoctor({ target: TARGET, fwSrc: FW_SRC, version: VERSION, lang: LANG, log }));

// init (and setup, inside its flow) require a runnable git — with a .git directory but no git binary, the --private
// tracked-file checks would silently read "untracked" and could write into tracked files. Other commands keep
// main's behavior: uninstall/update/roles still work on a repo whose git binary is missing (repo = .git exists).
if (cmd === 'init' && !gitAvailable()) { log(gitMissingMessage(M)); process.exit(1); }
const repo = repoState(TARGET);
if (repo.kind === 'sub') {
  // Monorepo policy: one install per repo, at the git root — sessions cross directories, so records follow the session, not the directory
  log(monorepoMessage(M, repo.root));
  process.exit(1);
}
if (repo.kind === 'none') {
  if (cmd !== 'init' || !flags.gitInit) { log(notRepoMessage(M, TARGET)); process.exit(1); }
}
// --git-init: the one write outside the copy-files scope, only when explicitly asked — run after the preflight below
const doGitInit = repo.kind === 'none';

if (cmd === 'update' && !det.installed && !existsSync(join(TARGET, '.flightwake'))) {
  log(M({
    en: '⚠️  No flightwake install detected here — run `npx flightwake init` first.',
    'zh-TW': '⚠️  這裡偵測不到 flightwake 安裝 — 請先跑 `npx flightwake init`。',
    'zh-CN': '⚠️  这里检测不到 flightwake 安装 — 请先跑 `npx flightwake init`。',
    ja: '⚠️  ここに flightwake のインストールが見つかりません — まず `npx flightwake init` を実行してください。',
  }));
  process.exit(1);
}

// ── roles: opt-in add-on (bin/roles.mjs) — never part of init ──
if (cmd === 'roles') {
  process.exit(runRoles({
    target: TARGET, fwSrc: FW_SRC, version: VERSION, lang: LANG, args, log, M, noJunk,
    addExcludes: (e, W) => addPrivateExcludes(TARGET, e, W),
    writer: {
      // boundary = the repo being written (cross-repo roles pass each target repo)
      make: (dry, boundary = TARGET) => createWriter({ target: boundary, dry, log: dry ? () => {} : log, M }),
      refusalReport: (r) => refusalReport(M, r),
      incompleteReport: (d) => incompleteReport(M, d),
    },
  }));
}

// ── uninstall: reverse-remove init's fixed write set; .flightwake/ user data kept unless --purge ──
// Every deletion and edit goes through the guarded writer (install.mjs createWriter) and is preflighted dry first:
// a skills tree symlinked outside the repo, or any other refused path, stops uninstall before it removes anything.
if (cmd === 'uninstall') {
  const PURGE = args.includes('--purge');
  const header = `flightwake uninstall v${VERSION}${PURGE ? ' (--purge)' : ''} → ${TARGET}\n`;
  const isLink = (p) => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };
  const run = (W, out, dry) => {
    const rm = (rel, note = '') => {
      const p = join(TARGET, ...rel.split('/'));
      if (!existsSync(p) && !isLink(p)) return;
      if (W.rm(p)) out(`  rm   ${rel}${note}`);
    };
    const rmdirQuiet = (rel) => { // only empty, real directories; non-empty = the user's own things (failing is the point)
      const p = join(TARGET, ...rel.split('/'));
      if (dry || isLink(p)) return;
      try { rmdirSync(p); } catch {}
    };
    // 1. Skills (both trees: .claude/skills for Claude Code, .agents/skills for Codex/Gemini) + framework files
    //    inside .flightwake/ (hooks/ removed once emptied; anything the user put there stays)
    //    Each skill: only its shipped files (any language); files the person added, or a directory sitting where a file
    //    was shipped, are kept and named (remove.mjs) — never a recursive delete of a skill folder
    for (const sk of readdirSync(join(FW_SRC, 'skills', 'en'))) {
      if (!statSync(join(FW_SRC, 'skills', 'en', sk)).isDirectory()) continue;
      for (const base of ['.claude/skills', '.agents/skills']) {
        removeShippedTree({ target: TARGET, baseRel: `${base}/${sk}`, srcDirs: LANGS.map((l) => join(FW_SRC, 'skills', l, sk)), W, out, M });
      }
    }
    rm('.flightwake/TEMPLATE-record.md');
    // Claude Code mod add-on: the same per-file removal as the skills (remove.mjs) — what the person or the engine added
    // in the folder, or a directory where a shipped file was, is kept and named (and --purge is about .flightwake/ only)
    removeShippedTree({ target: TARGET, baseRel: MOD_REL, srcDirs: [modSrc(FW_SRC)], filter: modShips, W, out, M });
    // roles add-on: its skill and role blocks are framework-written too (ROLES.md is user data, kept like STATE)
    removeRoleArtifacts(TARGET, out, W, { fwSrc: FW_SRC, M });
    rm('.flightwake/hooks/state-check.mjs');
    rm('.flightwake/hooks/statusline.mjs');
    rm('.flightwake/hooks/trap-check.mjs');
    rm('.flightwake/hooks/traps-core.mjs');
    rmdirQuiet('.flightwake/hooks');
    // 2. Settings: pluck only flightwake's hooks (Stop for Claude/Codex, AfterAgent for Gemini, the trap check's
    //    PreToolUse for Claude/Codex) and statusLine, keep everything else; delete the file only if empty after
    const pluck = (st, event, script) => {
      const list = st.hooks?.[event];
      if (!Array.isArray(list) || !JSON.stringify(list).includes(script)) return false;
      const cleaned = list
        .map((e) => ({ ...e, hooks: (Array.isArray(e?.hooks) ? e.hooks : []).filter((h) => !String(h?.command ?? '').includes(script)) }))
        .filter((e) => e.hooks.length);
      if (cleaned.length) st.hooks[event] = cleaned; else delete st.hooks[event];
      if (st.hooks && !Object.keys(st.hooks).length) delete st.hooks;
      return true;
    };
    for (const [rel, event] of [
      ['.claude/settings.json', 'Stop'], ['.claude/settings.local.json', 'Stop'],
      ['.codex/hooks.json', 'Stop'], ['.gemini/settings.json', 'AfterAgent'],
    ]) {
      const p = join(TARGET, ...rel.split('/'));
      if (!existsSync(p)) continue;
      let st;
      try { st = JSON.parse(readFileSync(p, 'utf8')); }
      catch { out(`  ⚠️  ${rel} is not valid JSON — remove the state-check.mjs ${event} hook and statusline.mjs statusLine manually`); continue; }
      if (!st || typeof st !== 'object' || Array.isArray(st)) continue;
      let changed = pluck(st, event, 'state-check.mjs');
      if (event === 'Stop' && pluck(st, 'PreToolUse', 'trap-check.mjs')) changed = true;
      if (JSON.stringify(st.statusLine ?? null).includes('statusline.mjs')) { delete st.statusLine; changed = true; }
      if (!changed) continue;
      if (!Object.keys(st).length) rm(rel, ' (empty after removal)');
      else if (W.write(p, JSON.stringify(st, null, 2) + '\n')) out(`  edit ${rel} ← flightwake settings removed`);
    }
    // 2b. Antigravity's .agents/hooks.json: drop our named entry only (other hooks kept); delete the file if empty after
    {
      const rel = AGY_HOOKS_REL;
      const p = join(TARGET, ...rel.split('/'));
      if (existsSync(p)) {
        let st = null;
        try { st = JSON.parse(readFileSync(p, 'utf8')); } catch {}
        if (!st || typeof st !== 'object' || Array.isArray(st)) out(`  ⚠️  ${rel} is not a JSON object — remove the "${AGY_HOOK_NAME}" entry manually`);
        else if (Object.hasOwn(st, AGY_HOOK_NAME) && JSON.stringify(st[AGY_HOOK_NAME]).includes('state-check.mjs')) {
          delete st[AGY_HOOK_NAME];
          if (!Object.keys(st).length) rm(rel, ' (empty after removal)');
          else if (W.write(p, JSON.stringify(st, null, 2) + '\n')) out(`  edit ${rel} ← flightwake hook removed`);
        }
      }
    }
    // 3. Marker blocks (obligation table + Orca add-on) in instruction files; delete the file only if empty after
    //    (= flightwake created it)
    for (const rel of INSTRUCTION_CANDIDATES) {
      const p = join(TARGET, ...rel.split('/'));
      if (!existsSync(p)) continue;
      const cur = readFileSync(p, 'utf8');
      const hasCore = cur.includes('<!-- flightwake:begin');
      const hasOrca = ORCA_BLOCK_RE.test(cur);
      if (!hasCore && !hasOrca) {
        if (cur.includes('flightwake 工作紀律')) out(`  ⚠️  ${rel} has a v0.1 unmarked snippet that can't be removed automatically — delete that section by hand`);
        continue;
      }
      const updated = cur.replace(ORCA_BLOCK_RE, '\n').replace(/\n?<!-- flightwake:begin[\s\S]*?<!-- flightwake:end -->\n?/, '\n').replace(/^\n+/, '');
      if (!updated.trim()) rm(rel, ' (empty after snippet removal)');
      else if (W.write(p, updated)) out(`  edit ${rel} ← snippet removed`);
    }
    // 4. Marker block in .git/info/exclude (trace of a --private install)
    try {
      const ep = excludePath(TARGET);
      if (existsSync(ep) && readFileSync(ep, 'utf8').includes('# flightwake:begin')) {
        if (W.write(ep, readFileSync(ep, 'utf8').replace(/# flightwake:begin[\s\S]*?# flightwake:end\n?/, ''), false)) out('  edit .git/info/exclude ← flightwake block removed');
      }
    } catch {}
    // 5. Remove now-empty directories
    // Antigravity trap rules (A6): only the files carrying the generated marker; a person's own rules stay
    try {
      const rdir = join(TARGET, ...AGY_RULES_REL.split('/'));
      if (existsSync(rdir) && !lstatSync(rdir).isSymbolicLink()) {
        for (const f of readdirSync(rdir)) {
          if (!f.startsWith(AGY_RULE_PREFIX) || !f.endsWith('.md')) continue;
          try { if (readFileSync(join(rdir, f), 'utf8').includes(AGY_RULE_MARK)) rm(`${AGY_RULES_REL}/${f}`); } catch {}
        }
      }
    } catch {}
    rmdirQuiet(AGY_RULES_REL);
    for (const rel of ['.claude/skills', '.claude', '.agents/skills', '.agents', '.codex', '.gemini']) rmdirQuiet(rel);
    // 6. User data only on --purge. The session fleet folder and the trip folder (both shared by every repo) are never
    //    part of it, even when they lie in here (a repo installed at $HOME, or FLIGHTWAKE_HOME=<this repo>/.flightwake):
    //    then .flightwake goes entry by entry around them (this repo's own trip files are removed below, one by one)
    if (PURGE) {
      const fb = fleetBase(process.env);
      const keeps = fb === null ? [] : [realish(`${fb}/sessions`), realish(`${fb}/trips`)];
      const rmAround = (rel) => {
        const p = join(TARGET, ...rel.split('/'));
        const real = realish(p);
        if (!keeps.some((k) => isWithin(real, k))) return rm(rel);
        if (keeps.includes(real) || isLink(p)) return;
        let names = [];
        try { names = readdirSync(p); } catch { return; }
        for (const n of names) rmAround(`${rel}/${n}`);
      };
      rmAround('.flightwake');
    }
  };
  const pre = createWriter({ target: TARGET, dry: true, M });
  run(pre.W, () => {}, true);
  if (pre.refused.length) { log(header); log(refusalReport(M, pre.refused)); process.exit(1); }
  log(header);
  const real = createWriter({ target: TARGET, log, M });
  try { run(real.W, log, false); } catch (e) { log(incompleteReport(M, e?.message ?? String(e))); process.exit(1); }
  if (real.refused.length) { log(incompleteReport(M, real.refused.map((r) => r.path).join(', '))); process.exit(1); }
  // Cross-repo registry entry (best-effort)
  unregisterRepo(TARGET, log);
  // The session fleet folder (<base>/sessions, F7) is shared by every repo: never touched here, --purge included —
  // `npx flightwake fleet --prune` is its only delete path
  try {
    const fb = fleetBase(process.env);
    const sdir = fb === null ? null : `${fb}/sessions`;
    if (sdir && lstatSync(sdir).isDirectory()) {
      log(`  ${M({
        en: `kept ${sdir} — session files are shared by every repo; \`npx flightwake fleet --prune\` removes old ones`,
        'zh-TW': `保留 ${sdir}——session 檔由所有 repo 共用;\`npx flightwake fleet --prune\` 可刪舊檔`,
        'zh-CN': `保留 ${sdir}——session 文件由所有 repo 共用;\`npx flightwake fleet --prune\` 可删旧文件`,
        ja: `${sdir} は残す——セッションファイルは全リポジトリ共有。古いものは \`npx flightwake fleet --prune\` で削除`,
      })}`);
    }
  } catch {}
  // Tripwire counts (<base>/trips/<sessionId>.json, written by the mod; read by `traps stats`): a shared folder whose
  // files can hold several repos, so only this repo's key is ever removed (traps.mjs forgetTrips: files of ours only,
  // no links, refused when the folder lies inside a repo or a records folder). --purge does that; a plain uninstall
  // keeps them and names `traps forget` (never --purge: that deletes all of .flightwake/ too)
  try {
    const fb = fleetBase(process.env);
    if (PURGE) {
      if (fb !== null) forgetTrips({ base: fb, cwd: TARGET, log: (s) => log(`  ${s.replace(/^ +/, '')}`), M, who: 'uninstall --purge' });
    } else {
      const tdir = tripsDir(process.env);
      const mine = tripFilesFor(tdir, TARGET);
      if (mine.length) {
        log(`  ${M({
          en: `kept this repo's trip entries in ${mine.length} file(s) of ${tdir} — \`npx flightwake traps forget\` removes only those (other repos' entries kept)`,
          'zh-TW': `保留 ${tdir} 裡 ${mine.length} 個檔中本 repo 的觸發紀錄——\`npx flightwake traps forget\` 只刪這些(其他 repo 的紀錄保留)`,
          'zh-CN': `保留 ${tdir} 里 ${mine.length} 个文件中本 repo 的触发记录——\`npx flightwake traps forget\` 只删这些(其他 repo 的记录保留)`,
          ja: `${tdir} の ${mine.length} ファイルにあるこの repo の発火記録は残す——\`npx flightwake traps forget\` でそれだけを削除(他の repo の記録は残る)`,
        })}`);
      }
    }
  } catch {}
  if (PURGE) {
    log('\n✅ uninstall done (--purge). User data (STATE/DECISIONS/TRAPS/records) deleted too; anything ever committed is still recoverable from git history.');
  } else {
    log('\n✅ uninstall done. .flightwake/ (STATE/DECISIONS/TRAPS/records) is user data and was kept — use uninstall --purge or delete it yourself if you are sure.');
  }
  process.exit(0);
}

// ── init / update: one install path (install.mjs) ──
const IS_UPDATE = cmd === 'update';
const opts = resolveOptions({ update: IS_UPDATE, flags, det });
const base = { ...opts, target: TARGET, fwSrc: FW_SRC, version: VERSION, marker: det.marker };
// Preflight: the same install, dry. Any destination the guard refuses (symlink, outside the repo, dangling) stops
// everything here — before the first write, so there is never a half install to explain.
const pre = install({ ...base, dry: true, log });
if (pre.refused.length) { log(refusalReport(M, pre.refused)); process.exit(1); }
let result;
try {
  if (doGitInit) {
    execFileSync('git', ['init'], { cwd: TARGET, stdio: 'ignore' });
    log(`  git init ${TARGET}`);
  }
  result = install({ ...base, log });
} catch (e) {
  log(incompleteReport(M, e?.message ?? String(e)));
  process.exit(1);
}
// Something the preflight could not foresee (the tree changed in between): not done, and the exit code says so
if (result.refused.length) { log(incompleteReport(M, result.refused.map((r) => r.path).join(', '))); process.exit(1); }
// The add-on notice: derived from the files as they are after this run (no marker attribute, no state), printed once
// here and nowhere else (setup/doctor/gauge/hooks never print it); the refused/incomplete paths above exit before it
const addons = addonStatus({ det: detectInstall(TARGET), claude: result.active.has('claude'), orca: detectOrcaSource(process.env) });
if (IS_UPDATE) {
  log(M({
    en: `\n✅ updated to v${VERSION}.`,
    'zh-TW': `\n✅ 已更新到 v${VERSION}。`,
    'zh-CN': `\n✅ 已更新到 v${VERSION}。`,
    ja: `\n✅ v${VERSION} に更新しました。`,
  }));
  // `update --mod` adds the mod: the same next steps as init/setup (restart an open session, trust, /fw-mod)
  if (result.mod === 'added') printModNotes({ lang: opts.lang, gauge: result.gauge, log });
  printAddonNotice({ lang: opts.lang, rows: addons, log });
} else {
  printNext({ ...opts, langExplicit: !!langArg || !!det.lang, marker: det.marker, fresh: stateUnfilled(TARGET, FW_SRC), log,
    locale: detectLocale(process.env), addons, target: TARGET }, result);
}
