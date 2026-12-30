/**
 * Small writers shared by the OKF exporters (`traps export --okf` in traps.mjs, the CHECKS.md concepts in checks.mjs).
 * Pure: strings in, strings out. Frontmatter goes out one key per line, values as one-line YAML flow.
 */
export const OKF_VERSION = '0.3';
/** Every file an export writes carries this key (frontmatter) or word (a comment): only such files are ever replaced. */
export const OKF_MARK = 'x-flightwake-source:';
export const OKF_DESC_MAX = 200;
export const yamlStr = (s) => JSON.stringify(String(s));
export const yamlList = (xs) => `[${xs.map(yamlStr).join(', ')}]`;
const okfKey = (k) => (/^[A-Za-z_][\w-]*$/.test(k) ? k : yamlStr(k));
/** A parsed value back as a one-line YAML flow value: strings quoted, a whole-number `usage_count` left bare. */
export const okfValue = (v, key = '') => {
  if (Array.isArray(v)) return `[${v.map((x) => okfValue(x)).join(', ')}]`;
  if (typeof v === 'object' && v !== null) {
    const kv = Object.entries(v).map(([k, x]) => `${okfKey(k)}: ${okfValue(x, k)}`);
    return kv.length ? `{ ${kv.join(', ')} }` : '{}';
  }
  return key === 'usage_count' && /^\d+$/.test(String(v)) ? String(v) : yamlStr(v);
};
/** A value as one line of JSON (which is YAML flow too), for the keys a lone script reads back with JSON.parse. */
export const jsonFlow = (v) => JSON.stringify(v, null, 1).replace(/\n */g, ' ');
export const OKF_STATUS = { active: 'stable', superseded: 'deprecated', draft: 'draft' };
/** A URI: a scheme of two letters or more, then something (so `C:\dir` and `name: text` are not). */
export const isUri = (s) => /^[A-Za-z][A-Za-z0-9+.-]+:\S+$/.test(String(s ?? ''));
/** A URL stays; text with a space is already a descriptor; anything else is a file or commit in the repo, outside the bundle. */
export const okfResource = (repo, r) => (/\s/.test(r) || /^[A-Za-z][A-Za-z0-9+.-]+:/.test(r) ? r : `${repo} repository: ${r}`);
export const okfSlug = (name) => String(name).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
export const okfClean = (line) => {
  const s = String(line ?? '').replace(/^\*\*[^*]+\*\*\s*[::]?\s*/, '').replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/\[\^[^\]\s]+\]/g, '').replace(/\s+/g, ' ').trim();
  return s.length > OKF_DESC_MAX ? `${s.slice(0, OKF_DESC_MAX)}…` : s;
};
/** The provenance, trust and freshness families of an entry (OKF §5), as written: nothing is added. */
export const provenanceLines = (e, repo) => [
  ...(e.generated ? [`generated: ${okfValue(e.generated.at ? e.generated : { by: e.generated.by })}`] : []),
  ...(e.verified.length ? ['verified:', ...e.verified.map((v) => `  - ${okfValue(v)}`)] : []),
  ...(e.staleAfter ? [`stale_after: ${yamlStr(e.staleAfter)}`] : []),
  ...(e.sources.length ? ['sources:', ...e.sources.map((x) => `  - ${okfValue({ ...x, resource: okfResource(repo, x.resource) })}`)] : []),
  ...(e.sources.length && e.usageWindow ? [`usage_window: ${okfValue(e.usageWindow)}`] : []),
];
