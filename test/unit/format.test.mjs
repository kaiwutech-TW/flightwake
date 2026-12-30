// Unit tests for the formats docs/spec.md promises to keep stable. `node --test "test/unit/*.test.mjs"` — built-in runner, no
// dependencies, and the part of the test suite that runs on Windows too (smoke.sh is bash).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync, readdirSync, existsSync, symlinkSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { parseTraps, parseFlatYaml, parseInlineList, isActive, hasMatchers, globRegExp, parseFlow, readField, parseOkfTime, currentVerified, trustTier, isStale } from '../../mods/flightwake/hooks/lib/traps-core.mjs';
import { parseMarker } from '../../bin/install.mjs';
import { deadAnchors, hintFilesFor, tripFilesFor, brokenSupersededBy, fieldNotes, runTraps, planOkfExport, OKF_MARK } from '../../bin/traps.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('TRAPS entry: every stable field is read', () => {
  const [e] = parseTraps([
    '# Trap Registry', '',
    '---',
    'name: some-trap',
    'type: gotcha',
    'status: active',
    'confidence: confirmed   # a comment',
    'tags: [a, "b c"]',
    'discovered: 2026-12-03',
    'paths: ["src/**", "*.sql"]',
    'commands: ["npm run migrate"]',
    'retire_when: "a test enforces it"',
    '---', '',
    '**Symptom**: x',
    '**Root cause**: y',
  ].join('\n'));
  assert.equal(e.name, 'some-trap');
  assert.equal(e.type, 'gotcha');
  assert.equal(e.status, 'active');
  assert.equal(e.confidence, 'confirmed');
  assert.deepEqual(e.tags, ['a', 'b c']);
  assert.equal(e.discovered, '2026-12-03');
  assert.deepEqual(e.paths, ['src/**', '*.sql']);
  assert.deepEqual(e.commands, ['npm run migrate']);
  assert.ok(isActive(e) && hasMatchers(e));
  assert.deepEqual(e.labelled, ['**Symptom**: x', '**Root cause**: y']);
});

test('TRAPS: absent confidence is unknown, superseded is not active, template placeholders are skipped', () => {
  const es = parseTraps([
    '---', 'name: old', 'status: superseded', '---', 'body',
    '---', 'name: legacy', '---', 'body',
    '---', 'name: {{kebab-case-slug}}', '---', 'body',
  ].join('\n'));
  assert.deepEqual(es.map((e) => e.name), ['old', 'legacy']);
  assert.equal(isActive(es[0]), false);
  assert.equal(es[1].confidence, 'unknown');
  assert.equal(hasMatchers(es[1]), false);
});

test('TRAPS superseded_by: read as an entry name; stats flags pointers that lead nowhere', () => {
  const entry = (name, ...fm) => ['---', `name: ${name}`, ...fm, '---', 'body'];
  const es = parseTraps([
    ...entry('new', 'status: active'),
    ...entry('merged', 'status: superseded', 'superseded_by: new'),
    ...entry('chained', 'status: superseded', 'superseded_by: "[[merged]]"   # wiki form and quotes are read as the name'),
    ...entry('retired', 'status: superseded'),
    ...entry('typo', 'status: superseded', 'superseded_by: nwe'),
    ...entry('loop-a', 'status: superseded', 'superseded_by: loop-b'),
    ...entry('loop-b', 'status: superseded', 'superseded_by: loop-a'),
    ...entry('still-active', 'status: active', 'superseded_by: new'),
  ].join('\n'));
  const by = Object.fromEntries(es.map((e) => [e.name, e.supersededBy]));
  assert.equal(by.merged, 'new');
  assert.equal(by.chained, 'merged');
  assert.equal(by.retired, '');
  assert.equal(by.new, '');
  assert.deepEqual(brokenSupersededBy(es), [
    { name: 'typo', supersededBy: 'nwe', reason: 'missing' },
    { name: 'loop-a', supersededBy: 'loop-b', reason: 'loop' },
    { name: 'loop-b', supersededBy: 'loop-a', reason: 'loop' },
    { name: 'still-active', supersededBy: 'new', reason: 'active' },
  ]);
});

test('TRAPS: the shipped templates parse to no entries (their example lives in comments / placeholders)', () => {
  for (const lang of ['en', 'zh-TW', 'zh-CN', 'ja']) {
    assert.deepEqual(parseTraps(readFileSync(join(ROOT, 'templates', lang, 'TRAPS.md'), 'utf8')), [], lang);
  }
});

test('TRAPS: CRLF files read the same', () => {
  const text = ['---', 'name: crlf', 'paths: ["a/*.js"]', '---', 'b'].join('\r\n');
  assert.deepEqual(parseTraps(text)[0].paths, ['a/*.js']);
});

test('flat YAML and inline lists', () => {
  assert.deepEqual(parseFlatYaml('a: 1\nb: "two"  # c\nnot a field\n'), { a: '1', b: 'two' });
  assert.deepEqual(parseInlineList('[x, "y, z", \'w\']'), ['x', 'y, z', 'w']);
  assert.deepEqual(parseInlineList(''), []);
});

test('path globs', () => {
  assert.ok(globRegExp('src/**').test('src/a/b.js'));
  assert.ok(globRegExp('**/*.sql').test('db/m/1.sql'));
  assert.ok(globRegExp('*.sql').test('x.sql'));
  assert.ok(!globRegExp('src/*.js').test('src/a/b.js'));
});

test('marker block begin line: version, lang, profile, global attributes', () => {
  assert.deepEqual(parseMarker('x\n<!-- flightwake:begin v1.0.0 lang=en -->\nbody\n<!-- flightwake:end -->\n'),
    { version: '1.0.0', lang: 'en', profile: 'code', attrs: { lang: 'en' } });
  const g = parseMarker('<!-- flightwake:begin v0.20.0 lang=zh-TW profile=notes global=1 agents=claude,codex,agy -->\n<!-- flightwake:end -->');
  assert.equal(g.profile, 'notes');
  assert.equal(g.attrs.global, '1');
  assert.equal(g.attrs.agents, 'claude,codex,agy');
  assert.equal(parseMarker('no block here'), null);
});

test('deadAnchors: only repo paths that match no tracked file; absolute and ~ paths are not judged', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fw-unit-'));
  try {
    const git = (...a) => execFileSync('git', ['-C', dir, ...a], { stdio: 'ignore' });
    git('init', '-q');
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src', 'a.js'), 'x');
    git('add', '-A');
    const entries = parseTraps(['---', 'name: t', 'paths: ["src/*.js", "src/gone.js", "~/.x", "/etc/hosts"]', '---', 'b'].join('\n'));
    assert.deepEqual([...deadAnchors(entries, dir)], [['t', ['src/gone.js']]]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('hint records count as trips: name@version → name, only this repo, earliest time, foreign files skipped', () => {
  const base = mkdtempSync(join(tmpdir(), 'fw-hints-'));
  try {
    const repo = join(base, 'repo');
    mkdirSync(repo);
    const hints = join(base, 'hints');
    mkdirSync(hints);
    const rec = (host, id, repos) => writeFileSync(join(hints, `${host}-${id}.json`), JSON.stringify({ v: 1, host, sessionId: id, updated: '2026-12-03T00:00:00Z', repos }));
    rec('claude', 's1', { [repo]: { 'a@111': { at: '2026-12-02T00:00:00Z' }, 'b@222': { at: '2026-12-03T00:00:00Z' } }, [join(base, 'other')]: { 'c@3': { at: '2026-12-01T00:00:00Z' } } });
    rec('codex', 's2', { [repo]: { 'a@999': { at: '2026-12-01T00:00:00Z' } } });
    writeFileSync(join(hints, 'claude-s3.json'), JSON.stringify({ v: 1, host: 'codex', sessionId: 's3', repos: { [repo]: { 'x@1': { at: '2026-12-01T00:00:00Z' } } } })); // host ≠ file name
    const got = hintFilesFor(hints, repo).map((f) => [f.key, Object.fromEntries(f.trips)]);
    assert.deepEqual(got, [
      ['claude:s1', { a: '2026-12-02T00:00:00Z', b: '2026-12-03T00:00:00Z' }],
      ['codex:s2', { a: '2026-12-01T00:00:00Z' }],
    ]);
    assert.deepEqual(tripFilesFor(join(base, 'trips'), repo), []); // no trip folder → no trips, no throw
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test('traps stats / similar: a broken superseded_by is reported in text and --json; a good one is shown by similar', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fw-unit-'));
  try {
    mkdirSync(join(dir, '.flightwake'));
    writeFileSync(join(dir, '.flightwake', 'TRAPS.md'), [
      '# Trap Registry', '',
      '---', 'name: new-trap', 'status: active', 'tags: [db]', '---', '', '**Symptom**: migration fails on jsonb', '',
      '---', 'name: old-trap', 'status: superseded', 'superseded_by: new-trap', 'tags: [db]', '---', '', '**Symptom**: migration fails on jsonb', '',
      '---', 'name: lost-trap', 'status: superseded', 'superseded_by: no-such-entry', '---', '', '**Symptom**: something else', '',
    ].join('\n'));
    const run = async (...args) => { const out = []; const code = await runTraps({ args, cwd: dir, env: { HOME: dir }, log: (l) => out.push(l) }); return { code, out: out.join('\n') }; };
    const json = await run('stats', '--json');
    assert.equal(json.code, 0);
    const j = JSON.parse(json.out);
    assert.equal(j.version, 1);
    assert.equal(j.counts.brokenSupersededBy, 1);
    assert.deepEqual(j.brokenSupersededBy, [{ name: 'lost-trap', supersededBy: 'no-such-entry', reason: 'missing' }]);
    const text = await run('stats');
    assert.match(text.out, /lost-trap: superseded_by: no-such-entry — no entry in this file has that name/);
    assert.doesNotMatch(text.out, /old-trap: superseded_by/);
    const sim = await run('similar', '--name=old-trap', '--text=migration fails on jsonb');
    assert.match(sim.out, /old-trap +\[superseded — history only → new-trap\]/);
    const simJson = JSON.parse((await run('similar', '--name=old-trap', '--text=migration fails on jsonb', '--json')).out);
    assert.equal(simJson.candidates.find((c) => c.name === 'old-trap').supersededBy, 'new-trap');
    assert.equal(simJson.candidates.find((c) => c.name === 'new-trap').supersededBy, null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

const OKF_TRAPS = [
  '# Trap Registry', '',
  '---', 'name: new-trap', 'type: gotcha', 'status: active', 'confidence: confirmed', 'tags: [db, "two words"]', 'discovered: 2026-12-01',
  'paths: ["src/db/**"]', 'commands: ["npm run migrate"]', 'retire_when: "a test enforces it"', '---', '',
  '**Symptom**: migration fails: "jsonb" stored as a string', '**Root cause**: the driver encodes string parameters; see [[old-trap]] and [[261201-some-record]]', '',
  '---', 'name: old-trap', 'status: superseded', 'superseded_by: new-trap', '---', '', '**Merged into** [[new-trap]]', '',
  '---', 'name: retired-trap', 'status: superseded', 'superseded_by: no-such-entry', '---', '', 'no longer true', '',
].join('\n');

test('OKF export: one concept per entry, OKF 0.3 fields, flightwake fields under x-flightwake-*, nothing invented', () => {
  const files = planOkfExport(parseTraps(OKF_TRAPS), { repo: 'shop-api', M: (m) => m.en });
  assert.deepEqual([...files.keys()].sort(), ['index.md', 'log.md', 'traps/new-trap.md', 'traps/old-trap.md', 'traps/retired-trap.md']);
  const fm = (rel) => parseFlatYaml(/^---\n([\s\S]*?)\n---\n/.exec(files.get(rel))[1]);
  const idx = fm('index.md');
  assert.equal(idx.okf_version, '0.3');
  assert.match(idx.title, /shop-api/);
  assert.match(idx.description, /shop-api/);
  assert.match(files.get('index.md'), /^\* \[new-trap\]\(traps\/new-trap\.md\) - the driver encodes/m);
  const n = fm('traps/new-trap.md');
  assert.equal(n.type, 'Trap');
  assert.equal(n.title, 'new-trap');
  assert.equal(n.status, 'stable');
  assert.equal(n.superseded_by, undefined);
  assert.deepEqual(parseInlineList(n.tags), ['db', 'two words']);
  assert.equal(n['x-flightwake-confidence'], 'confirmed');
  assert.equal(n['x-flightwake-type'], 'gotcha');
  assert.equal(n['x-flightwake-discovered'], '2026-12-01');
  assert.deepEqual(parseInlineList(n['x-flightwake-paths']), ['src/db/**']);
  assert.deepEqual(parseInlineList(n['x-flightwake-commands']), ['npm run migrate']);
  assert.equal(n['x-flightwake-retire-when'], 'a test enforces it');
  // [[entry]] becomes a Markdown link (OKF 0.3 does not count wikilinks); a [[record]] that is not an entry stays as written
  assert.match(files.get('traps/new-trap.md'), /see \[old-trap\]\(old-trap\.md\) and \[\[261201-some-record\]\]/);
  const o = fm('traps/old-trap.md');
  assert.equal(o.status, 'deprecated');
  assert.equal(o.superseded_by, '/traps/new-trap.md');
  assert.equal(o['x-flightwake-confidence'], 'unknown');
  assert.equal(fm('traps/retired-trap.md').superseded_by, undefined); // a pointer that leads nowhere is not exported
  for (const [rel, text] of files) {
    assert.ok(text.includes(OKF_MARK), rel);
    assert.doesNotMatch(text, /^(verified|generated|stale_after|sources):/m, rel); // entries that record none get none
  }
  assert.deepEqual([...planOkfExport(parseTraps(OKF_TRAPS), { repo: 'shop-api', M: (m) => m.en })], [...files]); // same input, same bytes
});

test('traps export: writes, is idempotent, removes a stale concept, refuses a folder that is not an export or is a link', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fw-unit-'));
  try {
    mkdirSync(join(dir, '.flightwake'));
    const traps = join(dir, '.flightwake', 'TRAPS.md');
    writeFileSync(traps, OKF_TRAPS);
    const run = async (...args) => { const out = []; const code = await runTraps({ args: ['traps', 'export', ...args], cwd: dir, env: { HOME: dir }, log: (l) => out.push(l) }); return { code, out: out.join('\n') }; };
    assert.equal((await run()).code, 1); // --okf is required
    const dry = await run('--okf=okf', '--dry-run');
    assert.equal(dry.code, 0);
    assert.equal(existsSync(join(dir, 'okf')), false);
    const first = await run('--okf=okf');
    assert.equal(first.code, 0);
    assert.match(first.out, /3 entries → okf .*wrote 5, removed 0, 0 already up to date/);
    assert.deepEqual(readdirSync(join(dir, 'okf', 'traps')).sort(), ['new-trap.md', 'old-trap.md', 'retired-trap.md']);
    writeFileSync(join(dir, 'okf', '.DS_Store'), 'x'); // dot files are not part of a bundle: ignored
    assert.match((await run('--okf=okf')).out, /wrote 0, removed 0, 5 already up to date/);
    writeFileSync(traps, OKF_TRAPS.replace(/---\nname: retired-trap[\s\S]*$/, ''));
    const second = await run('--okf=okf');
    assert.match(second.out, /2 entries → okf .*wrote 1, removed 1, 3 already up to date/);
    assert.equal(existsSync(join(dir, 'okf', 'traps', 'retired-trap.md')), false);
    // a file of someone else's in the folder: nothing is written or removed
    writeFileSync(join(dir, 'okf', 'traps', 'mine.md'), '---\ntype: Note\n---\nmine\n');
    writeFileSync(traps, OKF_TRAPS);
    const refused = await run('--okf=okf');
    assert.equal(refused.code, 1);
    assert.equal(existsSync(join(dir, 'okf', 'traps', 'retired-trap.md')), false);
    mkdirSync(join(dir, 'docs'));
    writeFileSync(join(dir, 'docs', 'readme.md'), 'x');
    assert.equal((await run('--okf=docs')).code, 1);
    assert.deepEqual(readdirSync(join(dir, 'docs')), ['readme.md']);
    if (process.platform !== 'win32') { // creating a link needs extra rights on Windows
      mkdirSync(join(dir, 'real'));
      symlinkSync(join(dir, 'real'), join(dir, 'link'));
      assert.equal((await run('--okf=link')).code, 1);
      assert.deepEqual(readdirSync(join(dir, 'real')), []);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ── OKF 0.2 / 0.3 families in TRAPS.md: generated, verified, stale_after, sources; status words ──

const entryOf = (...fm) => parseTraps(['---', 'name: t', ...fm, '---', '', '**Symptom**: x', ''].join('\n'))[0];

test('structured frontmatter values: flow and block forms, comments, odd input never throws', () => {
  assert.deepEqual(parseFlow('{ by: "human:ada", at: 2026-12-15T09:00:00Z }'), { by: 'human:ada', at: '2026-12-15T09:00:00Z' });
  assert.deepEqual(parseFlow('[a, { b: [1, 2], c: "x}, y" }, \'it\'\'s\']'), ['a', { b: ['1', '2'], c: 'x}, y' }, "it's"]);
  assert.deepEqual(parseFlow('{ __proto__: { x: 1 }, k: v'), { k: 'v' }); // unterminated, and no prototype key
  assert.equal(({}).x, undefined);
  for (const junk of ['{{{{[[[[', ']]]}}}', '{:,:,}', '"open', '']) assert.doesNotThrow(() => parseFlow(junk));
  assert.equal(readField('a: 1\nb: 2', 'c'), undefined);
  assert.equal(readField('verified:\nstatus: active', 'verified'), undefined); // an empty key is an absent key
  assert.deepEqual(readField('generated: { by: a/b }   # who wrote it', 'generated'), { by: 'a/b' });
  assert.deepEqual(readField('generated:\n  by: a/b\n  at: "2026-12-15"\nstatus: active', 'generated'), { by: 'a/b', at: '2026-12-15' });
  const list = [{ by: 'human:ada', at: '2026-12-15' }, { by: 'codex/gpt-5.5', at: '2026-12-16T00:00:00Z' }];
  assert.deepEqual(readField('verified:\n  - { by: "human:ada", at: "2026-12-15" }\n  # a note\n  - by: codex/gpt-5.5\n    at: 2026-12-16T00:00:00Z\nname: x', 'verified'), list);
  assert.deepEqual(readField('verified:\n- by: human:ada\n  at: 2026-12-15\n- { by: codex/gpt-5.5, at: "2026-12-16T00:00:00Z" }', 'verified'), list);
});

test('TRAPS generated / verified / stale_after / sources: read in OKF shape; incomplete items are ignored and named', () => {
  const e = entryOf(
    'generated: { by: "claude-code/opus-5.5", at: "2026-12-10T00:00:00Z" }',
    'verified: [{ by: "human:ada", at: "2026-12-11T00:00:00Z" }, { by: "nobody" }, "loose"]',
    'stale_after: "2027-03-01"',
    'sources: [{ id: docs, resource: "https://example.test/a,b", title: "Hooks, the docs" }, { title: "no resource" }]',
    'usage_window: { from: "2026-06-01", to: "2026-06-30" }',
  );
  assert.deepEqual(e.generated, { by: 'claude-code/opus-5.5', at: '2026-12-10T00:00:00Z' });
  assert.deepEqual(e.verified, [{ by: 'human:ada', at: '2026-12-11T00:00:00Z' }]);
  assert.equal(e.staleAfter, '2027-03-01');
  assert.deepEqual(e.sources, [{ id: 'docs', resource: 'https://example.test/a,b', title: 'Hooks, the docs' }]);
  assert.deepEqual(e.usageWindow, { from: '2026-06-01', to: '2026-06-30' });
  assert.deepEqual(e.ignored, ['verified[1]', 'verified[2]', 'sources[1]']);
  // one event without the list (OKF §5.2), and nothing at all
  assert.deepEqual(entryOf('verified: { by: human:ada, at: 2026-12-11 }').verified, [{ by: 'human:ada', at: '2026-12-11' }]);
  const bare = entryOf('status: active');
  assert.deepEqual([bare.generated, bare.verified, bare.staleAfter, bare.sources, bare.usageWindow, bare.ignored], [null, [], '', [], null, []]);
  assert.deepEqual(entryOf('generated: someone', 'stale_after:', 'verified: []').ignored, ['generated']);
  // these fields never take part in matching, and an entry that carries them is still an entry with the old fields
  const full = entryOf('status: active', 'paths: ["*.sql"]', 'verified:', '  - { by: human:ada, at: 2026-12-11 }', 'confidence: confirmed');
  assert.deepEqual([full.paths, full.confidence, full.verified.length], [['*.sql'], 'confirmed', 1]);
});

test('TRAPS status: OKF words are read; a status nobody defined is not current', () => {
  assert.deepEqual(['active', 'stable', 'Stable', ''].map((v) => entryOf(`status: ${v}`).status), ['active', 'active', 'active', 'active']);
  assert.deepEqual(['superseded', 'deprecated'].map((v) => entryOf(`status: ${v}`).status), ['superseded', 'superseded']);
  assert.equal(isActive(entryOf('status: stable')), true);
  assert.equal(isActive(entryOf('status: deprecated')), false);
  const draft = entryOf('status: draft');
  assert.deepEqual([draft.status, isActive(draft)], ['draft', true]);
  const odd = entryOf('status: resolved');
  assert.deepEqual([odd.status, isActive(odd)], ['resolved', false]);
  assert.deepEqual(fieldNotes([odd]), [{ name: 't', field: 'status', problem: 'unknown-status', value: 'resolved' }]);
});

test('trust tier and staleness follow OKF 0.3: only re-checks after the last change count; a bad stale_after is never fresh', () => {
  assert.equal(parseOkfTime('2026-12-15'), Date.UTC(2026, 11, 15));
  assert.equal(parseOkfTime('2026-12-15T09:00:00+08:00'), Date.UTC(2026, 11, 15, 1));
  assert.equal(parseOkfTime('2026-12-15t09:00:00.5z'), Date.UTC(2026, 11, 15, 9, 0, 0, 500));
  for (const bad of ['2026-12-15T09:00:00', '2026-02-30', '15/12/2026', 'soon', '', undefined]) assert.equal(parseOkfTime(bad), null, String(bad));
  const gen = 'generated: { by: claude-code/opus-5.5, at: "2026-12-10T00:00:00Z" }';
  assert.equal(trustTier(entryOf()), 'unverified');
  assert.equal(trustTier(entryOf('verified: { by: codex/gpt-5.5, at: 2026-12-01 }')), 'machine-confirmed'); // no generated: every event counts
  assert.equal(trustTier(entryOf('verified: { by: "team:platform", at: 2026-12-01 }')), 'machine-confirmed'); // a team is not a person (§7)
  assert.equal(trustTier(entryOf('verified: { by: human:ada, at: 2026-12-01 }')), 'human-reviewed');
  assert.equal(trustTier(entryOf(gen, 'verified: { by: human:ada, at: "2026-12-10T00:00:00Z" }')), 'human-reviewed'); // equal counts
  // the text changed after the person looked: the tier goes down, the event stays as history
  const rewritten = entryOf(gen, 'verified: [{ by: human:ada, at: 2026-12-09 }, { by: codex/gpt-5.5, at: "2026-12-11T00:00:00Z" }]');
  assert.deepEqual([rewritten.verified.length, currentVerified(rewritten).length, trustTier(rewritten)], [2, 1, 'machine-confirmed']);
  const old = entryOf(gen, 'verified: { by: human:ada, at: 2026-12-09 }');
  assert.equal(trustTier(old), 'unverified');
  assert.deepEqual(fieldNotes([old]), [{ name: 't', field: 'verified', problem: 'before-change', value: '2026-12-10T00:00:00Z' }]);
  assert.equal(trustTier(entryOf('verified: { by: human:ada, at: last week }')), 'unverified'); // a time that does not parse never counts
  const now = Date.UTC(2026, 11, 15);
  assert.equal(isStale(entryOf(), now), false);
  assert.equal(isStale(entryOf('stale_after: "2026-12-16"'), now), false);
  assert.equal(isStale(entryOf('stale_after: 2026-12-15'), now), true); // on or after
  assert.equal(isStale(entryOf('stale_after: next spring'), now), true);
  assert.deepEqual(fieldNotes([entryOf('generated: { by: Claude Code (Opus), at: yesterday }', 'verified: { at: 2026-12-01 }', 'stale_after: next spring')]).map((n) => `${n.field}:${n.problem}`),
    ['verified[0]:incomplete', 'generated.by:actor', 'generated.at:time', 'stale_after:time']);
});

const TRUST_TRAPS = [
  '# Trap Registry', '',
  '---', 'name: checked-trap', 'status: active', 'confidence: confirmed', 'paths: ["*.sql"]',
  'generated: { by: "claude-code/opus-5.5", at: "2026-12-10T00:00:00Z" }',
  'verified:', '  - { by: "human:ada", at: "2026-12-11T00:00:00Z" }', '  - { by: "process:nightly", at: "2026-12-12T00:00:00Z" }',
  'stale_after: "2020-01-01"',
  'sources:', '  - { id: docs, resource: "https://example.test/hooks", title: "Hooks, the docs", author: "team:vendor", usage_count: 12 }', '  - { resource: docs/plans/probe.md }',
  'usage_window: { from: "2026-06-01", to: "2026-06-30" }',
  '---', '', '**Symptom**: migration fails', '**Root cause**: the driver encodes strings[^docs]', '',
  '---', 'name: plain-trap', 'status: active', 'confidence: probable', '---', '', '**Symptom**: other', '',
  '---', 'name: draft-trap', 'status: draft', '---', '', '**Symptom**: not sure yet', '',
  '---', 'name: odd-trap', 'status: resolved', 'superseded_by: plain-trap', '---', '', '**Symptom**: gone', '',
].join('\n');

test('traps stats: trust tiers, stale entries and field notes, in text and --json; silent when the fields are not used', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fw-unit-'));
  try {
    mkdirSync(join(dir, '.flightwake'));
    writeFileSync(join(dir, '.flightwake', 'TRAPS.md'), TRUST_TRAPS);
    const run = async (...args) => { const out = []; const code = await runTraps({ args, cwd: dir, env: { HOME: dir }, lang: 'en', log: (l) => out.push(l) }); return { code, out: out.join('\n') }; };
    const j = JSON.parse((await run('stats', '--json')).out);
    assert.equal(j.version, 1);
    assert.deepEqual([j.counts.active, j.counts.humanReviewed, j.counts.machineConfirmed, j.counts.unverified, j.counts.stale, j.counts.fieldNotes], [3, 1, 0, 2, 1, 1]);
    const row = j.entries.find((r) => r.name === 'checked-trap');
    assert.deepEqual([row.trust, row.verified, row.generatedBy, row.staleAfter, row.stale], ['human-reviewed', 2, 'claude-code/opus-5.5', '2020-01-01', true]);
    assert.deepEqual(j.entries.find((r) => r.name === 'plain-trap').trust, 'unverified');
    assert.equal(j.entries.some((r) => r.name === 'odd-trap'), false); // not current
    assert.deepEqual(j.fieldNotes, [{ name: 'odd-trap', field: 'status', problem: 'unknown-status', value: 'resolved' }]);
    const text = (await run('stats', '--lang=en')).out;
    assert.match(text, /1 human-reviewed · 0 machine-confirmed · 2 unverified · 1 stale/);
    assert.match(text, /checked-trap: stale since 2020-01-01/);
    assert.match(text, /odd-trap: status: resolved — not a status this reads/);
    writeFileSync(join(dir, '.flightwake', 'TRAPS.md'), ['---', 'name: plain-trap', 'status: active', '---', '', '**Symptom**: other', ''].join('\n'));
    assert.doesNotMatch((await run('stats', '--lang=en')).out, /unverified|stale/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('OKF export: the 0.2 families go out as written, repo paths become descriptors, statuses map, index frontmatter is kept', () => {
  const entries = parseTraps(TRUST_TRAPS);
  const files = planOkfExport(entries, { repo: 'shop-api', M: (m) => m.en });
  const c = files.get('traps/checked-trap.md');
  const fmText = /^---\n([\s\S]*?)\n---\n/.exec(c)[1];
  assert.deepEqual(readField(fmText, 'generated'), { by: 'claude-code/opus-5.5', at: '2026-12-10T00:00:00Z' });
  assert.deepEqual(readField(fmText, 'verified'), [{ by: 'human:ada', at: '2026-12-11T00:00:00Z' }, { by: 'process:nightly', at: '2026-12-12T00:00:00Z' }]);
  assert.equal(parseFlatYaml(fmText).stale_after, '2020-01-01');
  assert.deepEqual(readField(fmText, 'sources'), [
    { id: 'docs', resource: 'https://example.test/hooks', title: 'Hooks, the docs', author: 'team:vendor', usage_count: '12' },
    { resource: 'shop-api repository: docs/plans/probe.md' },
  ]);
  assert.match(fmText, /usage_count: 12[,} ]/); // a count stays a number
  assert.deepEqual(readField(fmText, 'usage_window'), { from: '2026-06-01', to: '2026-06-30' });
  assert.match(c, /strings\[\^docs\]/); // the footnote keeps pointing at sources[].id
  // an entry that records none of this gets none of it
  assert.doesNotMatch(files.get('traps/plain-trap.md'), /^(verified|generated|stale_after|sources|usage_window):/m);
  const status = (rel) => parseFlatYaml(/^---\n([\s\S]*?)\n---\n/.exec(files.get(rel))[1]);
  assert.equal(status('traps/draft-trap.md').status, 'draft');
  assert.equal(status('traps/odd-trap.md').status, 'resolved'); // as written: an OKF reader counts it as not current
  assert.equal(status('traps/odd-trap.md').superseded_by, undefined); // superseded_by only with deprecated
  const idx = files.get('index.md');
  assert.match(idx, /# Active traps\n\n\* \[checked-trap\][^\n]*\n\* \[plain-trap\][^\n]*\n\* \[draft-trap\]/);
  assert.match(idx, /# Not current \(status not recognized\)\n\n\* \[odd-trap\]/);
  // §8.1: frontmatter someone added to our index.md survives the next export; okf_version follows the exporter
  const kept = planOkfExport(entries, { repo: 'shop-api', M: (m) => m.en, indexFm: 'okf_version: "0.2"\ntitle: "Shop API traps"\nlicense: CC-BY-4.0\nx-acme-owner: "team:platform"\nx-flightwake-source: ".flightwake/TRAPS.md"' }).get('index.md');
  assert.match(kept, /^---\nokf_version: "0\.3"\ntitle: "Shop API traps"\nlicense: CC-BY-4\.0\nx-acme-owner: "team:platform"\nx-flightwake-source: "\.flightwake\/TRAPS\.md"\n---\n/);
  assert.equal(kept.split('\n---\n')[1], idx.split('\n---\n')[1]); // the listing is regenerated either way
});

test('traps export keeps a license added to index.md; the trap check marks a stale entry', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fw-unit-'));
  try {
    mkdirSync(join(dir, '.flightwake', 'hooks'), { recursive: true });
    writeFileSync(join(dir, '.flightwake', 'TRAPS.md'), TRUST_TRAPS);
    writeFileSync(join(dir, '.flightwake', 'STATE.md'), '---\nupdated: 2026-12-15\n---\n');
    const run = async (...args) => { const out = []; const code = await runTraps({ args: ['traps', 'export', ...args], cwd: dir, env: { HOME: dir }, log: (l) => out.push(l) }); return { code, out: out.join('\n') }; };
    assert.equal((await run('--okf=okf')).code, 0);
    const index = join(dir, 'okf', 'index.md');
    writeFileSync(index, readFileSync(index, 'utf8').replace('\n---\n', '\nlicense: CC-BY-4.0\n---\n'));
    const again = await run('--okf=okf');
    assert.match(again.out, /wrote 0, removed 0, 6 already up to date/);
    assert.match(readFileSync(index, 'utf8'), /^license: CC-BY-4\.0$/m);
    // the plain hook, as installed: its core next to it
    copyFileSync(join(ROOT, 'hooks', 'trap-check.mjs'), join(dir, '.flightwake', 'hooks', 'trap-check.mjs'));
    copyFileSync(join(ROOT, 'mods', 'flightwake', 'hooks', 'lib', 'traps-core.mjs'), join(dir, '.flightwake', 'hooks', 'traps-core.mjs'));
    const hint = (file) => execFileSync(process.execPath, [join(dir, '.flightwake', 'hooks', 'trap-check.mjs'), 'claude'], {
      input: JSON.stringify({ session_id: `s-${file}`, cwd: dir, tool_name: 'Write', tool_input: { file_path: join(dir, file) } }),
      env: { ...process.env, HOME: dir, USERPROFILE: dir, FLIGHTWAKE_HOME: join(dir, 'fleet') }, encoding: 'utf8',
    });
    const out = JSON.parse(hint('db.sql')).hookSpecificOutput.additionalContext;
    assert.match(out, /`checked-trap` \[confirmed, stale since 2020-01-01\]/);
    assert.match(out, /stale_after/);
    writeFileSync(join(dir, '.flightwake', 'TRAPS.md'), TRUST_TRAPS.replace('stale_after: "2020-01-01"', 'stale_after: "2999-01-01"'));
    const fresh = JSON.parse(hint('db2.sql')).hookSpecificOutput.additionalContext;
    assert.match(fresh, /`checked-trap` \[confirmed\]/);
    assert.doesNotMatch(fresh, /stale/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
