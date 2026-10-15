import { build } from 'vite';
import { resolve } from 'node:path';
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';

const rootDir = process.cwd();
const outDir = resolve(rootDir, 'dist-extension');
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

console.log('[getdiff] Building content scripts as standalone IIFEs…');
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

// Copy manifest.json and favicon
copyFileSync(resolve(rootDir, 'src/extension/manifest.json'), resolve(outDir, 'manifest.json'));
if (existsSync(resolve(rootDir, 'public/favicon.svg'))) {
  copyFileSync(resolve(rootDir, 'public/favicon.svg'), resolve(outDir, 'favicon.svg'));
}

console.log('✓ Successfully bundled standalone Manifest V3 extension to dist-extension/');
