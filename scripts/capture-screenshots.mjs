// Regenerates the web-app screenshots in docs/screenshots/ from a production build.
//   npm run build && node scripts/capture-screenshots.mjs
// (Extension screenshots come from `node scripts/e2e-extension.mjs dist-extension <dir>`.)
import { preview } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const OUT = resolve('docs/screenshots');
mkdirSync(OUT, { recursive: true });

const server = await preview({ preview: { port: 4179, strictPort: true }, logLevel: 'error' });
const browser = await chromium.launch(process.env.GETDIFF_CHROMIUM ? { executablePath: process.env.GETDIFF_CHROMIUM } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  // Keep the first-visit tour invite out of the README shots.
  await page.addInitScript(() => localStorage.setItem('getdiff.tourSeen', '1'));
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://localhost:4179/');
  // Let the simulated persona stream ~8 events so the profile has substance.
  await page.waitForTimeout(16000);
  await page.screenshot({ path: `${OUT}/dashboard.png`, animations: 'disabled' });

  await page.getByRole('button', { name: /Preview extension HUD/ }).click();
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${OUT}/hud-preview.png`, animations: 'disabled' });

  if (errors.length) throw new Error(`Page errors: ${errors.join(' | ')}`);
  console.log(`✓ Screenshots written to ${OUT}`);
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
