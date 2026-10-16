# `getdiff` — The Zero-Trust Algorithmic Auditor

> **`git diff` for your digital shadow profile.**  
> Compare what social platforms *officially admit* they know about you (GDPR/CCPA exports) against what their recommendation algorithms are *actively testing on you right now* (live feed & ad inference) — 100% locally in your browser.

[![Architecture: 100% Client-Side](https://img.shields.io/badge/Architecture-Zero--Trust_%2F_Local--First-success)](#zero-trust-privacy-architecture)
[![AI: On-Device WebGPU & Gemini Nano](https://img.shields.io/badge/Local_AI-WebLLM_%7C_Chrome_Prompt_API-blue)](#dual-engine-local-ai)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6)](#tech-stack)
[![Chrome MV3 Extension](https://img.shields.io/badge/Extension-Manifest_V3-orange)](#manifest-v3-extension)

---

## Why `getdiff` Exists

Recommendation algorithms on TikTok, YouTube Shorts, and Reddit don't just entertain—they continuously build and calibrate a **behavioral shadow profile** predicting your demographics, psychographics, anxieties, and commercial intents. 

Normally, this profiling happens inside an opaque algorithmic black box. **`getdiff`** flips the one-way mirror around using client-side **sousveillance** (watching the watchers):

1. **History Mode (`base` commit — What They Admit):** Drag and drop your official GDPR/CCPA data export (`.zip` / `.json`). `getdiff` unzips and parses the archive entirely in an isolated in-browser Web Worker using `JSZip`, extracting hardcoded `inferred_interests`, advertiser lists, and rendering a 7×24 activity heatmap.
2. **Live Mode (`HEAD` — What They're Testing Now):** Observe your live feeds via our Manifest V3 Browser Extension (or run the instant synthetic demo stream). Captions, hashtags, sponsored ad labels, playback speeds, mouse hover dwell, and engagement signals are processed by an **on-device Local LLM** to deduce the real-time targeting profile.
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

- **Simulated Live Stream Mode:** In Live Mode, choose **"Simulated Demo"**, pick a synthetic persona (*Persona A: Burned-out Denver Tech Worker* or *Persona B: Gen-Z Manga & Fitness Enthusiast*) and press **Play** to stream realistic feed events and watch the local AI deduce a shadow profile in real time.
- **One-Click Sample GDPR Archive:** In History Mode, click **"Load Demo TikTok Export"** to instantly test the Web Worker parser and unlock the full side-by-side **Identity Diff** view. To test drag-and-drop, click **"Download sample-tiktok-export.zip"** — the synthetic archive is generated in your browser, then drop it back onto the page.

---

## Zero-Trust Privacy Architecture

Auditing surveillance shouldn't require trusting another cloud server. `getdiff` operates under strict **Zero-Trust / Local-First** invariants:

- **Zero Backend Servers:** No cloud database, no tracking pixels, no telemetry, and zero third-party analytics.
- **Browser-Enforced Network Lock:** A Content-Security-Policy tells the browser to block every connection, image, script, frame and form submission to any site except this one and the public model-file hosts WebLLM downloads from (Hugging Face, GitHub raw). It is sent as a `<meta>` tag and as an HTTP header; only the header reaches the background Web Workers, so production hosts must send it too (a `_headers` file is generated into `dist/`).
- **Zero-Trust Network Inspector:** Click the **`Network-locked · 100% local`** badge in the header. It shows whether the policy is active (page and workers), logs main-thread `fetch`/`XMLHttpRequest` calls and every request the browser blocks, and has an **Airgap Probe** that tries to reach an outside site three ways (fetch, beacon, image) so you can watch all three get blocked.
  - *Known blind spot:* requests made inside Web Workers (including WebLLM model downloads) aren't shown in the log, though the policy still applies to them.
- **Audit Receipt:** Export a JSON receipt with a SHA-256 fingerprint of your current shadow profile and the inspector's findings. It is **unsigned**: anyone can recompute the fingerprint to confirm the data hasn't changed, but it doesn't prove who produced it.
- **Local-First Storage:** All feed events, parsed archives, and shadow profiles stay in this browser's `IndexedDB` (via `Dexie.js`). It is **not encrypted**, like any site data; "Reset Session" or clearing site data deletes it.

### Dual-Engine Local AI
Users can seamlessly toggle between three 100% on-device inference engines:
1. **Fast Mode (Chrome Built-in AI):** Utilizes Chrome's native `LanguageModel` Prompt API (Gemini Nano) for zero-download, hardware-accelerated local inference.
2. **Paranoid / Universal Mode (WebLLM):** Uses `@mlc-ai/web-llm` over WebGPU to run quantized open-weight models (`Llama-3.2-1B-Instruct` or `Qwen2.5-1.5B-Instruct`) cached directly inside browser storage.
3. **Deterministic Fallback:** A weighted keyword and attention-dwell scorer that guarantees the dashboard works immediately on any device, even without WebGPU or AI hardware.

---

## Advanced Telemetry Features

`getdiff` accounts for nuanced user behaviors across video and text feeds:
- **Playback Rate Normalization:** Automatically multiplies dwell time by playback speed (`1.5×`, `2.0×`) so sped-up video watching correctly reflects higher content consumption velocity.
- **Mouse Hover Dwell:** Measures cursor residence time over Reddit cards and text content.
- **Text Selection Highlighting:** Detects intentional text selection and quoting gestures as high-intent engagement.
- **Dislike & Downvote Penalties:** Treats downvotes, dislikes, and &ldquo;Not Interested&rdquo; signals as active suppression penalties (`-1.8×` weight) rather than passive indifference.

---

## Tech Stack

- **Frontend & UI:** React 19, TypeScript (strict mode), Tailwind CSS v4, Lucide Icons, Vite 8
- **Local AI:** Chrome Built-in AI Prompt API (`LanguageModel`, Gemini Nano), `@mlc-ai/web-llm` (WebGPU compute shaders)
- **Client Storage & Parsing:** `IndexedDB` (`Dexie.js` v4), Web Workers, `JSZip`
- **Browser Extension:** Manifest V3 Background Service Worker + DOM Observation Content Scripts

---

## Getting Started

### 1. Install & Run Web Dashboard
```powershell
# Clone the repository
git clone https://github.com/your-username/getdiff.git
cd getdiff

# Install dependencies
npm install

# Start local dev server
npm run dev
```
Open `http://localhost:5173` in Chrome, Brave, or Edge.

### 2. Build Web App & Extension Bundles
```powershell
# Build both web app and extension simultaneously
npm run build:all
```
- Web App bundle: `dist/`
- Manifest V3 Extension bundle: `dist-extension/`

### 3. Load the Browser Extension (Optional for Live Feed Auditing)
1. Open Chrome/Brave/Edge and navigate to `chrome://extensions`.
2. Toggle on **Developer mode** (top right corner).
3. Click **Load unpacked** (top left).
4. Select the `dist-extension` directory inside the repository.
5. In the `getdiff` dashboard, switch Feed Telemetry Source to **"Browser Extension"** (confirm green `● Extension Connected` badge).
6. Open [TikTok](https://www.tiktok.com), [YouTube Shorts](https://www.youtube.com/shorts), or [Reddit](https://www.reddit.com) in another tab and browse normally!

---

## Repository Map

```text
getdiff/
├── AGENTS.md / CLAUDE.md     # Universal context and Zero-Trust rules for AI coding agents
├── PROGRESS.md               # Milestone tracking and live build verification guide
├── LICENSE                   # MIT
├── vite.config.ts            # Web build + Zero-Trust Content-Security-Policy (meta tag, headers, dist/_headers)
├── scripts/
│   ├── build-extension.mjs   # Independent standalone IIFE bundler for Manifest V3 content scripts
│   ├── smoke-test-phase3.mjs # Phase 3 automated manifest & bundle validator
│   └── smoke-test-phase4.mjs # Phase 4 CSP / receipt / dependency validator
└── src/
    ├── shared/               # Database schema (Dexie), shared contracts, and NetworkMonitor
    ├── ai/                   # Engine controller, Chrome Gemini Nano, WebLLM, and heuristic engines
    ├── simulation/           # Synthetic personas & deterministic random drift emitters
    ├── parser/               # Web Worker JSZip parsers + in-browser synthetic sample archive generator
    ├── extension/            # Manifest V3 service worker and DOM observers for TikTok/YouTube/Reddit
    └── dashboard/            # React UI (Live Stream, History Heatmap, Identity Diff, Zero-Trust Inspector)
```

---

## License

MIT License — Free to use, inspect, fork, and sousveil.
