# AGENTS.md — getdiff: the Zero-Trust Algorithmic Auditor

> This file is the single source of truth for any AI coding agent (Google Antigravity, Claude Code/Cowork, Codex, etc.) working in this repository. `CLAUDE.md` is an exact duplicate. **If you change one, change the other.**
> Always read `PROGRESS.md` before starting work and update it after finishing any milestone or file.

## 1. Product Vision
An open-source, zero-trust, 100% client-side "Algorithmic Auditing & Sousveillance" platform (software engineering portfolio project). It reverse-engineers and visualizes what social media platforms (TikTok, YouTube, Reddit, Instagram) infer about a user, combining two modes into one unified Local Web Dashboard + Manifest V3 Chrome Extension:

1. **Live Mode ("What They're Testing On You Now"):** A real-time profiler that watches feed DOM elements (captions, hashtags, sponsored ad labels, scroll dwell-time) and runs an in-browser LLM to deduce the demographic, psychological, and commercial shadow profile the algorithm is currently targeting.
2. **History Mode ("What They Admit They Know"):** A drag-and-drop GDPR/CCPA Data Export Visualizer that unzips and parses official platform data archives (`.zip` / `.json`) entirely in the browser using Web Workers, extracting hardcoded `inferred_interests`, advertiser lists, and activity heatmaps.

**Live Mode defaults to a realistic "Simulated Live Stream" Demo Mode** using pre-recorded synthetic feed events, so anyone visiting the web URL (e.g. a recruiter) sees the local LLM build a shadow profile in real time without installing anything or uploading personal data.

## 2. Strict Architectural Guardrails (Zero-Trust / Local-First) — NON-NEGOTIABLE
- **Zero Backend Server:** 100% of parsing, storage, and AI inference happens inside the user's browser. No external API keys, no telemetry, no analytics, no cloud databases. Never add a `fetch` to a third-party endpoint carrying user data. (The only permitted network traffic is the one-time download of open-weight model files by WebLLM, which carries no user data.)
- **Unified Local Storage:** `IndexedDB` (via `Dexie.js`) is the single source of truth shared between Live Mode, Simulation Mode, and History Mode. Schema lives in `src/shared/db.ts`.
- **Dual-Engine Local AI Toggle:** `src/ai/engine.ts` is a clean abstraction layer letting the user toggle between:
  1. **Fast Mode (Chrome Built-in AI):** Chrome's native `LanguageModel` Prompt API (Gemini Nano) when available.
  2. **Universal / Paranoid Mode (WebLLM):** `@mlc-ai/web-llm` over WebGPU, loading a lightweight quantized open-weight model (e.g. `Llama-3.2-1B-Instruct-q4f16_1-MLC` or `Qwen2.5-1.5B-Instruct-q4f16_1-MLC`) into browser cache.
  3. **Deterministic Fallback:** On devices without WebGPU or Chrome AI, a deterministic keyword/heuristic scorer is used so the UI never breaks. Any LLM failure must degrade to this engine silently.

## 3. Monorepo Directory Structure
One TypeScript + Vite codebase outputs both the standalone hosted Web App and the loadable Chrome Extension:

- `/src/shared/` — TypeScript interfaces for `FeedEvent`, `ShadowProfile`, `GdprArchiveSummary`, and the `IndexedDB` (Dexie) schema.
- `/src/ai/` — The Dual-Engine LLM controller + structured JSON system prompts.
- `/src/simulation/` — Synthetic persona datasets (e.g. "Persona A: Burned-out Denver Tech Worker", "Persona B: Gen-Z Manga & Fitness Enthusiast") that emit realistic simulated DOM events every 2 seconds.
- `/src/parser/` — Web Worker + `JSZip` parsers for TikTok and Google Takeout `.zip` exports.
- `/src/extension/` — Manifest V3 `manifest.json`, background service worker, and content scripts for YouTube/TikTok/Reddit DOM observation.
- `/src/dashboard/` — React + Tailwind CSS + Lucide Icons UI featuring:
  - **The "Identity Diff" View:** Styled like a side-by-side Git diff (`-` / `+` blocks), comparing History Mode (official GDPR tags) against Live Mode (real-time inferred shadow profile).
  - **The "Delta" View:** Comparing History Mode (official GDPR tags) against Live Mode (real-time inferred tags).

## 4. Workflow & Multi-Agent Compatibility
1. **Universal Context Files:** `AGENTS.md` and `CLAUDE.md` contain identical instructions. Keep them in sync.
2. **Live State Tracking (`PROGRESS.md`):** After completing any milestone or file, update `PROGRESS.md` with what works, what is stubbed, and the exact command needed to run/test the current state.
3. **Iterative Phased Build:** Build in 4 phases, pausing after each phase for human verification in the browser:
   - **Phase 1 (Foundation & Simulation Loop):** Vite + React + TypeScript scaffold, Dashboard UI shell, Synthetic Persona event emitter, Deterministic + Chrome Built-in AI / WebLLM engine — "Live Simulation Mode" works end-to-end in a regular browser tab.
   - **Phase 2 (History Mode / GDPR Dropzone):** Client-side `JSZip` Web Worker dropzone parsing a sample TikTok/Google JSON export; render the "Official vs. Inferred" comparison view. Generate a downloadable `sample-tiktok-export.zip` for one-click testing.
   - **Phase 3 (Manifest V3 Extension Bridge):** Content script observing real YouTube/TikTok web feeds, piping live DOM telemetry into the Dashboard.
   - **Phase 4 (Portfolio Polish):** Interactive "Zero-Trust Network Inspector" badge proving 0 bytes of personal data have left `localhost`.

## 5. Conventions
- TypeScript `strict` mode. No `any` unless commented with justification.
- Package manager: `npm`. (On Windows PowerShell with restricted execution policy, invoke `npm.cmd`.)
- Commands: `npm run setup` (first-time install + build), `npm start` (serve production build + open browser), `npm run verify` (every check, summary table), `npm run dev` (web app), `npm run build` (web app → `dist/`; runs a dependency preflight first), `npm run build:all` (web app + extension + extension zip), `npm run typecheck` (app, config and tests via `tsconfig.test.json`), `npm test` (Vitest unit tests in `src/__tests__/`), `npm run test:e2e` (Playwright end-to-end test of the built extension; run `npx playwright install chromium` once), `npm run test:e2e:web` (Playwright test of the built web app). The CI workflow in `ci/github-actions-ci.yml` (copy to `.github/workflows/` to enable) runs all of them. When a platform changes its markup, update the extractor in `src/extension/content/` and its fixture in `scripts/e2e-fixtures.mjs` together.
- Keep feature code inside its folder; cross-folder types go in `src/shared/`.
- Never commit real personal data exports. Sample data must be synthetic.
