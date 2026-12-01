// npm run verify — every check CI runs, with a readable summary.
//   --quick   skip the two browser suites (no Chromium needed)
import { c, missingDeps, npmCmd, playwrightChromiumInstalled, runQuiet } from './lib/env.mjs';

const quick = process.argv.includes('--quick');
const missing = missingDeps();
if (missing.length) {
  console.error(c.red(`✗ Missing packages: ${missing.join(', ')} — run ${c.bold('npm run setup')} first.`));
  process.exit(1);
}
const haveChromium = quick ? false : playwrightChromiumInstalled();

const node = process.execPath;
const steps = [
  { name: 'Typecheck (app, config, tests)', cmd: npmCmd, args: ['run', 'typecheck'] },
  { name: 'Unit tests', cmd: npmCmd, args: ['test'], summary: /Tests\s+(\d+ passed[^\n]*)/ },
  { name: 'Build web app + extension', cmd: npmCmd, args: ['run', 'build:all'] },
  { name: 'Smoke: simulation & engine', cmd: node, args: ['scripts/smoke-test.mjs'] },
  { name: 'Smoke: GDPR parser', cmd: node, args: ['scripts/smoke-test-phase2.mjs'] },
  { name: 'Smoke: extension bundle', cmd: node, args: ['scripts/smoke-test-phase3.mjs'] },
  { name: 'Smoke: CSP & receipts', cmd: node, args: ['scripts/smoke-test-phase4.mjs'] },
  { name: 'E2E: extension in Chromium', cmd: node, args: ['scripts/e2e-extension.mjs'], browser: true, summary: /(\d+\/\d+) end-to-end checks passed/ },
  { name: 'E2E: web app in Chromium', cmd: node, args: ['scripts/e2e-webapp.mjs'], browser: true, summary: /(\d+\/\d+) web-app checks passed/ },
];

const rows = [];
let failed = 0;
for (const s of steps) {
  if (s.browser && !haveChromium) {
    rows.push([c.yellow('SKIP'), s.name, quick ? '--quick' : 'Chromium not installed — run `npm run setup`', '']);
    continue;
  }
  if (process.stdout.isTTY) process.stdout.write(`${c.dim('…')} ${s.name}\r`);
  const t0 = Date.now();
  const r = runQuiet(s.cmd, s.args);
  const secs = `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const detail = s.summary ? (r.out.match(s.summary)?.[1] ?? '') : '';
  if (r.code === 0) {
    rows.push([c.green('PASS'), s.name, detail, secs]);
  } else {
    failed++;
    rows.push([c.red('FAIL'), s.name, detail, secs]);
    const lines = r.out.split('\n');
    const failures = lines.filter((line) => /^✗|FAIL|Error:/.test(line));
    console.log(`\n${c.red(`── ${s.name} failed ──`)}\n${[...new Set([...failures, ...lines.slice(-40)])].join('\n')}\n`);
  }
}

const w = Math.max(...steps.map((s) => s.name.length));
console.log(`\n${c.bold('getdiff verify')}\n`);
for (const [status, name, detail, secs] of rows) console.log(`  ${status}  ${name.padEnd(w)}  ${c.dim(secs.padStart(6))}  ${detail}`);
const skipped = rows.filter((r) => r[0].includes('SKIP')).length;
console.log(
  `\n${failed ? c.red(`✗ ${failed} failed`) : c.green('✓ all checks passed')}${skipped ? c.yellow(`  (${skipped} skipped)`) : ''}\n`,
);
process.exit(failed ? 1 : 0);
