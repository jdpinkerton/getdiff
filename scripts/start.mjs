// npm start — build if needed, serve the production build with the real
// Content-Security-Policy header, and open it in the default browser.
// Flags: --no-open (don't launch a browser), --port <n>
import { preview } from 'vite';
import { join } from 'node:path';
import { BUILD_CRITICAL, ROOT, buildIsStale, c, checkNode, missingDeps, npmCmd, openBrowser, run } from './lib/env.mjs';

const args = process.argv.slice(2);
const noOpen = args.includes('--no-open') || Boolean(process.env.CI);
const portArg = args.indexOf('--port');
const port = portArg >= 0 ? Number(args[portArg + 1]) : 4173;

const node = checkNode();
if (!node.ok) {
  console.error(c.red(`✗ Node ${node.version} is too old (needs ${node.need}). Install the LTS from https://nodejs.org.`));
  process.exit(1);
}

if (missingDeps().some((d) => BUILD_CRITICAL.has(d))) {
  console.log(c.cyan('Installing dependencies (first run)…'));
  if ((await run(npmCmd, ['install', '--no-fund', '--no-audit'])) !== 0) process.exit(1);
}

if (buildIsStale()) {
  console.log(c.cyan('Building the web app and extension (sources changed since the last build)…'));
  if ((await run(npmCmd, ['run', 'build:all'])) !== 0) process.exit(1);
}

const server = await preview({ root: ROOT, preview: { port, strictPort: false, open: false }, logLevel: 'warn' });
const url = server.resolvedUrls?.local?.[0] ?? `http://localhost:${port}/`;

console.log(`
${c.green(c.bold('getdiff is running'))}  ${c.dim('(production build · Zero-Trust CSP header active · Ctrl+C to stop)')}

  App                 ${c.bold(url)}
  60-second tour      ${c.bold(`${url}?tour`)}
  Extension folder    ${join(ROOT, 'dist-extension')}
                      ${c.dim('chrome://extensions → Developer mode → Load unpacked → pick that folder')}
`);
if (!noOpen) openBrowser(url);
