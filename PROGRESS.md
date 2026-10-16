# PROGRESS.md — getdiff Implementation Tracking

> Live status and milestone tracker. Updated after each milestone or phase.
> All components follow the Zero-Trust / 100% Client-Side architecture specified in `AGENTS.md`.

---

## Current Status: Project Complete (Phases 1-4 Complete & Verified)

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

## How to Run & Test All Phases

### 1. Build Both Web App & Extension
```powershell
npm.cmd run build:all
```
Compiles web app to `dist/` (including `dist/_headers`) and standalone extension to `dist-extension/`.

### 2. Run Automated Verification Suites
```powershell
node scripts/smoke-test-phase3.mjs
node scripts/smoke-test-phase4.mjs
```

### 3. Test Live in Browser
1. Start the dev server: `npm.cmd run dev` (or preview `npm.cmd run preview`).
2. Open `http://localhost:5173`.
3. Click the green **`Network-locked · 100% local · Inspect`** badge in the header:
   - Check that **1 · Enforcement** shows `Policy active (Page: meta tag ✓ · Workers: HTTP header ✓)`.
   - Click **"Run Airgap Probe"** and confirm it reports `✓ 3/3 blocked` with three `blocked` CSP entries in the Network Log.
   - Click **"Copy Fingerprint"** or **"Export Receipt (.json)"** and confirm the SHA-256 fingerprint matches across both.
4. Load or reload the unpacked extension from `dist-extension/` in `chrome://extensions` to audit live feeds from TikTok, YouTube Shorts, or Reddit with real-time playback speed, hover, highlight, and dislike tracking!

