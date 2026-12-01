// Shared helpers for the one-command scripts (setup / start / verify / package).
// Plain Node, no dependencies, so they run before `npm install` has happened.
import { existsSync, readFileSync, statSync, readdirSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const isWindows = process.platform === 'win32';
export const npmCmd = isWindows ? 'npm.cmd' : 'npm';
export const npxCmd = isWindows ? 'npx.cmd' : 'npx';

const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (s) => (tty ? `\x1b[${code}m${s}\x1b[0m` : String(s));
export const c = { green: paint(32), red: paint(31), yellow: paint(33), cyan: paint(36), dim: paint(2), bold: paint(1) };

export const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

/** Vite 8 needs Node ^20.19 or >=22.12. */
export function checkNode() {
  const [maj, min] = process.versions.node.split('.').map(Number);
  const ok = (maj === 20 && min >= 19) || (maj === 22 && min >= 12) || maj > 22;
  return { ok, version: process.versions.node, need: '20.19+ or 22.12+' };
}

/** Packages listed in package.json that are missing from node_modules. */
export function missingDeps({ devOnly = false } = {}) {
  const names = [
    ...(devOnly ? [] : Object.keys(pkg.dependencies ?? {})),
    ...Object.keys(pkg.devDependencies ?? {}),
  ];
  return names.filter((n) => !existsSync(join(ROOT, 'node_modules', n, 'package.json')));
}

/** Packages the production build itself needs (everything else is test tooling). */
export const BUILD_CRITICAL = new Set([
  ...Object.keys(pkg.dependencies ?? {}),
  'vite',
  'typescript',
  '@vitejs/plugin-react',
  '@tailwindcss/vite',
  'tailwindcss',
  '@types/chrome',
  '@types/react',
  '@types/react-dom',
  '@types/node',
  '@types/jszip',
]);

/** True when package-lock.json is newer than the last install (someone pulled new deps). */
export function installIsStale() {
  const hidden = join(ROOT, 'node_modules', '.package-lock.json');
  if (!existsSync(hidden)) return true;
  return statSync(join(ROOT, 'package-lock.json')).mtimeMs > statSync(hidden).mtimeMs + 1000;
}

/** Newest mtime of any file under the given paths (relative to ROOT). */
export function newestMtime(paths) {
  let newest = 0;
  const visit = (p) => {
    if (!existsSync(p)) return;
    const st = statSync(p);
    if (st.isDirectory()) {
      for (const name of readdirSync(p)) if (name !== 'node_modules') visit(join(p, name));
    } else newest = Math.max(newest, st.mtimeMs);
  };
  for (const p of paths) visit(join(ROOT, p));
  return newest;
}

/** Is the build output older than the sources it is built from? */
export function buildIsStale() {
  const out = join(ROOT, 'dist-extension', 'manifest.json');
  if (!existsSync(join(ROOT, 'dist', 'index.html')) || !existsSync(out)) return true;
  const sources = newestMtime(['src', 'public', 'index.html', 'vite.config.ts', 'scripts/build-extension.mjs', 'package.json']);
  return sources > Math.min(statSync(join(ROOT, 'dist', 'index.html')).mtimeMs, statSync(out).mtimeMs);
}

/** Run a command with inherited output. Resolves to the exit code. */
export function run(cmd, args, opts = {}) {
  return new Promise((res) => {
    // Only Windows batch wrappers need a shell. Executables such as Node must
    // run directly so spaces in their paths and argument quoting stay intact.
    const child = spawn(cmd, args, { cwd: ROOT, stdio: 'inherit', shell: isWindows && /\.(cmd|bat)$/i.test(cmd), ...opts });
    child.on('exit', (code) => res(code ?? 1));
    child.on('error', () => res(1));
  });
}

/** Run a command quietly, capturing output (for the verify summary). */
export function runQuiet(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', shell: isWindows && /\.(cmd|bat)$/i.test(cmd), maxBuffer: 64 * 1024 * 1024, ...opts });
  return { code: r.status ?? 1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

/** Open a URL in the default browser (best effort). */
export function openBrowser(url) {
  const [cmd, args] = isWindows
    ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin'
      ? ['open', [url]]
      : ['xdg-open', [url]];
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true }).unref();
  } catch {
    /* no browser available (CI, SSH) — the URL is printed anyway */
  }
}

/** Is Playwright's Chromium installed? (Needed only for the browser test suites.) */
export function extensionChromiumExecutable() {
  if (process.env.GETDIFF_CHROMIUM) return process.env.GETDIFF_CHROMIUM;
  const local = join(ROOT, 'node_modules', '.cache', 'getdiff-chromium', 'chrome.exe');
  return isWindows && existsSync(local) ? local : undefined;
}

export function playwrightChromiumInstalled() {
  if (extensionChromiumExecutable()) return existsSync(extensionChromiumExecutable());
  if (process.env.GETDIFF_CHROMIUM) return existsSync(process.env.GETDIFF_CHROMIUM);
  const r = runQuiet(process.execPath, ['-e', "const {chromium}=require('playwright');process.stdout.write(chromium.executablePath())"]);
  return r.code === 0 && existsSync(r.out.trim());
}
