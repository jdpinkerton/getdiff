import type { EngineKind, FeedEvent, ShadowProfile } from '@/shared/types';

/**
 * Dual-Engine Local AI abstraction layer.
 *
 *   ┌──────────────┐   ┌──────────────────┐   ┌───────────────────┐
 *   │ chrome-ai    │   │ webllm           │   │ heuristic         │
 *   │ Gemini Nano  │   │ WebGPU, open wts │   │ deterministic     │
 *   └──────┬───────┘   └────────┬─────────┘   └─────────┬─────────┘
 *          └─────────── InferenceEngine interface ──────┘
 *                               │
 *                        EngineController  ← UI toggles engines here
 *
 * Every engine runs 100% on-device. Any LLM failure silently degrades to the
 * heuristic engine so the UI never breaks.
 */

/** The part of a ShadowProfile an engine is responsible for producing. */
export type ProfileDraft = Pick<
  ShadowProfile,
  'demographics' | 'psychographics' | 'commercial' | 'tags' | 'summary'
>;

export type Availability = 'available' | 'downloadable' | 'unavailable';

export type EngineState = 'idle' | 'loading' | 'ready' | 'error' | 'unavailable';

export interface EngineStatus {
  state: EngineState;
  /** 0..1 download / init progress when loading. */
  progress?: number;
  message?: string;
}

export interface InferenceInput {
  events: FeedEvent[];
  /** Pre-computed heuristic draft — used as hints and as a fallback. */
  heuristic: ProfileDraft;
}

export interface InferenceEngine {
  readonly kind: EngineKind;
  readonly label: string;
  /** Model id / version string, shown in the UI and stored on profiles. */
  readonly detail: string;
  checkAvailability(): Promise<{ availability: Availability; reason?: string }>;
  load(onStatus: (s: EngineStatus) => void): Promise<void>;
  infer(input: InferenceInput): Promise<ProfileDraft>;
  dispose(): Promise<void>;
}

export interface EngineInfo {
  kind: EngineKind;
  label: string;
  tagline: string;
}

export const ENGINE_INFO: Record<EngineKind, EngineInfo> = {
  'chrome-ai': { kind: 'chrome-ai', label: 'Fast Mode', tagline: 'Chrome Built-in AI · Gemini Nano' },
  webllm: { kind: 'webllm', label: 'Paranoid Mode', tagline: 'WebLLM · open weights on WebGPU' },
  heuristic: { kind: 'heuristic', label: 'Deterministic', tagline: 'Keyword / dwell-time scorer' },
};

/** Lazily constructs engines so heavy runtimes (WebLLM) are code-split. */
async function createEngine(kind: EngineKind): Promise<InferenceEngine> {
  switch (kind) {
    case 'heuristic':
      return new (await import('./engines/heuristic')).HeuristicEngine();
    case 'chrome-ai':
      return new (await import('./engines/chromeAI')).ChromeAIEngine();
    case 'webllm':
      return new (await import('./engines/webllm')).WebLLMEngine();
  }
}

type Listener = () => void;

export interface ControllerSnapshot {
  active: EngineKind;
  status: EngineStatus;
  availability: Partial<Record<EngineKind, { availability: Availability; reason?: string }>>;
  /** Set when the last LLM call failed and the heuristic result was used. */
  lastFallbackReason?: string;
}

/**
 * Owns the currently-selected engine. UI subscribes via `subscribe` /
 * `getSnapshot` (compatible with React's useSyncExternalStore).
 */
export class EngineController {
  private engines = new Map<EngineKind, InferenceEngine>();
  private listeners = new Set<Listener>();
  private snapshot: ControllerSnapshot = {
    active: 'heuristic',
    status: { state: 'ready' },
    availability: { heuristic: { availability: 'available' } },
  };

  subscribe = (l: Listener): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  getSnapshot = (): ControllerSnapshot => this.snapshot;

  private update(patch: Partial<ControllerSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((l) => l());
  }

  private async get(kind: EngineKind): Promise<InferenceEngine> {
    let e = this.engines.get(kind);
    if (!e) {
      e = await createEngine(kind);
      this.engines.set(kind, e);
    }
    return e;
  }

  /** Probe all engines so the UI can grey out unavailable ones. */
  async probe(): Promise<void> {
    const kinds: EngineKind[] = ['chrome-ai', 'webllm', 'heuristic'];
    const results = await Promise.all(
      kinds.map(async (k) => {
        try {
          return [k, await (await this.get(k)).checkAvailability()] as const;
        } catch (err) {
          return [k, { availability: 'unavailable' as const, reason: String(err) }] as const;
        }
      }),
    );
    this.update({ availability: Object.fromEntries(results) });
  }

  /** Switch engines. Must be called from a user gesture for model downloads. */
  async select(kind: EngineKind): Promise<void> {
    const engine = await this.get(kind);
    this.update({ active: kind, status: { state: 'loading', progress: 0 }, lastFallbackReason: undefined });
    try {
      await engine.load((status) => {
        if (this.snapshot.active === kind) this.update({ status });
      });
      if (this.snapshot.active === kind) this.update({ status: { state: 'ready' } });
    } catch (err) {
      if (this.snapshot.active === kind) {
        this.update({ status: { state: 'error', message: errorMessage(err) } });
      }
    }
  }

  get activeDetail(): string {
    return this.engines.get(this.snapshot.active)?.detail ?? 'heuristic';
  }

  /**
   * Run inference with the active engine, falling back to the heuristic draft
   * if the engine is not ready or throws.
   */
  async infer(events: FeedEvent[]): Promise<{ draft: ProfileDraft; engine: EngineKind; detail: string }> {
    const heuristicEngine = await this.get('heuristic');
    const heuristic = await heuristicEngine.infer({ events, heuristic: emptyDraft() });
    const { active, status } = this.snapshot;

    if (active === 'heuristic' || status.state !== 'ready') {
      return { draft: heuristic, engine: 'heuristic', detail: heuristicEngine.detail };
    }
    const engine = await this.get(active);
    try {
      const draft = await engine.infer({ events, heuristic });
      if (this.snapshot.lastFallbackReason) this.update({ lastFallbackReason: undefined });
      return { draft, engine: active, detail: engine.detail };
    } catch (err) {
      console.warn(`[getdiff] ${active} inference failed, using heuristic`, err);
      this.update({ lastFallbackReason: errorMessage(err) });
      return { draft: heuristic, engine: 'heuristic', detail: heuristicEngine.detail };
    }
  }
}

export function emptyDraft(): ProfileDraft {
  return {
    demographics: { ageRange: 'unknown', gender: 'unknown', location: 'unknown', lifeStage: 'unknown', incomeBracket: 'unknown' },
    psychographics: { emotionalState: 'unknown', traits: [], vulnerabilities: [] },
    commercial: { segments: [], advertiserCategories: [] },
    tags: [],
    summary: 'Insufficient telemetry. Waiting for feed events…',
  };
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** App-wide singleton. */
export const engineController = new EngineController();
