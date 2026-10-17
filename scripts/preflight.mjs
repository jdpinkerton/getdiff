// Runs automatically before `npm run build` (prebuild). Fails fast with a
// readable message instead of a wall of TypeScript errors when dependencies
// are missing or out of date.
import { BUILD_CRITICAL, c, checkNode, installIsStale, missingDeps } from './lib/env.mjs';

const node = checkNode();
if (!node.ok) {
  console.error(c.red(`✗ Node ${node.version} is too old for this project (needs ${node.need}).`));
  console.error('  Install the current LTS from https://nodejs.org and try again.');
  process.exit(1);
}

const missing = missingDeps();
const critical = missing.filter((n) => BUILD_CRITICAL.has(n));
if (critical.length) {
  console.error(c.red(`✗ Missing packages needed to build: ${critical.join(', ')}`));
  console.error(`  Run ${c.bold('npm run setup')} (or ${c.bold('npm install')}) first.`);
  process.exit(1);
}
if (missing.length) {
  console.warn(c.yellow(`! Test tooling not installed (${missing.join(', ')}) — the build is fine, but run ${c.bold('npm install')} before running tests.`));
} else if (installIsStale()) {
  console.warn(c.yellow(`! package-lock.json changed since your last install — run ${c.bold('npm install')} if anything fails.`));
}
