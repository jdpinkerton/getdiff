# Project Pitch & Spec: "getdiff" - the Zero-Trust Algoriithmic Auditor (Working Title)

## 1. Product Vision
We are building an open-source, zero-trust, 100% client-side "Algorithmic Auditing & Sousveillance" platform for a software engineering portfolio. 
Its goal is to reverse-engineer and visualize what social media platforms (TikTok, YouTube, Reddit, Instagram) infer about a user by combining two modes into one unified Local Web Dashboard + Manifest V3 Chrome Extension:

1. **Live Mode ("What They're Testing On You Now"):** A real-time profiler that watches feed DOM elements (captions, hashtags, sponsored ad labels, and scroll dwell-time) and runs an in-browser LLM to deduce the demographic, psychological, and commercial shadow profile the algorithm is currently targeting.
2. **History Mode ("What They Admit They Know"):** A drag-and-drop GDPR/CCPA Data Export Visualizer that unzips and parses official platform data archives (`.zip` / `.json`) entirely in the browser using Web Workers, extracting hardcoded `inferred_interests`, advertiser lists, and activity heatmaps.

Crucially, because recruiters evaluating this portfolio project won't immediately install a browser extension or upload personal data, **Live Mode must default to a realistic "Simulated Live Stream" Demo Mode** using pre-recorded synthetic feed events so anyone visiting the web URL sees the local LLM build a shadow profile in real time.

---

## 2. Strict Architectural Guardrails (Zero-Trust / Local-First)
- **Zero Backend Server:** 100% of parsing, storage, and AI inference happens inside the user's browser. No external API keys, no telemetry, no cloud databases.
- **Unified Local Storage:** Use `IndexedDB` (via `Dexie.js`) as the single source of truth shared between Live Mode, Simulation Mode, and History Mode.
- **Dual-Engine Local AI Toggle:** Build a clean abstraction layer (`src/ai/engine.ts`) that lets the user toggle between:
  1. **Fast Mode (Chrome Built-in AI):** Uses Chrome's native `LanguageModel` Prompt API (Gemini Nano) when available.
  2. **Universal / Paranoid Mode (WebLLM):** Uses `@mlc-ai/web-llm` over WebGPU to load a lightweight quantized open-weight model (e.g., `Llama-3.2-1B-Instruct-q4f16_1-MLC` or `Qwen2.5-1.5B-Instruct`) directly into browser cache.
  3. **Deterministic Fallback:** If a recruiter opens the app on a device without WebGPU or Chrome AI, fall back to a deterministic keyword/heuristic scorer so the UI never breaks.

---

## 3. Monorepo Directory Structure
Initialize a clean TypeScript + Vite monorepo so that one codebase outputs both the standalone hosted Web App and the loadable Chrome Extension:

- `/src/shared/` — TypeScript interfaces for `FeedEvent`, `ShadowProfile`, `GdprArchiveSummary`, and `IndexedDB` schema.
- `/src/ai/` — The Dual-Engine LLM controller + structured JSON system prompts.
- `/src/simulation/` — Synthetic persona datasets (e.g., "Persona A: Burned-out Denver Tech Worker", "Persona B: Gen-Z Manga & Fitness Enthusiast") that emit realistic simulated DOM events every 2 seconds.
- `/src/parser/` — Web Worker + `JSZip` parsers for TikTok and Google Takeout `.zip` exports.
- `/src/extension/` — Manifest V3 `manifest.json`, background service worker, and content scripts for YouTube/TikTok/Reddit DOM observation.
- `/src/dashboard/` — React + Tailwind CSS + Lucide Icons UI featuring:
  - - The "Identity Diff" View: Styled like a side-by-side Git diff (- / + blocks), comparing History Mode (official GDPR tags) against Live Mode (real-time inferred shadow profile).
  - **The "Delta" View:** Comparing History Mode (official GDPR tags) against Live Mode (real-time inferred tags).

---

## 4. Workflow & Multi-Agent Compatibility (Instructions for Agent)
We want the repository to remain cleanly documented and agent-agnostic so I can work seamlessly across Google Antigravity, Claude Cowork/Code, or Codex at any time.

Follow these rules:
1. **Universal Context Files:** Before writing application code, create `AGENTS.md` containing this architectural spec, and duplicate those exact instructions into `CLAUDE.md` so any tool opened in this directory follows the exact same Zero-Trust guardrails.
2. **Live State Tracking (`PROGRESS.md`):** Create and maintain a `PROGRESS.md` checklist in the root folder. After completing any milestone or file, update `PROGRESS.md` with what works, what is stubbed, and the exact command needed to run/test the current state.
3. **Iterative Phased Build:** Do NOT write the entire application in one giant response. Build iteratively in 4 phases, pausing after each phase so I can verify it in the browser:
   - **Phase 1 (Foundation & Simulation Loop):** Scaffold the Vite + React + TypeScript project, build the Dashboard UI shell, create the Synthetic Persona event emitter, and wire up the Deterministic + Chrome Built-in AI / WebLLM engine so "Live Simulation Mode" works end-to-end in a regular browser tab.
   - **Phase 2 (History Mode / GDPR Dropzone):** Add the client-side `JSZip` Web Worker dropzone that parses a sample TikTok/Google JSON export and renders the "Official vs. Inferred" comparison view. (Also generate a downloadable `sample-tiktok-export.zip` so recruiters can test History Mode in one click!)
   - **Phase 3 (Manifest V3 Extension Bridge):** Add the content script that observes real YouTube/TikTok web feeds and pipes live DOM telemetry into the Dashboard.
   - **Phase 4 (Portfolio Polish):** Add an interactive "Zero-Trust Network Inspector" badge that proves to the user (and hiring managers) that 0 bytes of personal data have left `localhost`.

Please start by confirming you understand the architecture, generating `AGENTS.md`, `CLAUDE.md`, and `PROGRESS.md`, and scaffolding **Phase 1**.