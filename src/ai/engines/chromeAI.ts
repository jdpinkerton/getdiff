import type { InferenceEngine, InferenceInput, ProfileDraft, EngineStatus } from '../engine';
import { LLM_PROFILE_SCHEMA, SYSTEM_PROMPT, buildUserPrompt } from '../prompts';
import { extractJson, normalizeLlmProfile } from '../normalize';

/**
 * Fast Mode — Chrome's built-in Prompt API (Gemini Nano). Runs on-device,
 * managed by the browser. Requires Chrome 138+ desktop with the model
 * downloaded (first `create()` must happen in a user gesture).
 */

const LANG_OPTS = {
  expectedInputs: [{ type: 'text' as const, languages: ['en'] }],
  expectedOutputs: [{ type: 'text' as const, languages: ['en'] }],
};

function api(): LanguageModelStatic | undefined {
  return typeof LanguageModel !== 'undefined' ? LanguageModel : undefined;
}

export class ChromeAIEngine implements InferenceEngine {
  readonly kind = 'chrome-ai' as const;
  readonly label = 'Fast Mode';
  readonly detail = 'gemini-nano (chrome built-in)';
  private base?: LanguageModelSession;

  async checkAvailability() {
    const lm = api();
    if (!lm) return { availability: 'unavailable' as const, reason: 'Prompt API not exposed (needs Chrome 138+ desktop)' };
    const a = await lm.availability(LANG_OPTS);
    if (a === 'available') return { availability: 'available' as const };
    if (a === 'downloadable' || a === 'downloading') {
      return { availability: 'downloadable' as const, reason: 'Gemini Nano will download on first use (~2 GB, one-time)' };
    }
    return { availability: 'unavailable' as const, reason: 'Device does not meet Gemini Nano requirements' };
  }

  async load(onStatus: (s: EngineStatus) => void) {
    if (this.base) return;
    const lm = api();
    if (!lm) throw new Error('Chrome Prompt API is not available in this browser');
    onStatus({ state: 'loading', progress: 0, message: 'Starting Gemini Nano…' });
    this.base = await lm.create({
      ...LANG_OPTS,
      initialPrompts: [{ role: 'system', content: SYSTEM_PROMPT }],
      monitor(m) {
        m.addEventListener('downloadprogress', (e) => {
          onStatus({ state: 'loading', progress: e.loaded, message: `Downloading Gemini Nano… ${Math.round(e.loaded * 100)}%` });
        });
      },
    });
  }

  async infer({ events, heuristic }: InferenceInput): Promise<ProfileDraft> {
    if (!this.base) throw new Error('Chrome AI session not loaded');
    // Clone the primed session so each inference starts from a clean context.
    const session = await this.base.clone();
    try {
      const hints = heuristic.tags.slice(0, 8).map((t) => t.label);
      const text = await session.prompt(buildUserPrompt(events, hints), { responseConstraint: LLM_PROFILE_SCHEMA });
      return normalizeLlmProfile(extractJson(text), heuristic);
    } finally {
      session.destroy();
    }
  }

  async dispose() {
    this.base?.destroy();
    this.base = undefined;
  }
}
