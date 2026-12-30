/**
 * `npx flightwake check` (experimental) — run the commands a repo sanctions in `.flightwake/CHECKS.md` and say whether
 * what ran is what the file says (OKF v0.3 §10, Attested Computation; the registry's shape is in checks.mjs).
 *
 *   check list   [--json]                                  the entries, whether each can be run, its trust tier
 *   check run    <name> [k=v …] [--json] [--receipt=<file>] [--timeout=<seconds>]
 *   check attest <name> --receipt=<file> [--value=pass|fail] [--at-head] [--json]
 *
 * `run` is the only thing in flightwake that starts a command written in a repo file, and only when someone types it:
 * no hook, no install step and no other command ever does. The command is started directly, never through a shell
 * (bin/okf/argv-core.mjs). Nothing is written unless --receipt names a file.
 */
import { existsSync, lstatSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { basename, dirname, join } from 'node:path';
import { isActive, isStale, trustTier } from '../mods/flightwake/hooks/lib/traps-core.mjs';
import { RUNTIME, attest, judge } from './okf/argv-core.mjs';
import { DEFAULT_TIMEOUT_MS, runArgv } from './okf/run-argv.mjs';
import { CHECKS_REL, checkContract, parseChecks } from './checks.mjs';

const LANGS = ['en', 'zh-TW', 'zh-CN', 'ja'];
const TAIL_LINES = 20;

const git = (cwd, args) => {
  try { return execFileSync('git', ['--no-optional-locks', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 }); } catch { return null; }
};
/** 'committed' | 'uncommitted' (changed since HEAD, or never committed) | null (not a git repo). */
export function definitionState(cwd) {
  if (git(cwd, ['rev-parse', '--git-dir']) === null) return null;
  if (git(cwd, ['ls-files', '--error-unmatch', '--', CHECKS_REL]) === null) return 'uncommitted';
  const st = git(cwd, ['status', '--porcelain', '--', CHECKS_REL]);
  return st !== null && st.trim() === '' ? 'committed' : 'uncommitted';
}

const quoteWord = (w) => (/^[\w@%+=:,./-]+$/.test(w) ? w : `'${w.replace(/'/g, `'\\''`)}'`);
const short = (sha) => (typeof sha === 'string' && sha ? sha.slice(0, 7) : null);

const TIER = {
  en: { unverified: 'unverified', 'machine-confirmed': 'machine-confirmed', 'human-reviewed': 'human-reviewed' },
  'zh-TW': { unverified: '沒人查過', 'machine-confirmed': '機器查過', 'human-reviewed': '人查過' },
};
// The attester's reasons are English (it also runs alone, from a bundle); here is each one's code in zh-TW.
const REASON_ZH = {
  'not-attestable': '這條現在的寫法不能執行,所以無從比對',
  receipt: '收據的內容不完整或格式不對',
  parameters: '收據裡的參數和這條宣告的對不上',
  command: '實際執行的指令,不是登記的那一行加上這些參數',
  output: '收據裡的輸出和它記下的雜湊不符',
  value: '顯示的結果和收據算出來的結果不同',
  head: '那次執行所在的 commit 不是現在的 commit',
  dirty: '那次執行時工作樹有未 commit 的變更',
};

const T = {
  usage: {
    en: "usage: npx flightwake check list [--json]\n       npx flightwake check run <name> [param=value …] [--json] [--receipt=<file>] [--timeout=<seconds>]\n       npx flightwake check attest <name> --receipt=<file> [--value=pass|fail] [--at-head] [--json]\n  Experimental. Reads .flightwake/CHECKS.md at the repo root. `run` starts the entry's one command directly (no shell) and\n  says whether it passed and whether what ran is what the file says; it writes nothing unless --receipt names a file.",
    'zh-TW': '用法:npx flightwake check list [--json]\n      npx flightwake check run <名稱> [參數=值 …] [--json] [--receipt=<檔案>] [--timeout=<秒>]\n      npx flightwake check attest <名稱> --receipt=<檔案> [--value=pass|fail] [--at-head] [--json]\n  實驗性。在 repo 根目錄讀 .flightwake/CHECKS.md。`run` 直接啟動條目裡的那一行指令(不經 shell),\n  回報有沒有通過、實際執行的是不是檔案裡登記的那一行;除非用 --receipt 指定檔案,否則什麼都不寫。',
  },
  badFlag: (f) => ({ en: `⚠️  check: not recognized: ${f}`, 'zh-TW': `⚠️  check:不認得 ${f}` }),
  noFile: {
    en: `No ${CHECKS_REL} here. Create it when the repo has a command worth sanctioning (its tests, a re-check of a trap). One entry:\n\n---\nname: unit-tests\nruntime: argv\nstatus: active\ndiscovered: <YYYY-MM-DD>\ngenerated: { by: "<tool>/<model> or human:<id>", at: "<UTC time>" }\n---\nWhat this checks, in one line.\n\n#### Computation\n\n\`\`\`\nnode --test test/unit/\n\`\`\`\n\nOne command line, started without a shell: no pipes, &&, redirects, globs or $VAR — put those in a script and name the script.\nOptional: \`expect: { exit: 1, output: "text that must appear" }\` (default: exit 0), and \`parameters:\` with \`\${name}\` words.`,
    'zh-TW': `這裡沒有 ${CHECKS_REL}。repo 有值得登記的指令(它的測試、某條坑的重查)時再建立。一條的寫法:\n\n---\nname: unit-tests\nruntime: argv\nstatus: active\ndiscovered: <YYYY-MM-DD>\ngenerated: { by: "<工具>/<模型> 或 human:<代號>", at: "<UTC 時間>" }\n---\n一行說明這條在檢查什麼。\n\n#### Computation\n\n\`\`\`\nnode --test test/unit/\n\`\`\`\n\n只能一行指令,不經 shell 啟動:不能有管線、&&、轉向、萬用字元或 $VAR——需要就寫成腳本,再登記那支腳本。\n選填:\`expect: { exit: 1, output: "必須出現的文字" }\`(預設:退出碼 0),以及 \`parameters:\` 搭配 \`\${名稱}\`。`,
  },
  noEntry: (name, names) => ({
    en: `⚠️  check: no entry named ${name} in ${CHECKS_REL}${names.length ? ` (there: ${names.join(', ')})` : ''}`,
    'zh-TW': `⚠️  check:${CHECKS_REL} 裡沒有叫 ${name} 的條目${names.length ? `(現有:${names.join('、')})` : ''}`,
  }),
  needName: { en: '⚠️  check: name the entry (see `check list`)', 'zh-TW': '⚠️  check:請給條目名稱(見 `check list`)' },
  needReceipt: { en: '⚠️  check attest: --receipt=<file> is required', 'zh-TW': '⚠️  check attest:必須給 --receipt=<檔案>' },
  badReceipt: (f) => ({ en: `⚠️  check attest: ${f} is not readable JSON`, 'zh-TW': `⚠️  check attest:${f} 不是讀得懂的 JSON` }),
  badTimeout: (v) => ({ en: `⚠️  check run: --timeout must be a whole number of seconds; got ${v}`, 'zh-TW': `⚠️  check run:--timeout 必須是整數秒;收到 ${v}` }),
  badValue: (v) => ({ en: `⚠️  check attest: --value must be pass or fail; got ${v}`, 'zh-TW': `⚠️  check attest:--value 只能是 pass 或 fail;收到 ${v}` }),
  notCurrent: (name, status) => ({
    en: `⚠️  check run: ${name} is ${status} — not a current entry, so it is not run`,
    'zh-TW': `⚠️  check run:${name} 的 status 是 ${status}——不是現行條目,不執行`,
  }),
  why: (c) => ({
    en: {
      runtime: `runtime is ${c.detail || 'not set'}: only \`runtime: ${RUNTIME}\` can be run here`,
      'no-computation': 'no `Computation` heading followed by a fenced block',
      empty: 'the fenced block is empty',
      'multi-line': 'the fenced block holds more than one line: one command only (put a sequence in a script)',
      quote: 'a quote is not closed',
      shell: `\`${c.detail}\` is shell syntax, and no shell is used: put pipelines, && and redirects in a script and name the script`,
      expansion: '`$…` and backticks are not expanded (no shell): only a whole word `${name}` naming a declared parameter is replaced',
      glob: `\`${c.detail}\` would not be expanded (no shell): quote it to pass it as written`,
      tilde: '`~` is not expanded (no shell): write the path out',
      comment: 'a word starts with `#`: quote it',
      env: `\`${c.detail}\` — a leading VAR=value is shell syntax: set the variable before calling flightwake`,
      program: 'the program itself cannot be a parameter',
      placeholder: `\`\${${c.detail}}\` is not a declared parameter`,
      parameters: `parameters is not readable${c.detail ? ` (${c.detail})` : ''}: each needs a name and a type, once`,
      expect: `expect is not readable${c.detail ? ` (${c.detail})` : ''}: write { exit: <0–255>, output: "<text>" }`,
      undeclared: `${c.detail} is not a parameter of this entry`,
      missing: `parameter ${c.detail} is required`,
      type: `the value given for ${c.detail} is not of its declared type`,
      value: `the value given for ${c.detail} cannot be passed as an argument`,
    }[c.problem] ?? `${c.problem}${c.detail ? `: ${c.detail}` : ''}`,
    'zh-TW': {
      runtime: `runtime 是 ${c.detail || '沒寫'}:這裡只能執行 \`runtime: ${RUNTIME}\``,
      'no-computation': '沒有 `Computation` 標題和它底下的程式碼區塊',
      empty: '程式碼區塊是空的',
      'multi-line': '程式碼區塊超過一行:只能一行指令(要連續做幾件事就寫成腳本)',
      quote: '引號沒有關起來',
      shell: `\`${c.detail}\` 是 shell 語法,而這裡不經 shell:管線、&& 與轉向請寫進腳本,再登記那支腳本`,
      expansion: '`$…` 與反引號不會被展開(不經 shell):只有整個字是 `${名稱}`、且名稱是已宣告的參數時才會被替換',
      glob: `\`${c.detail}\` 不會被展開(不經 shell):要原樣傳入就加引號`,
      tilde: '`~` 不會被展開(不經 shell):請寫完整路徑',
      comment: '有個字以 `#` 開頭:請加引號',
      env: `\`${c.detail}\`——開頭的 VAR=value 是 shell 語法:請在呼叫 flightwake 之前設好環境變數`,
      program: '要執行的程式本身不能是參數',
      placeholder: `\`\${${c.detail}}\` 不是已宣告的參數`,
      parameters: `parameters 讀不懂${c.detail ? `(${c.detail})` : ''}:每一項要有 name 與 type,名稱不能重複`,
      expect: `expect 讀不懂${c.detail ? `(${c.detail})` : ''}:請寫 { exit: <0–255>, output: "<文字>" }`,
      undeclared: `${c.detail} 不是這條的參數`,
      missing: `缺少必填的參數 ${c.detail}`,
      type: `給 ${c.detail} 的值不符合它宣告的型別`,
      value: `給 ${c.detail} 的值不能當成引數傳入`,
    }[c.problem] ?? `${c.problem}${c.detail ? `:${c.detail}` : ''}`,
  }),
  notRunnable: (name, why) => ({ en: `⚠️  check: ${name} cannot be run — ${why}. Nothing was run.`, 'zh-TW': `⚠️  check:${name} 不能執行——${why}。什麼都沒執行。` }),
  listHead: (n) => ({ en: `flightwake check — ${CHECKS_REL} · ${n} entr${n === 1 ? 'y' : 'ies'}`, 'zh-TW': `flightwake check — ${CHECKS_REL} · ${n} 條` }),
  listRow: (r, why) => ({
    en: `  ${r.name}  [${r.status}${r.stale ? ', stale' : ''}; definition ${TIER.en[r.trust]}]${r.parameters.length ? `  parameters: ${r.parameters.map((p) => `${p.name}${p.required ? '' : '?'}:${p.type}`).join(', ')}` : ''}\n      ${r.runnable ? r.command : `⚠️  cannot be run — ${why}`}`,
    'zh-TW': `  ${r.name}  [${r.status}${r.stale ? ',過期待查' : ''};定義${TIER['zh-TW'][r.trust]}]${r.parameters.length ? `  參數:${r.parameters.map((p) => `${p.name}${p.required ? '' : '?'}:${p.type}`).join('、')}` : ''}\n      ${r.runnable ? r.command : `⚠️  不能執行——${why}`}`,
  }),
  listNote: {
    en: '  · definition = who re-checked the entry\'s text since it last changed; it says nothing about a run. `check run <name>` runs one.',
    'zh-TW': '  · 「定義」是這條的文字上次改動之後有誰重新查證過,和某一次執行無關。`check run <名稱>` 執行一條。',
  },
  head: (name, result, r) => ({
    en: `flightwake check — ${name}: ${result === 'pass' ? 'PASS' : 'FAIL'} (${r.error ? `could not run: ${r.error}` : `exit ${r.exit_code ?? `signal ${r.signal}`}`}, ${(r.duration_ms / 1000).toFixed(1)} s)`,
    'zh-TW': `flightwake check — ${name}:${result === 'pass' ? '通過' : '沒通過'}(${r.error ? `無法執行:${r.error}` : `退出碼 ${r.exit_code ?? `訊號 ${r.signal}`}`},${(r.duration_ms / 1000).toFixed(1)} 秒)`,
  }),
  command: (line) => ({ en: `  command:    ${line}`, 'zh-TW': `  指令:${line}` }),
  params: (p) => ({ en: `  parameters: ${Object.entries(p).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(', ')}`, 'zh-TW': `  參數:${Object.entries(p).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join('、')}` }),
  expected: (e) => ({
    en: `  expects:    exit ${e.exit}${e.output ? ` and the output to contain ${JSON.stringify(e.output)}` : ''}`,
    'zh-TW': `  預期:退出碼 ${e.exit}${e.output ? `,且輸出含有 ${JSON.stringify(e.output)}` : ''}`,
  }),
  commit: (r, def) => ({
    en: `  commit:     ${r.repo_head ? `${short(r.repo_head)}${r.repo_dirty ? ' with uncommitted changes' : ', nothing uncommitted'}` : r.repo_dirty === null || r.repo_dirty === undefined ? 'not a git repository' : 'no commit yet'}${def ? ` · ${CHECKS_REL} ${def === 'committed' ? 'is committed' : 'has uncommitted changes — the command may have been edited in this session'}` : ''}`,
    'zh-TW': `  版本:${r.repo_head ? `${short(r.repo_head)}${r.repo_dirty ? ',有未 commit 的變更' : ',沒有未 commit 的變更'}` : r.repo_dirty === null || r.repo_dirty === undefined ? '不是 git repo' : '還沒有任何 commit'}${def ? ` · ${CHECKS_REL} ${def === 'committed' ? '已 commit' : '有未 commit 的變更——指令可能在這個 session 被改過'}` : ''}`,
  }),
  definition: (e, tier, stale) => ({
    en: `  definition: ${TIER.en[tier]}${e.generated ? ` (written by ${e.generated.by})` : ''}${stale ? ' — past stale_after, due for a re-check' : ''}`,
    'zh-TW': `  定義:${TIER['zh-TW'][tier]}${e.generated ? `(${e.generated.by} 寫的)` : ''}${stale ? '——已過 stale_after,該重新查證' : ''}`,
  }),
  attested: (v) => ({
    en: v.ok ? `  attested:   yes — what ran is the command in ${CHECKS_REL}, and the result is the one shown` : `  attested:   NO — ${v.reason}`,
    'zh-TW': v.ok ? `  檢查程式:合格——實際執行的就是 ${CHECKS_REL} 登記的指令,結果與上面顯示的一致` : `  檢查程式:不合格——${REASON_ZH[v.code] ?? v.reason}`,
  }),
  evidence: (line) => ({ en: `  for a record: ${line}`, 'zh-TW': `  寫進紀錄用:${line}` }),
  tail: (n) => ({ en: `  last ${n} line${n === 1 ? '' : 's'} of output:`, 'zh-TW': `  輸出的最後 ${n} 行:` }),
  truncated: { en: '  (the receipt keeps only the last 64 KiB of output)', 'zh-TW': '  (收據只保留輸出的最後 64 KiB)' },
  wrote: (f) => ({ en: `  receipt:    ${f}`, 'zh-TW': `  收據:${f}` }),
  writeFailed: (f) => ({ en: `⚠️  check run: could not write the receipt to ${f} (a symbolic link, or the folder is missing)`, 'zh-TW': `⚠️  check run:收據寫不進 ${f}(是符號連結,或資料夾不存在)` }),
  attestHead: (name, v) => ({
    en: `flightwake check attest — ${name}: ${v.ok ? `OK (${v.details.result})` : 'NOT OK'}`,
    'zh-TW': `flightwake check attest — ${name}:${v.ok ? `合格(${v.details.result === 'pass' ? '通過' : '沒通過'})` : '不合格'}`,
  }),
  attestWhy: (v) => ({ en: `  ${v.reason}`, 'zh-TW': `  ${REASON_ZH[v.code] ?? v.reason}` }),
  noHead: { en: '⚠️  check attest: --at-head needs a git repository with a commit', 'zh-TW': '⚠️  check attest:--at-head 需要有 commit 的 git repo' },
  attestLimit: {
    en: '  · This compares the receipt with CHECKS.md as it is now. It cannot tell a receipt written by hand from one `check run` wrote.',
    'zh-TW': '  · 這是拿收據和現在的 CHECKS.md 比對。它分不出收據是 `check run` 寫的,還是有人手寫的。',
  },
};

function parseArgs(args) {
  const o = { sub: null, name: null, values: {}, json: false, lang: null, receipt: null, timeout: null, value: null, atHead: false, bad: null };
  const pos = [];
  for (const a of args) {
    if (!a.startsWith('-')) { pos.push(a); continue; }
    if (a === '--json') o.json = true;
    else if (a === '--at-head') o.atHead = true;
    else if (a.startsWith('--lang=')) o.lang = a.slice(7);
    else if (a.startsWith('--receipt=')) o.receipt = a.slice(10);
    else if (a.startsWith('--timeout=')) o.timeout = a.slice(10);
    else if (a.startsWith('--value=')) o.value = a.slice(8);
    else if (o.bad === null) o.bad = a;
  }
  const rest = pos[0] === 'check' ? pos.slice(1) : pos;
  o.sub = rest[0] ?? null;
  for (const a of rest.slice(1)) {
    const i = a.indexOf('=');
    if (i > 0) o.values[a.slice(0, i)] = a.slice(i + 1);
    else if (o.name === null) o.name = a;
    else if (o.bad === null) o.bad = a;
  }
  return o;
}
const FLAGS = {
  list: ['--json', '--lang='],
  run: ['--json', '--lang=', '--receipt=', '--timeout='],
  attest: ['--json', '--lang=', '--receipt=', '--value=', '--at-head'],
};

/** Replaces `path` through a temp file next to it; never through a symbolic link. → true when written. */
function writeReceipt(path, text) {
  try {
    try { if (lstatSync(path).isSymbolicLink()) return false; } catch {}
    const tmp = join(dirname(path), `.${basename(path)}.${process.pid}.tmp`);
    writeFileSync(tmp, text, { mode: 0o600, flag: 'wx' });
    renameSync(tmp, path);
    return true;
  } catch { return false; }
}

/** One line that can go into a record as it is: language-neutral, with what the claim rests on. */
export const evidenceLine = (name, result, r, verdict) =>
  `check ${name}: ${result} (${r.error ? r.error : `exit ${r.exit_code}`}) · ${r.started_at} · ${r.repo_head ? `${short(r.repo_head)}${r.repo_dirty ? '+uncommitted' : ''}` : 'no git'} · ${verdict.ok ? 'attested' : 'NOT attested'}`;

/**
 * args: argv after the binary (may include 'check'); lang: the cwd's install language (`--lang=` wins); the rest is
 * injectable for tests. Resolves to the exit code: 0 — listed, or the run passed and was attested, or the receipt is
 * ok; 1 — anything else.
 */
export async function runCheck({ args = [], lang = 'en', cwd = process.cwd(), env = process.env, now = Date.now(), log = console.log } = {}) {
  const o = parseArgs(args);
  const L = o.lang && LANGS.includes(o.lang) ? o.lang : (LANGS.includes(lang) ? lang : 'en');
  const M = (m) => m[L] ?? m.en;
  if (o.lang !== null && !LANGS.includes(o.lang)) { log(`⚠️  --lang not recognized: ${o.lang} (available: ${LANGS.join(', ')})`); return 1; }
  if (!Object.hasOwn(FLAGS, o.sub ?? '')) { log(M(T.usage)); return o.sub === null && args.includes('--help') ? 0 : 1; }
  const stray = o.bad ?? args.find((a) => a.startsWith('-') && !FLAGS[o.sub].some((f) => (f.endsWith('=') ? a.startsWith(f) : a === f)));
  if (stray) { log(M(T.badFlag(stray))); log(M(T.usage)); return 1; }
  if (o.sub === 'list' && (o.name !== null || Object.keys(o.values).length)) { log(M(T.badFlag(o.name ?? Object.keys(o.values)[0]))); return 1; }
  if (o.timeout !== null && !/^\d+$/.test(o.timeout)) { log(M(T.badTimeout(o.timeout))); return 1; }
  if (o.value !== null && o.value !== 'pass' && o.value !== 'fail') { log(M(T.badValue(o.value))); return 1; }

  const file = join(cwd, ...CHECKS_REL.split('/'));
  let text = null;
  try { text = existsSync(file) ? readFileSync(file, 'utf8') : null; } catch {}
  if (text === null) {
    if (o.json) log(JSON.stringify({ version: 1, error: 'no-checks', file: CHECKS_REL }));
    else log(M(T.noFile));
    return o.sub === 'list' ? 0 : 1;
  }
  const entries = parseChecks(text);
  const row = (e) => {
    const c = checkContract(e);
    return {
      name: e.name, status: e.status, runtime: e.runtime || null, parameters: e.parameters, runnable: !c.problem,
      problem: c.problem, detail: c.detail || null, command: c.computation, expect: c.problem ? null : c.expect,
      trust: trustTier(e), stale: isStale(e, now), generatedBy: e.generated?.by ?? null, contract: c,
    };
  };

  if (o.sub === 'list') {
    const rows = entries.map(row);
    if (o.json) { log(JSON.stringify({ version: 1, file: CHECKS_REL, entries: rows.map(({ contract, ...r }) => r) })); return 0; }
    log(M(T.listHead(rows.length)));
    for (const r of rows) log(M(T.listRow(r, r.runnable ? '' : M(T.why(r.contract)))));
    log(M(T.listNote));
    return 0;
  }

  if (o.name === null) { log(M(T.needName)); return 1; }
  const entry = entries.find((e) => e.name === o.name);
  if (!entry) { log(M(T.noEntry(o.name, entries.map((e) => e.name)))); return 1; }
  const contract = checkContract(entry);

  if (o.sub === 'attest') {
    if (!o.receipt) { log(M(T.needReceipt)); return 1; }
    let receipt;
    try { receipt = JSON.parse(readFileSync(o.receipt.startsWith('/') || /^[A-Za-z]:[\\/]/.test(o.receipt) ? o.receipt : join(cwd, o.receipt), 'utf8')); } catch { log(M(T.badReceipt(o.receipt))); return 1; }
    const head = o.atHead ? (git(cwd, ['rev-parse', '--verify', 'HEAD'])?.trim() || '') : null;
    if (head === '') { log(M(T.noHead)); return 1; }
    const verdict = attest(contract, receipt, { claimed: o.value, head });
    if (o.json) { log(JSON.stringify({ version: 1, name: entry.name, verdict })); return verdict.ok ? 0 : 1; }
    log(M(T.attestHead(entry.name, verdict)));
    if (!verdict.ok) log(M(T.attestWhy(verdict)));
    else {
      log(M(T.command(receipt.executed_argv.map(quoteWord).join(' '))));
      log(M(T.commit(receipt, null)));
    }
    log(M(T.attestLimit));
    return verdict.ok ? 0 : 1;
  }

  // run
  if (!isActive(entry)) { log(M(T.notCurrent(entry.name, entry.status))); return 1; }
  if (contract.problem) { log(M(T.notRunnable(entry.name, M(T.why(contract))))); return 1; }
  const def = definitionState(cwd);
  const ran = await runArgv(contract, o.values, { cwd, env, timeoutMs: o.timeout === null ? DEFAULT_TIMEOUT_MS : Number(o.timeout) * 1000 });
  if (ran.refused) { log(M(T.notRunnable(entry.name, M(T.why({ problem: ran.refused, detail: ran.detail }))))); return 1; }
  const receipt = { ...ran.receipt, check: entry.name, definition: def };
  const result = judge(contract.expect, receipt);
  const verdict = attest(contract, receipt, { claimed: result });
  const evidence = evidenceLine(entry.name, result, receipt, verdict);
  let wrote = null;
  if (o.receipt) {
    const p = o.receipt.startsWith('/') || /^[A-Za-z]:[\\/]/.test(o.receipt) ? o.receipt : join(cwd, o.receipt);
    wrote = writeReceipt(p, `${JSON.stringify(receipt, null, 2)}\n`);
  }
  const code = result === 'pass' && verdict.ok && wrote !== false ? 0 : 1;
  if (o.json) {
    log(JSON.stringify({ version: 1, name: entry.name, result, verdict, definition: { state: def, trust: trustTier(entry), stale: isStale(entry, now) }, evidence, receipt }));
    return code;
  }
  log(M(T.head(entry.name, result, receipt)));
  log(M(T.command(contract.computation.trim())));
  if (Object.keys(receipt.parameters).length) log(M(T.params(receipt.parameters)));
  if (contract.expect.exit !== 0 || contract.expect.output) log(M(T.expected(contract.expect)));
  log(M(T.commit(receipt, def)));
  log(M(T.definition(entry, trustTier(entry), isStale(entry, now))));
  log(M(T.attested(verdict)));
  log(M(T.evidence(evidence)));
  if (wrote === true) log(M(T.wrote(o.receipt)));
  if (wrote === false) log(M(T.writeFailed(o.receipt)));
  if (result !== 'pass') {
    const lines = receipt.output.replace(/\r?\n$/, '').split(/\r?\n/).slice(-TAIL_LINES);
    if (lines.length && lines.some((l) => l)) {
      log(M(T.tail(lines.length)));
      for (const l of lines) log(`    ${l}`);
    }
    if (receipt.output_truncated) log(M(T.truncated));
  }
  return code;
}
