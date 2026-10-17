// One-time setup:  npm run setup   (add  -- --no-browsers  to skip the test browser download)
// Installs dependencies, the Playwright Chromium used by the browser test
// suites, and builds the web app + extension.
import { c, checkNode, npmCmd, npxCmd, run } from './lib/env.mjs';

const skipBrowsers = process.argv.includes('--no-browsers');
const step = (n, total, msg) => console.log(`\n${c.cyan(`[${n}/${total}]`)} ${c.bold(msg)}`);
const total = skipBrowsers ? 3 : 4;
let n = 0;

const node = checkNode();
step(++n, total, `Checking Node.js (found ${node.version})`);
if (!node.ok) {
  console.error(c.red(`✗ getdiff needs Node ${node.need}. Install the current LTS from https://nodejs.org, then re-run.`));
  process.exit(1);
}
console.log(c.green('✓ Node version OK'));

step(++n, total, 'Installing dependencies (npm install)');
if ((await run(npmCmd, ['install', '--no-fund', '--no-audit'])) !== 0) {
  console.error(c.red('✗ npm install failed — see the output above.'));
  process.exit(1);
}

if (!skipBrowsers) {
  step(++n, total, 'Installing the test browser (Playwright Chromium, ~150 MB, one time)');
  if ((await run(npxCmd, ['playwright', 'install', 'chromium'])) !== 0) {
    console.warn(c.yellow('! Could not install Chromium. The app still works; only `npm run verify` browser suites need it.'));
  }
}

step(++n, total, 'Building the web app and the extension');
if ((await run(npmCmd, ['run', 'build:all'])) !== 0) {
  console.error(c.red('✗ Build failed — see the output above.'));
  process.exit(1);
}

console.log(`
${c.green(c.bold('✓ getdiff is ready.'))}

  ${c.bold('npm start')}          open the app (production build, real security policy)
  ${c.bold('npm run dev')}        hot-reloading dev server for editing code
  ${c.bold('npm run verify')}     run every check: types, unit, builds, browser suites

  Browser extension: load the ${c.bold('dist-extension')} folder via chrome://extensions → Developer mode → Load unpacked
  (or use ${c.bold('release/getdiff-extension-v*.zip')}).
`);
