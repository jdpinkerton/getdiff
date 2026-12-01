# `getdiff` — The Zero-Trust Algorithmic Auditor

> **`git diff` for your digital shadow profile.**  
> Compare what social platforms *officially admit* they know about you (GDPR/CCPA exports) against what their recommendation algorithms are *actively testing on you right now* (live feed & ad inference) — 100% locally in your browser.

[![Architecture: 100% Client-Side](https://img.shields.io/badge/Architecture-Zero--Trust_%2F_Local--First-success)](#zero-trust-privacy-architecture)
[![AI: On-Device WebGPU & Gemini Nano](https://img.shields.io/badge/Local_AI-WebLLM_%7C_Chrome_Prompt_API-blue)](#dual-engine-local-ai)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6)](#tech-stack)
[![Chrome MV3 Extension](https://img.shields.io/badge/Extension-Manifest_V3-orange)](#manifest-v3-extension)

## Try it

The demo is hosted on GitHub Pages and rebuilt from `main` on every push. getdiff is part of [Jon Pinkerton's portfolio](https://jdpinkerton.github.io/); the [case study](https://jdpinkerton.github.io/work/getdiff.html) explains how it was built. On GitHub Pages the security policy arrives as a page-level tag, which covers the page but not its background workers; the Zero-Trust Inspector shows this, and [Hosting the Demo](#hosting-the-demo) explains how to get full enforcement.

| | |
| --- | --- |
| **60-second guided tour** | **[jdpinkerton.github.io/getdiff/?tour](https://jdpinkerton.github.io/getdiff/?tour)**: live profiler, extension preview, GDPR diff and network lock. Nothing to install; no data leaves your browser. |
| **Live demo** | [jdpinkerton.github.io/getdiff](https://jdpinkerton.github.io/getdiff/) |
| **Run the source in your browser** | [![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/jdpinkerton/getdiff) |
| **Install the extension** | Download `getdiff-extension.zip` from the demo (Live Mode → Browser Extension, or the tour's last step), unzip, then *Load unpacked* in `chrome://extensions`. [Details](#manifest-v3-extension) |
| **Run it locally** | Windows: double-click **`Start getdiff.cmd`** · macOS/Linux: `./start-getdiff.sh` · or `npm run setup` then `npm start` ([details](#run-it-locally)) |

![getdiff dashboard: simulated feed telemetry streaming into a local shadow profile](docs/screenshots/dashboard.png)

| In-page HUD on the feed | Native Chrome Side Panel |
| --- | --- |
| ![The floating getdiff HUD expanded over a feed, showing inferred targeting signals](docs/screenshots/hud-preview.png) | ![The getdiff dashboard docked in Chrome's Side Panel](docs/screenshots/side-panel.png) |

---

## Why `getdiff` Exists

Recommendation algorithms on TikTok, YouTube Shorts, and Reddit don't just entertain—they continuously build and calibrate a **behavioral shadow profile** predicting your demographics, psychographics, anxieties, and commercial intents. 

Normally, this profiling happens inside an opaque algorithmic black box. **`getdiff`** flips the one-way mirror around using client-side **sousveillance** (watching the watchers):

1. **History Mode (`base` commit — What They Admit):** Drag and drop your official GDPR/CCPA data export (`.zip` / `.json`). `getdiff` unzips and parses the archive entirely in an isolated in-browser Web Worker using selective ZIP reads and inert HTML/JSON parsing, extracting the platform's own inferred interests and advertiser lists and rendering a 7×24 activity heatmap. TikTok exports must be requested in **JSON** format. Google Takeout activity supports **JSON or HTML**, directly or inside one or more ZIP parts. Only supported history members are extracted; overlapping activity is counted once. Takeout activity contains history and ads, not Google's inferred interests.
2. **Live Mode (`HEAD` — What They're Testing Now):** Observe your live feeds via our Manifest V3 Browser Extension (or run the instant synthetic demo stream). Captions, hashtags, sponsored ad labels, playback speeds, mouse hover dwell, and engagement signals are processed **on-device** — by a local LLM where the browser supports one, otherwise by a deterministic scorer — to deduce the real-time targeting profile.
3. **The Identity Diff (`git diff --me`):** Displays a git-style side-by-side or unified diff comparing your static historical archive against your live algorithmic feed:

```diff
@@ Algorithmic Shadow Profile: Official Archive (Base) vs. Live Feed Inference (HEAD) @@

  Demographic: Late 20s / Early 30s, Mountain Time Zone
- Interest Tag: "Entry-Level Web Development" (Logged in 2024 GDPR Export)
- Commercial Segment: "Budget Travel & Hostels"
+ Inferred State: "Burned-out Senior Engineer researching career pivots" (Confidence: 89%)
+ Active Ad Targeting: "B2B SaaS DevTools, Ergonomic Chairs, & Mountain Real Estate"
+ Behavioral Signal: High dwell-time (+4.8s avg) on quiet-quitting & tech layoff content
```

---

## Instant Portfolio Demo (Zero Setup Required)

Anyone visiting the web URL can experience `getdiff` without installing an extension or uploading personal archives:

- **Guided Tour:** First-time visitors are offered a 60-second tour (also the **Tour** button in the header, or any link ending in `?tour`). It walks through each feature below and ends with a one-click extension download.
- **Simulated Live Stream Mode:** In Live Mode, choose **"Simulated Demo"**, pick a synthetic persona (*Persona A: Burned-out Denver Tech Worker* or *Persona B: Gen-Z Manga & Fitness Enthusiast*) and watch the on-device engine deduce a shadow profile in real time (the demo starts streaming on load).
- **Extension Preview:** In Live Mode, click **"Preview extension HUD"** to see the real in-page HUD (the same module the extension injects on TikTok, YouTube and Reddit) attached to a mock feed and driven by the simulated persona — no install required.
- **One-Click Sample GDPR Archive:** In History Mode, click **"Load Demo TikTok Export"** to instantly test the Web Worker parser and unlock the full side-by-side **Identity Diff** view. To test drag-and-drop, click **"Download sample-tiktok-export.zip"** — the synthetic archive is generated in your browser, then drop it back onto the page.

---

## Zero-Trust Privacy Architecture

Auditing surveillance shouldn't require trusting another cloud server. `getdiff` operates under strict **Zero-Trust / Local-First** invariants:

- **Zero Backend Servers:** No cloud database, no tracking pixels, no telemetry, and zero third-party analytics.
- **Browser-Enforced Network Lock:** A Content-Security-Policy tells the browser to block every connection, image, script, frame and form submission to any site except this one and the public model-file hosts WebLLM downloads from (Hugging Face, GitHub raw). It is sent as a `<meta>` tag and as an HTTP header; only the header reaches the background Web Workers, so production hosts must send it too (a `_headers` file is generated into `dist/`).
- **Zero-Trust Network Inspector:** Click the **`Network-locked · 100% local`** badge in the header. It shows whether the policy is active (page and workers), logs main-thread `fetch`/`XMLHttpRequest` calls and every request the browser blocks, and has an **Airgap Probe** that tries to reach an outside site three ways (fetch, beacon, image) so you can watch all three get blocked.
  - *Known blind spot:* requests made inside Web Workers (including WebLLM model downloads) aren't shown in the log, though the policy still applies to them.
- **Audit Receipt:** Export a JSON receipt with a SHA-256 fingerprint of your current shadow profile and the inspector's findings. It is **unsigned**: anyone can recompute the fingerprint to confirm the data hasn't changed, but it doesn't prove who produced it.
- **Local-First Storage:** All feed events, parsed archives, and shadow profiles stay in this browser's `IndexedDB` (via `Dexie.js`). It is **not encrypted**, like any site data; Resetting a live session clears that session's telemetry and profile. Delete imported summaries in History Mode; browser site data and extension storage belong to separate browser contexts.

### Dual-Engine Local AI
Users can seamlessly toggle between three 100% on-device inference engines:
1. **Fast Mode (Chrome Built-in AI):** Utilizes Chrome's native `LanguageModel` Prompt API (Gemini Nano) for browser-managed local inference (a first-use model download may be needed).
2. **Paranoid / Universal Mode (WebLLM):** Uses `@mlc-ai/web-llm` over WebGPU to run quantized open-weight models (`Llama-3.2-1B-Instruct` or `Qwen2.5-1.5B-Instruct`) cached directly inside browser storage.
3. **Deterministic Fallback:** A weighted keyword and attention-dwell scorer that guarantees the dashboard works immediately on any device, even without WebGPU or AI hardware.

---

## Manifest V3 Extension

You never have to leave the feed to see what it is inferring:

- **In-page HUD:** a floating `-+ getdiff` pill (isolated in Shadow DOM, so site CSS can't touch it) flashes each item as it is scored — dwell, playback speed, author and the top inferred tag. Click it for a drawer with the live shadow profile and telemetry stream. Every open feed tab shows the same live state.
- **Native Side Panel:** the toolbar icon (or **◧ Side Panel** on the HUD) docks the full dashboard beside the feed. It ships inside the extension, so it works with no local server; opening it mid-session replays everything captured so far.
- **One Reset everywhere:** resetting from the HUD, Side Panel or dashboard clears the background buffer, the toolbar badge, every HUD and every open dashboard together.
- **Move, resize, right-click:** drag the pill or the expanded card's header anywhere; resize the card from its bottom-right corner. Both are remembered across pages. Right-click the overlay for a menu: expand, side panel, full dashboard, the off switches below, reset position & size, and clear data.

### Turning it off

The extension runs inside Chrome, independent of the local dashboard. Closing the terminal that runs `npm start` stops only the dashboard, not the pill. To switch the extension off:

| You want to… | Do this |
| --- | --- |
| Get the pill out of the way, keep auditing | Pill **×** → *Hide overlay* |
| Stop getdiff on one site (nothing observed there) | Pill **×** → *Turn off on tiktok.com* (the toolbar icon shows **OFF** on that site) |
| Stop it everywhere | Pill **×** → *Pause getdiff everywhere*, or right-click the getdiff toolbar icon |
| Remove it completely | `chrome://extensions` → toggle getdiff off (or *Remove*), then reload open feed tabs |

Each action shows a toast with **Undo**. Turn things back on from the toolbar icon's right-click menu or the Side Panel's status bar. Right-clicking anywhere in the Side Panel opens the same controls, and its **×** closes the panel.

**Does getdiff interfere with the page?** No. It only reads the page: passive listeners, no clicks, no event cancelling. It doesn't touch the page's network requests either. The e2e suite likes a video on the TikTok fixture with getdiff running and checks that the like stays. If a platform un-does your likes, compare with getdiff turned off on that site to confirm whether the platform itself is rejecting them.

**How items are observed.** Scroll feeds (YouTube home/search, TikTok For You, Reddit) are watched with an `IntersectionObserver`: an item counts once it is ≥35% on screen for ≥0.4 s. YouTube's Shorts and watch pages recycle a single player element, so those are tracked by URL instead, and metadata is only trusted once the recycled renderer agrees with the page title.

---

## Advanced Telemetry Features

`getdiff` accounts for nuanced user behaviors across video and text feeds:
- **Playback Rate Normalization:** Automatically multiplies dwell time by playback speed (`1.5×`, `2.0×`) so sped-up video watching correctly reflects higher content consumption velocity.
- **Mouse Hover Dwell:** Measures cursor residence time over Reddit cards and text content.
- **Text Selection Highlighting:** Detects intentional text selection and quoting gestures as high-intent engagement.
- **Dislike & Downvote Penalties:** Treats YouTube dislikes and Reddit downvotes as active suppression penalties (`-1.8×` weight) rather than passive indifference. Likes, saves and upvotes are read from each platform's pressed-button state.
- **Visibility-Aware Dwell:** Time while the tab is hidden doesn't count; switching away ends the current item's dwell.

---

## Tech Stack

- **Frontend & UI:** React 19, TypeScript (strict mode), Tailwind CSS v4, Lucide Icons, Vite 8
- **Local AI:** Chrome Built-in AI Prompt API (`LanguageModel`, Gemini Nano), `@mlc-ai/web-llm` (WebGPU compute shaders)
- **Client Storage & Parsing:** `IndexedDB` (`Dexie.js` v4), Web Workers, `@zip.js/zip.js`, `htmlparser2`, `JSZip` (synthetic export generation)
- **Browser Extension:** Manifest V3 Background Service Worker + DOM Observation Content Scripts

---

## Run It Locally

Needs [Node.js](https://nodejs.org) 20.19+ or 22.12+ (the current LTS is fine).

**Easiest:** double-click **`Start getdiff.cmd`** (Windows) or run `./start-getdiff.sh` (macOS/Linux). The first run installs and builds, which takes a few minutes; after that it opens the app in your browser.

**From a terminal:**

```powershell
git clone https://github.com/jdpinkerton/getdiff.git
cd getdiff
npm run setup     # install dependencies + test browser, build web app & extension
npm start         # serve the production build (with the real CSP header) and open it
```

| Command | What it does |
| --- | --- |
| `npm start` | Rebuilds only if sources changed, serves the production build with the Zero-Trust CSP header, opens your browser, and prints the tour link and the extension folder. `--no-open` / `--port 5000` are optional. |
| `npm run dev` | Hot-reloading dev server for editing code (`http://localhost:5173`). |
| `npm run verify` | Everything CI checks, with a pass/fail table: typecheck, unit tests, builds, smoke tests, both browser suites. `--quick` skips the browser suites. |
| `npm run build:all` | Builds `dist/` (web app), `dist-extension/` (unpacked extension) and the extension zip (`dist/getdiff-extension.zip`, `release/getdiff-extension-v*.zip`). |
| `npm run setup -- --no-browsers` | Setup without the ~150 MB Playwright Chromium (only the browser test suites need it). |

`npm run build` checks your install first and tells you plainly if something is missing (e.g. after pulling new dependencies, run `npm install`).

### Load the Browser Extension

1. Get the extension: `dist-extension/` after a build, or unzip `getdiff-extension.zip` (from the app or `release/`).
2. Open `chrome://extensions` in Chrome, Edge or Brave and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder.
4. Open [TikTok](https://www.tiktok.com), [YouTube](https://www.youtube.com) (including Shorts) or [Reddit](https://www.reddit.com) and browse normally. The `-+ getdiff` pill appears in the bottom-right corner.
5. Click the extension's toolbar icon to dock the full dashboard in Chrome's Side Panel. (Optional: the local dashboard also receives the feed when its Feed Telemetry Source is set to **"Browser Extension"**.)

---

## Hosting the Demo

The build is static and uses relative paths, so `dist/` works at a domain root or under a sub-path.

- **GitHub Pages:** copy `ci/github-pages-deploy.yml` to `.github/workflows/pages.yml` and set *Settings → Pages → Source* to **GitHub Actions**. Every push to `main` then publishes to `https://<user>.github.io/getdiff/`. Pages can't send custom headers, so the CSP arrives only as a `<meta>` tag there. That covers the page but not its Web Workers, and the Zero-Trust Inspector says so.
- **Netlify / Cloudflare Pages:** import the repo. `netlify.toml` configures Netlify; on Cloudflare set the build command to `npm run build:all` and the output folder to `dist`. Both serve `dist/_headers`, so the full policy, workers included, is enforced.

Either way the extension zip ships inside `dist/`, so visitors can install the extension straight from the demo.

## Testing

```powershell
npm.cmd run typecheck
npm.cmd test                          # 47 unit tests (JSON/HTML/ZIP parsers, evidence bounds, LLM repair, matching, simulation)
npm.cmd run build:all
npx.cmd playwright install chromium   # once
npm.cmd run test:e2e                  # 54 extension checks in a real browser
npm.cmd run test:e2e:web              # 33 web-app checks: HTML/multi-part imports, cancellation, diff, keyboard access, mobile, privacy, tour
npm.cmd run verify                    # or: all of the above in one go, with a summary table
```

- **Unit tests** cover both TikTok export layouts (the older `Activity → Video Browsing History` and the newer `Your Activity → Watch History` with a `|`-separated `AdInterestCategories` string), Google Takeout ad detection, the deterministic scorer's invariants (dislikes suppress, no NaN confidences, determinism) and the Identity Diff's matching and alignment maths.
- **`test:e2e`** loads the built extension into headless Chromium and serves synthetic TikTok, YouTube (home, search, Shorts) and Reddit pages via request interception — no network, no accounts. The fixture markup mirrors each site's real structure as audited in October 2026, so it checks the actual scrapers as well as the HUD → background → Side Panel pipeline (history replay, de-duplication, Reset propagation, cross-tab sync, service-worker restarts). It also covers the user controls: right-click menus, drag and resize persistence, turning off per site (nothing recorded, OFF badge, Undo), hiding the overlay, pausing everywhere, and the Side Panel's controls. A like on the TikTok fixture must stay liked.
- **`test:e2e:web`** serves the production build with the production CSP header and drives the parser Web Worker (demo export, the downloadable `.zip`, a Google Takeout file), the Identity Diff, the Airgap Probe and every step of the guided tour (including the extension zip download), and fails if any request completes outside `localhost`.
- **CI:** `.github/workflows/ci.yml` is prepared to run all checks on Windows and Linux on every push and pull request. `ci/github-actions-ci.yml` mirrors it. `.github/workflows/pages.yml` deploys the demo to GitHub Pages on every push to `main`.

What it can't cover: the browser's own Side Panel chrome (headless has none, so the panel page is tested as a narrow tab), `sidePanel.open()` from the HUD button (needs a real click), and future markup changes on the live sites. When a platform redesigns, update the selectors in `src/extension/content/` and the matching fixture in `scripts/e2e-fixtures.mjs`.

---

## Repository Map

```text
getdiff/
├── AGENTS.md / CLAUDE.md     # Universal context and Zero-Trust rules for AI coding agents
├── PROGRESS.md               # Milestone tracking and live build verification guide
├── LICENSE                   # MIT
├── Start getdiff.cmd         # Windows double-click launcher (setup on first run, then npm start)
├── start-getdiff.sh          # macOS / Linux launcher
├── netlify.toml / .stackblitzrc  # One-click hosting / in-browser dev environment
├── vite.config.ts            # Web build + Zero-Trust Content-Security-Policy (meta tag, headers, dist/_headers)
├── vitest.config.ts          # Unit tests (src/__tests__/)
├── .github/workflows/ci.yml  # Verification on Windows + Linux; ci/github-actions-ci.yml is a mirror
├── ci/github-pages-deploy.yml # GitHub Pages deployment (copy to .github/workflows/ to enable)
├── scripts/
│   ├── setup.mjs / start.mjs / verify.mjs  # npm run setup · npm start · npm run verify
│   ├── package.mjs           # Zips the built extension (served by the app + release/)
│   ├── preflight.mjs         # Friendly dependency/Node check before every build
│   ├── build-extension.mjs   # Independent standalone IIFE bundler for Manifest V3 content scripts
│   ├── e2e-extension.mjs     # Playwright end-to-end test of the built extension (npm run test:e2e)
│   ├── e2e-fixtures.mjs      # Synthetic TikTok / YouTube / Reddit pages mirroring real markup
│   ├── e2e-webapp.mjs        # Playwright end-to-end test of the web app (npm run test:e2e:web)
│   ├── capture-screenshots.mjs # Regenerates docs/screenshots/ from a production build
│   ├── smoke-test-phase3.mjs # Phase 3 automated manifest & bundle validator
│   └── smoke-test-phase4.mjs # Phase 4 CSP / receipt / dependency validator
└── src/
    ├── shared/               # Database schema (Dexie), shared contracts, and NetworkMonitor
    ├── ai/                   # Engine controller, Chrome Gemini Nano, WebLLM, and heuristic engines
    ├── simulation/           # Synthetic personas & deterministic random drift emitters
    ├── parser/               # Web Worker JSZip parsers + in-browser synthetic sample archive generator
    ├── extension/            # MV3 service worker, in-page HUD, feed observers for TikTok/YouTube/Reddit
    └── dashboard/            # React UI (Live Stream, History Heatmap, Identity Diff, Zero-Trust Inspector)
```

---

## License

MIT License — Free to use, inspect, fork, and sousveil.

### Review packages and import limits

Run `npm.cmd run release:prepare` after verification to package the built web app and extension with SHA-256 checksums under `release/`. This command does not publish or push. Windows Chromium startup error 14001 can be addressed with `npm.cmd run repair:test-browser`, which copies the official runtime unchanged into the ignored project dependency cache.

History Mode accepts up to 30 selected Google files/ZIP parts, with limits of 64 MB per extracted history file, 256 MB total history and 500,000 distinct activity records. Unrelated media/mail in a ZIP is not loaded. Import coverage, duplicate/skipped counts, dates, products and channel frequencies are displayed locally. English HTML dates with explicit supported time zones are parsed; unsupported localized dates are counted as skipped. Use JSON for unsupported locales. Google and TikTok exports are imported separately. See [release review](docs/RELEASE_REVIEW.md) for limitations and remaining manual checks.
