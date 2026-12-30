// CHECKS.md, the `argv` runtime, `flightwake check`, and what `traps export --okf` writes for them (experimental; OKF v0.3
// §4.1 resource, §9 log.md, §10 Attested Computation). Runs on node --test alone; every command it starts is `node`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { parseTraps, parseFlatYaml, readField } from '../../mods/flightwake/hooks/lib/traps-core.mjs';
import { attest, bind, findComputation, judge, readContract, sha256, tokenize } from '../../bin/okf/argv-core.mjs';
import { runArgv } from '../../bin/okf/run-argv.mjs';
import { CHECKS_REL, OKF_REF_FILES, checkConcept, checkContract, parseChecks } from '../../bin/checks.mjs';
import { runCheck } from '../../bin/check.mjs';
import { fieldNotes, okfReferenceFiles, planOkfExport, runTraps, OKF_MARK } from '../../bin/traps.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const en = (m) => m.en;
const fence = '```';
const check = (name, command, ...fm) => ['---', `name: ${name}`, 'runtime: argv', 'status: active', ...fm, '---', `What ${name} checks.`, '', '#### Computation', '', fence, command, fence, ''].join('\n');
const CHECKS = [
  '# Checks', '',
  check('says-hello', `node -e "console.log('hello')"`, 'tags: [test]', 'discovered: 2026-12-20', 'generated: { by: "human:ada", at: "2026-12-20T08:00:00Z" }', 'verified: [{ by: "human:ada", at: "2026-12-21T08:00:00Z" }]'),
  check('still-broken', `node -e "console.error('boom', process.argv[1]); process.exit(3)" \${word}`, 'expect: { exit: 3, output: "boom" }', 'parameters:', '  - { name: word, type: string, required: true }', '  - { name: n, type: integer }'),
  check('piped', 'echo hi | cat'),
  ['---', 'name: retired', 'runtime: argv', 'status: superseded', '---', 'Gone.', '', '#### Computation', '', fence, 'node -e ""', fence, ''].join('\n'),
].join('\n');

test('argv tokenizer: words and quotes are read without a shell', () => {
  const words = (s) => tokenize(s).tokens?.map((t) => t.value);
  assert.deepEqual(words('node --test test/unit/'), ['node', '--test', 'test/unit/']);
  assert.deepEqual(words(`node -e "console.log('a b')" 'x  y' z\\ w`), ['node', '-e', "console.log('a b')", 'x  y', 'z w']);
  assert.deepEqual(words('git log HEAD@{1} --format=%h'), ['git', 'log', 'HEAD@{1}', '--format=%h']);
  assert.deepEqual(words(`node -e '1 > 0 | 2; $x * ~'`), ['node', '-e', '1 > 0 | 2; $x * ~']); // single quotes keep everything
  assert.deepEqual(words('\n  node -v  \n'), ['node', '-v']);
  assert.deepEqual(tokenize('node ${a} -- ${b}').tokens, [{ value: 'node', param: null }, { value: '${a}', param: 'a' }, { value: '--', param: null }, { value: '${b}', param: 'b' }]);
  assert.equal(tokenize(`node '\${a}'`).tokens[1].param, null); // quoted: a literal, not a parameter
});

test('argv tokenizer: anything a shell would act on is refused, never passed through', () => {
  const err = (s) => tokenize(s).error;
  for (const s of ['a | b', 'a && b', 'a; b', 'a > out', 'a < in', 'a `b`', '(a)', 'a &']) assert.equal(err(s), 'shell', s);
  for (const s of ['echo $HOME', 'echo $(date)', 'echo "$HOME"', 'echo "`date`"', 'node --x=${a}', 'node ${a}b', 'node ${a b}']) assert.equal(err(s), 'expansion', s);
  for (const s of ['ls *.md', 'ls file?.md']) assert.equal(err(s), 'glob', s);
  assert.equal(err('cat ~/x'), 'tilde');
  assert.equal(err('node x # note'), 'comment');
  assert.equal(err('FOO=1 node x'), 'env');
  assert.equal(err('${prog} x'), 'program');
  assert.equal(err(`node 'x`), 'quote');
  assert.equal(err('node "x'), 'quote');
  assert.equal(err(''), 'empty');
  assert.equal(err('node a\nnode b'), 'multi-line');
  assert.equal(tokenize(`'FOO=1' x`).error, undefined); // quoted: a program name, however odd
});

test('findComputation: the first fenced block of the Computation section (OKF §10.3)', () => {
  const body = ['intro', '', fence, 'not this', fence, '', '## Computation ##', '', 'prose', '~~~sh', '# a heading inside the fence is not a heading', 'node a', '~~~', fence, 'node b', fence, '### Deeper', fence, 'node c', fence, '## Next', fence, 'node d', fence].join('\n');
  assert.deepEqual(findComputation(body), { text: '# a heading inside the fence is not a heading\nnode a', fences: 3 });
  assert.deepEqual(findComputation('# computation\n\ntext only\n# Other\n```\nx\n```\n'), { text: null, fences: 0 });
  assert.deepEqual(findComputation('no section\n```\nx\n```\n'), { text: null, fences: 0 });
  assert.equal(findComputation('#### Computation\r\n\r\n```\r\nnode -v\r\n```\r\n').text, 'node -v');
});

test('bind: a value is exactly one argument; required, optional, typed, undeclared', () => {
  const tokens = tokenize('node x ${word} -- ${n}').tokens;
  const params = [{ name: 'word', type: 'string', required: true }, { name: 'n', type: 'integer', required: false }];
  assert.deepEqual(bind(tokens, params, { word: 'a b; rm -rf /', n: '3' }), { argv: ['node', 'x', 'a b; rm -rf /', '--', '3'], parameters: { word: 'a b; rm -rf /', n: '3' } });
  assert.deepEqual(bind(tokens, params, { word: 'w' }).argv, ['node', 'x', 'w', '--']); // an optional one that is not given drops its word
  assert.deepEqual(bind(tokens, params, {}), { error: 'missing', detail: 'word' });
  assert.deepEqual(bind(tokens, params, { word: 'w', n: '3.5' }), { error: 'type', detail: 'n' });
  assert.deepEqual(bind(tokens, params, { word: 'w', other: '1' }), { error: 'undeclared', detail: 'other' });
  assert.deepEqual(bind(tokens, params, { word: 'a\0b' }), { error: 'value', detail: 'word' });
  assert.deepEqual(bind(tokens, [params[0]], { word: 'w' }), { error: 'placeholder', detail: 'n' });
  assert.deepEqual(bind(tokenize('x ${d} ${t} ${b} ${f}').tokens, [{ name: 'd', type: 'date' }, { name: 't', type: 'timestamp' }, { name: 'b', type: 'boolean' }, { name: 'f', type: 'number' }], { d: '2026-12-30', t: '2026-12-30T01:02:03Z', b: 'true', f: '-1.5e3' }).argv, ['x', '2026-12-30', '2026-12-30T01:02:03Z', 'true', '-1.5e3']);
  assert.equal(bind(tokenize('x ${d}').tokens, [{ name: 'd', type: 'date' }], { d: 'tomorrow' }).error, 'type');
});

test('CHECKS.md: entries are read with the TRAPS core, plus runtime, parameters and expect', () => {
  const [hello, broken, piped, retired] = parseChecks(CHECKS);
  assert.equal(hello.name, 'says-hello');
  assert.equal(hello.runtime, 'argv');
  assert.equal(hello.description, 'What says-hello checks.');
  assert.deepEqual(hello.verified, [{ by: 'human:ada', at: '2026-12-21T08:00:00Z' }]);
  assert.deepEqual(broken.parameters, [{ name: 'word', type: 'string', required: true }, { name: 'n', type: 'integer', required: false }]);
  assert.deepEqual(broken.expect, { exit: 3, output: 'boom' });
  assert.equal(checkContract(hello).problem, null);
  assert.deepEqual([checkContract(piped).problem, checkContract(piped).detail], ['shell', '|']);
  assert.equal(retired.status, 'superseded');
  const bad = parseChecks(check('odd', 'node -v', 'expect: { exit: 999 }', 'parameters: [{ name: "a b", type: string }, { type: string }]'))[0];
  assert.deepEqual(bad.bad, ['parameters[0]', 'parameters[1]', 'expect.exit']);
  assert.equal(checkContract(bad).problem, 'parameters');
  assert.equal(checkContract(parseChecks(check('py', 'python x.py').replace('runtime: argv', 'runtime: python'))[0]).problem, 'runtime');
  assert.equal(checkContract(parseChecks('---\nname: none\nruntime: argv\n---\nno section\n')[0]).problem, 'no-computation');
  assert.equal(checkContract(parseChecks(check('ph', 'node ${x}'))[0]).problem, 'placeholder');
});

test('a concept round-trips: what checkConcept writes, readContract reads (and only that)', () => {
  const [, broken] = parseChecks(CHECKS);
  const text = checkConcept(broken);
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(text)[1];
  assert.equal(parseFlatYaml(fm).type, 'Attested Computation');
  assert.equal(parseFlatYaml(fm).runtime, 'argv');
  assert.deepEqual(readField(fm, 'executor'), { resource: '/references/flightwake/run-argv.mjs', receipt: ['executed_argv', 'parameters', 'exit_code', 'output', 'output_sha256', 'started_at', 'duration_ms', 'repo_head', 'repo_dirty'] });
  assert.deepEqual(readField(fm, 'attester'), { resource: '/references/flightwake/attest-argv.mjs' });
  assert.ok(text.includes(`${OKF_MARK} ".flightwake/CHECKS.md#still-broken"`));
  const c = readContract(text);
  assert.equal(c.problem, null);
  assert.deepEqual(c.parameters, broken.parameters);
  assert.deepEqual(c.expect, { exit: 3, output: 'boom' });
  assert.equal(readContract('no frontmatter').problem, 'no-frontmatter');
  assert.equal(readContract(text.replace('type: Attested Computation', 'type: Trap')).problem, 'not-computation');
  assert.equal(readContract(text.replace('runtime: argv', 'runtime: bigquery')).problem, 'runtime');
  assert.equal(readContract(text.replace('runtime: argv', 'runtime: argv\ncomputation: /x.sh')).problem, 'computation-file');
  assert.equal(readContract(text.replace(/^parameters: .*$/m, 'parameters: [{ name: word, type: string }]')).problem, 'parameters'); // not the JSON form the exporter writes
  assert.equal(readContract(text.replace(/^x-flightwake-expect: .*$/m, 'x-flightwake-expect: { "exit": "3" }')).problem, 'expect');
});

test('run and attest: the receipt holds what ran; the attester recomputes it from the concept', async () => {
  const [hello, broken] = parseChecks(CHECKS);
  const dir = mkdtempSync(join(tmpdir(), 'fw-check-'));
  try {
    const ch = checkContract(hello);
    const { receipt } = await runArgv(ch, {}, { cwd: dir });
    assert.deepEqual(receipt.executed_argv, ['node', '-e', "console.log('hello')"]);
    assert.equal(receipt.exit_code, 0);
    assert.equal(receipt.output.trim(), 'hello');
    assert.equal(receipt.output_sha256, sha256(receipt.output));
    assert.equal(receipt.repo_head, null); // a temp folder: not a git repository
    assert.match(receipt.started_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    assert.equal(judge(ch.expect, receipt), 'pass');
    assert.deepEqual(attest(ch, receipt, { claimed: 'pass' }).ok, true);
    // fidelity: a claim the receipt does not give
    assert.equal(attest(ch, receipt, { claimed: 'fail' }).code, 'value');
    // provenance: one more word, another command, or a receipt from a different check
    assert.equal(attest(ch, { ...receipt, executed_argv: [...receipt.executed_argv, '--inspect'] }).code, 'command');
    assert.equal(attest(checkContract(broken), receipt).code, 'parameters');
    assert.equal(attest(ch, { ...receipt, output: 'hello and more\n' }).code, 'output');
    assert.equal(attest(ch, { ...receipt, executed_argv: 'node' }).code, 'receipt');
    assert.equal(attest(readContract('x'), receipt).code, 'not-attestable');
    // head: asked for, the run must be at that commit with nothing uncommitted
    assert.equal(attest(ch, receipt, { head: 'abc' }).code, 'head');
    assert.equal(attest(ch, { ...receipt, repo_head: 'abc', repo_dirty: true }, { head: 'abc' }).code, 'dirty');
    assert.equal(attest(ch, { ...receipt, repo_head: 'abc', repo_dirty: false }, { head: 'abc' }).ok, true);

    // a pass can be a non-zero exit: expect says what the run should look like; the value is ONE argument, no shell
    const cb = checkContract(broken);
    const b = (await runArgv(cb, { word: 'a b; echo pwned' }, { cwd: dir })).receipt;
    assert.equal(b.exit_code, 3);
    assert.match(b.output, /^boom a b; echo pwned\r?\n$/);
    assert.equal(judge(cb.expect, b), 'pass');
    assert.equal(attest(cb, b, { claimed: 'pass' }).ok, true);
    assert.equal(judge({ exit: 3, output: 'something else' }, b), 'fail');
    assert.deepEqual(await runArgv(cb, {}, { cwd: dir }), { refused: 'missing', detail: 'word' });
    assert.equal((await runArgv(checkContract(parseChecks(CHECKS)[2]), {}, { cwd: dir })).refused, 'shell');

    // a program that is not there: the run is a fail with the reason, not a crash
    const gone = (await runArgv(readContract(checkConcept(parseChecks(check('gone', 'no-such-program-fw --x'))[0])), {}, { cwd: dir })).receipt;
    assert.equal(gone.exit_code, null);
    assert.equal(gone.error, 'ENOENT');
    assert.equal(judge({ exit: 0, output: null }, gone), 'fail');
    // a run that outlives its timeout is stopped
    const slow = (await runArgv(readContract(checkConcept(parseChecks(check('slow', `node -e "setTimeout(() => {}, 60000)"`))[0])), {}, { cwd: dir, timeoutMs: 300 })).receipt;
    assert.equal(slow.error, 'timeout');
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test('flightwake check: list, run, attest; exit codes; nothing written unless --receipt', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fw-check-'));
  try {
    const run = async (...args) => { const out = []; const code = await runCheck({ args: ['check', ...args], cwd: dir, env: process.env, log: (l) => out.push(l) }); return { code, out: out.join('\n') }; };
    const none = await run('list');
    assert.equal(none.code, 0);
    assert.match(none.out, /No \.flightwake\/CHECKS\.md here/);
    assert.equal((await run('run', 'says-hello')).code, 1);
    mkdirSync(join(dir, '.flightwake'));
    writeFileSync(join(dir, ...CHECKS_REL.split('/')), CHECKS);
    const list = JSON.parse((await run('list', '--json')).out);
    assert.deepEqual(list.entries.map((e) => [e.name, e.runnable, e.problem, e.trust]), [['says-hello', true, null, 'human-reviewed'], ['still-broken', true, null, 'unverified'], ['piped', false, 'shell', 'unverified'], ['retired', true, null, 'unverified']]);
    assert.match((await run('list')).out, /piped .*\n +⚠️ +cannot be run — `\|` is shell syntax/);

    const ok = await run('run', 'says-hello');
    assert.equal(ok.code, 0);
    assert.match(ok.out, /says-hello: PASS \(exit 0, /);
    assert.match(ok.out, /definition: human-reviewed \(written by human:ada\)/);
    assert.match(ok.out, /attested: +yes/);
    assert.match(ok.out, /for a record: check says-hello: pass \(exit 0\) · \d{4}-\d{2}-\d{2}T[\d:]+Z · no git · attested/);
    assert.deepEqual(readdirSync(dir).sort(), ['.flightwake']); // a run writes nothing

    const zh = await run('run', 'says-hello', '--lang=zh-TW');
    assert.ok(zh.out.includes('says-hello:通過(退出碼 0,'), zh.out);
    assert.match(zh.out, /定義:人查過/);

    assert.equal((await run('run', 'piped')).code, 1);
    assert.match((await run('run', 'piped')).out, /cannot be run — .*Nothing was run/);
    assert.match((await run('run', 'retired')).out, /retired is superseded — not a current entry/);
    assert.match((await run('run', 'nope')).out, /no entry named nope .*\(there: says-hello, still-broken, piped, retired\)/);
    assert.match((await run('run', 'still-broken')).out, /parameter word is required/);
    assert.equal((await run('run', 'still-broken', 'word=x', 'other=1')).code, 1);
    assert.equal((await run('run', 'says-hello', '--shell')).code, 1); // an unknown flag is an error, not ignored
    assert.equal((await run('run')).code, 1);
    assert.equal((await run()).code, 1);

    // a failing run: exit 1, the output's tail is shown
    writeFileSync(join(dir, ...CHECKS_REL.split('/')), CHECKS.replace(`console.log('hello')`, `console.log('line one'); process.exit(2)`));
    const bad = await run('run', 'says-hello');
    assert.equal(bad.code, 1);
    assert.match(bad.out, /says-hello: FAIL \(exit 2, /);
    assert.match(bad.out, /last 1 line of output:\n +line one/);
    assert.match(bad.out, /check says-hello: fail \(exit 2\)/);
    writeFileSync(join(dir, ...CHECKS_REL.split('/')), CHECKS);

    // --receipt saves what ran; attest reads it back against CHECKS.md as it is now
    const saved = await run('run', 'still-broken', 'word=w', '--receipt=r.json', '--json');
    assert.equal(saved.code, 0);
    const j = JSON.parse(saved.out);
    assert.deepEqual([j.result, j.verdict.ok, j.definition.trust, j.receipt.check], ['pass', true, 'unverified', 'still-broken']);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'r.json'), 'utf8')).executed_argv, j.receipt.executed_argv);
    assert.equal((await run('attest', 'still-broken', '--receipt=r.json', '--value=pass')).code, 0);
    assert.equal((await run('attest', 'still-broken', '--receipt=r.json', '--value=fail')).code, 1);
    assert.equal((await run('attest', 'still-broken', '--receipt=r.json', '--at-head')).code, 1); // no commit to be at
    assert.equal((await run('attest', 'says-hello', '--receipt=r.json')).code, 1); // a receipt of another check
    assert.equal((await run('attest', 'still-broken')).code, 1);
    assert.equal((await run('attest', 'still-broken', '--receipt=missing.json')).code, 1);
    // the sanctioned command is edited afterwards: the old receipt no longer attests
    writeFileSync(join(dir, ...CHECKS_REL.split('/')), CHECKS.replace(`process.exit(3)" \${word}`, `process.exit(3)" \${word} --quiet`));
    const stale = await run('attest', 'still-broken', '--receipt=r.json', '--json');
    assert.equal(stale.code, 1);
    assert.equal(JSON.parse(stale.out).verdict.code, 'command');
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test('flightwake check run: in a git repo the receipt names the commit, uncommitted changes and whether CHECKS.md is committed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fw-check-'));
  try {
    const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'ignore' });
    git('init', '-q');
    mkdirSync(join(dir, '.flightwake'));
    writeFileSync(join(dir, ...CHECKS_REL.split('/')), CHECKS);
    const run = async (...args) => { const out = []; const code = await runCheck({ args: ['check', ...args], cwd: dir, env: process.env, log: (l) => out.push(l) }); return { code, out: out.join('\n') }; };
    const before = JSON.parse((await run('run', 'says-hello', '--json')).out);
    assert.deepEqual([before.receipt.repo_head, before.receipt.repo_dirty, before.definition.state], [null, true, 'uncommitted']);
    git('add', '-A');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'checks');
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    const after = await run('run', 'says-hello', '--receipt=r.json', '--json');
    const a = JSON.parse(after.out);
    assert.deepEqual([a.receipt.repo_head, a.receipt.repo_dirty, a.definition.state], [head, false, 'committed']);
    assert.match(a.evidence, new RegExp(`· ${head.slice(0, 7)} · attested$`));
    rmSync(join(dir, 'r.json'));
    writeFileSync(join(dir, 'r.json'), `${JSON.stringify(a.receipt)}\n`);
    assert.equal((await run('attest', 'says-hello', '--receipt=r.json', '--at-head')).code, 0); // made at HEAD, nothing uncommitted then
    git('-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'next');
    assert.equal((await run('attest', 'says-hello', '--receipt=r.json', '--at-head')).code, 1); // HEAD moved on: the receipt is for the commit before
    assert.equal((await run('attest', 'says-hello', '--receipt=r.json')).code, 0); // without --at-head the commit is reported, not required
    writeFileSync(join(dir, ...CHECKS_REL.split('/')), `${CHECKS}\n`);
    assert.match((await run('run', 'says-hello')).out, /CHECKS\.md has uncommitted changes — the command may have been edited in this session/);
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

const TRAPS = [
  '# Trap Registry', '',
  '---', 'name: flaky-hello', 'status: active', 'confidence: confirmed', 'discovered: 2026-12-01', 'resource: https://example.test/tool', 'check: says-hello',
  'generated: { by: "claude-code/opus-5.5", at: "2026-12-05T10:00:00Z" }', 'verified: [{ by: "human:ada", at: "2026-12-06T09:00:00+08:00" }]', '---', '',
  '**Symptom**: hello sometimes says nothing', '**Root cause**: see [[still-broken]]', '',
  '---', 'name: linked-trap', 'status: active', 'discovered: 2026-12-05', 'resource: docs/tool.md', 'check: no-such-check', '---', '', '**Symptom**: x; re-check with [[says-hello]]', '',
  '---', 'name: undated', 'status: superseded', 'superseded_by: flaky-hello', '---', '', 'old', '',
].join('\n');

test('OKF export: resource, log.md, computations with their executor and attester, and the trap → check link', () => {
  const refs = okfReferenceFiles();
  assert.deepEqual([...refs.keys()], OKF_REF_FILES);
  const opts = { repo: 'shop-api', M: en, checks: parseChecks(CHECKS), refs };
  const files = planOkfExport(parseTraps(TRAPS), opts);
  assert.deepEqual([...files.keys()].sort(), [
    'computations/piped.md', 'computations/retired.md', 'computations/says-hello.md', 'computations/still-broken.md', 'index.md', 'log.md',
    'references/flightwake/argv-core.mjs', 'references/flightwake/attest-argv.mjs', 'references/flightwake/run-argv.mjs',
    'traps/flaky-hello.md', 'traps/linked-trap.md', 'traps/undated.md',
  ]);
  for (const [rel, text] of files) assert.ok(text.includes(OKF_MARK), rel); // every file can be recognized as ours later
  for (const n of OKF_REF_FILES) assert.equal(files.get(`references/flightwake/${n}`), readFileSync(join(ROOT, 'bin', 'okf', n), 'utf8')); // copied as shipped
  const fm = (rel) => parseFlatYaml(/^---\n([\s\S]*?)\n---\n/.exec(files.get(rel))[1]);
  // resource: a URI goes out; a repo path is not one and stays behind (traps stats says so)
  assert.equal(fm('traps/flaky-hello.md').resource, 'https://example.test/tool');
  assert.equal(fm('traps/linked-trap.md').resource, undefined);
  // check: the name travels under x-flightwake-check, and the body ends with a link unless it already links there
  assert.equal(fm('traps/flaky-hello.md')['x-flightwake-check'], 'says-hello');
  assert.match(files.get('traps/flaky-hello.md'), /see \[still-broken\]\(\.\.\/computations\/still-broken\.md\)\n\nRe-check: \[says-hello\]\(\.\.\/computations\/says-hello\.md\)\n$/);
  assert.equal(fm('traps/linked-trap.md')['x-flightwake-check'], undefined); // names no entry: not exported
  assert.match(files.get('traps/linked-trap.md'), /re-check with \[says-hello\]\(\.\.\/computations\/says-hello\.md\)\n$/);
  // computations
  const c = fm('computations/says-hello.md');
  assert.deepEqual([c.type, c.status, c.runtime], ['Attested Computation', 'stable', 'argv']);
  assert.equal(fm('computations/retired.md').status, 'deprecated');
  assert.equal(readContract(files.get('computations/still-broken.md')).problem, null);
  assert.match(files.get('index.md'), /# Checks \(attested computations\)\n\n\* \[says-hello\]\(computations\/says-hello\.md\) - What says-hello checks\./);
  assert.match(files.get('index.md'), /node references\/flightwake\/run-argv\.mjs/);
  // log.md: no frontmatter, ISO date headings newest first, only dates the entries carry (a verification at 09:00+08:00 is 01:00 UTC that day)
  const log = files.get('log.md');
  assert.doesNotMatch(log, /^---/);
  assert.deepEqual(log.match(/^## .*$/gm), ['## 2026-12-21', '## 2026-12-20', '## 2026-12-06', '## 2026-12-05', '## 2026-12-01']);
  assert.match(log, /## 2026-12-06\n\n\* \*\*Verification\*\*: \[flaky-hello\]\(traps\/flaky-hello\.md\) re-checked by `human:ada`\.\n/);
  assert.match(log, /## 2026-12-05\n\n\* \*\*Update\*\*: the text of \[flaky-hello\]\(traps\/flaky-hello\.md\) last changed \(by `claude-code\/opus-5\.5`\)\.\n\* \*\*Creation\*\*: \[linked-trap\]\(traps\/linked-trap\.md\) recorded\.\n/);
  assert.match(log, /## 2026-12-20\n\n\* \*\*Creation\*\*: \[says-hello\]\(computations\/says-hello\.md\) recorded\.\n\n/); // created and written the same day: one line
  assert.doesNotMatch(log, /undated|still-broken/); // no date in the entry, no line
  assert.deepEqual([...planOkfExport(parseTraps(TRAPS), opts)], [...files]); // same input, same bytes
  // without the reference files, a computation names no executor or attester rather than a path that leads nowhere
  const bare = planOkfExport(parseTraps(TRAPS), { repo: 'shop-api', M: en, checks: parseChecks(CHECKS) });
  assert.doesNotMatch(bare.get('computations/says-hello.md'), /^(executor|attester):/m);
  assert.equal([...bare.keys()].some((k) => k.startsWith('references/')), false);
  // no dated entry at all: no log.md
  assert.equal(planOkfExport(parseTraps('---\nname: a\n---\n\nx\n'), { repo: 'r', M: en }).has('log.md'), false);
});

test('traps stats: a resource that is not a URI and a check that names no entry are flagged', () => {
  const notes = fieldNotes(parseTraps(TRAPS), new Set(parseChecks(CHECKS).map((c) => c.name)));
  assert.deepEqual(notes.map((n) => [n.name, n.field, n.problem, n.value]), [['linked-trap', 'resource', 'uri', 'docs/tool.md'], ['linked-trap', 'check', 'no-check', 'no-such-check']]);
  assert.deepEqual(fieldNotes(parseTraps(TRAPS)).map((n) => n.problem), ['uri']); // without CHECKS names, `check` is not judged
});

test('traps export with CHECKS.md: the bundle runs on its own — its executor and attester are lone files', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fw-check-'));
  try {
    mkdirSync(join(dir, '.flightwake'));
    writeFileSync(join(dir, '.flightwake', 'TRAPS.md'), TRAPS);
    writeFileSync(join(dir, ...CHECKS_REL.split('/')), CHECKS);
    const run = async (...args) => { const out = []; const code = await runTraps({ args: ['traps', ...args], cwd: dir, env: { HOME: dir }, log: (l) => out.push(l) }); return { code, out: out.join('\n') }; };
    const first = await run('export', '--okf=okf');
    assert.equal(first.code, 0);
    assert.match(first.out, /3 entries and 4 checks → okf .*wrote 12, removed 0, 0 already up to date/);
    assert.match((await run('export', '--okf=okf')).out, /wrote 0, removed 0, 12 already up to date/);
    assert.match((await run('stats')).out, /linked-trap: check: no-such-check — no entry of that name/);
    const okf = join(dir, 'okf');
    const node = (...a) => spawnSync(process.execPath, a, { cwd: okf, encoding: 'utf8' });
    const ran = node('references/flightwake/run-argv.mjs', 'computations/still-broken.md', `--cwd=${dir}`, 'word=from the bundle');
    assert.equal(ran.status, 0, ran.stderr);
    const receipt = JSON.parse(ran.stdout);
    assert.deepEqual(receipt.executed_argv.slice(-1), ['from the bundle']);
    writeFileSync(join(dir, 'receipt.json'), ran.stdout);
    const verdict = node('references/flightwake/attest-argv.mjs', 'computations/still-broken.md', join(dir, 'receipt.json'), '--value=pass');
    assert.equal(verdict.status, 0, verdict.stdout);
    assert.equal(JSON.parse(verdict.stdout).details.result, 'pass');
    writeFileSync(join(dir, 'forged.json'), JSON.stringify({ ...receipt, executed_argv: ['node', '-e', 'process.exit(3)'] }));
    const forged = node('references/flightwake/attest-argv.mjs', 'computations/still-broken.md', join(dir, 'forged.json'));
    assert.equal(forged.status, 1);
    assert.equal(JSON.parse(forged.stdout).code, 'command');
    assert.equal(node('references/flightwake/run-argv.mjs', 'computations/piped.md').status, 2); // not runnable: nothing runs
    assert.equal(node('references/flightwake/attest-argv.mjs', 'computations/still-broken.md').status, 2);
    // CHECKS.md goes away: its concepts and the reference files are removed, the traps stay
    rmSync(join(dir, ...CHECKS_REL.split('/')));
    const later = await run('export', '--okf=okf');
    assert.match(later.out, /3 entries → okf .*removed 7,/);
    assert.deepEqual(readdirSync(okf).sort(), ['index.md', 'log.md', 'traps']);
    // someone else's file in computations/: refused, nothing touched
    mkdirSync(join(okf, 'computations'));
    writeFileSync(join(okf, 'computations', 'mine.md'), '---\ntype: Attested Computation\n---\n');
    assert.equal((await run('export', '--okf=okf')).code, 1);
    assert.equal(existsSync(join(okf, 'computations', 'mine.md')), true);
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
