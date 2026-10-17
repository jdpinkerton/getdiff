// End-to-end test of the hosted web app (no extension): serves the production
// build with the same CSP header as production, then drives History Mode,
// the GDPR parser Web Worker, the Identity Diff and the Zero-Trust Inspector.
//
//   npm run build && npm run test:e2e:web
import { preview } from 'vite';
import { chromium } from 'playwright';
import JSZip from 'jszip';
import { existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (!existsSync('dist/index.html')) {
  console.error('No production build in dist/ — run `npm run build` first.');
  process.exit(1);
}

const results = [];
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

  // ---- Identity Diff
  await page.getByRole('button', { name: /Identity Diff/ }).first().click();
  const diffOk = await until(async () => {
    const t = await text();
    const m = t.match(/Confirmed Overlap\s*(\d+)/i);
    return m && Number(m[1]) >= 1 && /\d+%/.test(t);
  }, 15000);
  const diffText = await text();
  const sim = diffText.match(/Jaccard Alignment\s*(\d+)%/i)?.[1];
  check(
    'Identity Diff defaults to the archive with interests and shows overlap + alignment',
    Boolean(diffOk) && !/Archive: watch-history\.json[\s\S]*HISTORY MODE: OFFICIAL GDPR EXPORT\s*watch-history/i.test(diffText),
    `alignment ${sim}%`,
  );
  check('Alignment is a valid percentage', sim !== undefined && Number(sim) >= 0 && Number(sim) <= 100);

  // ---- Zero-Trust Inspector
  await page.getByRole('button', { name: /Network-locked/ }).click();
  await page.getByRole('button', { name: /Run Airgap Probe/ }).click();
  const probe = await until(async () => (await text()).match(/([✓⚠]) (\d+)\/3 blocked/));
  check('Airgap probe: exactly 3/3 channels blocked', probe?.[2] === '3', probe?.[0] ?? 'no result');
  const enforced = /Policy active/.test(await text());
  check('CSP reported active (meta tag + HTTP header)', enforced);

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
    check('Tour step 4 shows the Identity Diff', Boolean(await until(async () => /Jaccard Alignment/i.test(await ttext()))));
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
