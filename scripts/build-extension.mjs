import { build } from 'vite';
import { resolve } from 'node:path';
import { copyFileSync, cpSync, mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const rootDir = process.cwd();
const outDir = resolve(rootDir, 'dist-extension');
const webDistDir = resolve(rootDir, 'dist');
mkdirSync(outDir, { recursive: true });

console.log('[getdiff] Building background service worker (ES module)…');
await build({
  configFile: false,
  resolve: { alias: { '@': resolve(rootDir, 'src') } },
  build: {
    outDir,
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: resolve(rootDir, 'src/extension/background.ts'),
      output: {
        entryFileNames: 'background.js',
        format: 'es',
      },
    },
  },
});

console.log('[getdiff] Building content scripts (with In-Page HUD) as standalone IIFEs…');
const contentScripts = ['tiktok', 'youtube', 'reddit', 'bridge'];

for (const name of contentScripts) {
  await build({
    configFile: false,
    resolve: { alias: { '@': resolve(rootDir, 'src') } },
    build: {
      outDir: resolve(outDir, 'content'),
      emptyOutDir: false,
      target: 'es2022',
      rollupOptions: {
        input: resolve(rootDir, `src/extension/content/${name}.ts`),
        output: {
          entryFileNames: `${name}.js`,
          format: 'iife',
          name: `GetDiff_${name}`,
        },
      },
    },
  });
}

// Copy compiled web dashboard into dist-extension/ so Chrome Side Panel (index.html) works standalone
if (existsSync(resolve(webDistDir, 'index.html'))) {
  console.log('[getdiff] Bundling dashboard UI into dist-extension/ for native Chrome Side Panel…');
  let html = readFileSync(resolve(webDistDir, 'index.html'), 'utf8');
  // Remove 'unsafe-inline' and 'unsafe-eval' from script-src in the <meta> tag so Chrome MV3 extension_pages CSP accepts it cleanly
  html = html
    .replace(/&#39;unsafe-inline&#39;\s*&#39;unsafe-eval&#39;\s*/g, '')
    .replace(/'unsafe-inline'\s*'unsafe-eval'\s*/g, '');
  writeFileSync(resolve(outDir, 'index.html'), html, 'utf8');

  if (existsSync(resolve(webDistDir, 'assets'))) {
    cpSync(resolve(webDistDir, 'assets'), resolve(outDir, 'assets'), { recursive: true });
  }
}

// Copy manifest.json and favicon
copyFileSync(resolve(rootDir, 'src/extension/manifest.json'), resolve(outDir, 'manifest.json'));
if (existsSync(resolve(rootDir, 'public/favicon.svg'))) {
  copyFileSync(resolve(rootDir, 'public/favicon.svg'), resolve(outDir, 'favicon.svg'));
}

console.log('✓ Successfully bundled standalone Manifest V3 extension (Side Panel + In-Page HUD) to dist-extension/');
