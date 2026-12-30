// x-flightwake-source: flightwake bin/okf/run-argv.mjs
/**
 * Executor for OKF Attested Computations with `runtime: argv` (see argv-core.mjs for the runtime's rules).
 *
 *   node run-argv.mjs <concept.md> [--cwd=<dir>] [--timeout=<seconds>] [name=value …]  >  receipt.json
 *
 * Reads the concept, binds the named parameter values, starts the command directly (no shell) in <dir> (default: the
 * current directory — for a bundle exported by flightwake, a checkout of the repository the bundle came from), waits,
 * and prints the receipt as JSON. Exit 0: the command ran (whatever its result) — give the receipt to attest-argv.mjs;
 * exit 2: nothing ran (the concept is not runnable here, or the parameters do not fit); the reason is on stderr.
 * It never edits the computation and never retries. Only Node built-ins.
 */
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { RUNTIME, bind, readContract, sha256 } from './argv-core.mjs';

export const OUTPUT_KEEP = 65536; // the receipt keeps the last 64 KiB of output
export const DEFAULT_TIMEOUT_MS = 900000;

const git = (cwd, args) => {
  try { return execFileSync('git', ['--no-optional-locks', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 }); } catch { return null; }
};
/** { head, dirty }: the commit the directory is at and whether anything is uncommitted; nulls outside a git repo. */
export function repoState(cwd) {
  const head = git(cwd, ['rev-parse', '--verify', 'HEAD']);
  const status = git(cwd, ['status', '--porcelain']);
  return { head: head ? head.trim() : null, dirty: status === null ? null : status.trim() !== '' };
}

/**
 * Runs a contract (argv-core readContract) with `values` → { receipt } or { refused, detail } when nothing was run.
 * stdout and stderr are kept in arrival order; stdin is closed.
 */
export function runArgv(contract, values, { cwd = process.cwd(), timeoutMs = DEFAULT_TIMEOUT_MS, env = process.env } = {}) {
  if (!contract || contract.problem) return Promise.resolve({ refused: contract?.problem ?? 'unreadable', detail: contract?.detail ?? '' });
  const bound = bind(contract.tokens, contract.parameters, values);
  if (bound.error) return Promise.resolve({ refused: bound.error, detail: bound.detail });
  const state = repoState(cwd);
  const startedMs = Date.now();
  const receipt = {
    runtime: RUNTIME, executed_argv: bound.argv, parameters: bound.parameters, exit_code: null, signal: null,
    output: '', output_truncated: false, output_bytes: 0, output_sha256: '',
    started_at: new Date(startedMs).toISOString().replace(/\.\d{3}Z$/, 'Z'), duration_ms: 0,
    repo_head: state.head, repo_dirty: state.dirty,
  };
  return new Promise((resolve) => {
    const chunks = [];
    let kept = 0;
    let settled = false;
    let timer = null;
    let giveUp = null;
    let timedOut = false;
    const finish = (extra) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(giveUp);
      let buf = Buffer.concat(chunks);
      if (buf.length > OUTPUT_KEEP) buf = buf.subarray(buf.length - OUTPUT_KEEP);
      receipt.output = buf.toString('utf8');
      receipt.output_truncated = receipt.output_bytes > OUTPUT_KEEP;
      receipt.output_sha256 = sha256(receipt.output);
      receipt.duration_ms = Date.now() - startedMs;
      resolve({ receipt: { ...receipt, ...extra } });
    };
    const take = (c) => {
      receipt.output_bytes += c.length;
      chunks.push(c); kept += c.length;
      while (chunks.length > 1 && kept - chunks[0].length >= OUTPUT_KEEP) kept -= chunks.shift().length;
    };
    let child;
    try {
      child = spawn(bound.argv[0], bound.argv.slice(1), { cwd, env, shell: false, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch (e) { finish({ error: String(e?.code ?? e?.message ?? e) }); return; }
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    child.once('error', (e) => finish({ error: String(e?.code ?? e?.message ?? e) }));
    child.once('close', (code, signal) => finish(timedOut ? { error: 'timeout' } : { exit_code: code, signal: signal ?? null }));
    // Timeout: kill, then report once the process is gone — until then it still holds its working directory (on Windows
    // the folder cannot be removed). 'exit' rather than 'close': a grandchild may keep the pipes open. Not forever: 5 s.
    if (timeoutMs > 0) timer = setTimeout(() => {
      timedOut = true;
      child.once('exit', () => finish({ error: 'timeout' }));
      giveUp = setTimeout(() => finish({ error: 'timeout' }), 5000);
      try { child.kill('SIGKILL'); } catch {}
    }, timeoutMs);
  });
}

const isMain = () => { try { return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; } };
if (isMain()) {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--') && !a.includes('='));
  const opt = (k) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : null; };
  const values = Object.fromEntries(args.filter((a) => !a.startsWith('--') && a.includes('=')).map((a) => [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]));
  const seconds = opt('timeout');
  if (!file || (seconds !== null && !/^\d+$/.test(seconds))) {
    process.stderr.write('usage: node run-argv.mjs <concept.md> [--cwd=<dir>] [--timeout=<seconds>] [name=value …]\n');
    process.exit(2);
  }
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { process.stderr.write(`run-argv: cannot read ${file}\n`); process.exit(2); }
  const r = await runArgv(readContract(text), values, { cwd: opt('cwd') ?? process.cwd(), timeoutMs: seconds === null ? DEFAULT_TIMEOUT_MS : Number(seconds) * 1000 });
  if (r.refused) { process.stderr.write(`run-argv: nothing was run (${r.refused}${r.detail ? `: ${r.detail}` : ''})\n`); process.exit(2); }
  process.stdout.write(`${JSON.stringify(r.receipt, null, 2)}\n`);
}
