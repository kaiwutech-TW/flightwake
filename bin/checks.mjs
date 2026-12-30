/**
 * `.flightwake/CHECKS.md` — the registry of commands a repo sanctions for checking itself (experimental): each entry is
 * an OKF Attested Computation (OKF v0.3 §10) kept in flightwake's one-file form. Same entry shape as TRAPS.md
 * (frontmatter, then a body), read by the same core, so `status`, `tags`, `generated`, `verified`, `stale_after` and
 * `sources` mean what they mean there. On top of those:
 *   runtime: argv                        how the computation runs (bin/okf/argv-core.mjs); other runtimes are exported, never run
 *   parameters:                          the values a caller may supply, `{ name, type, required }` each (§10.2)
 *     - { name: suite, type: string, required: true }
 *   expect: { exit: 0, output: "…" }     when a run counts as a pass (default: exit 0) — flightwake's own key
 * and in the body a `Computation` heading (any level) followed by one fenced block holding ONE command line.
 * Pure: text in, entries and concept text out. `bin/check.mjs` runs entries; `traps export --okf` writes them out.
 */
import { parseTraps, parseFlatYaml, readField } from '../mods/flightwake/hooks/lib/traps-core.mjs';
import { CONCEPT_TYPE, RECEIPT_FIELDS, RUNTIME, findComputation, readContract } from './okf/argv-core.mjs';
import { OKF_MARK, OKF_STATUS, jsonFlow, okfClean, provenanceLines, yamlList, yamlStr } from './okf-emit.mjs';

export const CHECKS_REL = '.flightwake/CHECKS.md';
export const OKF_REFS_DIR = 'references/flightwake';
export const OKF_REF_FILES = ['argv-core.mjs', 'run-argv.mjs', 'attest-argv.mjs'];

const isMap = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const asList = (v) => (v === undefined || v === null || v === '' ? [] : Array.isArray(v) ? v : [v]);

/** Entries in file order: a TRAPS-core entry plus { runtime, parameters, expect, description, hasComputation, bad }. */
export function parseChecks(text) {
  return parseTraps(text).map((e) => {
    const fm = parseFlatYaml(e.frontmatter);
    const bad = [];
    const parameters = [];
    asList(readField(e.frontmatter, 'parameters')).forEach((p, i) => {
      if (isMap(p) && typeof p.name === 'string' && /^[A-Za-z_][\w-]*$/.test(p.name) && typeof p.type === 'string' && p.type && !parameters.some((x) => x.name === p.name)) {
        parameters.push({ name: p.name, type: p.type, required: p.required === 'true' || p.required === true });
      } else bad.push(`parameters[${i}]`);
    });
    const raw = readField(e.frontmatter, 'expect');
    let expect = null;
    if (isMap(raw)) {
      expect = {};
      if (raw.exit !== undefined && raw.exit !== '') { if (/^\d{1,3}$/.test(String(raw.exit)) && Number(raw.exit) <= 255) expect.exit = Number(raw.exit); else bad.push('expect.exit'); }
      if (typeof raw.output === 'string' && raw.output) expect.output = raw.output; else if (raw.output !== undefined && raw.output !== '') bad.push('expect.output');
    } else if (raw !== undefined && raw !== '') bad.push('expect');
    const prose = e.body.split(/\r?\n/).find((l) => l.trim() && !/^\s*(#|```|~~~)/.test(l)) ?? '';
    return {
      ...e,
      runtime: (fm.runtime ?? '').trim(),
      parameters,
      expect,
      description: okfClean(fm.description || prose),
      hasComputation: findComputation(e.body).text !== null,
      bad,
    };
  });
}

/**
 * A CHECKS.md entry as an OKF concept (`computations/<slug>.md`). The executor and the attester are named only for
 * the runtime this package can run; `body` is the entry's body, already rewritten by the caller where it wants links.
 */
export function checkConcept(e, { repo = '', body = e.body, refs = true } = {}) {
  const fm = [
    `type: ${CONCEPT_TYPE}`,
    `title: ${yamlStr(e.name)}`,
    ...(e.description ? [`description: ${yamlStr(e.description)}`] : []),
    ...(e.tags.length ? [`tags: ${yamlList(e.tags)}`] : []),
    `status: ${OKF_STATUS[e.status] ?? yamlStr(e.status)}`,
    ...(e.runtime ? [`runtime: ${/^[\w.-]+$/.test(e.runtime) ? e.runtime : yamlStr(e.runtime)}`] : []),
    ...(e.parameters.length ? [`parameters: ${jsonFlow(e.parameters)}`] : []),
    ...(refs && e.runtime === RUNTIME ? [
      'executor:',
      `  resource: /${OKF_REFS_DIR}/run-argv.mjs`,
      `  receipt: [${RECEIPT_FIELDS.join(', ')}]`,
      'attester:',
      `  resource: /${OKF_REFS_DIR}/attest-argv.mjs`,
    ] : []),
    ...provenanceLines(e, repo),
    `${OKF_MARK} ${yamlStr(`${CHECKS_REL}#${e.name}`)}`,
    ...(e.runtime === RUNTIME ? [`x-flightwake-expect: ${jsonFlow({ exit: e.expect?.exit ?? 0, ...(e.expect?.output ? { output: e.expect.output } : {}) })}`] : []),
  ];
  return `---\n${fm.join('\n')}\n---\n\n${body}\n`;
}

/** The contract of an entry, read back from the concept text it exports as — so a run here and a run from a bundle agree. */
export const checkContract = (e) => {
  const c = readContract(checkConcept(e));
  if (!c.problem && e.bad.length) { c.problem = e.bad[0].startsWith('expect') ? 'expect' : 'parameters'; c.detail = e.bad[0]; }
  return c;
};
