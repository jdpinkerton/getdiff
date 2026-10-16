// End-to-end test: loads dist-extension/ into a real (headless) Chromium,
// serves a synthetic YouTube feed via request interception (no network, no
// real accounts), scrolls it, and checks the whole HUD → background → Side
// Panel pipeline.
//
//   npm run build:all
//   npx playwright install chromium   # once
//   npm run test:e2e
//
// Set GETDIFF_CHROMIUM=/path/to/chrome to use a specific Chromium binary.
// Note: branded Google Chrome ignores --load-extension; use Playwright's Chromium.
import { chromium } from 'playwright';
import { existsSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const EXT = resolve(process.argv[2] ?? 'dist-extension');
const SHOTS = process.argv[3] ? resolve(process.argv[3]) : null;
if (!existsSync(join(EXT, 'manifest.json'))) {
  console.error(`No built extension at ${EXT} — run \`npm run build:all\` first.`);
  process.exit(1);
}
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const shot = async (page, name) => SHOTS && page.screenshot({ path: join(SHOTS, `${name}.png`) });

// ---- Synthetic feed (all captions invented) --------------------------------
const BASE = [
  ['devlife_ana', 'Quiet quitting my software engineering job #burnout #techlife', false],
  ['rei', 'Hiking boots for Colorado trails #outdoors', true],
  ['codewithmo', 'Why every senior developer is burned out #programming', false],
  ['calm', 'Anxiety relief meditation in 10 minutes #mentalhealth', true],
  ['trailjunkie', 'Weekend camping escape from the Denver grind #hiking', false],
  ['fintok', 'How I paid off student loans on a tech salary #personalfinance', false],
  ['gymbro', 'Push pull legs split for desk workers #fitness', false],
  ['animeclips', 'Best anime of the season ranked #anime #manga', false],
  ['devlife_ana', 'Remote work layoffs again #techlayoffs', false],
  ['coursera', 'Upskill into AI engineering #career', true],
];
const CAPTIONS = [...BASE, ...BASE.map(([a, c, ad]) => [`${a}_2`, `${c} (part 2)`, ad])];
const FEED_HTML = `<!doctype html><html><head><title>mock feed</title></head>
<body style="margin:0;background:#0f0f0f;color:#eee;font:22px sans-serif">${CAPTIONS.map(
  ([author, cap, ad]) => `<ytd-rich-item-renderer style="display:block;box-sizing:border-box;height:100vh;padding:40px;border-bottom:1px solid #333">
    <div style="width:560px;height:320px;background:#222;border-radius:12px;margin-bottom:16px"></div>
    <div id="video-title">${cap}</div>
    <ytd-channel-name><div id="text" style="color:#aaa;font-size:16px">${author}</div></ytd-channel-name>
    ${ad ? '<span class="badge-style-type-ad">Sponsored</span>' : ''}
  </ytd-rich-item-renderer>`,
).join('')}<div style="height:100vh"></div></body></html>`;

// ---- Browser ----------------------------------------------------------------
const userDataDir = mkdtempSync(join(tmpdir(), 'getdiff-e2e-'));
const ctx = await chromium.launchPersistentContext(userDataDir, {
  ...(process.env.GETDIFF_CHROMIUM ? { executablePath: process.env.GETDIFF_CHROMIUM } : { channel: 'chromium' }),
  headless: true,
  viewport: { width: 1280, height: 800 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
const pageErrors = [];
const watch = (p, label) => p.on('pageerror', (e) => pageErrors.push(`[${label}] ${e.message}`));
await ctx.route('https://www.youtube.com/**', (route) =>
  route.fulfill({ status: 200, contentType: 'text/html', body: FEED_HTML }),
);

let sw = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker', { timeout: 10000 }));
const extId = new URL(sw.url()).host;
const getSw = async () => ctx.serviceWorkers().find((w) => w.url().includes(extId)) ?? ctx.waitForEvent('serviceworker');

// Headless Chromium doesn't paint non-focused pages on its own, and
// IntersectionObserver only evaluates on painted frames — so force a frame
// after each scroll, as a real screen would.
async function scrollOnce(page) {
  await page.evaluate(() => window.scrollBy(0, window.innerHeight));
  await page.screenshot();
}
async function scrollItems(page, n, dwellMs = 900) {
  for (let i = 0; i < n; i++) {
    await page.waitForTimeout(dwellMs);
    await scrollOnce(page);
  }
  await page.waitForTimeout(400);
}
let activeFeed = null; // page to keep painting while polling
async function until(fn, timeoutMs = 5000) {
  const end = Date.now() + timeoutMs;
  let v = await fn();
  while (!v && Date.now() < end) {
    if (activeFeed && !activeFeed.isClosed()) await activeFeed.screenshot().catch(() => {});
    await new Promise((r) => setTimeout(r, 200));
    v = await fn();
  }
  return v;
}
const hudText = (page) =>
  page.evaluate(() => {
    const root = document.getElementById('getdiff-hud-host')?.shadowRoot;
    if (!root) return '';
    return [...root.children]
      .filter((e) => e.tagName !== 'STYLE')
      .map((e) => e.textContent)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  });
const hudClick = (page, id) =>
  page.evaluate((id) => document.getElementById('getdiff-hud-host').shadowRoot.getElementById(id).click(), id);
const stored = async () =>
  (await getSw()).evaluate(
    async () => (await chrome.storage.local.get('getdiff.recentEvents'))['getdiff.recentEvents']?.length ?? 0,
  );

try {
  // ---- 0. Manifest / Side Panel registration
  check('Service worker registered', Boolean(extId), extId);
  const opts = await sw.evaluate(async () => {
    try {
      return await chrome.sidePanel.getOptions({});
    } catch (e) {
      return { error: String(e) };
    }
  });
  check('Side Panel registered', opts.enabled === true && /index\.html/.test(opts.path ?? ''), JSON.stringify(opts));
  const behavior = await sw.evaluate(() => chrome.sidePanel.getPanelBehavior());
  check('Toolbar icon opens Side Panel', behavior.openPanelOnActionClick === true);

  // ---- 1. In-page HUD
  const feed = await ctx.newPage();
  activeFeed = feed;
  watch(feed, 'feed');
  await feed.goto('https://www.youtube.com/');
  await feed.waitForTimeout(800);
  await feed.screenshot(); // first painted frame → first item registers as on-screen
  check('HUD mounts in Shadow DOM', await feed.evaluate(() => Boolean(document.getElementById('getdiff-hud-host')?.shadowRoot)));
  await scrollItems(feed, 4);
  await until(async () => (await stored()) >= 4);
  let n = await stored();
  check('Background buffers scrolled-past items', n >= 4, `stored=${n}`);
  let t = await hudText(feed);
  check('HUD pill counts captured items', new RegExp(`getdiff\\s*${n}\\b`).test(t), t.slice(0, 90));
  await shot(feed, '1-hud-pill');

  // ---- 2. Side Panel (rendered as a narrow extension tab: headless can't show browser chrome)
  const panel = await ctx.newPage();
  watch(panel, 'panel');
  await panel.setViewportSize({ width: 400, height: 900 });
  await panel.goto(`chrome-extension://${extId}/index.html?mode=sidepanel`);
  const streamCount = async () => {
    const m = (await panel.evaluate(() => document.body.innerText)).match(/Feed Stream \((\d+)\)/);
    return m ? Number(m[1]) : -1;
  };
  let sc = await until(async () => ((await streamCount()) === n ? n : 0));
  check('Side Panel receives buffered history on open', sc === n, `Feed Stream (${await streamCount()}), buffer ${n}`);
  await panel.bringToFront();
  await panel.waitForTimeout(500);
  await shot(panel, '2-sidepanel-profile');

  await feed.bringToFront();
  await scrollItems(feed, 2);
  await until(async () => (await stored()) >= n + 2);
  n = await stored();
  sc = await until(async () => ((await streamCount()) === n ? n : 0));
  check('Side Panel receives live events', sc === n, `Feed Stream (${await streamCount()}), buffer ${n}`);

  await panel.reload();
  await panel.waitForTimeout(2500);
  sc = await streamCount();
  check('Re-opening Side Panel does not duplicate events', sc === n, `Feed Stream (${sc}), buffer ${n}`);
  await panel.bringToFront();
  await panel.getByRole('button', { name: /Feed Stream/ }).click();
  await panel.waitForTimeout(600);
  await shot(panel, '3-sidepanel-stream');

  // ---- 3. Expanded HUD drawer
  await feed.bringToFront();
  await hudClick(feed, 'gd-expand-btn');
  await feed.waitForTimeout(300);
  t = await hudText(feed);
  check('HUD expands into Shadow Profile drawer', /Inferred Targeting Signals/.test(t));
  await shot(feed, '4-hud-drawer');
  await hudClick(feed, 'gd-tab-stream');
  await feed.waitForTimeout(300);
  await shot(feed, '5-hud-stream');

  // ---- 4. Reset propagates everywhere and does not resurrect history
  await hudClick(feed, 'gd-clear');
  check('Reset clears background buffer', await until(async () => (await stored()) === 0), `stored=${await stored()}`);
  await feed.waitForTimeout(900);
  await scrollOnce(feed);
  await until(async () => (await stored()) > 0);
  check('After Reset, buffer restarts at 1 (no stale history)', (await stored()) === 1, `stored=${await stored()}`);
  const badge = await (await getSw()).evaluate(() => chrome.action.getBadgeText({}));
  check('Toolbar badge restarts after Reset', badge === '1', `badge="${badge}"`);
  sc = await until(async () => ((await streamCount()) === 1 ? 1 : 0));
  check('Reset starts a fresh Side Panel session', sc === 1, `Feed Stream (${await streamCount()})`);

  // ---- 5. Cross-tab HUD sync
  const feed2 = await ctx.newPage();
  watch(feed2, 'feed2');
  await feed2.goto('https://www.youtube.com/second-tab');
  await feed2.waitForTimeout(1200);
  await feed2.screenshot();
  await scrollOnce(feed2);
  const synced = await until(async () => /Reset \(2\)|getdiff\s*2\b/.test(await hudText(feed)));
  check('HUD in one tab reflects items captured in another tab', synced, `stored=${await stored()}`);
  await feed2.close();
  await feed.bringToFront();

  // ---- 6. MV3 service-worker teardown must not lose the buffer
  const before = await stored();
  const browserCdp = await ctx.browser()?.newBrowserCDPSession?.();
  let stopped = false;
  if (browserCdp) {
    const { targetInfos } = await browserCdp.send('Target.getTargets');
    const target = targetInfos.find((x) => x.type === 'service_worker' && x.url.includes(extId));
    if (target) {
      await browserCdp.send('Target.closeTarget', { targetId: target.targetId });
      stopped = true;
    }
  } else {
    const cdp = await ctx.newCDPSession(feed);
    await cdp.send('ServiceWorker.enable');
    await cdp.send('ServiceWorker.stopAllWorkers');
    stopped = true;
  }
  await feed.waitForTimeout(800);
  await scrollOnce(feed);
  await feed.waitForTimeout(1200);
  sw = await getSw();
  const after = await until(async () => {
    const n = await stored();
    return n > before ? n : 0;
  });
  check('Buffer survives service-worker teardown + wake', stopped && after === before + 1, `before=${before} after=${after}`);

  // ---- 7. Full-tab dashboard
  const full = await ctx.newPage();
  watch(full, 'full');
  await full.goto(`chrome-extension://${extId}/index.html?mode=full`);
  await full.waitForTimeout(1500);
  check('Full-tab dashboard renders', /Live Mode/.test(await full.evaluate(() => document.body.innerText)));
  await shot(full, '6-full-tab');

  check('No uncaught page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
} finally {
  await ctx.close();
  rmSync(userDataDir, { recursive: true, force: true });
}

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} end-to-end checks passed`);
process.exit(failed ? 1 : 0);
