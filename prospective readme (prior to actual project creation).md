# `GetDiff` — The Zero-Trust Algorithmic Auditor

> **`git diff` for your digital shadow profile.**  
> Compare what social platforms *officially admit* they know about you (GDPR/CCPA archives) against what their algorithms are *actively testing on you right now* (live feed & ad inference) — 100% locally in your browser.

[![Architecture: 100% Client-Side](https://img.shields.io/badge/Architecture-Zero--Trust_%2F_Local--First-success)](#zero-trust-privacy-architecture)
[![AI: On-Device WebGPU & Gemini Nano](https://img.shields.io/badge/Local_AI-WebLLM_%7C_Chrome_Prompt_API-blue)](#dual-engine-local-ai)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6)](#tech-stack)

---

## Why `GetDiff` Exists

Recommendation algorithms on TikTok, YouTube, Instagram, and Reddit don't just show you content—they continuously build and test a **shadow profile** of your demographics, psychology, anxieties, and purchasing intent. 

Normally, this happens inside a black box. **`GetDiff`** flips the one-way mirror around using two complementary modes:

1. **History Mode (`base` commit — What They Admit):** Drag and drop your official GDPR/CCPA data export `.zip` file. `GetDiff` unzips and parses the messy machine-formatted JSON entirely in a local Web Worker to surface hardcoded `inferred_interests`, advertiser lists, and tracking histories.
2. **Live Mode (`HEAD` — What They're Testing Now):** A Manifest V3 Browser Extension observes the DOM of your live feeds (video captions, hashtags, sponsored ad categories, and scroll dwell-time) and passes those signals to an **in-browser Local LLM** to reverse-engineer what the algorithm is targeting in real time.
3. **The Identity Diff (`git diff --me`):** Displays a side-by-side diff comparing your static historical archive against your live algorithmic feed:

```diff
@@ Algorithmic Shadow Profile: Official Archive (Base) vs. Live Feed Inference (HEAD) @@

  Demographic: Late 20s / Early 30s, Mountain Time Zone
- Interest Tag: "Entry-Level Web Development" (Logged in 2024 GDPR Export)
- Commercial Segment: "Budget Travel & Hostels"
+ Inferred State: "Burned-out Senior Engineer researching career pivots" (Confidence: 89%)
+ Active Ad Targeting: "B2B SaaS DevTools, Ergonomic Chairs, & Mountain Real Estate"
+ Behavioral Signal: High dwell-time (+4.8s avg) on layoff & indie-hacking content
```

---

## Instant Portfolio Demo (No Extension or Data Upload Required!)

Want to see `GetDiff` in action right now without installing the browser extension or waiting 3 days for TikTok to email your data archive?

1. **Simulated Live Stream Mode:** Open the web dashboard and toggle **"Launch Live Simulation."** Select from pre-recorded synthetic personas (e.g., *Persona A: Burned-out Denver Tech Worker* or *Persona B: Gen-Z Manga & Fitness Enthusiast*) to watch the on-device AI deduce a shadow profile from streaming DOM events in real time.
2. **One-Click Sample GDPR Archive:** Click **"Load Sample Export (`sample-tiktok-gdpr.zip`)"** in History Mode to test the client-side ZIP parser and view a full side-by-side Identity Diff immediately.

---

## Zero-Trust Privacy Architecture

Auditing surveillance shouldn't require trusting another cloud server. `GetDiff` is engineered under strict **Zero-Trust / Local-First** invariants:

- **Zero Backend Servers:** There is no cloud database, no backend API, and no telemetry. 
- **Client-Side Storage:** All feed events, parsed archives, and shadow profiles live strictly inside your browser's `IndexedDB` (managed via `Dexie.js`).
- **Verifiable Network Inspector:** The dashboard includes a built-in **Zero-Trust Network Monitor** demonstrating that `0 bytes` of user profile data ever leave `localhost`.

### Dual-Engine Local AI
Users can toggle between three 100% local inference engines in the dashboard header:
1. **Fast Mode (Chrome Built-in AI):** Uses Chrome's native `LanguageModel` API (Gemini Nano) for zero-download, hardware-accelerated local inference.
2. **Paranoid / Universal Mode (WebLLM):** Uses `@mlc-ai/web-llm` over WebGPU to run quantized open-weight models (`Llama-3.2-1B-Instruct` or `Qwen2.5-1.5B-Instruct`) directly inside browser cache—compatible with Brave, Edge, Chrome, and Firefox.
3. **Deterministic Fallback:** A fast local heuristic & keyword-weighting engine that ensures the dashboard works seamlessly even on devices without WebGPU or hardware AI support.

---

## Tech Stack

- **Frontend & Dashboard:** React, TypeScript, Tailwind CSS, Lucide Icons, Vite
- **On-Device AI:** `@mlc-ai/web-llm` (WebGPU), Chrome Built-in AI (`LanguageModel` Prompt API)
- **Local Storage & Parsing:** `IndexedDB` (`Dexie.js`), Web Workers, `JSZip`
- **Browser Extension:** Manifest V3 Service Worker + DOM `MutationObserver` Content Scripts

---

## Getting Started (Local Development)

```bash
# 1. Clone the repository
git clone [https://github.com/YOUR-USERNAME/getdiff.git](https://github.com/YOUR-USERNAME/getdiff.git)
cd getdiff

# 2. Install dependencies
npm install

# 3. Start the local Web Dashboard (with Live Simulation Mode enabled)
npm run dev
```
Open `http://localhost:5173` in your browser to explore the dashboard, run the synthetic persona stream, or test the GDPR archive dropzone.

### Loading the Chrome Extension (Optional for Live Feed Auditing)
1. Run `npm run build` to generate the extension bundle in `/dist`.
2. Open Chrome/Brave/Edge and navigate to `chrome://extensions`.
3. Enable **Developer mode** (top right) and click **Load unpacked**.
4. Select the `/dist` directory and open TikTok, YouTube, or Reddit alongside the `GetDiff` dashboard.

---

## Repository Map (For Contributors & AI Agents)

> **Note for AI Coding Agents (Antigravity, Claude Code/Cowork, Codex):**  
> Before modifying files, read `AGENTS.md` / `CLAUDE.md` for strict architectural invariants and check `PROGRESS.md` for current phase status.

```text
getdiff/
├── AGENTS.md / CLAUDE.md   # Architectural rules & Zero-Trust guardrails for AI agents
├── PROGRESS.md             # Live milestone tracker & current build status
├── src/
│   ├── shared/             # TypeScript interfaces (FeedEvent, ShadowProfile, DiffResult, DB schema)
│   ├── ai/                 # Dual-Engine LLM abstraction (Chrome Built-in AI + WebLLM + Fallback)
│   ├── simulation/         # Synthetic persona event emitters for zero-setup portfolio demos
│   ├── parser/             # Web Worker + JSZip parsers for TikTok/Google/Meta GDPR archives
│   ├── extension/          # Manifest V3 service worker & DOM MutationObserver content scripts
│   └── dashboard/          # React UI (Live Telemetry Stream, History Dropzone, Identity Diff View)
└── public/
    └── samples/            # Downloadable sample GDPR .zip archives for instant testing
```

## License

MIT License — Free to use, fork, and audit.