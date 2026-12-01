// End-to-end test of the hosted web app (no extension): serves the production
// build with the same CSP header as production, then drives History Mode,
// the GDPR parser Web Worker, the Identity Diff and the Zero-Trust Inspector.
//
//   npm run build && npm run test:e2e:web
import { preview } from 'vite';
import { chromium } from 'playwright';
import JSZip from 'jszip';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (!existsSync('dist/index.html')) {
  console.error('No production build in dist/ — run `npm run build` first.');
  process.exit(1);
}

const results = [];
const screenshots = process.argv.includes('--screenshots') || Boolean(process.env.GETDIFF_E2E_SCREENSHOTS);
if (screenshots) mkdirSync('e2e-screenshots', { recursive: true });
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};
async function until(fn, timeoutMs = 8000) {
  const end = Date.now() + timeoutMs;
  let v = await fn();
  while (!v && Date.now() < end) {
    await new Promise((r) => setTimeout(r, 200));
    v = await fn();
  }
  return v;
}

const tmp = mkdtempSync(join(tmpdir(), 'getdiff-web-'));
const server = await preview({ preview: { port: 4178, strictPort: true }, logLevel: 'error' });
const browser = await chromium.launch(process.env.GETDIFF_CHROMIUM ? { executablePath: process.env.GETDIFF_CHROMIUM } : {});

try {
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  const external = [];
  page.on('requestfinished', (r) => {
    const u = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(u.hostname) && !u.protocol.startsWith('blob') && !u.protocol.startsWith('data')) external.push(r.url());
  });
  const text = () => page.evaluate(() => document.body.innerText);

  await page.goto('http://localhost:4178/');
  check('Simulation starts streaming on load', Boolean(await until(async () => /([1-9]\d*) impressions/.test(await text()))));

  // ---- First-visit tour invite: shown once, remembered after dismissal
  const invite = page.getByRole('dialog', { name: 'Take the tour' });
  check('First visit shows the tour invite', await invite.isVisible());
  await invite.getByRole('button', { name: /Explore on my own/ }).click();
  await page.reload();
  await page.waitForTimeout(1500);
  check('Dismissed invite stays dismissed after reload', !(await invite.isVisible()));

  // ---- History Mode: one-click demo export through the parser worker
  await page.getByRole('button', { name: /History Mode/ }).click();
  await page.getByRole('button', { name: /Load Demo TikTok Export/ }).click();
  const loaded = await until(async () => /9 tags/.test(await text()) && /10 advertisers/.test(await text()));
  check('Demo TikTok export parses in the Web Worker (9 interests, 10 advertisers)', Boolean(loaded));
  const heatCells = await page.locator('[title*="views"], [title*="view"]').count();
  check('Activity heatmap renders', heatCells >= 100, `${heatCells} cells with tooltips`);

  // ---- Download the synthetic .zip and drop it back in (JSZip path)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Download sample-tiktok-export\.zip/ }).click(),
  ]);
  const zipPath = join(tmp, 'sample-tiktok-export.zip');
  await download.saveAs(zipPath);
  await page.locator('input[type="file"]').setInputFiles(zipPath);
  // (the Live Mode persona <select> stays mounted, so look for archive options specifically)
  const zipParsed = await until(async () => (await page.locator('select option', { hasText: /^sample-tiktok-export\.zip \(\d/ }).count()) === 1);
  check('Downloaded sample .zip round-trips through JSZip + worker', Boolean(zipParsed));

  // ---- Google Takeout watch-history.json: channels must not become advertisers
  const takeout = [
    { header: 'YouTube', title: 'Watched Colorado Trail day 1', subtitles: [{ name: 'Trail Notes' }], time: '2026-05-01T22:10:00.000Z' },
    { header: 'YouTube', title: 'Watched Winter Park Hiking', details: [{ name: 'From Google Ads' }], time: '2026-05-03T09:00:00.000Z' },
  ];
  const takeoutPath = join(tmp, 'watch-history.json');
  writeFileSync(takeoutPath, JSON.stringify(takeout));
  await page.locator('input[type="file"]').setInputFiles(takeoutPath);
  const googleOk = await until(async () => {
    const t = await text();
    return /1 advertisers/.test(t) && /Winter Park Hiking/.test(t) && !/Trail Notes/.test(t) && /My Ad Center/.test(t);
  });
  check('Google Takeout import: ads listed, watched channels not mislabelled as advertisers', Boolean(googleOk));

  // Takeout HTML is parsed as inert data and overlapping export parts are merged.
  const htmlCard = (title, date) => `<div class="outer-cell"><div class="header-cell">YouTube</div><div class="content-cell mdl-typography--body-1">Watched <a href="https://www.youtube.com/watch?v=synthetic">${title}</a><br><a href="https://www.youtube.com/channel/synthetic">Synthetic Channel</a><br>${date}<br></div></div>`;
  const historyHtml = '<script>fetch("https://example.invalid/never-run")</script><img src="https://example.invalid/never-load">' + htmlCard('Synthetic Trail', 'Oct 1, 2026, 3:00:00 PM CDT');
  const htmlPath = join(tmp, 'watch-history.html');
  writeFileSync(htmlPath, historyHtml);
  const htmlZip = new JSZip().file('Takeout/YouTube/history/watch-history.html', historyHtml + htmlCard('Synthetic Code', 'Oct 2, 2026, 4:00:00 PM CDT'));
  const htmlZipPath = join(tmp, 'takeout-part.zip');
  writeFileSync(htmlZipPath, await htmlZip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  await page.locator('input[type="file"]').setInputFiles([htmlPath, htmlZipPath]);
  check('HTML + ZIP parts combine in the worker with duplicate detection', Boolean(await until(async () => {
    const t = await text();
    return /2 activity files/.test(t) && /1 duplicate records skipped/.test(t) && /2 total items recorded/.test(t);
  })));
  await page.getByText('Most frequent YouTube channels', { exact: true }).click();
  check('History shows observed channel frequency separately from inferred interests', await page.getByText('Synthetic Channel', { exact: true }).isVisible());

  const archiveCount = await page.getByLabel('Imported archive').locator('option').count();
  await page.route('**/parser.worker-*.js', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue().catch(() => {});
  });
  await page.locator('input[type="file"]').setInputFiles(takeoutPath);
  await page.getByRole('button', { name: 'Cancel import', exact: true }).click();
  await page.waitForTimeout(1000);
  check('Cancelling an import leaves no partial archive or error',
    await page.getByLabel('Imported archive').locator('option').count() === archiveCount && !(await page.getByRole('alert').isVisible()));
  await page.unroute('**/parser.worker-*.js');

  // ---- Identity Diff
  await page.getByRole('button', { name: /Identity Diff/ }).first().click();
  const diffOk = await until(async () => {
    const t = await text();
    const m = t.match(/Matched interests\s*(\d+)/i);
    return m && Number(m[1]) >= 1 && /\d+%/.test(t);
  }, 15000);
  const diffText = await text();
  const sim = diffText.match(/Tag overlap\s*(\d+)%/i)?.[1];
  check(
    'Identity Diff defaults to the archive with interests and shows overlap + alignment',
    Boolean(diffOk) && !/Archive: watch-history\.json[\s\S]*HISTORY MODE: OFFICIAL GDPR EXPORT\s*watch-history/i.test(diffText),
    `alignment ${sim}%`,
  );
  check('Alignment is a valid percentage', sim !== undefined && Number(sim) >= 0 && Number(sim) <= 100);

  // An archive without official interests must not imply zero agreement.
  await page.getByLabel('Archive to compare').selectOption({ label: 'Archive: watch-history.json' });
  check('Google comparison explains missing interests instead of showing a score',
    await page.getByText('This archive has no official interest tags to compare').isVisible() &&
    !(await page.getByText('Tag overlap', { exact: true }).isVisible()));
  await page.getByRole('button', { name: /View archive in History Mode/ }).click();
  check('Comparison returns to the same selected archive in History Mode',
    await page.getByLabel('Imported archive').locator('option:checked').evaluate((element) => element.textContent.startsWith('watch-history.json')));
  await page.getByRole('button', { name: /Compare in Identity Diff/ }).click();
  check('Compare action preserves the archive the user was viewing', Boolean(await until(() => page.getByText('This archive has no official interest tags to compare').isVisible())));
  await page.getByLabel('Archive to compare').selectOption({ label: 'Archive: sample-tiktok-export.zip (synthetic)' });

  // ---- Zero-Trust Inspector
  await page.getByRole('button', { name: /Network-locked/ }).click();
  await page.getByRole('button', { name: /Run Airgap Probe/ }).click();
  const probe = await until(async () => (await text()).match(/([✓⚠]) (\d+)\/3 blocked/));
  check('Airgap probe: exactly 3/3 channels blocked', probe?.[2] === '3', probe?.[0] ?? 'no result');
  const enforced = /Policy active/.test(await text());
  check('CSP reported active (meta tag + HTTP header)', enforced);
  const inspector = page.getByRole('dialog', { name: 'Zero-Trust Network Inspector' });
  check('Inspector receives keyboard focus', await inspector.evaluate((element) => element.contains(document.activeElement)));
  await page.keyboard.press('Escape');
  check('Escape closes inspector and returns focus to its trigger', !(await inspector.isVisible()) &&
    await page.getByRole('button', { name: /Network-locked/ }).evaluate((element) => element === document.activeElement));

  // Responsive layouts and keyboard access use the real production UI.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /Live Mode/ }).click();
  check('Narrow layout identifies synthetic activity and the selected view',
    /Synthetic activity, not your account/.test(await text()) &&
    await page.getByRole('button', { name: /Live Mode/ }).getAttribute('aria-pressed') === 'true');
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    check(`Dashboard fits a ${width}px viewport`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (screenshots) await page.screenshot({ path: `e2e-screenshots/ux-mobile-${width}.png`, animations: 'disabled' });
  }
  await page.getByRole('button', { name: /History Mode/ }).click();
  const cell = page.getByRole('button', { name: /^Sun 0:00/ });
  await cell.focus();
  await page.keyboard.press('ArrowRight');
  check('Heatmap supports arrow-key inspection', await page.getByRole('button', { name: /^Sun 1:00/ }).evaluate((element) => element === document.activeElement));
  await page.setViewportSize({ width: 1440, height: 900 });
  if (screenshots) {
    await page.getByRole('button', { name: /Live Mode/ }).click();
    await until(async () => await page.getByRole('button', { name: /Live Mode/ }).getAttribute('aria-pressed') === 'true');
    await page.screenshot({ path: 'e2e-screenshots/ux-dashboard.png', animations: 'disabled' });
    await page.getByRole('button', { name: /Identity Diff/ }).first().click();
    await until(async () => await page.getByRole('button', { name: /^Identity Diff/ }).first().getAttribute('aria-pressed') === 'true');
    await page.getByText('Tag overlap', { exact: true }).waitFor({ state: 'visible' });
    await page.screenshot({ path: 'e2e-screenshots/ux-comparison.png', animations: 'disabled' });
  }

  // ---- Guided tour via ?tour (fresh visitor: own context, empty storage)
  {
    const tctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const t = await tctx.newPage();
    t.on('pageerror', (e) => pageErrors.push(`[tour] ${e.message}`));
    const ttext = () => t.evaluate(() => document.body.innerText);
    await t.goto('http://localhost:4178/?tour');
    const card = t.getByRole('dialog', { name: /Guided tour, step/ });
    const next = () => card.getByRole('button', { name: /^(Next|Finish)/ }).click();
    const stepIs = (n) => until(async () => (await card.getAttribute('aria-label').catch(() => ''))?.includes(`step ${n} of 6`));

    check('?tour starts the tour (no invite)', Boolean(await stepIs(1)) && !(await t.getByRole('dialog', { name: 'Take the tour' }).isVisible()));
    await next();
    await stepIs(2);
    const hud = await until(() => t.evaluate(() => Boolean(document.querySelector('.getdiff-hud-host')?.shadowRoot?.textContent?.includes('getdiff'))));
    check('Tour step 2 opens the extension HUD preview', Boolean(hud));
    await next();
    await stepIs(3);
    check('Tour step 3 loads the demo export in History Mode', Boolean(await until(async () => /9 tags/.test(await ttext()), 10000)));
    await next();
    await stepIs(4);
    check('Tour step 4 shows the Identity Diff', Boolean(await until(async () => /Tag overlap/i.test(await ttext()))));
    await next();
    await stepIs(5);
    check('Tour step 5 opens the Zero-Trust Inspector', await t.getByRole('button', { name: /Run Airgap Probe/ }).isVisible());
    await next();
    await stepIs(6);
    const link = card.getByRole('link', { name: /Download the extension/ });
    check('Tour ends with a working extension download', Boolean(await until(() => link.isVisible())));
    const res = await t.request.get(new URL(await link.getAttribute('href'), t.url()).toString());
    const zip = await JSZip.loadAsync(await res.body());
    check('Served extension zip has manifest.json at its root', Boolean(zip.file('manifest.json')) && Boolean(zip.file('content/youtube.js')));
    await next();
    check('Finish closes the tour', !(await card.isVisible()));
    await tctx.close();
  }

  check('No request left localhost', external.length === 0, external.slice(0, 3).join(' '));
  check('No uncaught page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
  rmSync(tmp, { recursive: true, force: true });
}

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} web-app checks passed`);
process.exit(failed ? 1 : 0);
