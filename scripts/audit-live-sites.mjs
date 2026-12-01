// Optional public-site read-only audit, outside CI. No login, clicks, votes or screenshots saved.
// Navigates to public platform pages using a temporary profile; prints aggregate coverage only.
import { chromium } from 'playwright';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { extensionChromiumExecutable } from './lib/env.mjs';

if (!process.argv.includes('--live')) { console.log('Use --live to check public YouTube, TikTok and Reddit pages. No account is used.'); process.exit(0); }
const profile = mkdtempSync(join(tmpdir(), 'getdiff-public-audit-'));
const executablePath = extensionChromiumExecutable();
const extension = resolve('dist-extension');
const context = await chromium.launchPersistentContext(profile, {
  ...(executablePath ? { executablePath } : { channel: 'chromium' }), headless: true,
  viewport: { width: 1280, height: 800 }, args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
try {
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const sites = [
    { site: 'youtube', url: 'https://www.youtube.com/results?search_query=hiking', selector: 'yt-lockup-view-model, ytd-video-renderer, ytd-rich-item-renderer' },
    { site: 'tiktok', url: 'https://www.tiktok.com/foryou', selector: '[data-e2e="recommend-list-item-container"], [data-e2e="feed-video"]' },
    { site: 'reddit', url: 'https://www.reddit.com/r/hiking/', selector: 'shreddit-post, shreddit-ad-post' },
  ];
  for (const { site, url, selector } of sites) {
    const page = await context.newPage();
    try {
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
      await page.waitForTimeout(3500);
      const elements = await page.locator(selector).count();
      const challenge = await page.evaluate(() => /captcha|access denied|verify you are human|blocked by network security/i.test(document.title + '\n' + document.body.innerText.slice(0, 1500)));
      if (elements && !challenge) {
        for (let i = 0; i < 3; i++) { await page.waitForTimeout(1200); await page.evaluate(() => scrollBy(0, innerHeight * 0.8)); await page.screenshot(); }
      }
      const captured = await worker.evaluate(async (platform) => ((await chrome.storage.local.get('getdiff.recentEvents'))['getdiff.recentEvents'] ?? []).filter((event) => event.platform === platform).length, site);
      console.log(JSON.stringify({ site, status: response?.status(), feedElements: elements, capturedEvents: captured, challenge }));
    } catch { console.log(JSON.stringify({ site, reachable: false, coverage: 'unverified' })); }
    await page.close();
  }
} finally { await context.close(); rmSync(profile, { recursive: true, force: true }); }
