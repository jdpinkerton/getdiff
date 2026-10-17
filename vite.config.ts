import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

/**
 * Zero-Trust Content-Security-Policy.
 *
 * The browser blocks every connection / image / script / frame / form target
 * outside this allowlist. The only external hosts are the public open-weight
 * model mirrors WebLLM downloads from (Hugging Face + its CDN, GitHub raw for
 * the compiled model libraries). Keep in sync with MODEL_HOST_PATTERNS in
 * src/shared/networkMonitor.ts.
 *
 * Delivered two ways:
 *  - <meta http-equiv> in index.html: works on any static host, covers the page.
 *  - HTTP header (dev + preview servers): also covers Web Workers, which a meta
 *    tag cannot reach. Production hosts must send the same header (a
 *    `_headers` file is generated into dist/ at build time).
 *
 * script-src keeps 'unsafe-eval' / 'wasm-unsafe-eval' because the WebLLM/TVM
 * runtime compiles WebAssembly and generated code; remote script origins are
 * still blocked, and any script that runs is still bound by connect-src.
 */
const MODEL_HOSTS = [
  'https://huggingface.co',
  'https://*.huggingface.co',
  'https://*.hf.co',
  'https://raw.githubusercontent.com',
];

export function buildCsp(dev: boolean): string {
  const connect = ["'self'", ...MODEL_HOSTS];
  if (dev) connect.push('ws://localhost:*', 'ws://127.0.0.1:*'); // Vite HMR socket
  return [
    "default-src 'self'",
    `connect-src ${connect.join(' ')}`,
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:",
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self' data:",
    "object-src 'none'",
    "frame-src 'none'",
    "form-action 'none'",
    "base-uri 'self'",
  ].join('; ');
}

function zeroTrustCsp(): Plugin {
  let dev = false;
  return {
    name: 'getdiff-zero-trust-csp',
    configResolved(config) {
      dev = config.command === 'serve';
    },
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: buildCsp(dev) },
          injectTo: 'head-prepend',
        },
      ];
    },
    generateBundle() {
      // Static-host header file (Netlify / Cloudflare Pages format) so the
      // policy also reaches Web Workers in production.
      this.emitFile({
        type: 'asset',
        fileName: '_headers',
        source: `/*\n  Content-Security-Policy: ${buildCsp(false)}\n`,
      });
    },
  };
}

export default defineConfig({
  // Relative asset URLs: the same build works at a domain root, under a
  // sub-path (GitHub Pages: /getdiff/), and inside the extension.
  base: './',
  plugins: [zeroTrustCsp(), react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { headers: { 'Content-Security-Policy': buildCsp(true) } },
  preview: { headers: { 'Content-Security-Policy': buildCsp(false) } },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 7000, // WebLLM runtime is large but lazy-loaded
  },
});
