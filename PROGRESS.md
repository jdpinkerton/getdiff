# PROGRESS.md — getdiff Implementation Tracking

> Live status and milestone tracker. Updated after each milestone or phase.
> All components follow the Zero-Trust / 100% Client-Side architecture specified in `AGENTS.md`.

---

## Current Status: Phase 3 Complete (Awaiting Browser Verification)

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
- [x] **Verification:**
  - TypeScript check: `npx.cmd tsc -b` passes (exit 0).
  - Dual build: `npm run build:all` compiles both web app (`dist/`) and extension (`dist-extension/`) cleanly.
  - Automated test: `node scripts/smoke-test-phase3.mjs` verifies Manifest V3 compatibility and bundled artifacts.

---

### Phase 4: Portfolio Polish & Zero-Trust Verification ⏳ (Next)
- [ ] Interactive "Zero-Trust Network Inspector" modal/badge proving 0 bytes of personal data leave `localhost`.
- [ ] Visual telemetry audit log and exportable cryptographic proof.

---

## How to Run & Test Phase 3

### 1. Build the Extension
```powershell
npm.cmd run build:extension
```
This generates the loadable unpacked extension in `dist-extension/`.

### 2. Load the Extension in Chrome / Brave / Edge
1. Navigate to `chrome://extensions`.
2. Toggle on **Developer mode** (top right corner).
3. Click **Load unpacked** (top left).
4. Select the `getdiff/dist-extension` directory.

### 3. Test Live Feed Telemetry
1. Open the dashboard at `http://localhost:5173`.
2. In the left panel under **Feed Telemetry Source**, switch to **"Browser Extension"**.
3. Note the green connection badge: `● Extension Connected (v0.1.0)`.
4. Open a new tab to [TikTok](https://www.tiktok.com), [YouTube Shorts](https://www.youtube.com/shorts), or [Reddit](https://www.reddit.com).
5. Scroll through a few videos or posts; watch the `getdiff` dashboard capture the live dwell-times, author handles, and ad disclosures, and see the local AI update your shadow profile in real time!
