// Packages the built extension as a ready-to-load .zip:
//   dist/getdiff-extension.zip            — served by the web app ("Download extension")
//   release/getdiff-extension-v<ver>.zip  — for attaching to a GitHub release
// Files sit at the zip root, so "Extract All" on Windows / double-click on
// macOS yields a single folder you can pick in chrome://extensions → Load unpacked.
import JSZip from 'jszip';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ROOT, c, pkg } from './lib/env.mjs';

const src = join(ROOT, 'dist-extension');
if (!existsSync(join(src, 'manifest.json'))) {
  console.error(c.red('✗ dist-extension/ not built yet — run `npm run build:all` first.'));
  process.exit(1);
}

const zip = new JSZip();
const add = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) add(p);
    else zip.file(relative(src, p).split('\\').join('/'), readFileSync(p));
  }
};
add(src);

const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } });
const outputs = [join(ROOT, 'dist', 'getdiff-extension.zip'), join(ROOT, 'release', `getdiff-extension-v${pkg.version}.zip`)];
for (const out of outputs) {
  mkdirSync(join(out, '..'), { recursive: true });
  writeFileSync(out, buf);
}
console.log(`✓ Extension packaged (${(buf.length / 1024).toFixed(0)} KB): ${outputs.map((o) => relative(ROOT, o)).join(', ')}`);
