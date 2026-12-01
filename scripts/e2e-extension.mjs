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
import { extensionChromiumExecutable } from './lib/env.mjs';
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
const SHOTS = process.argv[3] || process.env.GETDIFF_E2E_SCREENSHOTS ? resolve(process.argv[3] || process.env.GETDIFF_E2E_SCREENSHOTS) : null;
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
const executablePath = extensionChromiumExecutable();
const ctx = await chromium.launchPersistentContext(userDataDir, {
  ...(executablePath ? { executablePath } : { channel: 'chromium' }),
  headless: true,
  viewport: { width: 1280, height: 800 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
const pageErrors = [];
const watch = (p, label) => p.on('pageerror', (e) => pageErrors.push(`[${label}] ${e.message}`));
const html = (body, headers = {}) => ({ status: 200, contentType: 'text/html; charset=utf-8', body, headers });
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
  const started = Date.now();
  const hostname = new URL(url).hostname;
  const platform = hostname.includes('tiktok') ? 'tiktok' : hostname.includes('reddit') ? 'reddit' : 'youtube';
  const captured = async () => (await allEvents()).filter((event) => event.platform === platform && event.ts >= started);
  const p = await ctx.newPage();
  activeFeed = p;
  watch(p, new URL(url).hostname);
  await p.goto(url);
  await p.waitForTimeout(800);
  await p.screenshot();
  await scrollItems(p, n, dwellMs);
  await until(async () => (await captured()).length >= n);
  const evs = await captured();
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
  check('HUD expands into Shadow Profile drawer', /Inferred Content Signals/.test(t));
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
    // Regression guard for "likes get undone": getdiff only reads the page, so a
    // like must stay liked while the overlay is live and the feed is observed.
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot();
    const likeBtn = p.locator('[data-e2e="like-icon"]').nth(3);
    await likeBtn.scrollIntoViewIfNeeded();
    await likeBtn.click();
    for (let i = 0; i < 8; i++) {
      await p.waitForTimeout(500);
      await p.screenshot();
    }
    const log = await p.evaluate(() => window.__likeLog);
    const flips = log.filter((l) => l.by === 'mutation');
    check(
      'TikTok: a like stays liked with getdiff running (no script touches the button)',
      (await likeBtn.getAttribute('aria-pressed')) === 'true' && flips.length === 1 && log.some((l) => l.by === 'server-confirm' && l.pressed),
      JSON.stringify(log.map((l) => `${l.by}:${l.pressed}`)),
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


  // ---- 7b. User controls: right-click menu, drag, resize, close (×) → off / hide / pause
  {
    const settings = async () =>
      (await getSw()).evaluate(async () => (await chrome.storage.local.get('getdiff.settings'))['getdiff.settings'] ?? {});
    const setSettings = async (patch) =>
      (await getSw()).evaluate(async (p) => {
        const cur = (await chrome.storage.local.get('getdiff.settings'))['getdiff.settings'] ?? {};
        await chrome.storage.local.set({ 'getdiff.settings': { ...cur, ...p } });
      }, patch);
    const hudMounted = () => feed.evaluate(() => Boolean(document.getElementById('getdiff-hud-host')));
    const shadowEval = (fn, arg) => feed.evaluate(({ src, arg }) => new Function('root', 'arg', src)(document.getElementById('getdiff-hud-host')?.shadowRoot, arg), { src: fn, arg });
    const menuLabels = () => shadowEval("return [...(root?.querySelectorAll('.gd-menu-item') ?? [])].map((b) => b.textContent.trim())");
    const clickMenu = (label) => shadowEval("[...root.querySelectorAll('.gd-menu-item')].find((b) => b.textContent.includes(arg)).click()", label);
    const hostBox = async () => feed.locator('#getdiff-hud-host').boundingBox();
    const ytTabId = async () => (await getSw()).evaluate(async () => (await chrome.tabs.query({ url: 'https://www.youtube.com/*' }))[0]?.id);
    const badge = async () => (await getSw()).evaluate((tabId) => chrome.action.getBadgeText({ tabId }), await ytTabId());

    await feed.bringToFront();
    activeFeed = feed;
    if (await shadowEval("return Boolean(root.getElementById('gd-minimize'))")) await hudClick(feed, 'gd-minimize');
    await feed.waitForTimeout(200);

    // Right-click menu on the pill
    let box = await hostBox();
    await feed.mouse.click(box.x + 40, box.y + box.height / 2, { button: 'right' });
    await feed.waitForTimeout(200);
    const labels = await menuLabels();
    check(
      'Right-click on the pill opens the getdiff menu',
      ['Expand overlay', 'Open side panel', 'Turn off on youtube.com', 'Pause getdiff everywhere', 'Reset position & size'].every((l) => labels.some((x) => x.startsWith(l))),
      labels.join(' | '),
    );
    await feed.keyboard.press('Escape');
    await feed.waitForTimeout(150);
    check('Escape closes the menu', (await menuLabels()).length === 0);

    // Drag the pill; the position persists across reloads
    box = await hostBox();
    await feed.mouse.move(box.x + 40, box.y + box.height / 2);
    await feed.mouse.down();
    await feed.mouse.move(box.x - 260, box.y - 300, { steps: 8 });
    await feed.mouse.up();
    await feed.waitForTimeout(300);
    const moved = await hostBox();
    const stillCollapsed = await shadowEval("return Boolean(root.getElementById('gd-expand-btn'))");
    check('Dragging the pill moves it (and a drag is not a click)', moved.x < box.x - 200 && moved.y < box.y - 250 && stillCollapsed, `${Math.round(box.x)},${Math.round(box.y)} → ${Math.round(moved.x)},${Math.round(moved.y)}`);
    check('Dragged position is saved', Boolean(await until(async () => (await settings()).hudPos)));
    await feed.reload();
    await feed.waitForTimeout(1200);
    await feed.screenshot();
    const afterReload = await until(async () => {
      const b = await hostBox().catch(() => null);
      return b && Math.abs(b.x - moved.x) < 3 && Math.abs(b.y - moved.y) < 3 ? b : null;
    });
    check('Position is restored after a reload', Boolean(afterReload));

    // Expand, then resize the card from its corner; the size persists
    await hudClick(feed, 'gd-expand-btn');
    await feed.waitForTimeout(300);
    const card = await feed.evaluate(() => {
      const r = document.getElementById('getdiff-hud-host').shadowRoot.getElementById('gd-card').getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    await feed.mouse.move(card.x + card.w - 3, card.y + card.h - 3);
    await feed.mouse.down();
    await feed.mouse.move(card.x + card.w + 120, card.y + card.h + 60, { steps: 6 });
    await feed.mouse.up();
    const resized = await until(async () => {
      const sz = (await settings()).hudSize;
      return sz && sz.width > card.w + 60 ? sz : null;
    });
    check('Expanded card resizes from its corner and the size is saved', Boolean(resized), JSON.stringify(resized ?? (await settings()).hudSize));
    await shot(feed, '7-hud-moved-resized');

    // × → Turn off on this site: overlay gone, nothing tracked, toolbar badge OFF, Undo restores
    await hudClick(feed, 'gd-close-btn');
    await feed.waitForTimeout(150);
    const closeLabels = await menuLabels();
    check('× offers hide / turn off for this site / pause everywhere', closeLabels.length === 3 && closeLabels.some((l) => l.startsWith('Turn off on youtube.com')), closeLabels.join(' | '));
    await clickMenu('Turn off on youtube.com');
    check('Turn off on site removes the overlay', Boolean(await until(async () => !(await hudMounted()))));
    check('…records the site as off', ((await settings()).disabledSites ?? []).includes('youtube.com'));
    check('…shows OFF on the toolbar icon for that tab', Boolean(await until(async () => (await badge()) === 'OFF')), `badge="${await badge()}"`);
    const toast = await feed.evaluate(() => document.getElementById('getdiff-toast-host')?.shadowRoot?.textContent ?? '');
    check('…and a toast explains how to turn it back on, with Undo', /off on youtube\.com/.test(toast) && /Undo/.test(toast));
    const beforeOff = await stored();
    await scrollItems(feed, 2);
    await feed.waitForTimeout(800);
    check('While off, scrolling records nothing', (await stored()) === beforeOff, `stored ${beforeOff} → ${await stored()}`);
    await feed.evaluate(() => document.getElementById('getdiff-toast-host').shadowRoot.getElementById('undo').click());
    check('Undo brings the overlay back', Boolean(await until(hudMounted)));
    await feed.waitForTimeout(400);
    await scrollItems(feed, 1);
    check('…and tracking resumes', Boolean(await until(async () => (await stored()) > beforeOff)));
    check('…and the OFF badge clears', Boolean(await until(async () => (await badge()) !== 'OFF')));

    // × → Hide overlay: overlay gone, auditing continues
    await hudClick(feed, 'gd-close-btn');
    await feed.waitForTimeout(150);
    await clickMenu('Hide overlay');
    check('Hide overlay removes it', Boolean(await until(async () => !(await hudMounted()))));
    const beforeHidden = await stored();
    await scrollItems(feed, 1);
    check('…while auditing continues', Boolean(await until(async () => (await stored()) > beforeHidden)));
    await setSettings({ overlayHidden: false });
    check('Showing it again (toolbar menu / side panel) restores it', Boolean(await until(hudMounted)));

    // Pause everywhere (toolbar icon right-click / side panel) → overlay gone on every site
    await setSettings({ pausedEverywhere: true });
    check('Pause everywhere removes the overlay', Boolean(await until(async () => !(await hudMounted()))));
    await setSettings({ pausedEverywhere: false, hudPos: null, hudSize: null });
    check('Resume brings it back (layout reset to the corner)', Boolean(await until(hudMounted)));

    // Side panel: status bar + right-click menu drive the same settings
    await panel.bringToFront();
    await panel.reload();
    await panel.waitForTimeout(1500);
    const status = await panel.getByRole('button', { name: /getdiff on\/off|^On|Auditing|Paused/ }).first().textContent().catch(() => '');
    await panel.mouse.click(200, 600, { button: 'right' });
    const pmenu = panel.getByRole('menu', { name: 'getdiff controls' });
    check('Side panel: right-click opens the on/off menu', await pmenu.isVisible(), `status "${status?.trim()}"`);
    await pmenu.getByRole('menuitem', { name: /Pause getdiff everywhere/ }).click();
    check('Side panel menu pauses getdiff', Boolean(await until(async () => (await settings()).pausedEverywhere === true)));
    check('…and its status bar says so', Boolean(await until(async () => /Paused everywhere/.test(await panel.evaluate(() => document.body.innerText)))));
    await panel.mouse.click(200, 600, { button: 'right' });
    await pmenu.getByRole('menuitem', { name: /Resume getdiff/ }).click();
    check('Side panel menu resumes getdiff', Boolean(await until(async () => (await settings()).pausedEverywhere === false)));
    check('Side panel has a close button', await panel.getByRole('button', { name: 'Close the side panel' }).isVisible());
    await feed.bringToFront();
  }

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
