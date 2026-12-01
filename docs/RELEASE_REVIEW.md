# getdiff — local release review

Prepared October 29, 2026. **Nothing has been published or pushed.**

## What is ready to review

- Local web dashboard and Manifest V3 extension, packaged separately.
- TikTok JSON exports and Google activity JSON/HTML, directly or inside ZIPs.
- Multi-part Google imports with selective ZIP reads, overlap de-duplication, cancellation and coverage reporting.
- Activity date range, hourly distribution, product counts and up to 20 most frequent YouTube channels. Channel frequency is not an inferred interest or an advertiser list.
- Evidence-bounded keyword inference: distinct content counts, lower scores for thin evidence, suppression for dislikes, and corroboration before personal attributes are estimated.
- Interest comparisons prefer exact wording and exclude demographic/psychological/commercial signals from the overlap score. Those signals remain visible separately.
- Keyboard focus, Escape/return-to-trigger in dialogs, Shadow DOM controls, reduced motion and 320/390px layouts.

## Import boundaries

Select up to 30 files or ZIP parts in one import. Supported ZIP members have the basename `watch-history`, `search-history` or `MyActivity` with `.json`/`.html`, or TikTok `user_data*.json`. Unrelated files are ignored; arbitrary JSON is not silently treated as TikTok data. If both HTML and JSON represent the same member, JSON is preferred.

The ZIP is read by byte range from the selected browser File. Limits apply to selected history, not the size of unrelated media in the ZIP: 64 MB per history file, 256 MB total uncompressed history and 500,000 unique records. Import fewer parts or a shorter date range when a limit is reached. Localized HTML dates outside the supported English formats are reported as skipped, never guessed. JSON is the fallback for unsupported locales.

Google activity exports do not supply the official inferred-interest list needed for Identity Diff. History analytics remain available. Nothing in a feed estimate establishes that a platform actually assigned that attribute to the person.

Real-export validation used isolated local parsing/browser sessions with outside requests blocked. Private exports and local validation helpers remain ignored by Git; no private content is included in examples, screenshots or packages.

## Reproduce verification

```powershell
npm.cmd run setup                 # first install
npm.cmd run verify                # types, unit, builds, smoke, extension and web browsers
npm.cmd run test:e2e:web -- --screenshots
npm.cmd run release:prepare       # packages built outputs; no deployment
npm.cmd start
```

If Windows Chromium fails with `spawn UNKNOWN` / native error 14001 (side-by-side activation), run `npm.cmd run repair:test-browser` after installing Playwright Chromium. It copies the official runtime unchanged into the ignored project dependency cache. The extension tests automatically use that copy. It changes no Windows security, registry or permission settings. `GETDIFF_CHROMIUM` remains available for an explicit executable path.

`release/` contains the web ZIP, extension ZIP and `SHA256SUMS.txt`. `prepare-release.mjs` checks allowed package paths, required CSP headers and Git's tracked-file list for known private-export locations. It does not upload anything.

## Hosting decision still required

Use a host that applies `dist/_headers` to every asset, including workers. `netlify.toml` prepares that build. GitHub Pages does not provide this custom HTTP-header behavior; its page-level meta policy is not equivalent to enforcement inside workers. The inspector exposes this distinction.

Only verification CI is enabled under `.github/workflows/ci.yml`. It checks Windows and Linux using synthetic data and produces review artifacts. It cannot be confirmed remotely until the repository is pushed. The Pages deployment file remains an inactive template under `ci/`.

GitHub action versions follow the official [checkout](https://github.com/actions/checkout), [setup-node](https://github.com/actions/setup-node) and [upload-artifact](https://github.com/actions/upload-artifact) documentation available during preparation.

## Remaining human/browser checks

- Real signed-in feed behavior, cookie/login-gated pages and live platform redesigns. Public headless probes could not establish capture on the current live pages; they are not counted as successful selector audits.
- Native browser Side Panel opening/closing and toolbar right-click UI. Automated checks cover the registered panel page and bridge at narrow widths, not all browser chrome.
- Optional Gemini Nano/WebLLM model downloads and inference on suitable hardware. The tested default is the deterministic scorer; no model download was needed for the private imports.
- Hosting response headers and privacy inspector on the eventual public URL.

No additional platform support is implied: the extension observes YouTube, TikTok and Reddit. Instagram events are synthetic-demo data only.
