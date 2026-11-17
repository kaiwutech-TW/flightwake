/**
 * `npx flightwake global install|update|uninstall [--lang=…] [--agents=claude,codex,agy] [--dry-run]` — the global mode
 * (plan B, docs/plans/global-mode.md): the four skills and the hooks live once per user, each platform through its own
 * plugin system; repos installed with `init --global` keep only their records and rules.
 *
 * - Claude Code: a plugin folder in <claude config>/skills/flightwake (CLAUDE_CONFIG_DIR, else ~/.claude). Claude Code
 *   loads it by itself as `flightwake@skills-dir` (the place `claude plugin init` scaffolds into) and reloads it in place
 *   when its files change, so an update is a rewrite of the folder. Skills + Stop + PreToolUse (hooks/hooks.json).
 * - Codex: a local marketplace <base>/global/codex (.agents/plugins/marketplace.json) → `codex plugin marketplace add`
 *   + `codex plugin add flightwake@flightwake-global`; re-running `plugin add` refreshes the cache. Skills ONLY: Codex
 *   trusts a plugin hook by the whole plugin's content hash, so every update would silently untrust it (TRAPS
 *   codex-plugin-hook-trust-covers-whole-plugin; DECISIONS 2026-11-15). Codex's hooks stay in each repo's .codex/hooks.json.
 * - Antigravity (agy): <base>/global/agy/flightwake (plugin.json, skills/, root hooks.json in agy's named format) →
 *   `agy plugin install <dir>`, which copies it to ~/.gemini/config/plugins/flightwake and replaces an older copy.
 *   Skills + Stop. agy's trap rules stay per repo (.agents/rules, generated from that repo's TRAPS).
 *
 * <base>/global/global.json records what was installed (version, lang, agents); `init --global` / `update` read it to
 * decide which repo copies to leave out (readGlobal). Nothing here writes Orca's ~/.codex/hooks.json or
 * ~/.gemini/config/hooks.json. Every folder this writes carries FLIGHTWAKE-GLOBAL; a folder without it is never
 * replaced or removed. New messages are en + zh-TW only (DECISIONS 2026-11-10).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { fleetBase } from './fleet.mjs';
import { LANGS, TRAPS_CORE_SRC, makeM, stampScript, readRegistry, registryPath, readMarkers } from './install.mjs';

export const GLOBAL_AGENTS = ['claude', 'codex', 'agy'];
export const GLOBAL_TAG = 'FLIGHTWAKE-GLOBAL';
export const CODEX_MKT = 'flightwake-global';
export const CODEX_ID = `flightwake@${CODEX_MKT}`;
export const AGY_PLUGIN = 'flightwake';
const PLUGIN_NAME = 'flightwake';

/** <base>/global, or null without an absolute FLIGHTWAKE_HOME / HOME (same base rule as the registry and fleet). */
export const globalDir = (env = process.env) => { const fb = fleetBase(env); return fb === null ? null : join(fb, 'global'); };
/** Claude Code's config folder: CLAUDE_CONFIG_DIR, else ~/.claude. */
export const claudeDir = (env = process.env) => env.CLAUDE_CONFIG_DIR || join(env.HOME || homedir(), '.claude');
export const claudePluginDir = (env = process.env) => join(claudeDir(env), 'skills', PLUGIN_NAME);

/** What `global install` recorded on this machine: { version, lang, agents[] } or null (not installed / unreadable). */
export function readGlobal(env = process.env) {
  const d = globalDir(env);
  if (d === null) return null;
  try {
    const j = JSON.parse(readFileSync(join(d, 'global.json'), 'utf8'));
    if (!j || !Array.isArray(j.agents)) return null;
    return { version: String(j.version ?? ''), lang: LANGS.includes(j.lang) ? j.lang : 'en', agents: j.agents.filter((a) => GLOBAL_AGENTS.includes(a)) };
  } catch { return null; }
}

const onPath = (bin, env) => (env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':').filter(Boolean)
  .some((d) => (process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : ['']).some((x) => existsSync(join(d, bin + x))));
/** Platforms a bare `global install` sets up: those whose CLI is on PATH (Claude Code also by its config folder). */
export function detectGlobalAgents(env = process.env) {
  return GLOBAL_AGENTS.filter((a) => onPath(a, env) || (a === 'claude' && existsSync(claudeDir(env))));
}

const ours = (dir) => { try { return lstatSync(dir).isDirectory() && existsSync(join(dir, GLOBAL_TAG)); } catch { return false; } };
const isLink = (p) => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };

/** Write a fresh tree at dir (only when dir is absent or ours; never through a link). files: { rel: text|Buffer }. */
function writeTree(dir, files) {
  if (isLink(dir)) throw new Error(`${dir} is a symbolic link — not written`);
  if (existsSync(dir) && !ours(dir)) throw new Error(`${dir} exists and was not written by flightwake (no ${GLOBAL_TAG}) — move it aside and rerun`);
  rmSync(dir, { recursive: true, force: true });
  for (const [rel, data] of Object.entries(files)) {
    const p = join(dir, ...rel.split('/'));
    mkdirSync(join(p, '..'), { recursive: true });
    writeFileSync(p, data);
  }
}

/** The four skills of one language as { 'skills/<name>/<file>': Buffer }. */
function skillFiles(fwSrc, lang) {
  const out = {};
  const root = join(fwSrc, 'skills', lang);
  const walk = (dir, rel) => {
    for (const f of readdirSync(dir)) {
      if (/^\.(DS_Store|AppleDouble)$/.test(f)) continue;
      const p = join(dir, f);
      const r = `${rel}/${f}`;
      if (statSync(p).isDirectory()) walk(p, r); else out[`skills${r}`] = readFileSync(p);
    }
  };
  walk(root, '');
  return out;
}

/** The trees this version would install, per platform: { claude, codex, agy } → { dir, files }. Pure apart from reads. */
export function planGlobal({ fwSrc, version, lang, env = process.env }) {
  const gd = globalDir(env);
  const tag = { [GLOBAL_TAG]: `flightwake ${version} lang=${lang} — written by npx flightwake global install; replaced by global update, removed by global uninstall\n` };
  const skills = skillFiles(fwSrc, lang);
  const desc = 'flightwake (global install): STATE, decisions, traps and flight records kept in each repo.';
  const stateCheck = stampScript(readFileSync(join(fwSrc, 'hooks', 'state-check.mjs'), 'utf8'), lang, version);
  const trapCheck = stampScript(readFileSync(join(fwSrc, 'hooks', 'trap-check.mjs'), 'utf8'), lang, version);
  const trapsCore = readFileSync(join(fwSrc, ...TRAPS_CORE_SRC), 'utf8');
  const json = (v) => JSON.stringify(v, null, 2) + '\n';
  return {
    claude: {
      dir: claudePluginDir(env),
      files: {
        ...tag, ...skills,
        '.claude-plugin/plugin.json': json({ name: PLUGIN_NAME, version, description: desc, homepage: 'https://flightwake.kaiwu.com.tw/', license: 'MIT' }),
        'hooks/hooks.json': readFileSync(join(fwSrc, 'hooks', 'hooks.json'), 'utf8'),
        'hooks/state-check.mjs': stateCheck,
        'hooks/trap-check.mjs': trapCheck,
        'hooks/traps-core.mjs': trapsCore,
      },
    },
    codex: gd === null ? null : {
      dir: join(gd, 'codex'),
      files: {
        ...tag,
        '.agents/plugins/marketplace.json': json({ name: CODEX_MKT, plugins: [{ name: PLUGIN_NAME, source: { source: 'local', path: `./${PLUGIN_NAME}` } }] }),
        [`${PLUGIN_NAME}/.codex-plugin/plugin.json`]: json({ name: PLUGIN_NAME, version, description: desc, skills: './skills/' }),
        ...Object.fromEntries(Object.entries(skills).map(([k, v]) => [`${PLUGIN_NAME}/${k}`, v])),
      },
    },
    agy: gd === null ? null : {
      dir: join(gd, 'agy', PLUGIN_NAME),
      files: {
        ...tag, ...skills,
        'plugin.json': json({ name: PLUGIN_NAME, version, description: desc }),
        // agy runs a plugin hook with the plugin folder as cwd and PLUGIN_ROOT set (docs/plans/global-mode.md G3)
        'hooks.json': json({ 'flightwake-state-check': { Stop: [{ type: 'command', command: 'node "$PLUGIN_ROOT/hooks/state-check.mjs" --plugin', timeout: 30 }] } }),
        'hooks/state-check.mjs': stateCheck,
      },
    },
  };
}

const run = (bin, args, env) => {
  const r = spawnSync(bin, args, { env, encoding: 'utf8', timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim(), code: r.status ?? r.signal ?? r.error?.code };
};

const MSG = {
  header: (sub, v, lang, agents, dry) => ({
    en: `flightwake global ${sub} v${v} (lang=${lang}; ${agents.join(', ') || 'no platform'})${dry ? ' — --dry-run: nothing is written or run' : ''}`,
    'zh-TW': `flightwake global ${sub} v${v}(lang=${lang};${agents.join('、') || '沒有平台'})${dry ? '— --dry-run:不寫入、不執行' : ''}`,
  }),
  noBase: {
    en: '⚠️  global: no absolute HOME or FLIGHTWAKE_HOME — there is nowhere to keep the global install.',
    'zh-TW': '⚠️  global:沒有絕對路徑的 HOME 或 FLIGHTWAKE_HOME——沒有地方放全域安裝。',
  },
  none: {
    en: '⚠️  global: none of claude, codex, agy was found on PATH — nothing to install. Name them with --agents=claude,codex,agy',
    'zh-TW': '⚠️  global:PATH 上找不到 claude、codex、agy——沒有東西可裝。可用 --agents=claude,codex,agy 指定',
  },
  noCli: (a) => ({
    en: `${a}: the \`${a}\` command is not on PATH — skipped`,
    'zh-TW': `${a}:PATH 上沒有 \`${a}\` 指令——略過`,
  }),
  notInstalled: {
    en: 'global: nothing is installed globally on this machine — npx flightwake global install',
    'zh-TW': 'global:這台機器沒有全域安裝——npx flightwake global install',
  },
  failed: (a, cmd, code) => ({
    en: `✗ ${a}: \`${cmd}\` failed (${code}) — its last lines:`,
    'zh-TW': `✗ ${a}:\`${cmd}\` 失敗(${code})——最後幾行:`,
  }),
  doneInstall: (agents) => ({
    en: `\n✅ global install done: ${agents.join(', ')}.
   Claude Code loads the plugin in new sessions (an open session: /reload-plugins). Codex and agy pick it up in new sessions.
   Next, in each repo: npx flightwake init --global (a new repo) or npx flightwake update --global (an installed one —
   it removes the repo's own Claude Code / agy skills and hooks; Codex's hooks stay in .codex/hooks.json).`,
    'zh-TW': `\n✅ 全域安裝完成:${agents.join('、')}。
   Claude Code 在新 session 載入 plugin(已開的 session:/reload-plugins)。Codex 與 agy 在新 session 生效。
   接著在各 repo:npx flightwake init --global(新 repo)或 npx flightwake update --global(已安裝的 repo——
   會拿掉 repo 自己那份 Claude Code / agy 的 skill 與 hook;Codex 的 hook 留在 .codex/hooks.json)。`,
  }),
  doneUpdate: (agents) => ({
    en: `\n✅ global update done: ${agents.join(', ')}. New sessions use it (Claude Code reloads an open session by itself).`,
    'zh-TW': `\n✅ 全域更新完成:${agents.join('、')}。新 session 就會用新版(Claude Code 已開的 session 會自己重新載入)。`,
  }),
  doneUninstall: {
    en: '\n✅ global uninstall done.',
    'zh-TW': '\n✅ 全域移除完成。',
  },
  orphans: (list) => ({
    en: `⚠️  These repos were installed with --global and now have no skills or hooks from flightwake for the removed platforms —
   run \`npx flightwake update --no-global\` in each to put a copy back in the repo:\n${list}`,
    'zh-TW': `⚠️  以下 repo 用 --global 安裝,移除後這些平台就沒有 flightwake 的 skill 與 hook 了——
   到各 repo 跑 \`npx flightwake update --no-global\` 把一份放回 repo:\n${list}`,
  }),
  partial: {
    en: '\n✗ global: not every platform succeeded — global.json lists only the ones that did; fix the cause and rerun.',
    'zh-TW': '\n✗ global:不是每個平台都成功——global.json 只記成功的那些;排除原因後重跑。',
  },
  otherPlugin: {
    en: '⚠️  Claude Code also has the flightwake marketplace plugin enabled (enabledPlugins flightwake@…): the skills would be listed twice. Disable one: /plugin',
    'zh-TW': '⚠️  Claude Code 也啟用了 marketplace 的 flightwake plugin(enabledPlugins 的 flightwake@…):skill 會出現兩份。停用其中一個:/plugin',
  },
};

/** Exit code 0/1. sub = install | update | uninstall. */
export function runGlobal({ args, fwSrc, version, log, env = process.env }) {
  const sub = args.slice(args.indexOf('global') + 1).find((a) => !a.startsWith('-')) ?? '';
  const dry = args.includes('--dry-run');
  const langArg = args.find((a) => a.startsWith('--lang='))?.slice(7);
  const agentsArg = args.find((a) => a.startsWith('--agents='))?.slice(9);
  const prev = readGlobal(env);
  const lang = langArg ?? prev?.lang ?? 'en';
  const M = makeM(lang);
  const gd = globalDir(env);
  if (gd === null) { log(M(MSG.noBase)); return 1; }

  if (sub === 'uninstall') {
    const agents = agentsArg ? agentsArg.split(',').map((s) => s.trim()).filter(Boolean) : GLOBAL_AGENTS;
    log(M(MSG.header('uninstall', version, lang, agents, dry)));
    let bad = 0;
    for (const a of agents) {
      if (a === 'claude') {
        const dir = claudePluginDir(env);
        if (!existsSync(dir)) continue;
        if (!ours(dir)) { log(`  ⚠️  ${dir}: no ${GLOBAL_TAG} — not ours, left as is`); continue; }
        if (!dry) rmSync(dir, { recursive: true, force: true });
        log(`  rm   ${dir}`);
      } else if (a === 'codex') {
        if (!(prev?.agents.includes('codex')) && !existsSync(join(gd, 'codex'))) continue;
        if (!onPath('codex', env)) { log(`  ⚠️  ${M(MSG.noCli('codex'))}`); bad++; continue; }
        for (const argv of [['plugin', 'remove', CODEX_ID], ['plugin', 'marketplace', 'remove', CODEX_MKT]]) {
          log(`  run  codex ${argv.join(' ')}`);
          if (!dry) { const r = run('codex', argv, env); if (!r.ok && !/not (?:found|installed|configured)|unknown|does not exist/i.test(r.out)) { log(`  ${M(MSG.failed('codex', `codex ${argv.join(' ')}`, r.code))}`); log(r.out.split('\n').slice(-4).map((l) => `      ${l}`).join('\n')); bad++; } }
        }
      } else if (a === 'agy') {
        if (!(prev?.agents.includes('agy')) && !existsSync(join(gd, 'agy'))) continue;
        if (!onPath('agy', env)) { log(`  ⚠️  ${M(MSG.noCli('agy'))}`); bad++; continue; }
        log(`  run  agy plugin uninstall ${AGY_PLUGIN}`);
        if (!dry) { const r = run('agy', ['plugin', 'uninstall', AGY_PLUGIN], env); if (!r.ok) { log(`  ${M(MSG.failed('agy', 'agy plugin uninstall', r.code))}`); bad++; } }
      }
    }
    const left = (prev?.agents ?? []).filter((a) => !agents.includes(a));
    if (!dry) {
      if (agents.includes('codex') && ours(join(gd, 'codex'))) rmSync(join(gd, 'codex'), { recursive: true, force: true });
      if (agents.includes('agy') && ours(join(gd, 'agy', PLUGIN_NAME))) rmSync(join(gd, 'agy'), { recursive: true, force: true });
      if (left.length) writeFileSync(join(gd, 'global.json'), JSON.stringify({ ...prev, agents: left }, null, 2) + '\n');
      else { rmSync(join(gd, 'global.json'), { force: true }); try { if (!readdirSync(gd).length) rmSync(gd, { recursive: true }); } catch {} }
    }
    const orphans = globalRepos(env).map((r) => `     ${r}`);
    if (orphans.length && !left.length) log(M(MSG.orphans(orphans.join('\n'))));
    if (bad) return 1;
    log(M(MSG.doneUninstall));
    return 0;
  }

  if (sub !== 'install' && sub !== 'update') {
    log('usage: npx flightwake global install [--lang=en|zh-TW|zh-CN|ja] [--agents=claude,codex,agy] [--dry-run] | global update [--dry-run] | global uninstall [--agents=…] [--dry-run]');
    return sub ? 1 : 0;
  }
  if (sub === 'update' && !prev) { log(M(MSG.notInstalled)); return 1; }
  if (langArg && !LANGS.includes(langArg)) { log(`⚠️  --lang not recognized: ${langArg} (available: ${LANGS.join(', ')})`); return 1; }
  let agents = agentsArg !== undefined ? agentsArg.split(',').map((s) => s.trim()).filter(Boolean)
    : sub === 'update' ? prev.agents : detectGlobalAgents(env);
  const unknown = agents.filter((a) => !GLOBAL_AGENTS.includes(a));
  if (unknown.length) { log(`⚠️  --agents not recognized: ${unknown.join(', ')} (global mode covers: ${GLOBAL_AGENTS.join(', ')}; Gemini CLI stays a repo install)`); return 1; }
  if (!agents.length) { log(M(MSG.none)); return 1; }
  log(M(MSG.header(sub, version, lang, agents, dry)));

  const plan = planGlobal({ fwSrc, version, lang, env });
  const done = [];
  let bad = 0;
  const fail = (a, cmd, r) => { log(`  ${M(MSG.failed(a, cmd, r.code))}`); log(r.out.split('\n').slice(-4).map((l) => `      ${l}`).join('\n')); bad++; };
  for (const a of agents) {
    const p = plan[a];
    if (a !== 'claude' && !onPath(a, env)) { log(`  ⚠️  ${M(MSG.noCli(a))}`); bad++; continue; }
    if (existsSync(p.dir) && !ours(p.dir)) { log(`  ✗ ${a}: ${p.dir} exists and was not written by flightwake (no ${GLOBAL_TAG}) — move it aside and rerun`); bad++; continue; }
    if (isLink(p.dir)) { log(`  ✗ ${a}: ${p.dir} is a symbolic link — not written`); bad++; continue; }
    log(`  write ${p.dir}/ (${Object.keys(p.files).length} files)`);
    if (!dry) {
      try { writeTree(p.dir, p.files); } catch (e) { log(`  ✗ ${a}: ${e.message}`); bad++; continue; }
    }
    if (a === 'codex') {
      const steps = [['plugin', 'marketplace', 'add', p.dir], ['plugin', 'add', CODEX_ID]];
      let ok = true;
      for (const argv of steps) {
        log(`  run  codex ${argv.join(' ')}`);
        if (dry) continue;
        const r = run('codex', argv, env);
        // An already-configured marketplace is fine: it is a local path, read again on `plugin add`
        if (!r.ok && !(argv[1] === 'marketplace' && /already/i.test(r.out))) { fail('codex', `codex ${argv.join(' ')}`, r); ok = false; break; }
      }
      if (!ok) continue;
    } else if (a === 'agy') {
      log(`  run  agy plugin install ${p.dir}`);
      if (!dry) { const r = run('agy', ['plugin', 'install', p.dir], env); if (!r.ok) { fail('agy', 'agy plugin install', r); continue; } }
    }
    done.push(a);
  }
  if (agents.includes('claude') && claudeMarketplacePluginOn(env)) log(M(MSG.otherPlugin));
  if (!dry) {
    // Platforms installed before and not part of this run stay recorded (update --agents=codex refreshes only Codex)
    const keep = (prev?.agents ?? []).filter((a) => !agents.includes(a));
    const all = GLOBAL_AGENTS.filter((a) => done.includes(a) || keep.includes(a));
    mkdirSync(gd, { recursive: true });
    if (all.length) writeFileSync(join(gd, 'global.json'), JSON.stringify({ version, lang, agents: all, updated: new Date().toISOString().slice(0, 10) }, null, 2) + '\n');
  }
  if (bad) { log(M(MSG.partial)); return 1; }
  if (!dry) log(M(sub === 'install' ? MSG.doneInstall(done) : MSG.doneUpdate(done)));
  return 0;
}

/** The marketplace plugin (A9, flightwake@<marketplace>) enabled in Claude Code's user settings. */
function claudeMarketplacePluginOn(env) {
  try {
    const e = JSON.parse(readFileSync(join(claudeDir(env), 'settings.json'), 'utf8'))?.enabledPlugins ?? {};
    return Object.entries(e).some(([k, v]) => k.startsWith('flightwake@') && k !== 'flightwake@skills-dir' && v === true);
  } catch { return false; }
}

/** Registered repos whose marker says global=1 (for the uninstall warning). */
export function globalRepos(env = process.env) {
  try {
    const reg = readRegistry(registryPath());
    return Object.keys(reg.repos).filter((r) => { try { return readMarkers(r).some((m) => m.attrs?.global === '1'); } catch { return false; } });
  } catch { return []; }
}
