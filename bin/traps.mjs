/**
 * `npx flightwake traps similar|stats|forget` — views of `.flightwake/TRAPS.md` that slow registry bloat, and the
 * clean-up of this repo's trip entries:
 * - similar: before /fw-trap writes an entry, score every existing entry against the new one (deterministic, local, no
 *   embeddings) so the writer picks update-in-place / supersede / record-new on purpose instead of adding a near-copy.
 *   The text comes from --text= or, without it, from stdin (a quoted heredoc: the shell runs nothing in it).
 * - stats: how many sessions tripped each active entry, from `<base>/trips/<sessionId>.json` (written by flightwake-mod's
 *   tripwire; base = fleetBase), so a compaction proposal starts from data. Only Claude Code sessions with the mod record trips.
 * - forget: remove this repo's key from every trip file of ours (`uninstall --purge` runs the same forgetTrips); `fleet
 *   --prune` deletes old trip files through pruneTrips. Both refuse a trip folder inside a repo and never follow links.
 * - rules: Antigravity rule files generated from the anchored entries. export: TRAPS.md as an OKF v0.3 bundle (see the
 *   "OKF export" section below, and docs/okf.md).
 * Zero dependencies: Node built-ins only. similar / stats never write.
 */
import { readdirSync, lstatSync, readFileSync, existsSync, writeFileSync, chmodSync, renameSync, rmSync, rmdirSync, mkdirSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fleetBase, fleetDirInRepo, realish, isAbs, FILE_RE } from './fleet.mjs';
import { parseFlatYaml, parseInlineList, parseTraps, isActive, hasMatchers, normGlob, globRegExp, parseOkfTime, currentVerified, trustTier, isStale } from '../mods/flightwake/hooks/lib/traps-core.mjs';

import { OKF_MARK, OKF_STATUS, OKF_VERSION, isUri, okfClean, okfSlug, provenanceLines, yamlList, yamlStr } from './okf-emit.mjs';
import { CHECKS_REL, OKF_REFS_DIR, OKF_REF_FILES, checkConcept, parseChecks } from './checks.mjs';

export const TRAPS_REL = '.flightwake/TRAPS.md';
const DAY_MS = 86400000;
const LANGS = ['en', 'zh-TW', 'zh-CN', 'ja'];

// ── TRAPS.md parser and globs: the shared TRAPS core (mods/flightwake/hooks/lib/traps-core.mjs), the same file the mod
//    imports and the installer copies next to the plain trap-check hook — one parser, not mirrors (A5).
export { parseFlatYaml, parseInlineList, parseTraps, isActive, hasMatchers, trustTier, isStale };

// ── Glob overlap: two globs overlap when they are identical after normalizing, or one of them matches the other's
//    literal prefix (the text before its first `*` / `?`; a glob without wildcards is its own prefix). An empty literal
//    prefix (`**`, `*.sql`) is never tested, and a catch-all glob (only `*` and `/`: `**`, `*`, `**/*`) overlaps only an
//    identical one, so it does not overlap everything. Deliberately coarse: a hint for a human choice, not a proof.
const globRe = globRegExp;
const literalPrefix = (g) => { const p = normGlob(g); const i = p.search(/[*?]/); return i < 0 ? p : p.slice(0, i); };
const isCatchAll = (p) => /^[*/]+$/.test(p);
export function globsOverlap(a, b) {
  const na = normGlob(a), nb = normGlob(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (isCatchAll(na) || isCatchAll(nb)) return false;
  const pa = literalPrefix(a), pb = literalPrefix(b);
  return (pb !== '' && globRe(a).test(pb)) || (pa !== '' && globRe(b).test(pa));
}
/** Commands overlap when one is a word-by-word prefix of the other (the tripwire's own matching rule). */
const words = (c) => c.trim().split(/\s+/).filter(Boolean);
export function commandsOverlap(a, b) {
  const x = words(a), y = words(b);
  if (!x.length || !y.length) return false;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  return s.every((t, i) => l[i] === t);
}

// ── Text tokens: Latin-script words (lowercased; dotted versions like 3.11 kept whole) and CJK character bigrams.
//    Bold labels (`**症狀**:` / `**Symptom**:`) are dropped before tokenizing; a short stopword list removes glue words.
//    Everything else is weighted by IDF over the registry itself, so words every entry uses (flightwake, claude, mod…)
//    count for little and rare ones (tomllib, wrangler…) for a lot.
const STOP = new Set(`a an and are as at be been but by can could did do does done for from had has have how if in into is
it its just may might more most no not of on once only or our out so such than that the their them then there these
they this those to too up use used uses using via was we were what when where which while who why will with would you
your yet also any all each every same other another one two first after before again still even like via per see e g
i.e eg etc md`.split(/\s+/).filter(Boolean));
const CJK_STOP = new Set(['這個', '一個', '沒有', '不是', '可以', '時候', '就是', '什麼', '還是', '所以', '因為', '如果', '但是', '已經',
  '这个', '一个', '没有', '时候', '什么', '还是', '因为', '但是', '已经', 'する', 'して', 'した', 'ない', 'ある', 'いる', 'こと', 'もの', 'これ', 'それ']);
const CJK_RUN = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g;
export function textTokens(text) {
  const out = new Set();
  const s = String(text ?? '').split(/\r?\n/).map((l) => l.trim().replace(/^\*\*[^*]+\*\*\s*[::]?\s*/, '')).join('\n');
  for (const w of s.toLowerCase().match(/\d+(?:\.\d+)+|[a-z][a-z0-9]*|\d+/g) ?? []) {
    if (w.length < 2 || STOP.has(w) || /^\d{1,2}$/.test(w)) continue;
    out.add(w);
  }
  for (const run of s.match(CJK_RUN) ?? []) {
    for (let i = 0; i + 1 < run.length; i++) { const bg = run.slice(i, i + 2); if (!CJK_STOP.has(bg)) out.add(bg); }
  }
  return out;
}
/** Name tokens: split on `-` / `_` and on letter↔digit boundaries (python311 → python, 311). */
export const nameTokens = (name) => new Set(String(name).toLowerCase().split(/[-_\s]+/)
  .flatMap((t) => t.match(/[a-z]+|\d+/g) ?? []).filter(Boolean));
const lower = (xs) => xs.map((x) => String(x).trim().toLowerCase()).filter(Boolean);

/** IDF over the entries for one field: ln(1 + N / (1 + df)); a token no entry has gets the maximum. */
function idfOf(docs) {
  const df = new Map();
  for (const d of docs) for (const t of d) df.set(t, (df.get(t) ?? 0) + 1);
  const n = docs.length;
  return (t) => Math.log(1 + n / (1 + (df.get(t) ?? 0)));
}
const wsum = (xs, idf) => [...xs].reduce((s, t) => s + idf(t), 0);

// Weights of the signals and the candidate threshold. The text signal weighs double because it carries the root cause.
// A signal the query does not give is left out of the average; paths / commands are also left out when the entry has
// none (an unanchored old entry must still be findable). Threshold: see SIMILAR_THRESHOLD's note.
const W = { name: 1, tags: 1, paths: 1, commands: 1, text: 2 };
/**
 * Calibrated on this repo's real registry (33 entries, 2026-10-26) by querying every entry with its own name, tags,
 * paths, commands and symptom + root-cause lines against all the others (1,056 directed pairs): the known duplicate
 * pair scores 0.79 (smoke-needs-python-311 → smoke-needs-python311-tomllib) and 0.55 the other way; the highest
 * unrelated pair is 0.37 (the mods/** cluster: broad shared globs + the common claude-code/mods tags), and no
 * unrelated pair reaches 0.40. 0.40 = the lowest value with zero false hits there, so looser duplicates than that
 * near-copy still surface; the test fixture in test/smoke.sh pins both sides.
 */
export const SIMILAR_THRESHOLD = 0.4;
export const MAX_CANDIDATES = 5;

/**
 * Score every entry against the query { name, tags, paths, commands, text }. Returns all scored entries (score 0–1,
 * sameName, reasons), not yet filtered. Pure and deterministic.
 */
export function scoreAll(entries, q) {
  const nameDocs = entries.map((e) => nameTokens(e.name));
  const tagDocs = entries.map((e) => new Set(lower(e.tags)));
  const textDocs = entries.map((e) => textTokens(e.body));
  const idfName = idfOf(nameDocs), idfTag = idfOf(tagDocs), idfText = idfOf(textDocs);
  const qName = nameTokens(q.name);
  const qTags = new Set(lower(q.tags ?? []));
  const qText = textTokens(q.text ?? '');
  const qPaths = (q.paths ?? []).filter((p) => p.trim());
  const qCmds = (q.commands ?? []).filter((c) => c.trim());
  return entries.map((e, i) => {
    const sameName = e.name.trim().toLowerCase() === String(q.name).trim().toLowerCase();
    const parts = [];
    const reasons = { name: [], tags: [], paths: [], commands: [], words: [] };
    // name: IDF-weighted Jaccard of the name tokens
    const nShared = [...qName].filter((t) => nameDocs[i].has(t));
    const nUnion = new Set([...qName, ...nameDocs[i]]);
    const nameSim = sameName ? 1 : (nUnion.size ? wsum(nShared, idfName) / wsum(nUnion, idfName) : 0);
    parts.push([W.name, nameSim]);
    if (!sameName) reasons.name = nShared;
    // tags: share of the query's tag weight the entry also carries
    if (qTags.size) {
      const shared = [...qTags].filter((t) => tagDocs[i].has(t));
      parts.push([W.tags, wsum(shared, idfTag) / wsum(qTags, idfTag)]);
      reasons.tags = shared;
    }
    if (qPaths.length && e.paths.length) {
      const hits = [];
      for (const p of qPaths) { const o = e.paths.find((x) => globsOverlap(p, x)); if (o !== undefined) hits.push(p === o ? p : `${p} ~ ${o}`); }
      parts.push([W.paths, hits.length / qPaths.length]);
      reasons.paths = hits;
    }
    if (qCmds.length && e.commands.length) {
      const hits = [];
      for (const c of qCmds) { const o = e.commands.find((x) => commandsOverlap(c, x)); if (o !== undefined) hits.push(c === o ? c : `${c} ~ ${o}`); }
      parts.push([W.commands, hits.length / qCmds.length]);
      reasons.commands = hits;
    }
    // text: share of the query's word weight found in the entry's body (containment, not Jaccard: the query is short)
    if (qText.size) {
      const shared = [...qText].filter((t) => textDocs[i].has(t));
      parts.push([W.text, wsum(shared, idfText) / wsum(qText, idfText)]);
      reasons.words = shared.sort((a, b) => idfText(b) - idfText(a) || (a < b ? -1 : 1)).slice(0, 8);
    }
    const wTotal = parts.reduce((s, [w]) => s + w, 0);
    const score = wTotal ? parts.reduce((s, [w, v]) => s + w * v, 0) / wTotal : 0;
    return { entry: e, score: Math.round(score * 1000) / 1000, sameName, reasons };
  });
}
/**
 * Candidates: same name always, others at or above the threshold; active first, same name first, then score. At most
 * `max`, but a same-name entry is never cut (a superseded one sorts after the active candidates): it takes the slot of
 * the lowest-ranked other candidate, so the writer always learns the name is taken.
 */
export function findSimilar(entries, q, { threshold = SIMILAR_THRESHOLD, max = MAX_CANDIDATES } = {}) {
  const order = (a, b) => (isActive(b.entry) - isActive(a.entry)) || (b.sameName - a.sameName) || (b.score - a.score) || (a.entry.name < b.entry.name ? -1 : 1);
  const all = scoreAll(entries, q).filter((r) => r.sameName || r.score >= threshold).sort(order);
  const same = all.filter((r) => r.sameName);
  const others = all.filter((r) => !r.sameName).slice(0, Math.max(0, max - same.length));
  return [...same, ...others].sort(order);
}

// ── Trip files: `<base>/trips/<sessionId>.json` (contract with the mod's tripwire; base = fleetBase):
//    v2 = { v: 2, sessionId, updated, trips: { <absolute repo root>: { <trap name>: <ISO time of its first match in that
//    session> } } } — a trap counts at most once per session per repo, and only Edit/Write paths and Bash command
//    prefixes count. v1 (the first mod build) = { v: 1, sessionId, repo, updated, trips: { <name>: { n, first, last } } },
//    read as one session of `repo` (time = first, else last). A file is OURS only when it is valid JSON, v 1 or 2, and
//    its sessionId equals the file name; anything else is skipped silently and never touched. Only regular files whose
//    name matches FILE_RE, directly in a real (not linked) folder. Names are kept in Maps (`__proto__` is a valid name).
const LIVE_WRITER_MS = 120000; // fleet.mjs's rule: never delete or rewrite a file modified this recently by a writer
export const tripsDir = (env) => { const b = fleetBase(env); return b === null ? null : `${b}/trips`; };
const isIso = (v) => typeof v === 'string' && Number.isFinite(Date.parse(v));
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
/** A trip file's text → { v, sessionId, updated, repos: Map<repo, Map<name, iso>>, rec } when it is ours (see above), else null. */
export function parseTripText(text, id) {
  let rec;
  try { rec = JSON.parse(text); } catch { return null; }
  if (!isObj(rec) || (rec.v !== 1 && rec.v !== 2) || typeof rec.sessionId !== 'string' || rec.sessionId !== id || !isObj(rec.trips)) return null;
  const repos = new Map();
  if (rec.v === 1) {
    if (typeof rec.repo !== 'string' || !isAbs(rec.repo)) return null;
    const m = new Map();
    for (const [name, t] of Object.entries(rec.trips)) {
      if (!isObj(t)) continue;
      const at = isIso(t.first) ? t.first : isIso(t.last) ? t.last : null;
      if (at !== null) m.set(name, at);
    }
    repos.set(rec.repo, m);
  } else {
    for (const [repo, names] of Object.entries(rec.trips)) {
      if (!isAbs(repo) || !isObj(names)) continue;
      const m = new Map();
      for (const [name, at] of Object.entries(names)) if (isIso(at)) m.set(name, at);
      repos.set(repo, m);
    }
  }
  return { v: rec.v, sessionId: rec.sessionId, updated: isIso(rec.updated) ? rec.updated : null, repos, rec };
}
/** The direct regular files of a real folder whose name matches FILE_RE: [{ name, id, path, mtimeMs }]; link / missing → []. */
function tripListing(dir) {
  if (!dir) return [];
  try { const st = lstatSync(dir); if (!st.isDirectory() || st.isSymbolicLink()) return []; } catch { return []; }
  let names = [];
  try { names = readdirSync(dir).sort(); } catch { return []; }
  const out = [];
  for (const name of names) {
    if (!FILE_RE.test(name)) continue;
    const p = `${dir}/${name}`;
    try { const st = lstatSync(p); if (!st.isFile() || st.isSymbolicLink()) continue; out.push({ name, id: name.slice(0, -5), path: p, mtimeMs: st.mtimeMs }); } catch {}
  }
  return out;
}
const readOurs = (f) => { try { return parseTripText(readFileSync(f.path, 'utf8'), f.id); } catch { return null; } };
/** The repo keys of a parsed file that are this repo (real path on both sides: a link or a trailing `/` still matches). */
const keysFor = (t, want) => [...t.repos.keys()].filter((k) => realish(k) === want);
/**
 * This repo's sessions: [{ name, path, sessionId, trips: Map<name, iso> }] — one per file that has this repo's key(s)
 * (several keys spelling this repo are merged; the earliest time per name wins).
 */
export function tripFilesFor(dir, repoRoot) {
  const want = realish(repoRoot);
  const out = [];
  for (const f of tripListing(dir)) {
    const t = readOurs(f);
    if (t === null) continue;
    const keys = keysFor(t, want);
    if (!keys.length) continue;
    const trips = new Map();
    for (const k of keys) for (const [name, at] of t.repos.get(k)) if (!trips.has(name) || Date.parse(at) < Date.parse(trips.get(name))) trips.set(name, at);
    out.push({ name: f.name, path: f.path, sessionId: t.sessionId, trips });
  }
  return out;
}
/**
 * This repo's sessions from the trap check's hint records (`<base>/hints/<host>-<session>.json`, written by
 * .flightwake/hooks/trap-check.mjs for Claude Code and Codex, with or without the mod): { v: 1, host, sessionId, updated,
 * repos: { <repo root>: { "<name>@<version>": { at, toolUseId } } } }. A hint is shown at most once per session, by the
 * same matching as the mod's tripwire, so each record reads as one session's trips. Same shape as tripFilesFor, with
 * `key` = "<host>:<sessionId>" so a Claude Code session the mod also recorded is counted once.
 */
export function hintFilesFor(dir, repoRoot) {
  const want = realish(repoRoot);
  const out = [];
  for (const f of tripListing(dir)) {
    let d;
    try { d = JSON.parse(readFileSync(f.path, 'utf8')); } catch { continue; }
    if (!isObj(d) || d.v !== 1 || (d.host !== 'claude' && d.host !== 'codex') || typeof d.sessionId !== 'string'
      || `${d.host}-${d.sessionId}` !== f.id || !isObj(d.repos)) continue;
    const trips = new Map();
    for (const [repo, shown] of Object.entries(d.repos)) {
      if (!isAbs(repo) || realish(repo) !== want || !isObj(shown)) continue;
      for (const [k, v] of Object.entries(shown)) {
        const name = k.includes('@') ? k.slice(0, k.lastIndexOf('@')) : k;
        const at = isObj(v) && isIso(v.at) ? v.at : null;
        if (name && at !== null && (!trips.has(name) || Date.parse(at) < Date.parse(trips.get(name)))) trips.set(name, at);
      }
    }
    if (trips.size) out.push({ name: f.name, path: f.path, sessionId: d.sessionId, key: `${d.host}:${d.sessionId}`, trips });
  }
  return out;
}
const isLinkPath = (p) => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };
/**
 * Whether the trip folder may be changed at all (forget, uninstall --purge, fleet --prune): 'no-home' (no base),
 * 'link' (the base or the folder is a symbolic link — never followed), 'in-repo' (fleet.mjs fleetDirInRepo: inside
 * `cwd`, a records folder or any repo — the mod never writes there, so nothing there is ours to delete), 'missing', 'ok'.
 */
export function tripsDirState(base, cwd) {
  if (base === null) return 'no-home';
  const dir = `${base}/trips`;
  try { lstatSync(dir); } catch { return 'missing'; }
  if (isLinkPath(base) || isLinkPath(dir)) return 'link';
  if (fleetDirInRepo(cwd, base, 'trips')) return 'in-repo';
  try { if (!lstatSync(dir).isDirectory()) return 'missing'; } catch { return 'missing'; }
  return 'ok';
}
/** Write `text` over `path` through a temp file + rename in the same folder, keeping the file's mode (never wider). */
function replaceFile(path, text, mode) {
  const tmp = `${dirname(path)}/.${basename(path)}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, text, { flag: 'wx', mode });
    chmodSync(tmp, mode);
    renameSync(tmp, path);
  } catch (e) { try { rmSync(tmp, { force: true }); } catch {} throw e; }
}

/**
 * Remove this repo's entries from every trip file of ours: a file left with no repo is deleted, any other is rewritten
 * without this repo's key(s) (other repos' entries kept). Prints its lines with `log` (who = the command, for the
 * refusal line; nothing is printed when there is nothing to change) and returns { state, dir, files, removed, rewritten }. dry = say what would change and change nothing.
 */
export function forgetTrips({ base, cwd, dry = false, log, M, who = 'traps forget' }) {
  const dir = base === null ? null : `${base}/trips`;
  const state = tripsDirState(base, cwd);
  const res = { state, dir, files: 0, removed: 0, rewritten: 0 };
  if (state === 'in-repo') { log(M(T.forgetInRepo(who, dir))); return res; }
  if (state === 'link') { log(M(T.forgetLink(who, dir))); return res; }
  if (state !== 'ok') return res;
  const want = realish(cwd);
  for (const f of tripListing(dir)) {
    let text, st;
    try { st = lstatSync(f.path); if (!st.isFile() || st.isSymbolicLink()) continue; text = readFileSync(f.path, 'utf8'); } catch { continue; }
    const t = parseTripText(text, f.id);
    if (t === null) continue;
    const keys = keysFor(t, want);
    if (!keys.length) continue;
    res.files++;
    const rest = t.v === 1 ? [] : [...t.repos.keys()].filter((k) => !keys.includes(k));
    // a v2 file can also hold keys we could not read (not absolute / not an object): they are kept as they are
    const others = t.v === 1 ? [] : Object.keys(t.rec.trips).filter((k) => !keys.includes(k));
    const drop = rest.length === 0 && others.length === 0;
    if (dry) { log(M(drop ? T.fWouldRemove(f.name) : T.fWouldRewrite(f.name))); drop ? res.removed++ : res.rewritten++; continue; }
    try {
      // re-checked right before the change: still the same regular file (not a link, not rewritten meanwhile)
      const now = lstatSync(f.path);
      if (!now.isFile() || now.isSymbolicLink() || now.mtimeMs !== st.mtimeMs) continue;
      if (drop) { rmSync(f.path); res.removed++; log(M(T.fRemoved(f.name))); continue; }
      const out = JSON.parse(text);
      for (const k of keys) delete out.trips[k];
      replaceFile(f.path, `${JSON.stringify(out, null, 2)}\n`, st.mode & 0o777);
      res.rewritten++;
      log(M(T.fRewrote(f.name)));
    } catch {}
  }
  if (res.files) log(M(T.forgetDone(res, dry)));
  return res;
}

const parses = (text) => { try { JSON.parse(text); return true; } catch { return false; } };
/** Our torn write: text that starts like a trip file of this session (the mod writes `v` then `sessionId`). */
const tornOurs = (text, id) => new RegExp(`^\\s*\\{\\s*"v"\\s*:\\s*[12]\\s*,\\s*"sessionId"\\s*:\\s*"${id.replace(/[.]/g, '\\.')}"`).test(text);
/**
 * fleet --prune's part for trip files: files of ours whose `updated` (else mtime) is older than `days`, and a torn
 * write of ours by mtime; never a file modified in the last 120 s, never a link, never another tool's file, never the
 * folder. The refusal (folder inside a repo) is checked by the caller with the sessions folder; a linked base or
 * folder is skipped here. Prints nothing when there is no trip folder.
 */
export function pruneTrips({ base, now = Date.now(), days, dry = false, log, M }) {
  const dir = `${base}/trips`;
  if (isLinkPath(base) || isLinkPath(dir)) { log(M(T.pruneTripsLink(dir))); return 0; }
  const files = tripListing(dir);
  try { if (!lstatSync(dir).isDirectory()) return 0; } catch { return 0; }
  const cutoff = now - days * DAY_MS;
  const isLive = (m) => m > now - LIVE_WRITER_MS || m > Date.now() - LIVE_WRITER_MS;
  let n = 0;
  for (const f of files) {
    if (isLive(f.mtimeMs)) continue;
    let text;
    try { text = readFileSync(f.path, 'utf8'); } catch { continue; }
    const t = parseTripText(text, f.id);
    let del;
    if (t !== null) del = (t.updated !== null ? Date.parse(t.updated) : f.mtimeMs) < cutoff;
    else del = f.mtimeMs < cutoff && tornOurs(text, f.id) && !parses(text);
    if (!del) continue;
    if (dry) { log(M(T.pWouldRemove(f.name))); n++; continue; }
    try {
      const st = lstatSync(f.path);
      if (!st.isFile() || st.isSymbolicLink() || isLive(st.mtimeMs)) continue;
      rmSync(f.path);
      log(M(T.pRemoved(f.name)));
      n++;
    } catch {}
  }
  log(M(T.prunedTrips(n, files.length, days, dir, dry)));
  return 0;
}

/**
 * `fleet --prune`'s age-based delete for the trap check's hint records (`<base>/hints/<host>-<session>.json`, written by
 * .flightwake/hooks/trap-check.mjs): a cache of which hints a session already saw, so any file of ours not updated in
 * `days` days goes. Only files that parse as ours (v 1, host claude|codex, the session id of the file name); never a
 * link, never a file written in the last 2 minutes. Same folder guard as the trip files (the caller checks the repo rule).
 */
export function pruneHints({ base, now = Date.now(), days, dry = false, log, M }) {
  const dir = `${base}/hints`;
  if (isLinkPath(base) || isLinkPath(dir)) { log(M(T.pruneHintsLink(dir))); return 0; }
  try { if (!lstatSync(dir).isDirectory()) return 0; } catch { return 0; }
  const files = tripListing(dir);
  const cutoff = now - days * DAY_MS;
  const isLive = (m) => m > now - LIVE_WRITER_MS || m > Date.now() - LIVE_WRITER_MS;
  let n = 0;
  for (const f of files) {
    if (isLive(f.mtimeMs)) continue;
    let d;
    try { d = JSON.parse(readFileSync(f.path, 'utf8')); } catch { continue; }
    const isOurs = isObj(d) && d.v === 1 && (d.host === 'claude' || d.host === 'codex') && `${d.host}-${d.sessionId}` === f.id && isObj(d.repos);
    if (!isOurs) continue;
    const at = isIso(d.updated) ? Date.parse(d.updated) : f.mtimeMs;
    if (at >= cutoff) continue;
    if (dry) { log(M(T.pWouldRemove(f.name))); n++; continue; }
    try {
      const st = lstatSync(f.path);
      if (!st.isFile() || st.isSymbolicLink() || isLive(st.mtimeMs)) continue;
      rmSync(f.path);
      log(M(T.pRemoved(f.name)));
      n++;
    } catch {}
  }
  log(M(T.prunedHints(n, files.length, days, dir, dry)));
  return 0;
}

// ── Antigravity rules (A6, docs/plans/agy-rules.md) ─────────────────────────────────────────────────────────────────
// Antigravity's PreToolUse cannot add context, so the trap check hook cannot reach it. Its workspace rules can: each
// active entry with `paths` becomes `.agents/rules/flightwake-trap-<name>.md` with `trigger: model_decision` — only the
// description (naming the anchored paths) sits in context; agy reads the rule itself when it is about to touch those
// files. Probed on agy CLI 1.5.3 / 1.5.5: a `glob` rule never loaded on read or edit, a model_decision rule was read
// before the edit, unprompted, and not for an unrelated file. TRAPS.md stays the only source: these files are
// regenerated whole, carry a "do not edit" marker, and only files with that marker are ever replaced or removed.
export const AGY_RULES_REL = '.agents/rules';
export const AGY_RULE_PREFIX = 'flightwake-trap-';
export const AGY_RULE_MARK = '<!-- flightwake:generated from .flightwake/TRAPS.md';
const RULE_LINE_MAX = 300;
const ruleSlug = okfSlug;
const ruleClip = (s) => (s.length > RULE_LINE_MAX ? `${s.slice(0, RULE_LINE_MAX)}…` : s);
const RULE_T = {
  description: (paths) => ({
    en: `flightwake TRAPS: a known trap for ${paths}. Read this rule before editing those files.`,
    'zh-TW': `flightwake TRAPS:${paths} 有已知的坑。改這些檔之前先讀這條規則。`,
    'zh-CN': `flightwake TRAPS:${paths} 有已知的坑。改这些文件之前先读这条规则。`,
    ja: `flightwake TRAPS:${paths} には既知の落とし穴がある。これらのファイルを編集する前にこのルールを読むこと。`,
  }),
  head: (name, conf, paths) => ({
    en: `flightwake TRAPS: \`${name}\` [${conf}] — anchored to ${paths}`,
    'zh-TW': `flightwake TRAPS:\`${name}\` [${conf}] — 錨點 ${paths}`,
    'zh-CN': `flightwake TRAPS:\`${name}\` [${conf}] — 锚点 ${paths}`,
    ja: `flightwake TRAPS: \`${name}\` [${conf}] — アンカー ${paths}`,
  }),
  lead: {
    en: 'Note: probable/suspected/unknown entries are leads, not settled facts. Verify before relying on them, and never use one to argue that something is safe.',
    'zh-TW': '注意:probable/suspected/unknown 的條目是線索,不是定論。採信前先驗證,也不可拿它來論證某件事是安全的。',
    'zh-CN': '注意:probable/suspected/unknown 的条目是线索,不是定论。采信前先验证,也不可拿它来论证某件事是安全的。',
    ja: '注意: probable/suspected/unknown のエントリは手がかりであり確定事項ではありません。依拠する前に検証し、安全性の根拠には使わないでください。',
  },
  full: { en: 'Full entry: .flightwake/TRAPS.md', 'zh-TW': '完整條目:.flightwake/TRAPS.md', 'zh-CN': '完整条目:.flightwake/TRAPS.md', ja: '全文: .flightwake/TRAPS.md' },
};

/** The text of one generated rule file. */
export function agyRuleText(entry, M) {
  const paths = entry.paths.join(', ');
  const detail = [entry.labelled[1], entry.labelled[2]].filter(Boolean).map(ruleClip);
  const lines = [
    '---',
    'trigger: model_decision',
    `description: ${JSON.stringify(M(RULE_T.description(paths)))}`,
    '---',
    `${AGY_RULE_MARK} — do not edit here; edit TRAPS.md, then run: npx flightwake traps rules -->`,
    '',
    M(RULE_T.head(entry.name, entry.confidence, paths)),
    ...(detail.length ? detail : entry.body ? [ruleClip(entry.body.replace(/\s+/g, ' '))] : []),
    ...(entry.confidence !== 'confirmed' ? [M(RULE_T.lead)] : []),
    M(RULE_T.full),
    '',
  ];
  return lines.join('\n');
}

/**
 * What `traps rules` would change under `root`: files to write (new or different) and generated files to remove (ours,
 * no longer matching an active anchored entry). Files without the marker are never listed, so a person's own rule —
 * even one named flightwake-trap-* — is left alone. `unchanged` counts the files already up to date.
 */
export function planAgyRules(root, entries, M) {
  const want = new Map();
  for (const e of entries) {
    if (!isActive(e) || !e.paths.length) continue;
    const slug = ruleSlug(e.name);
    if (!slug || want.has(`${AGY_RULE_PREFIX}${slug}.md`)) continue;
    want.set(`${AGY_RULE_PREFIX}${slug}.md`, agyRuleText(e, M));
  }
  const dir = join(root, ...AGY_RULES_REL.split('/'));
  const existing = new Map();
  try {
    const st = lstatSync(dir);
    if (st.isDirectory() && !st.isSymbolicLink()) {
      for (const f of readdirSync(dir)) {
        if (!f.startsWith(AGY_RULE_PREFIX) || !f.endsWith('.md')) continue;
        const p = join(dir, f);
        try { const fst = lstatSync(p); if (fst.isFile() && !fst.isSymbolicLink()) existing.set(f, readFileSync(p, 'utf8')); } catch {}
      }
    }
  } catch {}
  const write = [];
  const remove = [];
  let unchanged = 0;
  for (const [f, text] of want) {
    const cur = existing.get(f);
    if (cur === text) { unchanged++; continue; }
    if (cur !== undefined && !cur.includes(AGY_RULE_MARK)) continue; // a file of the person's own under our name: kept
    write.push({ rel: `${AGY_RULES_REL}/${f}`, text });
  }
  for (const [f, cur] of existing) if (!want.has(f) && cur.includes(AGY_RULE_MARK)) remove.push(`${AGY_RULES_REL}/${f}`);
  return { write, remove, unchanged, total: want.size };
}

function rulesCmd({ o, entries, M, log, cwd }) {
  const plan = planAgyRules(cwd, entries, M);
  const dir = join(cwd, ...AGY_RULES_REL.split('/'));
  try { if (lstatSync(dir).isSymbolicLink()) { log(M(T.rulesLink(AGY_RULES_REL))); return 1; } } catch {}
  for (const w of plan.write) {
    if (o.dry) { log(M(T.rulesWould('write', w.rel))); continue; }
    try {
      mkdirSync(dir, { recursive: true });
      const p = join(cwd, ...w.rel.split('/'));
      try { if (lstatSync(p).isSymbolicLink()) continue; } catch {}
      writeFileSync(p, w.text);
      log(`  write ${w.rel}`);
    } catch { log(M(T.rulesFailed(w.rel))); }
  }
  for (const rel of plan.remove) {
    if (o.dry) { log(M(T.rulesWould('remove', rel))); continue; }
    try { rmSync(join(cwd, ...rel.split('/'))); log(`  rm    ${rel}`); } catch { log(M(T.rulesFailed(rel))); }
  }
  log(M(T.rulesDone(plan.total, plan.write.length, plan.remove.length, plan.unchanged, o.dry)));
  return 0;
}

// ── OKF export (`traps export --okf=<dir>`) ───────────────────────────────────────────────────────────────────────────
// TRAPS.md written out as an Open Knowledge Format v0.3 bundle (github.com/open-knowledge-format/open-knowledge-format,
// SPEC.md), so OKF readers — their okf-consume skill, a catalog, a search index — can use a repo's traps. One way only:
// TRAPS.md stays the source and the bundle is regenerated whole (DECISIONS 2026-09-05, 2026-12-13).
//   <dir>/index.md          bundle root: okf_version "0.3", title, description; the entries listed by status
//   <dir>/traps/<name>.md   one concept per entry: type Trap, title, description, tags, status, superseded_by, body
// What maps: status active → stable, superseded → deprecated; superseded_by: <name> → the path of that concept;
// [[name]] in a body → a Markdown link when <name> is an entry (OKF does not count wikilinks as links, §6.1).
// `draft` stays `draft`, and a status nobody defined goes out as written (a reader then counts it as not current, §5.4).
// The OKF 0.2 families go out as the entry wrote them: `generated`, `verified`, `stale_after`, `sources` (+ `usage_window`).
// A source's `resource` that is a file or commit in the repo is outside the bundle, so it goes out as a descriptor
// ("<repo> repository: <path>", §5.1) instead of a path that would resolve nowhere.
// What does not map travels under x-flightwake-* (§4.1: readers keep unknown keys): confidence, type, discovered, paths,
// commands, retire-when. Nothing is invented: an entry without `verified` gets none (an exporter cannot attest for
// anyone — the concept reads as unverified), and no time is ever added, so the same TRAPS.md always gives the same bytes.
// The frontmatter of an index.md we wrote earlier is kept as it is (§8.1: a producer that regenerates index.md MUST
// keep it), apart from `okf_version` — a `license` or a title added by hand survives.
// Only files carrying OKF_MARK are ever replaced or removed; a folder that holds anything else is refused.
//   <dir>/log.md            the history the entries themselves carry (§9): `discovered`, `generated.at`, each `verified`
//   <dir>/computations/<name>.md   one Attested Computation (§10) per `.flightwake/CHECKS.md` entry (bin/checks.mjs)
//   <dir>/references/flightwake/*.mjs   the executor and the attester those concepts name (bin/okf/, copied as they are)
// `resource` goes out when it is a URI (§4.1); a trap's `check: <name>` becomes `x-flightwake-check` and, unless the
// body already links there, a closing line with a Markdown link to that computation (§10.4).
// log.md is built from dates in the files only — never from git history or the clock — so it obeys the same rule as the
// rest: the same TRAPS.md and CHECKS.md always give the same bytes. The day an entry was superseded is written nowhere,
// so it is not in the log.
export { OKF_VERSION, OKF_MARK };
const OKF_TOP = ['index.md', 'log.md', 'traps', 'computations', 'references'];
const okfDescription = (e) => okfClean(e.labelled[1] ?? e.labelled[0] ?? e.body.split(/\r?\n/).find((l) => l.trim()) ?? '');
const OKF_T = {
  title: (repo) => ({ en: `${repo} — traps (flightwake)`, 'zh-TW': `${repo} — 坑(flightwake)` }),
  description: (repo) => ({
    en: `Non-obvious traps recorded while working on ${repo}: symptom, root cause and workaround for each. Read it before changing the files or running the commands an entry names.`,
    'zh-TW': `在 ${repo} 工作時記下的、不顯而易見的坑:每條有症狀、根因與繞法。動到條目點名的檔案或指令之前先讀。`,
  }),
  active: { en: 'Active traps', 'zh-TW': '現行的坑' },
  superseded: { en: 'Superseded (history only)', 'zh-TW': '已被取代(只是歷史)' },
  other: { en: 'Not current (status not recognized)', 'zh-TW': '非現行(status 不認得)' },
  checks: { en: 'Checks (attested computations)', 'zh-TW': '檢查(Attested Computation)' },
  about: { en: 'About this bundle', 'zh-TW': '關於這個 bundle' },
  recheck: { en: 'Re-check: ', 'zh-TW': '重新查證:' },
  logTitle: { en: 'Bundle history', 'zh-TW': 'Bundle 的變更紀錄' },
  logNote: {
    en: 'built by `npx flightwake traps export` from the dates the entries carry (discovered, generated.at, verified); do not edit. The day an entry was superseded is not recorded anywhere, so it is not listed.',
    'zh-TW': '由 `npx flightwake traps export` 依條目自己帶的日期(discovered、generated.at、verified)產生;不要手改。條目哪一天被標成 superseded 沒有記錄,所以這裡不會列出。',
  },
  logCreated: (link) => ({ en: `* **Creation**: ${link} recorded.`, 'zh-TW': `* **新增**:登記 ${link}。` }),
  logUpdated: (link, by) => ({ en: `* **Update**: the text of ${link} last changed (by \`${by}\`).`, 'zh-TW': `* **更新**:${link} 的內容上次改動(\`${by}\`)。` }),
  logVerified: (link, by) => ({ en: `* **Verification**: ${link} re-checked by \`${by}\`.`, 'zh-TW': `* **查證**:\`${by}\` 重新查證 ${link}。` }),
  aboutLines: {
    en: [
      'Generated from `.flightwake/TRAPS.md` by `npx flightwake traps export`. Do not edit the concept files: edit TRAPS.md and export again. The frontmatter of this `index.md` is kept on the next export, so a `license` or a better title can be added here.',
      '`generated`, `verified`, `stale_after` and `sources` appear only where TRAPS.md records them: the exporter adds none and cannot attest for anyone. A concept without `verified` reads as *unverified* — nobody recorded a re-check, which says nothing about whether it is true. A source written as `<repo> repository: <path>` is a file or commit in the source repository, outside this bundle.',
      '`x-flightwake-confidence` answers a different question from the trust tier. The tier says who re-checked the text; confidence rates the root cause: `confirmed` (a controlled experiment or a primary source), `probable` (several consistent observations), `suspected` (one observation), `unknown` (not rated).',
      'The bar is asymmetric: `probable` is enough to argue that something breaks; only `confirmed` may be used to argue that something is safe.',
      '`status: deprecated` is a superseded entry, kept as history; follow `superseded_by` where it is set. `x-flightwake-paths` and `x-flightwake-commands` name the files and commands an entry is about.',
    ],
    'zh-TW': [
      '由 `npx flightwake traps export` 從 `.flightwake/TRAPS.md` 產生。不要改 concept 檔:改 TRAPS.md 再重新輸出。這個 `index.md` 的 frontmatter 在下次輸出時會保留,所以可以在這裡加 `license` 或改標題。',
      '`generated`、`verified`、`stale_after`、`sources` 只在 TRAPS.md 有寫的條目上出現:輸出程式不會自己加,也不能替任何人背書。沒有 `verified` 的 concept 讀成 *unverified*——意思是沒有人記下重新查證,不代表內容不對。寫成 `<repo> repository: <路徑>` 的來源,是原 repo 裡的檔案或 commit,不在這個 bundle 裡。',
      '`x-flightwake-confidence` 和 trust tier 問的是不同的事。tier 說的是誰重新查證過這段文字;confidence 評的是根因:`confirmed`(對照實驗或可指認的一手來源)、`probable`(多次觀察一致)、`suspected`(單次觀察)、`unknown`(未評)。',
      '門檻不對稱:要論證「會壞」,`probable` 就夠;要論證「這樣做安全」,只能用 `confirmed`。',
      '`status: deprecated` 是已被取代的條目,只留作歷史;有 `superseded_by` 就看它指的那條。`x-flightwake-paths` 與 `x-flightwake-commands` 是條目所指的檔案與指令。',
    ],
  },
  aboutChecks: {
    en: 'The computations come from `.flightwake/CHECKS.md`: each is one command the source repository sanctions for checking itself, with `runtime: argv` — started directly, never through a shell. Run one in a checkout of that repository with `node references/flightwake/run-argv.mjs computations/<name>.md --cwd=<checkout>`, then give the receipt it prints to `node references/flightwake/attest-argv.mjs computations/<name>.md <receipt.json>`. A run passes when it ends the way `x-flightwake-expect` says. The attester compares the receipt with the concept; it cannot tell a receipt written by hand from a real run.',
    'zh-TW': '`computations/` 來自 `.flightwake/CHECKS.md`:每一個是原 repo 登記用來檢查自己的一行指令,`runtime: argv`——直接啟動,不經 shell。在原 repo 的 checkout 裡用 `node references/flightwake/run-argv.mjs computations/<名稱>.md --cwd=<checkout>` 執行,再把它印出的收據交給 `node references/flightwake/attest-argv.mjs computations/<名稱>.md <receipt.json>`。結束的方式符合 `x-flightwake-expect` 就算通過。檢查程式是拿收據和 concept 比對;它分不出收據是手寫的還是真的跑出來的。',
  },
};

/** `log.md` (§9) from the dates the entries carry, newest day first; null when no entry carries a readable one. */
function okfLog(items, M) {
  const day = (v) => { const t = parseOkfTime(v); return t === null ? null : new Date(t).toISOString().slice(0, 10); };
  const byDay = new Map();
  const add = (d, line) => { if (d) byDay.set(d, [...(byDay.get(d) ?? []), line]); };
  for (const { e, rel } of items) {
    const link = `[${e.name}](${rel})`;
    const created = day(e.discovered);
    const changed = e.generated ? day(e.generated.at) : null;
    add(created, M(OKF_T.logCreated(link)));
    if (changed && changed !== created) add(changed, M(OKF_T.logUpdated(link, e.generated.by)));
    for (const v of e.verified) add(day(v.at), M(OKF_T.logVerified(link, v.by)));
  }
  if (!byDay.size) return null;
  const days = [...byDay.keys()].sort().reverse();
  return [`# ${M(OKF_T.logTitle)}`, '', `<!-- ${OKF_MARK} ${TRAPS_REL} — ${M(OKF_T.logNote)} -->`, '', ...days.flatMap((d) => [`## ${d}`, '', ...byDay.get(d), '']), ''].join('\n').replace(/\n+$/, '\n');
}

/**
 * The bundle as a Map of bundle-relative path → text. Pure: the same entries, checks, repo name and language give the
 * same text. `checks`: bin/checks.mjs parseChecks entries; `refs`: Map of file name → text for references/flightwake/
 * (without it the computations name no executor and no attester, rather than point at files that are not there).
 */
export function planOkfExport(entries, { repo, M, indexFm = null, checks = [], refs = null }) {
  const slugOf = new Map();
  const taken = new Set();
  for (const e of entries) {
    const slug = ruleSlug(e.name);
    if (!slug || taken.has(slug) || slugOf.has(e.name)) continue; // a second entry with the same name or slug is left out
    taken.add(slug);
    slugOf.set(e.name, slug);
  }
  const listed = entries.filter((e, i) => slugOf.has(e.name) && entries.findIndex((x) => x.name === e.name) === i);
  const checkSlug = new Map();
  const takenChecks = new Set();
  for (const c of checks) {
    const slug = ruleSlug(c.name);
    if (!slug || takenChecks.has(slug) || checkSlug.has(c.name)) continue;
    takenChecks.add(slug);
    checkSlug.set(c.name, slug);
  }
  const listedChecks = checks.filter((c, i) => checkSlug.has(c.name) && checks.findIndex((x) => x.name === c.name) === i);
  // [[name]] → a Markdown link: an entry first, then a check; `here` is the folder of the file the link sits in
  const linkify = (body, here) => body.replace(/\[\[([^\]\n]+)\]\]/g, (all, raw) => {
    const n = raw.trim();
    if (slugOf.has(n)) return `[${n}](${here === 'traps' ? '' : '../traps/'}${slugOf.get(n)}.md)`;
    if (checkSlug.has(n)) return `[${n}](${here === 'computations' ? '' : '../computations/'}${checkSlug.get(n)}.md)`;
    return all;
  });
  const files = new Map();
  for (const e of listed) {
    const target = e.status === 'superseded' && e.supersededBy && e.supersededBy !== e.name ? slugOf.get(e.supersededBy) : undefined;
    const check = e.check && checkSlug.has(e.check) ? e.check : '';
    const fm = [
      'type: Trap',
      `title: ${yamlStr(e.name)}`,
      `description: ${yamlStr(okfDescription(e))}`,
      ...(e.resource && isUri(e.resource) ? [`resource: ${yamlStr(e.resource)}`] : []),
      ...(e.tags.length ? [`tags: ${yamlList(e.tags)}`] : []),
      `status: ${OKF_STATUS[e.status] ?? yamlStr(e.status)}`,
      ...(target ? [`superseded_by: /traps/${target}.md`] : []),
      ...provenanceLines(e, repo),
      `${OKF_MARK} ${yamlStr(`${TRAPS_REL}#${e.name}`)}`,
      `x-flightwake-confidence: ${e.confidence}`,
      ...(e.type ? [`x-flightwake-type: ${yamlStr(e.type)}`] : []),
      ...(e.discovered ? [`x-flightwake-discovered: ${yamlStr(e.discovered)}`] : []),
      ...(e.paths.length ? [`x-flightwake-paths: ${yamlList(e.paths)}`] : []),
      ...(e.commands.length ? [`x-flightwake-commands: ${yamlList(e.commands)}`] : []),
      ...(e.retireWhen ? [`x-flightwake-retire-when: ${yamlStr(e.retireWhen)}`] : []),
      ...(check ? [`x-flightwake-check: ${yamlStr(check)}`] : []),
    ];
    const linksCheck = check && new RegExp(`\\[\\[\\s*${check.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\]\\]`).test(e.body);
    const body = linkify(e.body, 'traps') + (check && !linksCheck ? `\n\n${M(OKF_T.recheck)}[${check}](../computations/${checkSlug.get(check)}.md)` : '');
    files.set(`traps/${slugOf.get(e.name)}.md`, `---\n${fm.join('\n')}\n---\n\n${body}\n`);
  }
  const withRefs = refs instanceof Map && refs.size > 0 && listedChecks.some((c) => c.runtime === 'argv');
  for (const c of listedChecks) files.set(`computations/${checkSlug.get(c.name)}.md`, checkConcept(c, { repo, body: linkify(c.body, 'computations'), refs: withRefs }));
  if (withRefs) for (const [name, text] of refs) files.set(`${OKF_REFS_DIR}/${name}`, text);
  const log = okfLog([...listed.map((e) => ({ e, rel: `traps/${slugOf.get(e.name)}.md` })), ...listedChecks.map((e) => ({ e, rel: `computations/${checkSlug.get(e.name)}.md` }))], M);
  if (log !== null) files.set('log.md', log);
  const item = (e) => `* [${e.name}](traps/${slugOf.get(e.name)}.md) - ${okfDescription(e)}`;
  const section = (title, es, row = item) => (es.length ? [`# ${title}`, '', ...es.map(row), ''] : []);
  // an index.md of ours that is already there keeps its frontmatter (§8.1); only okf_version follows this exporter
  let fm = [`okf_version: "${OKF_VERSION}"`, `title: ${yamlStr(M(OKF_T.title(repo)))}`, `description: ${yamlStr(M(OKF_T.description(repo)))}`, `${OKF_MARK} ${yamlStr(TRAPS_REL)}`];
  if (typeof indexFm === 'string' && indexFm.trim()) {
    fm = indexFm.split(/\r?\n/).map((l) => (l.startsWith('okf_version:') ? fm[0] : l));
    if (!fm.some((l) => l.startsWith('okf_version:'))) fm.unshift(`okf_version: "${OKF_VERSION}"`);
    if (!fm.some((l) => l.startsWith(OKF_MARK))) fm.push(`${OKF_MARK} ${yamlStr(TRAPS_REL)}`);
  }
  files.set('index.md', [
    '---',
    ...fm,
    '---',
    '',
    ...section(M(OKF_T.active), listed.filter(isActive)),
    ...section(M(OKF_T.superseded), listed.filter((e) => e.status === 'superseded')),
    ...section(M(OKF_T.other), listed.filter((e) => !isActive(e) && e.status !== 'superseded')),
    ...section(M(OKF_T.checks), listedChecks, (c) => `* [${c.name}](computations/${checkSlug.get(c.name)}.md) - ${c.description}`),
    `# ${M(OKF_T.about)}`,
    '',
    ...M(OKF_T.aboutLines).map((l) => `* ${l}`),
    ...(listedChecks.length ? [`* ${M(OKF_T.aboutChecks)}`] : []),
    '',
  ].join('\n'));
  return files;
}

/**
 * What exporting to `dir` would do: { refuse } ('link' — the folder or one inside it is a symbolic link; 'not-ours' — it
 * holds something that is not a bundle of ours), or the files to write and the files of an earlier export to remove.
 * Names starting with `.` (.DS_Store, .git) are not part of a bundle (OKF §3.2): never counted, never touched.
 */
export function planOkfWrite(dir, files) {
  const isOurs = (p) => { try { const st = lstatSync(p); return st.isFile() && !st.isSymbolicLink() && readFileSync(p, 'utf8').includes(OKF_MARK); } catch { return false; } };
  const found = [];
  let refuse = null;
  const walk = (abs, rel) => {
    let st;
    try { st = lstatSync(abs); } catch { return; } // not there yet
    if (st.isSymbolicLink()) { refuse ??= 'link'; return; }
    if (!st.isDirectory()) { refuse ??= 'not-ours'; return; }
    let names = [];
    try { names = readdirSync(abs).filter((n) => !n.startsWith('.')); } catch { refuse ??= 'not-ours'; return; }
    for (const n of names) {
      const p = join(abs, n);
      const r = rel ? `${rel}/${n}` : n;
      if (!rel && !OKF_TOP.includes(n)) { refuse ??= 'not-ours'; return; }
      let s;
      try { s = lstatSync(p); } catch { continue; }
      if (s.isSymbolicLink()) { refuse ??= 'link'; return; }
      if (s.isDirectory()) { if (r.endsWith('.md')) { refuse ??= 'not-ours'; return; } walk(p, r); if (refuse) return; continue; }
      if (!isOurs(p)) { refuse ??= 'not-ours'; return; }
      found.push(r);
    }
  };
  walk(dir, '');
  if (refuse) return { refuse };
  const write = [];
  let unchanged = 0;
  for (const [rel, text] of files) {
    let cur = null;
    try { cur = readFileSync(join(dir, ...rel.split('/')), 'utf8'); } catch {}
    if (cur === text) unchanged++; else write.push({ rel, text });
  }
  const remove = found.filter((r) => !files.has(r));
  return { write, remove, unchanged };
}

/** The frontmatter of an index.md we wrote into `dir` earlier (a plain file carrying OKF_MARK), or null. Follows no link. */
export function okfIndexFrontmatter(dir) {
  try {
    const p = join(dir, 'index.md');
    if (lstatSync(dir).isSymbolicLink() || !lstatSync(p).isFile()) return null;
    const text = readFileSync(p, 'utf8');
    const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
    return m && text.includes(OKF_MARK) ? m[1] : null;
  } catch { return null; }
}

/** The executor and attester files that go into a bundle, as shipped next to this file: Map of name → text, or null. */
export function okfReferenceFiles() {
  try { return new Map(OKF_REF_FILES.map((n) => [n, readFileSync(new URL(`./okf/${n}`, import.meta.url), 'utf8')])); } catch { return null; }
}

function exportCmd({ o, entries, M, log, cwd }) {
  if (!o.okf) { log(M(T.exportNeedDir)); return 1; }
  const dir = isAbs(o.okf) ? o.okf : join(cwd, o.okf);
  let checks = [];
  try { const p = join(cwd, ...CHECKS_REL.split('/')); if (existsSync(p)) checks = parseChecks(readFileSync(p, 'utf8')); } catch {}
  const files = planOkfExport(entries, { repo: basename(cwd), M, indexFm: okfIndexFrontmatter(dir), checks, refs: checks.length ? okfReferenceFiles() : null });
  const plan = planOkfWrite(dir, files);
  if (plan.refuse) { log(M(T.exportRefused(o.okf, plan.refuse))); return 1; }
  let failed = 0;
  for (const w of plan.write) {
    if (o.dry) { log(M(T.rulesWould('write', w.rel))); continue; }
    try {
      const p = join(dir, ...w.rel.split('/'));
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, w.text);
    } catch { failed++; log(M(T.rulesFailed(w.rel))); }
  }
  for (const rel of plan.remove) {
    if (o.dry) { log(M(T.rulesWould('remove', rel))); continue; }
    try { rmSync(join(dir, ...rel.split('/'))); } catch { failed++; log(M(T.rulesFailed(rel))); }
  }
  if (!o.dry) for (const d of ['computations', OKF_REFS_DIR, 'references']) { try { rmdirSync(join(dir, ...d.split('/'))); } catch {} } // only when empty
  const count = (prefix) => [...files.keys()].filter((k) => k.startsWith(prefix)).length;
  log(M(T.exportDone(count('traps/'), count('computations/'), o.okf, plan.write.length, plan.remove.length, plan.unchanged, o.dry)));
  return failed ? 1 : 0;
}

// ── strings ──
const T = {
  usage: {
    en: "usage: npx flightwake traps similar --name='<slug>' [--tags='a,b'] [--paths='g1,g2'] [--commands='git push,npm publish'] [--json] <<'EOF'\n         <symptom + root cause>\n       EOF\n       (the text comes from stdin when --text= is not given; single quotes / a quoted heredoc keep the shell from running backticks and $(…) in it)\n       npx flightwake traps stats [--json] [--days=N]\n       npx flightwake traps forget [--dry-run]   remove this repo's entries from <base>/trips (other repos' entries kept)\n       npx flightwake traps rules [--dry-run]    write .agents/rules/flightwake-trap-*.md for Antigravity from the entries with paths\n       npx flightwake traps export --okf=<dir> [--dry-run]   write TRAPS.md (and CHECKS.md) as an OKF v0.3 bundle (experimental): <dir>/index.md, log.md, traps/*.md, computations/*.md\n  Run at the repo root; similar / stats read .flightwake/TRAPS.md and write nothing.",
    'zh-TW': "用法:npx flightwake traps similar --name='<slug>' [--tags='a,b'] [--paths='g1,g2'] [--commands='git push,npm publish'] [--json] <<'EOF'\n        <症狀 + 根因>\n      EOF\n      (沒給 --text= 時從 stdin 讀內文;單引號 / 加引號的 heredoc 讓 shell 不會執行內文裡的反引號與 $(…))\n      npx flightwake traps stats [--json] [--days=N]\n      npx flightwake traps forget [--dry-run]   從 <base>/trips 移除本 repo 的紀錄(其他 repo 的不動)\n      npx flightwake traps rules [--dry-run]    由有 paths 的條目產生 Antigravity 的 .agents/rules/flightwake-trap-*.md\n      npx flightwake traps export --okf=<資料夾> [--dry-run]   把 TRAPS.md(與 CHECKS.md)輸出成 OKF v0.3 bundle(實驗性):<資料夾>/index.md、log.md、traps/*.md、computations/*.md\n  在 repo 根目錄執行;similar / stats 讀 .flightwake/TRAPS.md,什麼都不寫。",
    'zh-CN': "用法:npx flightwake traps similar --name='<slug>' [--tags='a,b'] [--paths='g1,g2'] [--commands='git push,npm publish'] [--json] <<'EOF'\n        <症状 + 根因>\n      EOF\n      (没给 --text= 时从 stdin 读正文;单引号 / 加引号的 heredoc 让 shell 不会执行正文里的反引号与 $(…))\n      npx flightwake traps stats [--json] [--days=N]\n      npx flightwake traps forget [--dry-run]   从 <base>/trips 移除本 repo 的记录(其他 repo 的不动)\n  在 repo 根目录执行;similar / stats 读 .flightwake/TRAPS.md,什么都不写。",
    ja: "使い方:npx flightwake traps similar --name='<slug>' [--tags='a,b'] [--paths='g1,g2'] [--commands='git push,npm publish'] [--json] <<'EOF'\n          <症状 + 根本原因>\n        EOF\n        (--text= がなければ本文は stdin から読む。シングルクォートと引用符付き heredoc なら、本文中のバッククォートや $(…) をシェルが実行しない)\n        npx flightwake traps stats [--json] [--days=N]\n        npx flightwake traps forget [--dry-run]   <base>/trips からこの repo の記録を削除(他の repo の記録はそのまま)\n  repo のルートで実行。similar / stats は .flightwake/TRAPS.md を読むだけで何も書かない。",
  },
  rulesDone: (total, w, r, same, dry) => ({
    en: `traps rules: ${total} anchored entr${total === 1 ? 'y' : 'ies'} → ${AGY_RULES_REL}/${AGY_RULE_PREFIX}*.md; ${dry ? 'would write' : 'wrote'} ${w}, ${dry ? 'would remove' : 'removed'} ${r}, ${same} already up to date (Antigravity reads them as model_decision rules)`,
    'zh-TW': `traps rules:${total} 條有路徑錨點的條目 → ${AGY_RULES_REL}/${AGY_RULE_PREFIX}*.md;${dry ? '將寫' : '寫入'} ${w}、${dry ? '將刪' : '刪除'} ${r}、${same} 個已是最新(Antigravity 以 model_decision 規則讀取)`,
    'zh-CN': `traps rules:${total} 条有路径锚点的条目 → ${AGY_RULES_REL}/${AGY_RULE_PREFIX}*.md;${dry ? '将写' : '写入'} ${w}、${dry ? '将删' : '删除'} ${r}、${same} 个已是最新(Antigravity 以 model_decision 规则读取)`,
    ja: `traps rules:パスのアンカーがある項目 ${total} 件 → ${AGY_RULES_REL}/${AGY_RULE_PREFIX}*.md。${dry ? '書き込み予定' : '書き込み'} ${w}、${dry ? '削除予定' : '削除'} ${r}、最新 ${same}(Antigravity は model_decision ルールとして読む)`,
  }),
  rulesWould: (what, rel) => ({
    en: `  would ${what} ${rel}`, 'zh-TW': `  將${what === 'write' ? '寫入' : '刪除'} ${rel}`, 'zh-CN': `  将${what === 'write' ? '写入' : '删除'} ${rel}`, ja: `  ${what === 'write' ? '書き込み予定' : '削除予定'} ${rel}`,
  }),
  rulesFailed: (rel) => ({ en: `  ⚠️  could not write or remove ${rel} — skipped`, 'zh-TW': `  ⚠️  ${rel} 寫不進去或刪不掉 — 略過`, 'zh-CN': `  ⚠️  ${rel} 写不进去或删不掉 — 略过`, ja: `  ⚠️  ${rel} を書き込み/削除できない — スキップ` }),
  rulesLink: (rel) => ({ en: `⚠️  traps rules: ${rel} is a symbolic link — never followed; nothing written`, 'zh-TW': `⚠️  traps rules:${rel} 是符號連結——不跟隨,什麼都不寫`, 'zh-CN': `⚠️  traps rules:${rel} 是符号链接——不跟随,什么都不写`, ja: `⚠️  traps rules:${rel} はシンボリックリンク——辿らず、何も書かない` }),
  exportNeedDir: {
    en: '⚠️  traps export: --okf=<dir> is required (the folder to write the OKF bundle into; a new or empty one, or an earlier export)',
    'zh-TW': '⚠️  traps export:必須給 --okf=<資料夾>(要寫入 OKF bundle 的資料夾;新的、空的,或上次輸出的那個)',
  },
  exportRefused: (dir, why) => ({
    en: `⚠️  traps export: ${dir} ${why === 'link' ? 'is (or holds) a symbolic link — never followed' : 'holds files that are not an earlier export of ours'}; nothing written. Give a new or empty folder.`,
    'zh-TW': `⚠️  traps export:${dir} ${why === 'link' ? '是(或含有)符號連結——不跟隨' : '裡面有不是我們上次輸出的檔案'};什麼都沒寫。請給新的或空的資料夾。`,
  }),
  exportDone: (n, c, dir, w, r, same, dry) => ({
    en: `traps export: ${n} entr${n === 1 ? 'y' : 'ies'}${c ? ` and ${c} check${c === 1 ? '' : 's'}` : ''} → ${dir} (OKF v${OKF_VERSION}: index.md, log.md, traps/*.md${c ? ', computations/*.md, references/flightwake/' : ''}); ${dry ? 'would write' : 'wrote'} ${w}, ${dry ? 'would remove' : 'removed'} ${r}, ${same} already up to date`,
    'zh-TW': `traps export:${n} 條${c ? `與 ${c} 個檢查` : ''} → ${dir}(OKF v${OKF_VERSION}:index.md、log.md、traps/*.md${c ? '、computations/*.md、references/flightwake/' : ''});${dry ? '將寫' : '寫入'} ${w}、${dry ? '將刪' : '刪除'} ${r}、${same} 個已是最新`,
  }),
  badFlag: (f, sub) => ({
    en: `⚠️  traps ${sub}: flag not recognized: ${f}`,
    'zh-TW': `⚠️  traps ${sub}:不認得的旗標 ${f}`,
    'zh-CN': `⚠️  traps ${sub}:不认得的旗标 ${f}`,
    ja: `⚠️  traps ${sub}:認識できないフラグ ${f}`,
  }),
  needName: {
    en: '⚠️  traps similar: --name=<slug> is required (the kebab-case name the new entry would get)',
    'zh-TW': '⚠️  traps similar:必須給 --name=<slug>(新條目打算用的 kebab-case 名稱)',
    'zh-CN': '⚠️  traps similar:必须给 --name=<slug>(新条目打算用的 kebab-case 名称)',
    ja: '⚠️  traps similar:--name=<slug> が必要(新しい項目に付ける kebab-case の名前)',
  },
  badDays: (v) => ({
    en: `⚠️  traps stats: --days must be a whole number ≥ 1 (got: ${v})`,
    'zh-TW': `⚠️  traps stats:--days 必須是 ≥ 1 的整數(收到:${v})`,
    'zh-CN': `⚠️  traps stats:--days 必须是 ≥ 1 的整数(收到:${v})`,
    ja: `⚠️  traps stats:--days は 1 以上の整数(指定値:${v})`,
  }),
  noTraps: (p) => ({
    en: `⚠️  traps: ${p} not found — run this at the root of a repo with flightwake installed (npx flightwake init)`,
    'zh-TW': `⚠️  traps:找不到 ${p}——請在裝了 flightwake 的 repo 根目錄執行(npx flightwake init)`,
    'zh-CN': `⚠️  traps:找不到 ${p}——请在装了 flightwake 的 repo 根目录执行(npx flightwake init)`,
    ja: `⚠️  traps:${p} が見つかりません——flightwake をインストールした repo のルートで実行してください(npx flightwake init)`,
  }),
  simHead: (n, name, thr, checked) => ({
    en: `flightwake traps similar — ${n} candidate(s) for "${name}" (score ≥ ${thr} or same name; ${checked} entries checked)`,
    'zh-TW': `flightwake traps similar — 「${name}」有 ${n} 個相似候選(分數 ≥ ${thr} 或同名;共比對 ${checked} 條)`,
    'zh-CN': `flightwake traps similar — 「${name}」有 ${n} 个相似候选(分数 ≥ ${thr} 或同名;共比对 ${checked} 条)`,
    ja: `flightwake traps similar — 「${name}」に似た候補 ${n} 件(スコア ≥ ${thr} または同名。${checked} 項目と比較)`,
  }),
  simNone: (name, thr, checked) => ({
    en: `flightwake traps similar — no similar entry for "${name}" (score ≥ ${thr}; ${checked} entries checked). Record it as a new entry.`,
    'zh-TW': `flightwake traps similar — 「${name}」沒有相似條目(分數 ≥ ${thr};共比對 ${checked} 條)。照常登記新條目。`,
    'zh-CN': `flightwake traps similar — 「${name}」没有相似条目(分数 ≥ ${thr};共比对 ${checked} 条)。照常登记新条目。`,
    ja: `flightwake traps similar — 「${name}」に似た項目はありません(スコア ≥ ${thr}。${checked} 項目と比較)。新しい項目として記録してください。`,
  }),
  sameName: { en: 'same name (a new entry would need another name)', 'zh-TW': '同名(若另立新條目要換名稱)', 'zh-CN': '同名(若另立新条目要换名称)', ja: '同名(新しい項目にするなら別の名前が必要)' },
  superseded: { en: 'superseded — history only', 'zh-TW': 'superseded——只是歷史', 'zh-CN': 'superseded——只是历史', ja: 'superseded——履歴のみ' },
  rs: {
    name: { en: 'name', 'zh-TW': '名稱', 'zh-CN': '名称', ja: '名前' },
    tags: { en: 'tags', 'zh-TW': '標籤', 'zh-CN': '标签', ja: 'タグ' },
    paths: { en: 'paths', 'zh-TW': '路徑', 'zh-CN': '路径', ja: 'パス' },
    commands: { en: 'commands', 'zh-TW': '指令', 'zh-CN': '命令', ja: 'コマンド' },
    words: { en: 'words', 'zh-TW': '字詞', 'zh-CN': '字词', ja: '語' },
  },
  choose: {
    en: 'Before writing, choose one (fw-trap):\n  (a) update the existing entry in place — same root cause: more evidence, a confidence upgrade, wider paths/commands\n  (b) supersede it — the root cause changed: set the old entry\'s status: superseded, add superseded_by: <new name> and point its body at the new [[name]]\n  (c) record a new entry anyway — a different root cause: write one line saying why it is not the same as the candidates above',
    'zh-TW': '寫入前先選一個(fw-trap):\n  (a) 就地更新既有條目——同一個根因:補佐證、升級把握度、補 paths/commands\n  (b) supersede——根因換了:舊條目 status 改 superseded、加 superseded_by: <新名稱>,內文指向新的 [[名稱]]\n  (c) 仍另立新條目——根因不同:用一行寫出為什麼跟上面的候選不是同一件事',
    'zh-CN': '写入前先选一个(fw-trap):\n  (a) 就地更新既有条目——同一个根因:补佐证、升级把握度、补 paths/commands\n  (b) supersede——根因换了:旧条目 status 改 superseded,正文指向新的 [[名称]]\n  (c) 仍另立新条目——根因不同:用一行写出为什么跟上面的候选不是同一件事',
    ja: '書く前にどれか 1 つを選ぶ(fw-trap):\n  (a) 既存項目をその場で更新——根本原因が同じ:根拠の追加、確度の引き上げ、paths/commands の追加\n  (b) supersede——根本原因が変わった:古い項目の status を superseded にし、本文で新しい [[名前]] を指す\n  (c) それでも新しい項目を記録——根本原因が違う:上の候補と同じでない理由を 1 行で書く',
  },
  statsHead: (file, n) => ({
    en: `flightwake traps stats — ${file} · ${n} active entr${n === 1 ? 'y' : 'ies'}`,
    'zh-TW': `flightwake traps stats — ${file} · ${n} 條 active`,
    'zh-CN': `flightwake traps stats — ${file} · ${n} 条 active`,
    ja: `flightwake traps stats — ${file} · active ${n} 項目`,
  }),
  col: {
    name: { en: 'name', 'zh-TW': '名稱', 'zh-CN': '名称', ja: '名前' },
    conf: { en: 'confidence', 'zh-TW': '把握度', 'zh-CN': '把握度', ja: '確度' },
    disc: { en: 'discovered', 'zh-TW': '發現日', 'zh-CN': '发现日', ja: '発見日' },
    anchor: { en: 'anchor', 'zh-TW': '錨點', 'zh-CN': '锚点', ja: 'アンカー' },
    sessions: { en: 'sessions', 'zh-TW': 'session 數', 'zh-CN': 'session 数', ja: 'セッション' },
    last: { en: 'last trip', 'zh-TW': '最後觸發', 'zh-CN': '最后触发', ja: '最終発火' },
  },
  summary: (c, days) => {
    const nt = c.anchoredNeverTripped;
    return {
      en: `Summary: ${c.active} active · ${c.anchored} anchored · ${c.unanchored} unanchored${nt === null ? '' : ` · ${nt} anchored but ${days ? `not tripped in the last ${days} day(s)` : 'never tripped'}`}`,
      'zh-TW': `摘要:${c.active} 條 active · ${c.anchored} 條有錨點 · ${c.unanchored} 條無錨點${nt === null ? '' : ` · ${nt} 條有錨點但${days ? `近 ${days} 天沒觸發` : '從未觸發'}`}`,
      'zh-CN': `摘要:${c.active} 条 active · ${c.anchored} 条有锚点 · ${c.unanchored} 条无锚点${nt === null ? '' : ` · ${nt} 条有锚点但${days ? `近 ${days} 天没触发` : '从未触发'}`}`,
      ja: `概要:active ${c.active} · アンカーあり ${c.anchored} · アンカーなし ${c.unanchored}${nt === null ? '' : ` · アンカーありで${days ? `直近 ${days} 日に発火なし` : '一度も発火なし'} ${nt}`}`,
    };
  },
  range: (s, from, to, days) => ({
    en: `Trip data: ${s} session(s), ${from} → ${to}${days ? ` (last ${days} day(s))` : ''} — "never tripped" means within this range only`,
    'zh-TW': `觸發資料:${s} 個 session,${from} → ${to}${days ? `(近 ${days} 天)` : ''}——「從未觸發」只指這段期間`,
    'zh-CN': `触发数据:${s} 个 session,${from} → ${to}${days ? `(近 ${days} 天)` : ''}——「从未触发」只指这段期间`,
    ja: `発火データ:${s} セッション、${from} → ${to}${days ? `(直近 ${days} 日)` : ''}——「一度も発火なし」はこの期間内だけの話`,
  }),
  rangeEmpty: (s, days) => ({
    en: `Trip data: ${s} session file(s) for this repo, but no trip${days ? ` in the last ${days} day(s)` : ' in them'}`,
    'zh-TW': `觸發資料:本 repo 有 ${s} 個 session 檔,但${days ? `近 ${days} 天` : '裡面'}沒有任何觸發`,
    'zh-CN': `触发数据:本 repo 有 ${s} 个 session 文件,但${days ? `近 ${days} 天` : '里面'}没有任何触发`,
    ja: `発火データ:この repo のセッションファイルは ${s} 件あるが、${days ? `直近 ${days} 日の` : 'その中に'}発火はなし`,
  }),
  noData: (dir) => ({
    en: `No trip data for this repo${dir ? ` (${dir})` : ''} — no Claude Code or Codex session has been shown a trap here yet. Showing only the anchored / unanchored split; nothing is claimed about which entries are used.`,
    'zh-TW': `本 repo 沒有觸發資料${dir ? `(${dir})` : ''}——還沒有 Claude Code 或 Codex 的 session 在這裡被提示過任何坑。只列有無錨點;不對哪條有沒有用下任何結論。`,
  }),
  noteSource: {
    en: '  · sessions = how many sessions tripped the entry (once per session, whatever the repeats); only Edit/Write paths, Bash command prefixes and paths a Bash command writes count — a path a command only reads or mentions does not. Trip data comes from Claude Code and Codex sessions: the trap check hook records the entries it showed (with or without the mod), and the mod\'s tripwire adds its own; Antigravity and Gemini CLI sessions never record trips.',
    'zh-TW': '  · session 數 = 有幾個 session 觸發過這條(同一個 session 重複觸發只算一次);只有 Edit/Write 的路徑、Bash 指令前綴與 Bash 指令寫入的路徑算數——指令只讀或提到的路徑不算。觸發資料來自 Claude Code 與 Codex 的 session:坑提示 hook 會記下它提示過的條目(裝不裝 mod 都一樣),mod 的絆線另外也記;Antigravity 與 Gemini CLI 的 session 不記觸發。',
  },
  deadAnchor: (name, paths) => ({
    en: `  ⚠️  ${name}: ${paths} — matches no file git tracks here (moved, renamed or deleted?). Re-check the entry: fix the anchor, or supersede it.`,
    'zh-TW': `  ⚠️  ${name}:${paths} — 對不到這裡任何受 git 追蹤的檔案(搬走、改名或刪了?)。重新檢查這條:修正錨點,或標 superseded。`,
  }),
  brokenPointer: (name, to, reason) => ({
    en: `  ⚠️  ${name}: superseded_by: ${to} — ${{ missing: 'no entry in this file has that name', loop: 'following it leads back to the same entry', active: 'but the entry is still active (the field only means something once status is superseded)' }[reason]}. Fix the name or the status, or drop the field.`,
    'zh-TW': `  ⚠️  ${name}:superseded_by: ${to} — ${{ missing: '這個檔裡沒有叫這個名稱的條目', loop: '順著它走會繞回同一條', active: '但這條還是 active(這個欄位只在 status 是 superseded 時有意義)' }[reason]}。修正名稱或 status,或拿掉這個欄位。`,
  }),
  trustSummary: (c) => ({
    en: `Re-checks (verified events at or after the entry's last change): ${c.humanReviewed} human-reviewed · ${c.machineConfirmed} machine-confirmed · ${c.unverified} unverified${c.stale ? ` · ${c.stale} stale` : ''}`,
    'zh-TW': `重新查證(只算條目上次改動之後的 verified):${c.humanReviewed} 條人查過 · ${c.machineConfirmed} 條機器查過 · ${c.unverified} 條沒查過${c.stale ? ` · ${c.stale} 條過期待查` : ''}`,
  }),
  staleEntry: (name, at) => ({
    en: `  ⚠️  ${name}: stale since ${at} — due for a re-check (stale does not mean false). Check that it still holds, add a verified event, then move or remove stale_after.`,
    'zh-TW': `  ⚠️  ${name}:${at} 起過期待查(過期不代表內容錯了)。確認它還成立,加一筆 verified,再把 stale_after 往後移或拿掉。`,
  }),
  fieldNote: (n) => ({
    en: {
      'unknown-status': `  ⚠️  ${n.name}: status: ${n.value} — not a status this reads (active, superseded; OKF's stable, deprecated, draft). The entry counts as not current and never hints. Fix the status.`,
      incomplete: `  ⚠️  ${n.name}: ${n.field} is incomplete and was ignored (generated needs by; a verified event needs by and at; a source needs resource).`,
      actor: `  ⚠️  ${n.name}: ${n.field}: ${n.value} — not an actor. Write <tool>/<model> for an agent (claude-code/opus-5.5) or <scheme>:<id> (human:<id>), with no spaces.`,
      time: `  ⚠️  ${n.name}: ${n.field}: ${n.value} — not a time this reads. Write YYYY-MM-DD, or a full date-time with an offset (2026-12-15T09:00:00Z).${n.field === 'stale_after' ? ' Until then the entry counts as stale.' : n.field.startsWith('verified') ? ' Until then the event does not count.' : ''}`,
      'before-change': `  · ${n.name}: every verified event is older than generated.at (${n.value}) — the text changed after the last re-check, so the entry reads as unverified until someone checks it again.`,
      uri: `  ⚠️  ${n.name}: resource: ${n.value} — not a URI, so it is not exported. resource is the one outside thing the entry is about (https://…); files in this repo go in paths, what the entry relies on goes in sources.`,
      'no-check': `  ⚠️  ${n.name}: check: ${n.value} — no entry of that name in ${CHECKS_REL}. Fix the name, add the entry, or drop the field.`,
    }[n.problem],
    'zh-TW': {
      'unknown-status': `  ⚠️  ${n.name}:status: ${n.value} — 不是認得的 status(active、superseded;OKF 的 stable、deprecated、draft)。這條算非現行,不會被提示。請修正 status。`,
      incomplete: `  ⚠️  ${n.name}:${n.field} 寫得不完整,已略過(generated 要有 by;verified 的每一筆要有 by 與 at;sources 的每一筆要有 resource)。`,
      actor: `  ⚠️  ${n.name}:${n.field}: ${n.value} — 不是 actor 的寫法。agent 寫 <工具>/<模型>(claude-code/opus-5.5),其他寫 <類別>:<代號>(human:<代號>),不含空白。`,
      time: `  ⚠️  ${n.name}:${n.field}: ${n.value} — 讀不懂的時間。請寫 YYYY-MM-DD,或含時區的完整時間(2026-12-15T09:00:00Z)。${n.field === 'stale_after' ? '改好之前這條算過期待查。' : n.field.startsWith('verified') ? '改好之前這一筆不算數。' : ''}`,
      'before-change': `  · ${n.name}:每一筆 verified 都比 generated.at(${n.value})早——內容在上次查證之後改過,所以在有人再查一次之前算沒查過。`,
      uri: `  ⚠️  ${n.name}:resource: ${n.value} — 不是 URI,所以不會輸出。resource 是這條所講的那一個外部東西(https://…);本 repo 的檔案寫在 paths,這條所依據的資料寫在 sources。`,
      'no-check': `  ⚠️  ${n.name}:check: ${n.value} — ${CHECKS_REL} 裡沒有這個名稱的條目。修正名稱、補上條目,或拿掉這個欄位。`,
    }[n.problem],
  }),
  noteUnanchored: {
    en: '  · An unanchored entry (no paths / commands) can never trip by design — it is not counted as unused; add an anchor if it belongs to a place.',
    'zh-TW': '  · 無錨點的條目(沒有 paths / commands)設計上永遠不會觸發——不算「沒用」;若它其實綁在某個位置,補上錨點。',
    'zh-CN': '  · 无锚点的条目(没有 paths / commands)设计上永远不会触发——不算「没用」;若它其实绑在某个位置,补上锚点。',
    ja: '  · アンカーのない項目(paths / commands なし)は設計上発火しない——「使われていない」には数えない。特定の場所に結びつくならアンカーを足す。',
  },
  forgetInRepo: (who, dir) => ({
    en: `⚠️  ${who}: ${dir} lies inside a repo or a flightwake records folder — the mod never writes there, so nothing there is ours; trip entries untouched`,
    'zh-TW': `⚠️  ${who}:${dir} 在某個 repo 或 flightwake 紀錄資料夾裡——mod 從不寫那裡,那裡沒有我們的檔;觸發紀錄沒動`,
    'zh-CN': `⚠️  ${who}:${dir} 在某个 repo 或 flightwake 记录文件夹里——mod 从不写那里,那里没有我们的文件;触发记录没动`,
    ja: `⚠️  ${who}:${dir} はリポジトリか flightwake の記録フォルダの中にある——mod はそこに書かないので、そこに私たちのファイルはない。発火記録はそのまま`,
  }),
  forgetLink: (who, dir) => ({
    en: `⚠️  ${who}: ${dir} (or the folder holding it) is a symbolic link — never followed; trip entries untouched`,
    'zh-TW': `⚠️  ${who}:${dir}(或它所在的資料夾)是符號連結——不跟隨;觸發紀錄沒動`,
    'zh-CN': `⚠️  ${who}:${dir}(或它所在的文件夹)是符号链接——不跟随;触发记录没动`,
    ja: `⚠️  ${who}:${dir}(またはその親フォルダ)はシンボリックリンク——たどらない。発火記録はそのまま`,
  }),
  fRemoved: (n) => ({ en: `  removed  ${n}`, 'zh-TW': `  已刪除  ${n}`, 'zh-CN': `  已删除  ${n}`, ja: `  削除  ${n}` }),
  fWouldRemove: (n) => ({ en: `  would remove  ${n}`, 'zh-TW': `  將刪除  ${n}`, 'zh-CN': `  将删除  ${n}`, ja: `  削除予定  ${n}` }),
  fRewrote: (n) => ({
    en: `  rewrote  ${n} (other repos' entries kept)`, 'zh-TW': `  已改寫  ${n}(其他 repo 的紀錄保留)`,
    'zh-CN': `  已改写  ${n}(其他 repo 的记录保留)`, ja: `  書き換え  ${n}(他の repo の記録は残す)`,
  }),
  fWouldRewrite: (n) => ({
    en: `  would rewrite  ${n} (other repos' entries kept)`, 'zh-TW': `  將改寫  ${n}(其他 repo 的紀錄保留)`,
    'zh-CN': `  将改写  ${n}(其他 repo 的记录保留)`, ja: `  書き換え予定  ${n}(他の repo の記録は残す)`,
  }),
  forgetDone: (r, dry) => ({
    en: `${dry ? 'would forget' : 'forgot'} this repo's trip entries in ${r.files} file(s) of ${r.dir}: ${r.removed} ${dry ? 'to remove' : 'removed'}, ${r.rewritten} ${dry ? 'to rewrite' : 'rewritten'}${dry ? ' (dry run — nothing changed)' : ''}; other repos' entries kept`,
    'zh-TW': `${dry ? '將清除' : '已清除'} ${r.dir} 裡 ${r.files} 個檔中本 repo 的觸發紀錄:刪 ${r.removed} 個、改寫 ${r.rewritten} 個${dry ? '(試跑——什麼都沒改)' : ''};其他 repo 的紀錄保留`,
    'zh-CN': `${dry ? '将清除' : '已清除'} ${r.dir} 里 ${r.files} 个文件中本 repo 的触发记录:删 ${r.removed} 个、改写 ${r.rewritten} 个${dry ? '(试跑——什么都没改)' : ''};其他 repo 的记录保留`,
    ja: `${r.dir} の ${r.files} ファイルにあるこの repo の発火記録を${dry ? '消去予定' : '消去'}:削除 ${r.removed}、書き換え ${r.rewritten}${dry ? '(試行——何も変えていない)' : ''}。他の repo の記録は残す`,
  }),
  forgetNone: (dir) => ({
    en: `no trip entries for this repo in ${dir ?? '(no trips folder)'} — nothing to forget`,
    'zh-TW': `${dir ?? '(沒有 trips 資料夾)'} 裡沒有本 repo 的觸發紀錄——沒有要清的`,
    'zh-CN': `${dir ?? '(没有 trips 文件夹)'} 里没有本 repo 的触发记录——没有要清的`,
    ja: `${dir ?? '(trips フォルダなし)'} にこの repo の発火記録はない——消すものなし`,
  }),
  pRemoved: (n) => ({ en: `  removed  trips/${n}`, 'zh-TW': `  已刪除  trips/${n}`, 'zh-CN': `  已删除  trips/${n}`, ja: `  削除  trips/${n}` }),
  pWouldRemove: (n) => ({ en: `  would remove  trips/${n}`, 'zh-TW': `  將刪除  trips/${n}`, 'zh-CN': `  将删除  trips/${n}`, ja: `  削除予定  trips/${n}` }),
  prunedTrips: (n, total, days, dir, dry) => ({
    en: `${dry ? 'would prune' : 'pruned'} ${n} of ${total} trip file(s) not updated in ${days} day(s) (${dir}); files written in the last 2 minutes untouched`,
    'zh-TW': `${dry ? '將刪' : '已刪'} ${n}/${total} 個超過 ${days} 天沒更新的觸發紀錄檔(${dir});近 2 分鐘寫過的沒動`,
    'zh-CN': `${dry ? '将删' : '已删'} ${n}/${total} 个超过 ${days} 天没更新的触发记录文件(${dir});近 2 分钟写过的没动`,
    ja: `${days} 日更新のない発火記録ファイル ${total} 件中 ${n} 件を${dry ? '削除予定' : '削除'}(${dir})。直近 2 分に書かれたものはそのまま`,
  }),
  prunedHints: (n, total, days, dir, dry) => ({
    en: `${dry ? 'would prune' : 'pruned'} ${n} of ${total} hint record(s) not updated in ${days} day(s) (${dir}); files written in the last 2 minutes untouched`,
    'zh-TW': `${dry ? '將刪' : '已刪'} ${n}/${total} 個超過 ${days} 天沒更新的坑提示紀錄(${dir});近 2 分鐘寫過的沒動`,
    'zh-CN': `${dry ? '将删' : '已删'} ${n}/${total} 个超过 ${days} 天没更新的坑提示记录(${dir});近 2 分钟写过的没动`,
    ja: `${days} 日更新のない落とし穴チェック記録 ${total} 件中 ${n} 件を${dry ? '削除予定' : '削除'}(${dir})。直近 2 分に書かれたものはそのまま`,
  }),
  pruneHintsLink: (dir) => ({
    en: `⚠️  fleet --prune: ${dir} (or the folder holding it) is a symbolic link — never followed; hint records untouched`,
    'zh-TW': `⚠️  fleet --prune:${dir}(或它所在的資料夾)是符號連結——不跟隨;坑提示紀錄沒動`,
    'zh-CN': `⚠️  fleet --prune:${dir}(或它所在的文件夹)是符号链接——不跟随;坑提示记录没动`,
    ja: `⚠️  fleet --prune:${dir}(またはその親)はシンボリックリンク——辿らない。落とし穴チェックの記録はそのまま`,
  }),
  pruneTripsLink: (dir) => ({
    en: `⚠️  fleet --prune: ${dir} (or the folder holding it) is a symbolic link — never followed; trip files untouched`,
    'zh-TW': `⚠️  fleet --prune:${dir}(或它所在的資料夾)是符號連結——不跟隨;觸發紀錄檔沒動`,
    'zh-CN': `⚠️  fleet --prune:${dir}(或它所在的文件夹)是符号链接——不跟随;触发记录文件没动`,
    ja: `⚠️  fleet --prune:${dir}(またはその親フォルダ)はシンボリックリンク——たどらない。発火記録ファイルはそのまま`,
  }),
  noHome: {
    en: '⚠️  traps forget: cannot locate the trips folder (HOME / USERPROFILE unset or not absolute); nothing changed',
    'zh-TW': '⚠️  traps forget:找不到 trips 資料夾(HOME / USERPROFILE 都沒設或不是絕對路徑);什麼都沒改',
    'zh-CN': '⚠️  traps forget:找不到 trips 文件夹(HOME / USERPROFILE 都没设或不是绝对路径);什么都没改',
    ja: '⚠️  traps forget:trips フォルダが見つからない(HOME / USERPROFILE 未設定または絶対パスでない)。何も変えていない',
  },
  stdinWait: {
    en: '⚠️  traps similar: no --text= and nothing arrived on stdin within 2 s — scoring without the text (pass it with a quoted heredoc: <<\'EOF\')',
    'zh-TW': '⚠️  traps similar:沒給 --text=,stdin 2 秒內也沒有內容——不含內文照常比對(請用加引號的 heredoc 傳入:<<\'EOF\')',
    'zh-CN': '⚠️  traps similar:没给 --text=,stdin 2 秒内也没有内容——不含正文照常比对(请用加引号的 heredoc 传入:<<\'EOF\')',
    ja: '⚠️  traps similar:--text= がなく、stdin にも 2 秒以内に何も来なかった——本文なしで比較する(引用符付き heredoc <<\'EOF\' で渡す)',
  },
};

function parseArgs(args) {
  const o = { sub: null, json: false, lang: null, name: null, tags: [], paths: [], commands: [], text: null, days: null, dry: false, okf: null, bad: null, badDays: null };
  const pos = [];
  const list = (v) => v.split(',').map((s) => s.trim()).filter(Boolean);
  for (const a of args) {
    if (!a.startsWith('-')) { pos.push(a); continue; }
    if (a === '--json') o.json = true;
    else if (a === '--dry-run') o.dry = true;
    else if (a.startsWith('--lang=')) o.lang = a.slice(7);
    else if (a.startsWith('--name=')) o.name = a.slice(7).trim();
    else if (a.startsWith('--tags=')) o.tags = list(a.slice(7));
    else if (a.startsWith('--paths=')) o.paths = list(a.slice(8));
    else if (a.startsWith('--commands=')) o.commands = list(a.slice(11));
    else if (a.startsWith('--text=')) o.text = a.slice(7);
    else if (a.startsWith('--okf=')) o.okf = a.slice(6).trim();
    else if (a.startsWith('--days=')) { const v = a.slice(7); if (/^\d+$/.test(v) && Number(v) >= 1) o.days = Number(v); else o.badDays = v; }
    else if (o.bad === null) o.bad = a;
  }
  // positional: ['traps', '<sub>'] (cli.mjs passes the whole argv); anything after the subcommand is bad usage
  const rest = pos[0] === 'traps' ? pos.slice(1) : pos;
  o.sub = rest[0] ?? null;
  if (rest.length > 1 && o.bad === null) o.bad = rest[1];
  return o;
}
const FLAGS = {
  similar: ['--json', '--lang=', '--name=', '--tags=', '--paths=', '--commands=', '--text='],
  stats: ['--json', '--lang=', '--days='],
  forget: ['--lang=', '--dry-run'],
  rules: ['--lang=', '--dry-run'],
  export: ['--lang=', '--okf=', '--dry-run'],
};

/**
 * The text when --text= is absent: stdin, when it is not a terminal (a quoted heredoc / a pipe). An agent's shell may
 * hand over a pipe that never closes (TRAPS codex-exec-stdin-hang), so when nothing at all arrives within `waitMs` the
 * text is left empty (null) instead of hanging; once the first byte arrives it reads to EOF. /dev/null → '' at once.
 */
export function readStdinText({ stdin = process.stdin, waitMs = 2000 } = {}) {
  if (!stdin || stdin.isTTY) return Promise.resolve(null);
  return new Promise((resolve) => {
    const chunks = [];
    let settled = false;
    const finish = (v) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stdin.removeListener('data', onData); stdin.removeListener('end', onEnd); stdin.removeListener('error', onErr);
      try { stdin.pause(); if (v === null) stdin.destroy(); } catch {}
      resolve(v);
    };
    const onData = (c) => { chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(String(c))); clearTimeout(timer); };
    const onEnd = () => finish(Buffer.concat(chunks).toString('utf8'));
    const onErr = () => finish(chunks.length ? Buffer.concat(chunks).toString('utf8') : null);
    const timer = setTimeout(() => finish(null), waitMs);
    stdin.on('data', onData); stdin.once('end', onEnd); stdin.once('error', onErr);
    stdin.resume();
  });
}

// Terminal width: CJK and full-width forms take two columns (same rule as fleet.mjs)
const wide = (c) => /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(c);
const width = (s) => [...s].reduce((w, c) => w + (wide(c) ? 2 : 1), 0);
const wpad = (s, n) => s + ' '.repeat(Math.max(1, n - width(s)));
/** s clipped to at most n terminal columns (by display width, so a CJK name never overflows its column), `…` marking a cut. */
export const clip = (s, n) => {
  if (width(s) <= n) return s;
  let out = '', w = 0;
  for (const c of s) { const cw = wide(c) ? 2 : 1; if (w + cw > n - 1) break; out += c; w += cw; }
  return out + '…';
};
const pad2 = (n) => String(n).padStart(2, '0');
/** YYYY-MM-DD in the local time zone (a trip at 23:30 local is that day, not the UTC one). */
export const localDay = (iso) => {
  if (!iso) return '–';
  const d = new Date(Date.parse(iso));
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

/**
 * args: argv after the binary (may include 'traps'); lang: the cwd's install language (`--lang=` in args wins);
 * cwd/env/now/log/stdin injectable for tests. Resolves to the exit code: 0 on any answer, 1 on bad usage, no TRAPS.md
 * (similar / stats) or a refused forget.
 */
export async function runTraps({ args = [], lang = 'en', cwd = process.cwd(), env = process.env, now = Date.now(), log = console.log, stdin = process.stdin } = {}) {
  const o = parseArgs(args);
  const L = o.lang && LANGS.includes(o.lang) ? o.lang : (LANGS.includes(lang) ? lang : 'en');
  const M = (m) => m[L] ?? m.en;
  if (o.lang !== null && !LANGS.includes(o.lang)) { log(`⚠️  --lang not recognized: ${o.lang} (available: ${LANGS.join(', ')})`); return 1; }
  if (!Object.hasOwn(FLAGS, o.sub ?? '')) { log(M(T.usage)); return o.sub === null && args.includes('--help') ? 0 : 1; }
  if (o.bad !== null) { log(M(T.badFlag(o.bad, o.sub))); log(M(T.usage)); return 1; }
  const allowed = FLAGS[o.sub];
  const stray = args.find((a) => a.startsWith('-') && !allowed.some((f) => (f.endsWith('=') ? a.startsWith(f) : a === f)));
  if (stray) { log(M(T.badFlag(stray, o.sub))); log(M(T.usage)); return 1; }
  if (o.badDays !== null) { log(M(T.badDays(o.badDays))); return 1; }
  if (o.sub === 'similar' && !o.name) { log(M(T.needName)); return 1; }

  if (o.sub === 'forget') {
    const base = fleetBase(env);
    if (base === null) { log(M(T.noHome)); return 1; }
    const r = forgetTrips({ base, cwd, dry: o.dry, log, M });
    if ((r.state === 'ok' || r.state === 'missing') && r.files === 0) log(M(T.forgetNone(r.dir)));
    return r.state === 'in-repo' || r.state === 'link' ? 1 : 0;
  }

  const file = join(cwd, ...TRAPS_REL.split('/'));
  let text;
  try { text = existsSync(file) ? readFileSync(file, 'utf8') : null; } catch { text = null; }
  if (text === null) {
    if (o.json) log(JSON.stringify({ version: 1, error: 'no-traps', file: TRAPS_REL }));
    else log(M(T.noTraps(TRAPS_REL)));
    return 1;
  }
  const entries = parseTraps(text);
  if (o.sub === 'stats') return stats({ o, entries, M, log, cwd, env, now });
  if (o.sub === 'rules') return rulesCmd({ o, entries, M, log, cwd });
  if (o.sub === 'export') return exportCmd({ o, entries, M, log, cwd });
  if (o.text === null) {
    const got = await readStdinText({ stdin });
    if (got === null && stdin && !stdin.isTTY) process.stderr.write(`${M(T.stdinWait)}\n`);
    o.text = got ?? '';
  }
  return similar({ o, entries, M, log });
}

function similar({ o, entries, M, log }) {
  const q = { name: o.name, tags: o.tags, paths: o.paths, commands: o.commands, text: o.text };
  const cands = findSimilar(entries, q);
  if (o.json) {
    log(JSON.stringify({
      version: 1, file: TRAPS_REL, threshold: SIMILAR_THRESHOLD, checked: entries.length, query: q,
      candidates: cands.map((c) => ({
        name: c.entry.name, status: c.entry.status, confidence: c.entry.confidence, score: c.score, sameName: c.sameName, reasons: c.reasons,
        supersededBy: c.entry.supersededBy || null,
      })),
    }));
    return 0;
  }
  if (!cands.length) { log(M(T.simNone(o.name, SIMILAR_THRESHOLD, entries.length))); return 0; }
  log(M(T.simHead(cands.length, o.name, SIMILAR_THRESHOLD, entries.length)));
  for (const c of cands) {
    const e = c.entry;
    const st = isActive(e) ? `${e.status} · ${e.confidence}` : `${M(T.superseded)}${e.supersededBy ? ` → ${e.supersededBy}` : ''}`;
    log(`  ${c.score.toFixed(2)}  ${e.name}  [${st}]`);
    const why = [];
    if (c.sameName) why.push(`⚠️  ${M(T.sameName)}`);
    for (const k of ['name', 'tags', 'paths', 'commands', 'words']) if (c.reasons[k].length) why.push(`${M(T.rs[k])}: ${c.reasons[k].join(', ')}`);
    if (why.length) log(`        ${why.join(' · ')}`);
  }
  log('');
  log(M(T.choose));
  return 0;
}

/**
 * Per active entry: sessions = how many of this repo's sessions tripped it (a session counts once per entry), last
 * trip = the latest of those sessions' first-match times. --days=N admits a (session, entry) pair only when its time
 * lies in the last N days; the printed range spans the admitted times only.
 */
/** Active entries' `paths` globs that match no file git tracks in `cwd` — the anchor went stale (moved, renamed or
 *  deleted), so the entry can no longer trip and may no longer apply. A path outside the repo (absolute or `~`) is never
 *  judged. null when `cwd` is not a git work tree (nothing to compare with). */
export function deadAnchors(entries, cwd) {
  let tracked;
  try {
    tracked = execFileSync('git', ['-C', cwd, 'ls-files', '-z'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 })
      .split('\0').filter(Boolean);
  } catch { return null; }
  const out = new Map();
  for (const e of entries) {
    const dead = e.paths.filter((g) => !/^(\/|~)/.test(g) && !tracked.some((f) => globRegExp(g).test(f)));
    if (dead.length) out.set(e.name, dead);
  }
  return out;
}

/**
 * `superseded_by` pointers that lead nowhere: the name is not an entry in this file ('missing'), following the pointers
 * comes back to the same entry ('loop'), or the entry carrying the field is still active ('active'). A chain
 * (a → b → c) is fine, and so is a superseded entry without the field — its replacement may be a record, or nothing.
 */
export function brokenSupersededBy(entries) {
  const byName = new Map(entries.map((e) => [e.name, e]));
  const out = [];
  for (const e of entries) {
    if (!e.supersededBy) continue;
    let reason = null;
    if (isActive(e)) reason = 'active';
    else if (!byName.has(e.supersededBy)) reason = 'missing';
    else {
      const seen = new Set([e.name]);
      for (let cur = byName.get(e.supersededBy); cur; cur = cur.supersededBy ? byName.get(cur.supersededBy) : undefined) {
        if (seen.has(cur.name)) { reason = 'loop'; break; }
        seen.add(cur.name);
      }
    }
    if (reason) out.push({ name: e.name, supersededBy: e.supersededBy, reason });
  }
  return out;
}

const ACTOR_RE = /^(?:[^\s/:]+\/\S+|[A-Za-z][A-Za-z0-9+.-]*:\S+)$/;
const KNOWN_STATUS = ['active', 'superseded', 'draft'];
/**
 * What is off in the status and in the provenance / trust / freshness fields (OKF §5, §7), over every entry:
 * [{ name, field, problem, value }]. problem: 'unknown-status' (not current, never hints), 'incomplete' (the item was
 * ignored: no `by`, `at` or `resource`), 'actor' (not `<tool>/<model>` or `<scheme>:<id>`), 'time' (not a date or a
 * date-time with an offset: a `verified` event then never counts and a `stale_after` is never fresh), 'before-change'
 * (every re-check is older than `generated.at`, so the entry reads as unverified — a fact to know, not a mistake),
 * 'uri' (`resource` is not a URI: it is not exported), 'no-check' (`check` names no CHECKS.md entry; judged only when
 * `checkNames`, the Set of entry names there, is given).
 */
export function fieldNotes(entries, checkNames = null) {
  const out = [];
  for (const e of entries) {
    const add = (field, problem, value = '') => out.push({ name: e.name, field, problem, value });
    const actor = (field, v) => { if (typeof v === 'string' && v && !ACTOR_RE.test(v)) add(field, 'actor', v); };
    const time = (field, v) => { if (typeof v === 'string' && v && parseOkfTime(v) === null) add(field, 'time', v); };
    if (!KNOWN_STATUS.includes(e.status)) add('status', 'unknown-status', e.status);
    for (const f of e.ignored) add(f, 'incomplete');
    if (e.generated) { actor('generated.by', e.generated.by); time('generated.at', e.generated.at); }
    e.verified.forEach((v, i) => { actor(`verified[${i}].by`, v.by); time(`verified[${i}].at`, v.at); });
    e.sources.forEach((x, i) => { actor(`sources[${i}].author`, x.author); time(`sources[${i}].last_modified`, x.last_modified); });
    time('stale_after', e.staleAfter);
    if (e.resource && !isUri(e.resource)) add('resource', 'uri', e.resource);
    if (e.check && checkNames !== null && !checkNames.has(e.check)) add('check', 'no-check', e.check);
    if (e.generated && e.verified.some((v) => parseOkfTime(v.at) !== null) && !currentVerified(e).length) add('verified', 'before-change', e.generated.at);
  }
  return out;
}

function stats({ o, entries, M, log, cwd, env, now }) {
  const active = entries.filter(isActive);
  const broken = brokenSupersededBy(entries);
  let checkNames = new Set();
  try { const p = join(cwd, ...CHECKS_REL.split('/')); if (existsSync(p)) checkNames = new Set(parseChecks(readFileSync(p, 'utf8')).map((c) => c.name)); } catch {}
  const notes = fieldNotes(entries, checkNames);
  const dir = tripsDir(env);
  // Trips from the mod (Claude Code) and hint records from the trap check hook (Claude Code and Codex), merged per
  // session: the mod's trip file and the hook's record of the same Claude Code session count as one session
  const sessions = new Map();
  const hintDir = dir === null ? null : `${dirname(dir)}/hints`;
  for (const f of [...tripFilesFor(dir, cwd).map((f) => ({ ...f, key: `claude:${f.sessionId}` })), ...hintFilesFor(hintDir, cwd)]) {
    const cur = sessions.get(f.key);
    if (!cur) { sessions.set(f.key, { name: f.key, trips: new Map(f.trips) }); continue; }
    for (const [n, at] of f.trips) if (!cur.trips.has(n) || Date.parse(at) < Date.parse(cur.trips.get(n))) cur.trips.set(n, at);
  }
  const files = [...sessions.values()];
  const tripData = files.length > 0;
  const cutoff = o.days === null ? null : now - o.days * DAY_MS;
  const per = new Map(); // name → { sessions, last }
  let from = null, to = null;
  const contributing = new Set();
  for (const f of files) {
    for (const [name, at] of f.trips) {
      const t = Date.parse(at);
      if (cutoff !== null && t < cutoff) continue;
      const cur = per.get(name) ?? { sessions: 0, last: null };
      cur.sessions++;
      if (cur.last === null || t > Date.parse(cur.last)) cur.last = at;
      per.set(name, cur);
      contributing.add(f.name);
      if (from === null || t < Date.parse(from)) from = at;
      if (to === null || t > Date.parse(to)) to = at;
    }
  }
  const dead = deadAnchors(active, cwd);
  const rows = active.map((e) => {
    const p = per.get(e.name);
    return {
      name: e.name, confidence: e.confidence, discovered: e.discovered || null, anchored: hasMatchers(e),
      paths: e.paths.length, commands: e.commands.length,
      sessions: tripData ? (p?.sessions ?? 0) : null, lastTrip: p?.last ?? null,
      deadPaths: dead ? (dead.get(e.name) ?? []) : null,
      trust: trustTier(e), verified: e.verified.length, generatedBy: e.generated?.by ?? null,
      staleAfter: e.staleAfter || null, stale: isStale(e, now),
      resource: e.resource || null, check: e.check || null,
    };
  });
  const tier = (t) => rows.filter((r) => r.trust === t).length;
  const anchored = rows.filter((r) => r.anchored).length;
  const counts = {
    active: rows.length, anchored, unanchored: rows.length - anchored,
    anchoredNeverTripped: tripData ? rows.filter((r) => r.anchored && !r.sessions).length : null,
    deadAnchors: dead ? rows.filter((r) => r.deadPaths.length).length : null,
    brokenSupersededBy: broken.length,
    humanReviewed: tier('human-reviewed'), machineConfirmed: tier('machine-confirmed'), unverified: tier('unverified'),
    stale: rows.filter((r) => r.stale).length, fieldNotes: notes.length,
  };
  if (o.json) {
    log(JSON.stringify({
      version: 1, file: TRAPS_REL, repo: cwd, dir, tripData, days: o.days, sessions: contributing.size, sessionFiles: files.length,
      range: from && to ? { from, to } : null, counts, entries: rows, brokenSupersededBy: broken, fieldNotes: notes,
      notes: ['sessions = sessions that tripped the entry (once per session); only Edit/Write paths and Bash command prefixes count',
        'trip data from Claude Code and Codex sessions (the trap check hook, and the mod\'s tripwire when installed); Antigravity/Gemini never record trips',
        'unanchored entries can never trip by design'],
    }));
    return 0;
  }
  log(M(T.statsHead(TRAPS_REL, rows.length)));
  const nameW = Math.min(64, Math.max(width(M(T.col.name)), ...rows.map((r) => width(r.name)))) + 2;
  const anchorOf = (r) => (r.paths && r.commands ? 'paths+commands' : r.paths ? 'paths' : r.commands ? 'commands' : '—');
  const head = [wpad(M(T.col.name), nameW), wpad(M(T.col.conf), 12), wpad(M(T.col.disc), 12), wpad(M(T.col.anchor), 16)];
  if (tripData) head.push(wpad(M(T.col.sessions), 12), M(T.col.last));
  log(`  ${head.join('').trimEnd()}`);
  for (const r of rows) {
    const cells = [wpad(clip(r.name, nameW - 2), nameW), wpad(r.confidence, 12), wpad(r.discovered ?? '–', 12), wpad(anchorOf(r), 16)];
    if (tripData) cells.push(wpad(String(r.sessions), 12), localDay(r.lastTrip));
    log(`  ${cells.join('').trimEnd()}`);
  }
  log('');
  log(M(T.summary(counts, o.days)));
  // the re-check line only when the registry uses those fields at all: "20 unverified" would read as a verdict otherwise
  if (rows.some((r) => r.verified || r.generatedBy || r.staleAfter)) log(M(T.trustSummary(counts)));
  for (const r of rows) if (r.deadPaths?.length) log(M(T.deadAnchor(r.name, r.deadPaths.join(', '))));
  for (const b of broken) log(M(T.brokenPointer(b.name, b.supersededBy, b.reason)));
  for (const r of rows) if (r.stale && parseOkfTime(r.staleAfter) !== null) log(M(T.staleEntry(r.name, r.staleAfter)));
  for (const n of notes) log(M(T.fieldNote(n)));
  if (!tripData) log(M(T.noData(dir)));
  else if (from && to) log(M(T.range(contributing.size, localDay(from), localDay(to), o.days)));
  else log(M(T.rangeEmpty(files.length, o.days)));
  log(M(T.noteSource));
  log(M(T.noteUnanchored));
  return 0;
}
