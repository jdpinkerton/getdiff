import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(rootDir, 'src'),
    },
  },
  build: {
    outDir: 'dist-extension',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: {
        background: resolve(rootDir, 'src/extension/background.ts'),
        'content/tiktok': resolve(rootDir, 'src/extension/content/tiktok.ts'),
        'content/youtube': resolve(rootDir, 'src/extension/content/youtube.ts'),
        'content/reddit': resolve(rootDir, 'src/extension/content/reddit.ts'),
        'content/bridge': resolve(rootDir, 'src/extension/content/bridge.ts'),
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        format: 'es',
      },
    },
  },
  plugins: [
    {
      name: 'copy-extension-manifest',
      closeBundle() {
        mkdirSync(resolve(rootDir, 'dist-extension'), { recursive: true });
        copyFileSync(
          resolve(rootDir, 'src/extension/manifest.json'),
          resolve(rootDir, 'dist-extension/manifest.json'),
        );
        console.log('[getdiff] Copied manifest.json to dist-extension/');
      },
    },
  ],
});
