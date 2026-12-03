// Unit tests for the formats docs/spec.md promises to keep stable. `node --test test/unit` — built-in runner, no
// dependencies, and the part of the test suite that runs on Windows too (smoke.sh is bash).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { parseTraps, parseFlatYaml, parseInlineList, isActive, hasMatchers, globRegExp } from '../../mods/flightwake/hooks/lib/traps-core.mjs';
import { parseMarker } from '../../bin/install.mjs';
import { deadAnchors, hintFilesFor, tripFilesFor } from '../../bin/traps.mjs';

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
