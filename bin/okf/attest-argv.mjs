// x-flightwake-source: flightwake bin/okf/attest-argv.mjs
/**
 * Attester for OKF Attested Computations with `runtime: argv` (see argv-core.mjs for what is checked).
 *
 *   node attest-argv.mjs <concept.md> <receipt.json | -> [--value=pass|fail] [--head=<commit>]
 *
 * Takes the receipt run-argv.mjs printed (a file, or `-` for stdin) and prints the verdict as JSON:
 * { "ok": true|false, "reason": null|"…", "details": { "result": "pass"|"fail", … } }.
 * --value is the result about to be shown: the verdict is not ok when the receipt gives the other one.
 * --head makes the verdict also require that the run was made at that commit with nothing uncommitted.
 * Exit 0: ok; 1: not ok; 2: bad usage or an unreadable file. Deterministic: no model, no network, only Node built-ins.
 */
import { readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { attest, readContract } from './argv-core.mjs';

export { attest };

const isMain = () => { try { return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; } };
if (isMain()) {
  const args = process.argv.slice(2);
  const pos = args.filter((a) => !a.startsWith('--'));
  const opt = (k) => { const a = args.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : null; };
  const value = opt('value');
  if (pos.length !== 2 || (value !== null && value !== 'pass' && value !== 'fail')) {
    process.stderr.write('usage: node attest-argv.mjs <concept.md> <receipt.json | -> [--value=pass|fail] [--head=<commit>]\n');
    process.exit(2);
  }
  let concept;
  let receipt;
  try { concept = readFileSync(pos[0], 'utf8'); } catch { process.stderr.write(`attest-argv: cannot read ${pos[0]}\n`); process.exit(2); }
  try { receipt = JSON.parse(readFileSync(pos[1] === '-' ? 0 : pos[1], 'utf8')); } catch { process.stderr.write(`attest-argv: ${pos[1]} is not readable JSON\n`); process.exit(2); }
  const verdict = attest(readContract(concept), receipt, { claimed: value, head: opt('head') });
  process.stdout.write(`${JSON.stringify(verdict, null, 2)}\n`);
  process.exit(verdict.ok ? 0 : 1);
}
