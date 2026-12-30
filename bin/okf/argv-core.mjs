// x-flightwake-source: flightwake bin/okf/argv-core.mjs
/**
 * The `argv` runtime for OKF Attested Computations (OKF v0.3 §10): reading a concept, binding parameters, judging a
 * run and attesting a receipt. Pure functions, no file or process access; `run-argv.mjs` (the executor) and
 * `attest-argv.mjs` (the attester) sit next to this file and import it. `npx flightwake traps export --okf` copies
 * the three into a bundle's `references/flightwake/`, so they must keep working as lone files with only Node built-ins.
 *
 * runtime: argv — the computation is ONE command line, started directly, never through a shell:
 *   - words split at spaces; '…' keeps everything literal; "…" allows \" \\ \$ \`; \x outside quotes is a literal x;
 *   - a whole unquoted word `${name}` is a parameter: its value becomes exactly one argument (never re-split, never
 *     pasted into another word); an optional parameter that is not supplied drops the word;
 *   - anything a shell would act on is refused instead of being passed through quietly: | & ; < > ( ) ` $… * ? a
 *     leading ~ or #, and a leading VAR=value. Put pipelines in a script file and name the script.
 * The contract fields this reads (as `traps export` writes them, one line each, the two structured ones as JSON, which
 * is valid YAML): type, runtime, parameters, x-flightwake-expect ({"exit": 0, "output": "text that must appear"}).
 * A run "passes" when its exit code equals expect.exit (default 0) and expect.output, when given, is in the output.
 */
import { createHash } from 'node:crypto';

export const RUNTIME = 'argv';
export const CONCEPT_TYPE = 'Attested Computation';
/** What a run returns (`executor.receipt`). */
export const RECEIPT_FIELDS = ['executed_argv', 'parameters', 'exit_code', 'output', 'output_sha256', 'started_at', 'duration_ms', 'repo_head', 'repo_dirty'];
export const sha256 = (s) => createHash('sha256').update(String(s), 'utf8').digest('hex');

/**
 * The computation of a concept body (§10.3): the first fenced block in the section headed `Computation` (any ATX
 * level; the section ends at the next heading of the same or a higher level). → { text, fences }; text is null when
 * the section has no fenced block.
 */
export function findComputation(body) {
  let level = null;
  let fence = null;
  let fences = 0;
  let lines = null;
  let text = null;
  for (const line of String(body ?? '').split(/\r?\n/)) {
    const s = line.trimStart();
    if (fence !== null) {
      if (s.startsWith(fence)) { fence = null; if (lines) { text = lines.join('\n'); lines = null; } } else if (lines) lines.push(line);
      continue;
    }
    if (s.startsWith('```') || s.startsWith('~~~')) {
      fence = s.slice(0, 3);
      if (level !== null) { fences++; if (text === null) lines = []; }
      continue;
    }
    const m = /^(#{1,6})[ \t]+(.*)$/.exec(line);
    if (!m) continue;
    const depth = m[1].length;
    if (level !== null && depth <= level) break;
    if (level === null && m[2].replace(/[ \t]+#+[ \t]*$/, '').trim().toLowerCase() === 'computation') level = depth;
  }
  if (lines && text === null) text = lines.join('\n'); // a fence that never closes: what is there
  return { text, fences };
}

const PARAM_RE = /^\$\{([A-Za-z_][\w-]*)\}/;

/**
 * One command line → { tokens: [{ value, param }] } (param: the parameter name of a `${name}` word, else null), or
 * { error, detail }. error: 'empty' | 'multi-line' | 'quote' | 'shell' | 'expansion' | 'glob' | 'tilde' | 'comment' |
 * 'env' | 'program'.
 */
export function tokenize(text) {
  const rows = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!rows.length) return { error: 'empty', detail: '' };
  if (rows.length > 1) return { error: 'multi-line', detail: rows[1] };
  const s = rows[0];
  const tokens = [];
  let cur = '';
  let started = false;
  let plain = true; // no quoting or escaping so far in this word
  const push = () => { if (started) tokens.push({ value: cur, param: null, plain }); cur = ''; started = false; plain = true; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (/\s/.test(c)) { push(); continue; }
    if (c === "'") {
      const end = s.indexOf("'", i + 1);
      if (end < 0) return { error: 'quote', detail: c };
      cur += s.slice(i + 1, end); started = true; plain = false; i = end;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      for (; j < s.length && s[j] !== '"'; j++) {
        if (s[j] === '\\' && j + 1 < s.length && '"\\$`'.includes(s[j + 1])) { cur += s[++j]; continue; }
        if (s[j] === '$' || s[j] === '`') return { error: 'expansion', detail: s[j] };
        cur += s[j];
      }
      if (j >= s.length) return { error: 'quote', detail: c };
      started = true; plain = false; i = j;
      continue;
    }
    if (c === '\\') {
      if (i + 1 >= s.length) return { error: 'quote', detail: c };
      cur += s[++i]; started = true; plain = false;
      continue;
    }
    if ('|&;<>()`'.includes(c)) return { error: 'shell', detail: c };
    if (c === '$') {
      const m = started ? null : PARAM_RE.exec(s.slice(i));
      const after = m ? s[i + m[0].length] : undefined;
      if (!m || (after !== undefined && !/\s/.test(after))) return { error: 'expansion', detail: c };
      tokens.push({ value: m[0], param: m[1], plain: true });
      i += m[0].length - 1;
      continue;
    }
    if (c === '*' || c === '?') return { error: 'glob', detail: c };
    if (!started && c === '~') return { error: 'tilde', detail: c };
    if (!started && c === '#') return { error: 'comment', detail: c };
    cur += c; started = true;
  }
  push();
  if (!tokens.length) return { error: 'empty', detail: '' };
  if (tokens[0].param) return { error: 'program', detail: tokens[0].value };
  if (tokens[0].plain && /^[A-Za-z_]\w*=/.test(tokens[0].value)) return { error: 'env', detail: tokens[0].value };
  return { tokens: tokens.map(({ value, param }) => ({ value, param })) };
}

const TYPE_OK = {
  integer: (v) => /^-?\d+$/.test(v),
  number: (v) => /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(v),
  boolean: (v) => v === 'true' || v === 'false',
  date: (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)),
  timestamp: (v) => /^\d{4}-\d{2}-\d{2}[Tt]/.test(v) && !Number.isNaN(Date.parse(v)),
};

/**
 * Tokens + declared parameters + supplied values → { argv, parameters } (the values as the strings that were bound),
 * or { error, detail }. error: 'undeclared' (a value nobody declared) | 'placeholder' (a `${name}` nobody declared) |
 * 'missing' (a required one) | 'type' | 'value' (not a string, number or boolean, or holds a NUL).
 */
export function bind(tokens, parameters, values) {
  const declared = new Map((parameters ?? []).map((p) => [p.name, p]));
  const given = new Map();
  for (const [k, v] of Object.entries(values ?? {})) {
    if (!declared.has(k)) return { error: 'undeclared', detail: k };
    if (!['string', 'number', 'boolean'].includes(typeof v) || String(v).includes('\0')) return { error: 'value', detail: k };
    const text = String(v);
    const ok = TYPE_OK[declared.get(k).type];
    if (ok && !ok(text)) return { error: 'type', detail: k };
    given.set(k, text);
  }
  for (const p of declared.values()) if (p.required && !given.has(p.name)) return { error: 'missing', detail: p.name };
  const argv = [];
  for (const t of tokens) {
    if (!t.param) { argv.push(t.value); continue; }
    if (!declared.has(t.param)) return { error: 'placeholder', detail: t.param };
    if (given.has(t.param)) argv.push(given.get(t.param));
  }
  return { argv, parameters: Object.fromEntries(given) };
}

const scalarOf = (fm, key) => {
  let v;
  for (const l of fm.split(/\r?\n/)) if (l.startsWith(`${key}:`)) v = l.slice(key.length + 1).trim();
  if (v === undefined || v === '') return '';
  if (v.startsWith('"')) { try { return String(JSON.parse(v)); } catch { return v; } }
  return v.startsWith("'") && v.endsWith("'") && v.length > 1 ? v.slice(1, -1).replace(/''/g, "'") : v;
};
const jsonOf = (fm, key) => {
  let v;
  for (const l of fm.split(/\r?\n/)) if (l.startsWith(`${key}:`)) v = l.slice(key.length + 1).trim();
  if (v === undefined) return { absent: true };
  try { return { value: JSON.parse(v) }; } catch { return { bad: true }; }
};

/**
 * A concept file's text → the contract: { type, runtime, parameters, expect, computation, tokens, problem }.
 * `problem` is null when the concept can be run and attested here, else why not: 'no-frontmatter' | 'not-computation' |
 * 'runtime' | 'computation-file' (the `computation:` path form is not read) | 'no-computation' | 'parameters' |
 * 'expect' | 'placeholder' | a tokenize() error. `detail` says which word.
 */
export function readContract(conceptText) {
  const out = { type: '', runtime: '', parameters: [], expect: { exit: 0, output: null }, computation: null, tokens: [], problem: null, detail: '' };
  const fail = (problem, detail = '') => { out.problem = problem; out.detail = detail; return out; };
  const m = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(String(conceptText ?? ''));
  if (!m) return fail('no-frontmatter');
  const [, fm, body] = m;
  out.type = scalarOf(fm, 'type');
  out.runtime = scalarOf(fm, 'runtime');
  if (out.type !== CONCEPT_TYPE) return fail('not-computation', out.type);
  if (out.runtime !== RUNTIME) return fail('runtime', out.runtime);
  if (scalarOf(fm, 'computation')) return fail('computation-file');
  const params = jsonOf(fm, 'parameters');
  if (params.bad) return fail('parameters');
  if (!params.absent && params.value !== null) {
    const list = Array.isArray(params.value) ? params.value : [params.value];
    const seen = new Set();
    for (const p of list) {
      const okShape = p && typeof p === 'object' && !Array.isArray(p) && typeof p.name === 'string' && /^[A-Za-z_][\w-]*$/.test(p.name) && typeof p.type === 'string' && p.type;
      if (!okShape || seen.has(p.name)) return fail('parameters', p && typeof p.name === 'string' ? p.name : '');
      seen.add(p.name);
      out.parameters.push({ name: p.name, type: p.type, required: p.required === true });
    }
  }
  const expect = jsonOf(fm, 'x-flightwake-expect');
  if (expect.bad) return fail('expect');
  if (!expect.absent && expect.value !== null) {
    const e = expect.value;
    if (typeof e !== 'object' || Array.isArray(e)) return fail('expect');
    if (e.exit !== undefined) { if (!Number.isInteger(e.exit) || e.exit < 0 || e.exit > 255) return fail('expect', 'exit'); out.expect.exit = e.exit; }
    if (e.output !== undefined && e.output !== null) { if (typeof e.output !== 'string' || !e.output) return fail('expect', 'output'); out.expect.output = e.output; }
  }
  const found = findComputation(body);
  if (found.text === null) return fail('no-computation');
  out.computation = found.text;
  const t = tokenize(found.text);
  if (t.error) return fail(t.error, t.detail);
  out.tokens = t.tokens;
  const names = new Set(out.parameters.map((p) => p.name));
  for (const tok of t.tokens) if (tok.param && !names.has(tok.param)) return fail('placeholder', tok.param);
  return out;
}

/** 'pass' when the run ended the way the contract expects, else 'fail' (a run that could not start is a fail). */
export function judge(expect, receipt) {
  if (!receipt || receipt.error || receipt.exit_code !== expect.exit) return 'fail';
  return !expect.output || String(receipt.output ?? '').includes(expect.output) ? 'pass' : 'fail';
}

const sameList = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * The deterministic check of a receipt against a contract → { ok, code, reason, details } (code: a short word for the
 * reason, null when ok).
 *   provenance — the command that ran (`executed_argv`) is this concept's computation with the receipt's parameters
 *                bound, word for word; a different command, an edited computation, or extra words fail here;
 *   fidelity   — `claimed` ('pass' | 'fail', the value about to be shown) is what the receipt's exit code and output
 *                give; the output still matches its recorded hash;
 *   head       — only when `head` is given: the run was made at that commit with nothing uncommitted.
 * It cannot tell a receipt written by hand from one the executor wrote: nothing outside this machine holds the run.
 */
export function attest(contract, receipt, { claimed = null, head = null } = {}) {
  const no = (code, reason, details = {}) => ({ ok: false, code, reason, details });
  if (!contract || contract.problem) return no('not-attestable', `the concept is not attestable (${contract?.problem ?? 'unreadable'}${contract?.detail ? `: ${contract.detail}` : ''})`);
  const r = receipt;
  if (!r || typeof r !== 'object' || Array.isArray(r)) return no('receipt', 'the receipt is not an object');
  if (r.runtime !== undefined && r.runtime !== RUNTIME) return no('receipt', `the receipt is for runtime ${JSON.stringify(r.runtime)}, not ${RUNTIME}`);
  if (!Array.isArray(r.executed_argv) || r.executed_argv.some((x) => typeof x !== 'string')) return no('receipt', 'the receipt has no executed_argv');
  if (r.parameters !== undefined && (r.parameters === null || typeof r.parameters !== 'object' || Array.isArray(r.parameters))) return no('receipt', 'the receipt\'s parameters are not a mapping');
  if (!(r.exit_code === null || Number.isInteger(r.exit_code))) return no('receipt', 'the receipt has no exit_code');
  if (typeof r.output !== 'string') return no('receipt', 'the receipt has no output');
  const bound = bind(contract.tokens, contract.parameters, r.parameters ?? {});
  if (bound.error) return no('parameters', `the receipt's parameters do not fit the contract (${bound.error}: ${bound.detail})`);
  if (!sameList(bound.argv, r.executed_argv)) return no('command', 'the command that ran is not the sanctioned computation with these parameters', { expected_argv: bound.argv, executed_argv: r.executed_argv });
  if (typeof r.output_sha256 === 'string' && r.output_sha256 !== sha256(r.output)) return no('output', 'the output in the receipt does not match its recorded hash');
  const result = judge(contract.expect, r);
  const details = {
    result, exit_code: r.exit_code, expected_exit: contract.expect.exit, expected_output: contract.expect.output,
    started_at: r.started_at ?? null, repo_head: r.repo_head ?? null, repo_dirty: r.repo_dirty ?? null,
  };
  if (claimed !== null && claimed !== result) return no('value', `the value shown is ${JSON.stringify(claimed)} but the receipt gives ${JSON.stringify(result)}`, details);
  if (head !== null) {
    if (!head || r.repo_head !== head) return no('head', `the run was made at commit ${r.repo_head ?? 'unknown'}, not ${head || 'a known commit'}`, details);
    if (r.repo_dirty !== false) return no('dirty', 'the run was made with uncommitted changes in the working tree', details);
  }
  return { ok: true, code: null, reason: null, details };
}
