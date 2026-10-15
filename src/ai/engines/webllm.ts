import type { MLCEngineInterface } from '@mlc-ai/web-llm';
import type { InferenceEngine, InferenceInput, ProfileDraft, EngineStatus } from '../engine';
import { SYSTEM_PROMPT, buildUserPrompt } from '../prompts';
import { extractJson, normalizeLlmProfile } from '../normalize';

/**
 * Universal / Paranoid Mode — open-weight model running on WebGPU via
 * @mlc-ai/web-llm inside a dedicated Web Worker (keeps the UI at 60 fps).
 * Weights are fetched once from the public MLC model hub and cached in the
 * browser's Cache Storage; no user data is ever sent anywhere.
 */

export const WEBLLM_MODELS = [
  { id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', label: 'Qwen2.5 1.5B (≈1.1 GB)' },
  { id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', label: 'Llama 3.2 1B (≈0.9 GB)' },
  { id: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC', label: 'Qwen2.5 0.5B (≈0.4 GB, fastest)' },
] as const;

export const DEFAULT_WEBLLM_MODEL = WEBLLM_MODELS[0].id;

interface GpuNavigator {
  gpu?: { requestAdapter(): Promise<unknown | null> };
}

export class WebLLMEngine implements InferenceEngine {
  readonly kind = 'webllm' as const;
  readonly label = 'Paranoid Mode';
  private engine?: MLCEngineInterface;
  private worker?: Worker;

  constructor(private modelId: string = DEFAULT_WEBLLM_MODEL) {}

  get detail() {
    return this.modelId;
  }

  async checkAvailability() {
    const gpu = (navigator as Navigator & GpuNavigator).gpu;
    if (!gpu) return { availability: 'unavailable' as const, reason: 'WebGPU not supported in this browser' };
    const adapter = await gpu.requestAdapter();
    if (!adapter) return { availability: 'unavailable' as const, reason: 'No WebGPU adapter found' };
    const { hasModelInCache } = await import('@mlc-ai/web-llm');
    const cached = await hasModelInCache(this.modelId).catch(() => false);
    return cached
      ? { availability: 'available' as const }
      : { availability: 'downloadable' as const, reason: `${this.modelId} will be cached on first use` };
  }

  async load(onStatus: (s: EngineStatus) => void) {
    if (this.engine) return;
    const { CreateWebWorkerMLCEngine } = await import('@mlc-ai/web-llm');
    this.worker = new Worker(new URL('./webllm.worker.ts', import.meta.url), { type: 'module' });
    try {
      this.engine = await CreateWebWorkerMLCEngine(this.worker, this.modelId, {
        initProgressCallback: (r) => onStatus({ state: 'loading', progress: r.progress, message: r.text }),
      });
    } catch (err) {
      this.worker.terminate();
      this.worker = undefined;
      throw err;
    }
  }

  async infer({ events, heuristic }: InferenceInput): Promise<ProfileDraft> {
    if (!this.engine) throw new Error('WebLLM engine not loaded');
    const hints = heuristic.tags.slice(0, 8).map((t) => t.label);
    const res = await this.engine.chat.completions.create({
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: buildUserPrompt(events, hints) },
      ],
      temperature: 0.4,
      max_tokens: 700,
      response_format: { type: 'json_object' },
    });
    const text = res.choices[0]?.message?.content ?? '';
    return normalizeLlmProfile(extractJson(text), heuristic);
  }

  async dispose() {
    await this.engine?.unload();
    this.worker?.terminate();
    this.engine = undefined;
    this.worker = undefined;
  }
}
