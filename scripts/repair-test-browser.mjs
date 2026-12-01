// Work around Windows side-by-side activation failures specific to a browser's install path.
// Copies the official installed browser unchanged; does not alter registry, ACLs or security settings.
import { chromium } from 'playwright';
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ROOT, isWindows } from './lib/env.mjs';
if (!isWindows) { console.log('This repair is only needed for Windows error 14001.'); process.exit(0); }
const source = dirname(chromium.executablePath());
if (!existsSync(join(source, 'chrome.exe'))) throw new Error('Install the browser first: npx playwright install chromium');
const target = join(ROOT, 'node_modules', '.cache', 'getdiff-chromium');
mkdirSync(dirname(target), { recursive: true });
cpSync(source, target, { recursive: true });
console.log('Official Chromium copied to the ignored project cache. Run npm run test:e2e to verify.');
