// End-to-end test: loads dist-extension/ into a real (headless) Chromium,
// serves synthetic YouTube / TikTok / Reddit feeds via request interception
// (no network, no real accounts; markup mirrors each site's real structure —
// see e2e-fixtures.mjs), scrolls them, and checks the whole HUD → background →
// Side Panel pipeline plus every platform extractor.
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
import {
  REDDIT_HTML,
  REDDIT_ITEMS,
  TIKTOK_HTML,
  TIKTOK_ITEMS,
  YT_HOME_HTML,
  YT_HOME_ITEMS,
  YT_SEARCH_HTML,
  YT_SHORTS,
  ytShortsHtml,
} from './e2e-fixtures.mjs';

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
const html = (body, headers = {}) => ({ status: 200, contentType: 'text/html', body, headers });
// youtube.com enforces Trusted Types (verified Oct 2026); the mock does too, so
// any innerHTML string assignment in the content scripts fails here as it would there.
const YT_CSP = { 'content-security-policy': "require-trusted-types-for 'script'" };
await ctx.route('https://www.youtube.com/**', (route) => {
  const { pathname } = new URL(route.request().url());
  const short = pathname.match(/^\/shorts\/([\w-]+)/);
  if (short) return route.fulfill(html(ytShortsHtml(YT_SHORTS.find((s) => s.id === short[1]) ?? YT_SHORTS[0]), YT_CSP));
  if (pathname === '/results') return route.fulfill(html(YT_SEARCH_HTML, YT_CSP));
  return route.fulfill(html(YT_HOME_HTML, YT_CSP));
});
await ctx.route('https://www.tiktok.com/**', (route) => route.fulfill(html(TIKTOK_HTML)));
await ctx.route('https://www.reddit.com/**', (route) => route.fulfill(html(REDDIT_HTML)));

const isOurs = (w) => w.url().endsWith('/background.js');
let sw = ctx.serviceWorkers().find(isOurs) ?? (await ctx.waitForEvent('serviceworker', { predicate: isOurs, timeout: 10000 }));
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
const allEvents = async () =>
  (await getSw()).evaluate(
    async () => (await chrome.storage.local.get('getdiff.recentEvents'))['getdiff.recentEvents'] ?? [],
  );
/** Open a feed page, scroll past `n` items, and return the n new buffered events. */
async function captureFeed(url, n, dwellMs = 800) {
  const before = (await allEvents()).length;
  const p = await ctx.newPage();
  activeFeed = p;
  watch(p, new URL(url).hostname);
  await p.goto(url);
  await p.waitForTimeout(800);
  await p.screenshot();
  await scrollItems(p, n, dwellMs);
  await until(async () => (await allEvents()).length >= before + n);
  const evs = (await allEvents()).slice(before);
  return { page: p, evs };
}
const stored = async () =>
  (await getSw()).evaluate(
    async () => (await chrome.storage.local.get('getdiff.recentEvents'))['getdiff.recentEvents']?.length ?? 0,
  );

try {
  // ---- 0. Manifest / Side Panel registration
  check('Service worker registered', Boolean(extId), extId);
  // Right after the worker starts, extension APIs can still be binding; retry briefly.
  let opts = {};
  for (let i = 0; i < 15; i++) {
    opts = await sw.evaluate(async () => {
      try {
        return await chrome.sidePanel.getOptions({});
      } catch (e) {
        return { error: String(e) };
      }
    });
    if (!opts.error) break;
    await new Promise((r) => setTimeout(r, 200));
  }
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

  // ---- 7. Platform extractors against current real-world markup
  {
    const { page: p, evs } = await captureFeed('https://www.youtube.com/results?search_query=hiking', 3);
    const [video, ad, short] = evs;
    check('YouTube search: channel name not duplicated by hidden tooltip', video?.author === 'Trail Notes', JSON.stringify(video?.author));
    check(
      'YouTube search: standalone ad slot captured as sponsored with advertiser domain',
      ad?.sponsored === true &&
        ad?.advertiser === 'examplemountainresort.com' &&
        ad?.caption === 'Hiking in Winter Park Colorado — Your Rocky Mountain vacation starts here.',
      `${ad?.advertiser} · ${ad?.caption}`,
    );
    check(
      'YouTube search: Shorts lockup captured with title + hashtags',
      /friend/.test(short?.caption ?? '') && (short?.hashtags ?? []).includes('hiking'),
      `${short?.caption} [${short?.hashtags}]`,
    );
    await p.close();
  }
  {
    const evs = await allEvents();
    const home = evs.find((e) => e.caption.startsWith(YT_HOME_ITEMS[0][1].slice(0, 20)));
    check('YouTube home grid (yt-lockup-view-model): title and channel extracted', Boolean(home) || (await (async () => {
      const r = await captureFeed('https://www.youtube.com/', 1);
      await r.page.close();
      return r.evs[0]?.caption === YT_HOME_ITEMS[0][1] && r.evs[0]?.author === YT_HOME_ITEMS[0][0];
    })()));
  }
  {
    // Shorts player recycles one renderer: the URL + title change first and the
    // renderer's text catches up ~0.7 s later. Each short must be attributed correctly.
    const before = (await allEvents()).length;
    const p = await ctx.newPage();
    activeFeed = p;
    watch(p, 'shorts');
    await p.goto(`https://www.youtube.com/shorts/${YT_SHORTS[0].id}`);
    await p.waitForTimeout(1600);
    for (const next of YT_SHORTS.slice(1)) {
      await p.evaluate((s) => {
        history.pushState({}, '', `/shorts/${s.id}`);
        document.title = `${s.title} - YouTube`;
        setTimeout(() => {
          document.querySelector('yt-shorts-video-title-view-model').textContent = s.title;
          const a = document.querySelector('yt-reel-channel-bar-view-model a');
          a.textContent = `@${s.channel}`;
          a.setAttribute('href', `/@${s.channel}`);
        }, 700);
      }, next);
      await p.waitForTimeout(1600);
    }
    await p.evaluate(() => {
      history.pushState({}, '', '/');
      document.title = 'YouTube';
    });
    await until(async () => (await allEvents()).length >= before + YT_SHORTS.length);
    const evs = (await allEvents()).slice(before);
    const ok = YT_SHORTS.every((s, i) => evs[i]?.caption === s.title && evs[i]?.author === s.channel && evs[i]?.dwellMs >= 1000);
    check(
      'YouTube Shorts (single recycled renderer): every short captured with its own title, channel and dwell',
      ok && evs.length === YT_SHORTS.length,
      evs.map((e) => `${e.author}: ${e.caption.slice(0, 18)} ${(e.dwellMs / 1000).toFixed(1)}s`).join(' | '),
    );
    await p.close();
  }
  {
    const { page: p, evs } = await captureFeed('https://www.tiktok.com/foryou', TIKTOK_ITEMS.length);
    const ok = TIKTOK_ITEMS.every((it, i) => evs[i]?.author === it.handle && it.tags.every((t) => evs[i]?.hashtags.includes(t)));
    check('TikTok: author handle + hashtag links extracted for every item', ok, evs.map((e) => `${e.author}[${e.hashtags}]`).join(' '));
    check(
      'TikTok: like / save / sponsored detected',
      evs[0]?.interaction === 'like' && evs[1]?.sponsored === true && evs[2]?.interaction === 'save' && evs[3]?.interaction === 'none',
      evs.map((e) => `${e.interaction}${e.sponsored ? '+ad' : ''}`).join(' '),
    );
    await p.close();
  }
  {
    const { page: p, evs } = await captureFeed('https://www.reddit.com/', REDDIT_ITEMS.length);
    check(
      'Reddit: shreddit-post title + subreddit extracted',
      evs[0]?.author === 'r/cscareerquestions' && evs[0]?.caption === REDDIT_ITEMS[0].title && evs[2]?.author === 'r/14ers',
      evs.map((e) => `${e.author}: ${e.caption.slice(0, 20)}`).join(' | '),
    );
    check('Reddit: shreddit-ad-post captured as promoted', evs[1]?.sponsored === true && evs[1]?.advertiser === 'ExampleVPN', `${evs[1]?.advertiser}`);
    check(
      'Reddit: up/down votes read from the post shadow root',
      evs[0]?.interaction === 'like' && evs[3]?.interaction === 'dislike' && evs[2]?.interaction === 'none',
      evs.map((e) => e.interaction).join(' '),
    );
    await p.close();
  }
  activeFeed = feed;

  // ---- 8. Full-tab dashboard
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
