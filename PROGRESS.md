# PROGRESS.md — getdiff Implementation Tracking

> Live status and milestone tracker. Updated after each milestone or phase.
> All components follow the Zero-Trust / 100% Client-Side architecture specified in `AGENTS.md`.

---

## Current Status: Review Ready — All Automated Checks Pass; Live Signed-In / Native Browser Checks Remain

### Phase 1: Foundation & Simulation Loop ✅
- [x] **Universal Context & Rules:** `AGENTS.md`, `CLAUDE.md`, and `PROGRESS.md` initialized and synchronized.
- [x] **Project Toolchain & Dependencies:** Vite 8, React 19, Tailwind CSS v4, TypeScript (strict), Dexie.js (v4), Dexie React Hooks, Lucide React, and `@mlc-ai/web-llm`.
- [x] **Shared Contracts & IndexedDB Store (`src/shared/`):**
  - `types.ts`: `FeedEvent`, `ShadowProfile`, `InferredTag`, `GdprArchiveSummary`.
  - `db.ts`: IndexedDB database (`getdiff`) with tables `events`, `profiles`, `archives`, `settings`.
- [x] **Dual-Engine Local AI Layer (`src/ai/`):**
  - `engine.ts`: `InferenceEngine` interface, lazy loading, and `EngineController` with silent heuristic fallback.
  - `taxonomy.ts`: Weighted keyword taxonomy covering demographics, psychographics, commercial intents, and lifestyle.
  - `engines/heuristic.ts`: Deterministic, dwell-weighted keyword/attention scorer with hashtag-squash matching and asymptotic confidence scaling.
  - `engines/chromeAI.ts`: Fast Mode using Chrome's native `LanguageModel` Prompt API (Gemini Nano) with schema constraints.
  - `engines/webllm.ts` & `webllm.worker.ts`: Paranoid Mode using `@mlc-ai/web-llm` running off the main thread on WebGPU.
  - `prompts.ts` & `normalize.ts`: System prompts, JSON schema, and untrusted output repair/normalization.
  - `profiler.ts`: Coalescing async loop that updates shadow profiles in IndexedDB as events stream in.
- [x] **Simulation Emitter & Synthetic Personas (`src/simulation/`):**
  - Seeded PRNG (`mulberry32`) with exploration → exploitation drift as impressions accumulate.
  - Persona A: *Burned-out Denver Tech Worker* (33, RiNo, $145k, mountain escapism, quiet quitting).
  - Persona B: *Gen-Z Manga & Fitness Enthusiast* (20, college sophomore, dorm, anime/gym, physique anxiety).
- [x] **Dashboard UI Shell (`src/dashboard/`):**
  - App shell with mode navigation (`Live Mode`, `History Mode`, `Identity Diff`) and Zero-Trust local indicator.
  - Live Feed Telemetry stream showing dwell-time bars, sponsored ad badges, and user interactions.
  - Simulation controls (Persona selector, Play/Pause, Reset session, 1x/2x/4x speed toggle).
  - Engine Selector card with live availability probe and download progress bars.
  - Inferred Shadow Profile card with algorithmic narrative, demographic breakdown, vulnerabilities, advertiser commercial segments, and expandable ground truth comparison.

---

### Phase 2: History Mode / GDPR Dropzone & Identity Diff ✅
- [x] **Client-Side Archive Parsers (`src/parser/`):**
  - `tiktok.ts`: Extracts `Inferred Interests`, `Advertiser List`, and transforms browsing history into a 7×24 activity heatmap matrix.
  - `google.ts`: Parses Google Takeout `watch-history.json` / `MyActivity.json` into activity metrics and channel/ad topics.
  - `parser.worker.ts`: Web Worker leveraging `JSZip` to decompress and parse multi-megabyte archives completely off the main thread.
  - `client.ts`: Main-thread client interface communicating with the worker and persisting parsed summaries to `IndexedDB`.
- [x] **Recruiter Sample Archive Generator (`src/parser/sampleArchive.ts`):**
  - Synthesizes realistic 450+ browsed items clustered into authentic doomscrolling hours (morning, lunch, late-night).
  - One-click in-memory import ("Load Demo TikTok Export").
  - Client-side downloadable `sample-tiktok-export.zip` bundled for drag-and-drop manual testing.
- [x] **History Mode UI (`src/dashboard/components/HistoryView.tsx` & `ActivityHeatmap.tsx`):**
  - Drag-and-drop dropzone supporting `.zip` and `.json`.
  - Real-time progress bar reporting decompression and parsing percentages.
  - Interactive 7 (days) × 24 (hours) GitHub-style activity heatmap with hover frequency inspection and peak time detection.
  - Categorized chips for official Inferred Interests and targeting Advertisers.
- [x] **The "Identity Diff" View (`src/dashboard/components/IdentityDiffView.tsx`):**
  - Git diff interface comparing official admitted tags (`-` Red) against real-time inferred shadow profile tags (`+` Green).
  - Semantic fuzzy-matching & domain clustering (`Software Development` ↔ `Software Engineering`, `Hiking & Camping` ↔ `Outdoors & Hiking`).
  - Metrics breakdown: Confirmed Overlap, Stale/Official Only (`-`), Subconscious/Latent Signals (`+`), and Jaccard alignment score.
  - Toggle between Split Diff (side-by-side) and Unified Diff.

---

### Phase 3: Manifest V3 Extension Bridge ✅
- [x] **Manifest V3 Core (`src/extension/manifest.json`):**
  - Declarative configuration with `background.service_worker`, content scripts, and host permissions for TikTok, YouTube, Reddit, and localhost.
- [x] **Viewport & Dwell-Time Engine (`src/extension/content/observer.ts`):**
  - Resilient `DOMFeedObserver` combining `IntersectionObserver` (threshold 0.55) and `MutationObserver`.
  - Accurately clocks viewport residence in milliseconds and filters out sub-600ms scroll flickers.
- [x] **Platform DOM Scrapers (`src/extension/content/`):**
  - `tiktok.ts`: Scrapes video author, captions, hashtags, and sponsored ad tags.
  - `youtube.ts`: Observes YouTube Shorts & Feed items, extracts titles, channel names, and ad badges.
  - `reddit.ts`: Observes Reddit posts, extracts subreddits, titles, and promoted markers.
- [x] **Service Worker & Dashboard Bridge:**
  - `background.ts`: Service worker managing connections, updating extension action badge count, and relaying events.
  - `bridge.ts`: Injected into localhost dashboard tab; handles bidirectional handshake (`GETDIFF_PING`/`PONG`) and forwards telemetry via `window.postMessage`.
  - `hooks.ts`: Added `useExtensionBridge()` hook in React that automatically routes real feed events into local `IndexedDB` and notifies the profiler.
- [x] **Dedicated Extension Build Target:**
  - `vite.extension.config.ts`: Independent bundler producing loadable extension in `dist-extension/` with automated manifest copying.
  - Added `npm run build:extension` and `npm run build:all` scripts.
- [x] **In-Page Floating HUD & Native Chrome Side Panel (`src/extension/content/hud.ts` & `manifest.json`):**
  - Shadow DOM floating pill (`-+ getdiff`) injected directly onto TikTok, YouTube, and Reddit with live dwell/tag ticker and expandable mini-auditor (Shadow Profile + Telemetry Stream tabs).
  - Native Chrome `sidePanel` integration (`index.html?mode=sidepanel` bundled directly inside `dist-extension/`), opening alongside the active feed via toolbar icon click or the HUD's `◧ Side Panel` button—no `localhost` tab required.
  - Persistent event buffer (`getdiff.recentEvents`) in `background.ts` (`GETDIFF_HISTORY_SYNC`) so opening the Side Panel or Dashboard mid-session immediately syncs prior feed events.
- [x] **Telemetry Enhancements:**
  - Added video playback rate normalization (`dwellMs * playbackRate`).
  - Added mouse hover dwell tracking for text and card feeds.
  - Added text selection and highlight detection.
  - Added dislike and downvote active suppression penalties (`-1.8×` weighting).
- [x] **Verification:**
  - TypeScript check: `npx.cmd tsc -b` passes (exit 0).
  - Dual build: `npm run build:all` compiles both web app (`dist/`) and extension (`dist-extension/`) cleanly.
  - Automated test: `node scripts/smoke-test-phase3.mjs` verifies Manifest V3 compatibility, `sidePanel` config, and bundled artifacts.

- [x] **HUD / Side Panel hardening (2026-10-16, Claude):** behavioural end-to-end testing in real Chromium found 6 pipeline bugs that the file-presence smoke tests could not see. Fixed:
  - **Side Panel showed 0 events when opened mid-session** — `useExtensionBridge` connected before the session id was restored, so the `GETDIFF_HISTORY_SYNC` replay was filed under a throwaway `ext-live` session. The bridge now waits for the session id.
  - **Every Side Panel re-open re-imported the whole buffer** — de-dup was in-memory only. Ingest now checks IndexedDB (`ts` index + session/platform/caption) before inserting.
  - **HUD "Reset" was undone by the next scroll** — it only cleared `chrome.storage`; the background's in-memory buffer re-persisted everything and the badge never reset. New `GETDIFF_RESET` message: background clears buffer + badge + storage and broadcasts to every Side Panel / dashboard Port and localhost bridge. Dashboard "Clear Feed" (extension mode) sends the same reset, so all surfaces stay consistent.
  - **HUDs in other tabs went stale** — each tab only hydrated once. HUD now follows `chrome.storage.onChanged`, so every TikTok/YouTube/Reddit tab shows the same live count/profile and Reset clears all of them.
  - **MV3 service-worker wake could wipe the buffer** — storage restore was async while the waking message was handled immediately, overwriting history with one event. All handlers now await a `ready` promise.
  - HUD drawer keeps its scroll position across live re-renders; pill no longer crushes the author name.
  - Side Panel UI: compact single-row header (no wrapping), short tab labels, footer hidden; the simulation persona's "ground truth" box is hidden in Extension mode (real feeds have no ground truth).
- [x] **Real end-to-end test (`scripts/e2e-extension.mjs`, `npm run test:e2e`):** loads `dist-extension/` into headless Chromium via Playwright, serves a synthetic YouTube feed through request interception (no network, no accounts), and asserted 18 behaviours (now 28 — see Post-Phase Hardening below): Side Panel registration, HUD mount/count, background buffering, history sync on panel open, live relay, no duplicates on re-open, drawer render, Reset propagation (buffer, badge, panel session), cross-tab HUD sync, buffer survival across a forced service-worker teardown, full-tab render, zero page errors. Pre-fix build: 9/18. Current build: 18/18 (3 consecutive runs).
  - **Not covered by automation:** the actual browser Side Panel chrome (headless has none — the panel page is tested as a narrow tab), `sidePanel.open()` from the HUD button (requires a real user gesture), and live TikTok/YouTube/Reddit DOM selectors (verify manually; platforms change markup often).

---

### Phase 4: Portfolio Polish & Zero-Trust Verification ✅
- [x] **Browser-Enforced Network Policy (`vite.config.ts`):**
  - Injects a strict Content-Security-Policy (`connect-src 'self'` + allowlisted open-weight model hosts) via `<meta http-equiv="Content-Security-Policy">` and dev/preview HTTP headers.
  - Emits `dist/_headers` at build time so static production hosts enforce the policy across both the main page and background Web Workers.
- [x] **Runtime Network Monitor (`src/shared/networkMonitor.ts`):**
  - Wraps main-thread `window.fetch` and `XMLHttpRequest` with strict origin parsing and listens for `securitypolicyviolation` events.
  - Explicitly documents observation scope (main-thread requests + CSP blocks; worker traffic is governed by the HTTP CSP header rather than main-thread logging).
- [x] **Interactive Zero-Trust Network Inspector (`src/dashboard/components/ZeroTrustInspectorModal.tsx`):**
  - Clickable header badge (`Network-locked · 100% local · Inspect`).
  - Separates **Enforcement** (CSP meta tag + worker HTTP header check) from **Observation** (completed external requests, local asset count, CSP blocks).
  - Multi-channel **Airgap Probe** firing test requests via `fetch`, `navigator.sendBeacon`, and `Image` against `example.com` and verifying that the browser blocks all three (`3/3 blocked`).
  - Accurate technical explainer detailing CSP enforcement, observation blind spots, on-device AI, and unencrypted browser `IndexedDB` storage.
- [x] **Unsigned Audit Receipt (`fingerprintProfile` & `buildAuditReceipt`):**
  - Canonical SHA-256 profile fingerprint shared between **"Copy Fingerprint"** and **"Export Receipt (.json)"**.
- [x] **Portfolio Documentation & Verification:**
  - Automated validator: `node scripts/smoke-test-phase4.mjs` verifying CSP injection, `dist/_headers`, canonical SHA-256 digest generation, and zero telemetry dependencies.
  - Added `LICENSE` (MIT) and updated `README.md`.

---

### Post-Phase Hardening: Live-Site Audit, Shorts Tracking & Demo Polish ✅ (2026-10-16, Claude)
- [x] **Live-site selector audit** (youtube.com + tiktok.com inspected in a real browser; reddit.com was not reachable from the audit browser, so Reddit follows the shreddit components as used by maintained userscripts — **verify manually**):
  - **YouTube Shorts was not being captured at all**: the player recycles one `ytd-reel-video-renderer`, so `IntersectionObserver` never saw anything leave. New `ActiveItemTracker` (`observer.ts`) tracks Shorts and `/watch` by URL; metadata is accepted only once the recycled renderer agrees with `document.title`, so captions/channels are never attributed to the wrong short.
  - YouTube home/channel grids moved to `yt-lockup-view-model` (no `#video-title`) — titles were being lost; channel names were duplicated by a hidden tooltip; standalone search ads (`ytd-ad-slot-renderer`, `ytd-search-pyv-renderer`) and Shorts shelves (`ytm-shorts-lockup-view-model`) were never observed. All fixed; ads record headline — description and advertiser domain.
  - TikTok: author handle from the profile href (the visible text is the display name); like/save from `aria-pressed`; "Sponsored" label text.
  - Reddit: `shreddit-ad-post`, `post-title` / `author` attributes, vote state read from the post's shadow root.
  - Observer: one shared `TelemetryEmitter`/HUD per tab, `ts` = time the item appeared, dwell paused while the tab is hidden, rAF-batched rescans.
  - Checked: YouTube enforces Trusted Types, but extension content scripts (isolated world) are exempt, so the HUD's `innerHTML` rendering is fine. The YouTube e2e fixtures send the same CSP header as a regression guard.
- [x] **Extension preview in the web demo** (`HudPreviewModal.tsx`): Live Mode → **"Preview extension HUD"** mounts the *real* `InPageHud` (now configurable: container, storage sync, button actions) over a mock feed driven by the simulation, so recruiters see the extension without installing it. Responsive down to phone width.
- [x] **Tests:** `scripts/e2e-fixtures.mjs` holds synthetic pages for YouTube (home lockups, search with ad + Shorts shelf, recycled Shorts player), TikTok and Reddit modelled on the audited markup. `npm run test:e2e` now runs **28 checks** (pipeline + every extractor); 28/28 pass across repeated runs.
- [x] **Docs:** README gains screenshots (`docs/screenshots/`, regenerate with `node scripts/capture-screenshots.mjs` after `npm run build`), an extension section, a testing section, and drops a claim the code didn't support ("Not Interested" detection).
- **Still manual:** HUD `◧ Side Panel` button in a real Chrome (needs a user gesture); a scroll through live Reddit; re-audit selectors whenever a platform redesigns (update `src/extension/content/*` and the matching fixture together).

### Accuracy Pass, Unit Tests, Web-App E2E & CI ✅ (2026-10-16, Claude)
- [x] **Claims vs. reality:**
  - HUD footer said "🔒 Network-locked · 0B sent" while sitting on TikTok/YouTube (not network-locked, nothing measured). Now "🔒 Local only · no network calls", which is true by construction: content scripts never fetch.
  - Airgap Probe reported **"5/3 blocked"** inside the extension (manifest CSP and `<meta>` CSP each report the same block). Violations are now de-duplicated, and the probe counts distinct channels.
  - README no longer says a local LLM always runs. It notes the deterministic fallback and the JSON-export requirement for TikTok and Takeout.
- [x] **Bugs found by the new tests, fixed:**
  - **Google Takeout import labelled every watched *channel* as an "advertiser".** Advertisers now come only from entries marked "From Google Ads". Takeout has no inferred interests, and the UI now says so.
  - **TikTok parser only understood one export layout.** It now walks the document and matches sections by name: old and new section names, list or `|`-string interests, and Off-TikTok Activity sources as advertisers. It also ignores placeholder values such as "None".
  - **Identity Diff "Jaccard" was wrong.** A matched pair was counted twice, so a perfect 1:1 match showed 50%. Fuzzy matching used raw substrings ("Tea" matched "Team Sports", "tech" matched "Biotech"). It now uses whole-word and stemmed matching, and the logic was extracted to `src/dashboard/lib/identityDiff.ts`.
  - **Identity Diff defaulted to the newest archive even when it had no interests**, e.g. a Google import. It now prefers the newest archive that has some.
  - **Dropping a second file mid-import raced the first.** Imports are now one at a time.
  - **A Takeout `.zip` exported as HTML gave a generic error.** It now tells you to re-export as JSON.
- [x] **Tests:**
  - `npm test`: 36 Vitest unit tests in `src/__tests__/`. The new parser tests fail on the previous parsers, as intended.
  - `npm run test:e2e:web`: 11 checks of History Mode, the parser worker (demo, downloaded `.zip`, Takeout JSON), Identity Diff and Zero-Trust Inspector against the production build with its CSP header. It also asserts that no request completes outside localhost.
- [x] **CI:** `ci/github-actions-ci.yml` (copy to `.github/workflows/ci.yml` to enable; workflow files can't be written remotely) runs typecheck, unit tests, `build:all`, the smoke tests and both e2e suites. It uploads extension screenshots as an artifact. The same sequence passes in a fresh clone. It has not run on GitHub yet, because nothing has been pushed.

### Easy Running for You and for Evaluators ✅ (2026-10-17, Claude)
- [x] **One-command scripts** (plain Node, Windows-friendly):
  - `npm run setup`: checks the Node version, then installs dependencies and Playwright Chromium (`-- --no-browsers` skips it) and builds everything.
  - `npm start`: rebuilds only if sources changed, serves the production build with the real CSP header, opens the browser, and prints the tour link and extension folder.
  - `npm run verify`: everything CI runs, with a PASS/FAIL table. `--quick` skips the browser suites. If Chromium isn't installed, those suites show as SKIP rather than failing.
  - `npm run package`: zips the extension to `dist/getdiff-extension.zip` and `release/`. It runs as part of `build:all`.
- [x] **Launchers:** `Start getdiff.cmd` (double-click on Windows) and `start-getdiff.sh`. On first run they set up without the test browser, then start.
- [x] **Build no longer breaks on missing test tooling:**
  - This is the issue behind the `tsconfig.app.json` exclusion added on 16 Oct: `node_modules` predated Vitest/Playwright, so `tsc -b` failed on `src/__tests__`.
  - The exclusion stays, and tests are type-checked separately via `tsconfig.test.json` (`npm run typecheck`).
  - `npm run build` only checks app code, and a `prebuild` preflight names any missing package and says to run `npm install`.
- [x] **Guided tour** (`GuidedTour.tsx`):
  - First visit to the hosted app shows an invite (remembered in localStorage).
  - The header has a **Tour** button, and `?tour` starts the tour directly.
  - Six steps drive the real UI: live profiler → extension HUD preview → demo GDPR export → Identity Diff → Zero-Trust Inspector → extension download.
  - It never appears inside the extension.
- [x] **Extension install without building:**
  - `ExtensionInstall.tsx` offers the zip served from the same site, with four install steps and a copy button for `chrome://extensions`, which pages can't link to.
  - It shows in Live Mode → Browser Extension and in the tour's last step.
  - Under `npm run dev`, where no zip exists, it explains how to build one instead.
- [x] **Hosting:**
  - `base: './'` makes the build work at a root or sub-path, verified served from `/getdiff/`.
  - `ci/github-pages-deploy.yml` deploys to Pages; copy it to `.github/workflows/` and set Pages source to GitHub Actions.
  - `netlify.toml` and `.stackblitzrc` are included.
  - Repo URLs point to `github.com/jdpinkerton/getdiff`. The demo links assume Pages at `jdpinkerton.github.io/getdiff/`.
- [x] **Tests:**
  - `test:e2e:web` now has 21 checks: invite shown once, `?tour` walks all 6 steps, and the served zip has `manifest.json` at its root.
  - The extension suite's worker lookup was hardened against a startup race.
  - `verify` passes in a fresh clone after `setup`.
- **Not verified:** the `.cmd` launcher and `openBrowser` on real Windows (they were written for it but only run on Linux here), StackBlitz, and the Pages and Netlify deploys (they need the repo pushed).

### Overlay Controls: Close, Turn Off, Move, Resize, Right-Click ✅ (2026-10-17, Claude)
- [x] **Reported:** "the pill is always there, even with PowerShell closed". The extension lives in Chrome, separate from `npm start`, and had no off switch.
- [x] **On/off model** (`src/shared/extensionSettings.ts`, kept in `chrome.storage` so every context agrees):
  - *Hide overlay*: auditing continues.
  - *Turn off on a site*: trackers are stopped, every listener they added is removed, and the overlay is removed.
  - *Pause everywhere*.
  - The background also drops in-flight telemetry from switched-off sites.
- [x] **Overlay (`hud.ts`):**
  - **×** on the pill and the card opens Hide / Turn off on {site} / Pause. Each shows a toast with Undo and says where to turn it back on.
  - Right-click menu.
  - Drag the pill or the card header.
  - Native corner resize of the card.
  - Position and size persist, and are clamped on screen.
  - Rendering now patches live regions instead of rebuilding, so drags, resizes, scroll and menus survive live updates.
- [x] **Toolbar icon:**
  - Right-click menu: Pause everywhere, Audit {site}, Show in-page overlay, Reset overlay position & size, and How to turn getdiff off completely…
  - Per-tab **OFF** badge.
- [x] **Side Panel:**
  - Status bar ("Auditing tiktok.com" / "Off on tiktok.com" / "Paused everywhere") with the same controls.
  - Right-click anywhere opens them; the native menu is kept for text fields and selections.
  - **×** closes the panel (`sidePanel.close()` on Chrome 141+, else `window.close()`).
  - "Turning getdiff off" help dialog.
- [x] **"Likes get undone on TikTok"** (reported, not reproduced; I can't sign in to TikTok):
  - getdiff never clicks, dispatches events, cancels input or touches the page's network.
  - Its listeners are passive and read-only.
  - New e2e guard: a like on the TikTok fixture must stay liked with the overlay live and the feed observed. It does, with exactly one state change.
  - To confirm on the real site: turn getdiff off on tiktok.com and like again. If likes still revert, TikTok is rejecting them server-side.
- [x] **Tests:** extension e2e now has 54 checks, covering menus, drag/resize persistence, per-site off (nothing recorded, OFF badge, Undo), hide, pause, Side Panel controls and the like guard. `verify` is all green.
- **Not verifiable headless:** the toolbar icon's right-click menu (no browser chrome) and closing the real Side Panel.

---

### Windows Baseline Review (2026-10-29, Codex)
- Confirmed the latest implementation commit is `d10d25c` (overlay controls, 2026-10-17); `AGENTS.md` and `CLAUDE.md` remain identical.
- Added `user export examples/` to `.gitignore`: the user identified its contents as real personal Google exports. Keep these archives local; never commit them or copy their contents into fixtures, logs, screenshots, or documentation.
- Restored missing `playwright` and `vitest` using `npm.cmd run setup`; npm also synchronized the existing Node engine requirement into the lockfile.
- Fixed Windows subprocess execution in `scripts/lib/env.mjs`: only `.cmd`/`.bat` wrappers use a shell. Running Node directly preserves `C:\Program Files\...` and arguments containing spaces; smoke checks and Chromium detection now work outside the restricted environment.
- Baseline: TypeScript, all 36 unit tests, web + extension builds, four smoke checks, and 21 web-app browser checks passed. The extension browser suite cannot start full Chromium on this machine (`launchPersistentContext: spawn UNKNOWN`), including a direct launch without extension arguments. Do not count this suite as passed. Browser tests need access to the installed Playwright browser in the user's profile.
- UI/UX audit and fixes: persistent synthetic-demo context and workflow guidance; readable profile values; estimate/score explanations; plain-language comparison metrics; a missing-interests explanation instead of misleading zero scores; JSON/single-file import requirements; immediate import lock and same-file retry; accessible selection states, focus outlines, reduced motion, and heatmap arrow-key navigation; inspector dialog focus, Escape, and return to trigger. Responsive checks identified and fixed a header overflow at 320px.
- Fixed archive selection across History → Compare → History navigation and replaced the comparison's initial empty-state flash with a local-data loading state.
- Final web verification: **30/30 browser checks pass**, including missing-interest comparisons, preserving archive selection, inspector keyboard behavior, 320/390px layouts and heatmap navigation. `npm.cmd run verify -- --quick` passes all seven non-browser stages (36 unit tests); `npm.cmd run build:all` also passes after the final loading-state change. Reinstalling official Chromium with `npx.cmd playwright install --force chromium` did not resolve the full-browser `spawn UNKNOWN` failure; the extension suite remains blocked before any checks run. The web suite uses the working headless-shell executable. No full-verification success is claimed.
- Capture synthetic-only review screenshots with `npm.cmd run test:e2e:web -- --screenshots`; outputs go to ignored `e2e-screenshots/`. The production dashboard was also inspected interactively at desktop and 320px widths. Real-feed DOM behavior and browser Side Panel chrome remain manual checks.
- Reproduce full verification with `npm.cmd run verify`; launch the production app with `npm.cmd start`.

### Real-export compatibility, inference audit and release preparation ✅ (2026-10-29, Codex)
- User authorized local validation against their private Google exports and requested release preparation only: **do not publish or push**.
- ZIP-directory inspection found HTML Takeout activity, including histories inside multi-GB archives. Added `@zip.js/zip.js` native Blob-based selective reading (no whole-ZIP buffering) and `htmlparser2` SAX parsing in the worker (no rendered HTML, script execution or external asset loads). Existing JSZip remains for synthetic exports/packaging.
- Added HTML + JSON activity collection, multi-file selection, overlap de-duplication, coverage metadata, channel frequencies distinguished from interests/advertisers, explicit date-zone handling, and import cancellation. Bounds: 30 selected files, 64 MB per extracted history, 256 MB history per import, 500,000 distinct records. Unrelated ZIP entries are ignored. Google and TikTok cannot be merged in one import.
- Local parser validation passed on every private archive group containing supported history, with no date-format failures. No private content was copied into fixtures, screenshots, tracked files or logs; local-only validation helpers are under ignored `exports/`.
- Private exports passed both local parser checks and a combined browser-worker import using an ephemeral browser profile with outside requests blocked. Only aggregate pass/fail/coverage information was logged. The user's normal dashboard storage was not populated with private data.
- Scoring audit: distinct-content support counts now cap thin/repeated evidence; demographic/emotional estimates require corroboration; disliked ads no longer get a positive commercial floor. Prompts explicitly treat feed text as untrusted and prohibit unsupported certainty. UI exposes evidence in keyboard-accessible disclosures.
- Comparison audit: exact labels outrank broad high-score matches; software and device/gadget topics no longer collapse together. Only interest tags contribute to the overlap metric; demographic, psychological and commercial estimates remain visible separately.
- Windows Chromium issue resolved with an unchanged runtime copy in ignored `node_modules/.cache/getdiff-chromium/`. `npm.cmd run repair:test-browser` reproduces this local path workaround for error 14001; no security/registry changes. Extension tests automatically discover the cache.
- The three apparent Reddit failures were test cross-tab contamination from a late TikTok visibility flush. Capture now isolates platform and entry time, preserving the actual extractor assertions.
- **Final `npm.cmd run verify`: every stage passes**, with **47 unit tests, 54 extension e2e checks, 33 web e2e checks**, types, both builds and all smoke tests. Browser checks include inert HTML, merged ZIP parts, duplicate detection, cancellation, selection continuity, keyboard dialogs/heatmap and narrow layouts.
- Public live probes were attempted with a fresh profile, without login/actions. YouTube was unreachable; TikTok and Reddit returned pages without matching feed content. These are **unverified**, not successful selector audits. Native Side Panel browser chrome and signed-in feeds remain manual checks. Optional on-device LLMs remain hardware-dependent and were not downloaded/tested.
- Added Windows/Linux verification under `.github/workflows/ci.yml` (mirrored in `ci/github-actions-ci.yml`), using synthetic data only. It has not run remotely because nothing has been pushed. Deployment remains disabled.
- `npm.cmd run release:prepare` passes: checks build boundaries and known private-export paths, produces web/extension review ZIPs and SHA-256 checksums in ignored `release/`, and performs no publishing. `docs/RELEASE_REVIEW.md` records import limits, hosting requirements, reproduction and remaining checks. Netlify build runtime matches the verified Node 24 environment.
- Final visual QA refreshed the synthetic dashboard, HUD preview and Side Panel README images. HUD uncertainty wording now matches the dashboard. Final screenshot-enabled `npm.cmd run verify` passes all nine stages (47 unit, 54 extension, 33 web checks); the HUD assertion was updated with its clarified label. Verification output now preserves failure lines even when the tail of a long suite would hide them.
- Real Edge troubleshooting: user confirmed the localhost bridge reports connected and the Side Panel opens through Edge's Extensions menu. Read-only inspection of the getdiff menu on TikTok found global **Pause getdiff everywhere** checked, while site access and Show in-page overlay were enabled. Left the menu open for the user to resume auditing; no browser permissions/settings were changed and no feed content was saved to project files. Live TikTok event capture remains unverified until resumed.

## How to Run & Test All Phases

### 0. Quickest
```powershell
npm.cmd run setup     # once
npm.cmd start         # opens the app; add ?tour for the guided tour
npm.cmd run verify    # every check, summary table
```
(Or double-click `Start getdiff.cmd`.)

### 1. Build Both Web App & Extension
```powershell
npm.cmd run build:all
```
Compiles web app to `dist/` (including `dist/_headers`) and standalone extension to `dist-extension/`.

### 2. Run Automated Verification Suites
```powershell
node scripts/smoke-test-phase3.mjs
node scripts/smoke-test-phase4.mjs
npx.cmd playwright install chromium   # once
npm.cmd test                          # 47 unit tests
npm.cmd run test:e2e                  # real-browser extension test, 54 checks (needs build:all first)
npm.cmd run test:e2e:web              # web-app test, 33 checks (needs build first)
node scripts/capture-screenshots.mjs  # optional: refresh README screenshots (needs npm run build)
```

### 3. Test Live in Browser
1. Start the dev server: `npm.cmd run dev` (or preview `npm.cmd run preview`).
2. Open `http://localhost:5173`.
3. Click the green **`Network-locked · 100% local · Inspect`** badge in the header:
   - Check that **1 · Enforcement** shows `Policy active (Page: meta tag ✓ · Workers: HTTP header ✓)`.
   - Click **"Run Airgap Probe"** and confirm it reports `✓ 3/3 blocked` with three `blocked` CSP entries in the Network Log.
   - Click **"Copy Fingerprint"** or **"Export Receipt (.json)"** and confirm the SHA-256 fingerprint matches across both.
4. Load or reload the unpacked extension from `dist-extension/` in `chrome://extensions` to audit live feeds from TikTok, YouTube Shorts, or Reddit with real-time playback speed, hover, highlight, and dislike tracking!

