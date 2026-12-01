// Packages built outputs only. Does not publish, push, upload or create a release.
import JSZip from 'jszip';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ROOT, pkg } from './lib/env.mjs';

const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0');
if (tracked.some((path) => /^(exports|user export examples)\//i.test(path) || /\.(mbox|real\.zip)$/i.test(path))) {
  throw new Error('Private export material is tracked by Git. Remove it from the index before preparing a release.');
}
const release = join(ROOT, 'release');
mkdirSync(release, { recursive: true });
const extensionName = `getdiff-extension-v${pkg.version}.zip`;
const extension = readFileSync(join(release, extensionName));
const extensionZip = await JSZip.loadAsync(extension);
const allowedExtension = /^(assets\/|content\/|background\.js$|manifest\.json$|index\.html$|favicon\.svg$)/;
if (Object.values(extensionZip.files).some((entry) => !entry.dir && !allowedExtension.test(entry.name))) throw new Error('Unexpected file in extension package.');
const web = new JSZip();
function add(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) add(path);
    else {
      const relativePath = relative(join(ROOT, 'dist'), path).replaceAll('\\', '/');
      if (!/^(assets\/|index\.html$|favicon\.svg$|_headers$|getdiff-extension\.zip$)/.test(relativePath)) throw new Error('Unexpected file in web build.');
      web.file(relativePath, readFileSync(path));
    }
  }
}
add(join(ROOT, 'dist'));
const headers = readFileSync(join(ROOT, 'dist', '_headers'), 'utf8');
if (!headers.includes("connect-src 'self'") || !headers.includes("form-action 'none'")) throw new Error('Production CSP headers are missing.');
const webName = `getdiff-web-v${pkg.version}.zip`;
const webBytes = await web.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
writeFileSync(join(release, webName), webBytes);
writeFileSync(join(release, 'SHA256SUMS.txt'), [[extensionName, extension], [webName, webBytes]].map(([name, bytes]) => `${createHash('sha256').update(bytes).digest('hex')}  ${name}`).join('\n') + '\n');
console.log('Release boundaries checked. Web/extension review ZIPs and SHA-256 checksums are in release/. Nothing was published.');
