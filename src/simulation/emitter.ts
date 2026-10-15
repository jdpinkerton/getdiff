import type { FeedEvent, Interaction } from '@/shared/types';
import type { Persona, PersonaItem } from './types';

/**
 * Emits a realistic synthetic FeedEvent every `intervalMs` (default 2 s).
 *
 * Models a recommender that *learns*: early on the feed is near-random
 * ("exploration"), and as impressions accumulate the sampler increasingly
 * favours high-affinity items ("exploitation") — so you can watch the
 * algorithm converge on the persona in real time.
 */

/** Small deterministic PRNG so demo runs are reproducible per seed. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EXPLORATION_HORIZON = 30; // impressions until the feed is fully "tuned"
const NO_REPEAT_WINDOW = 8;

export interface EmitterOptions {
  persona: Persona;
  sessionId: string;
  intervalMs?: number;
  seed?: number;
  onEvent: (e: FeedEvent) => void | Promise<void>;
}

export class SimulationEmitter {
  private timer?: ReturnType<typeof setInterval>;
  private rand: () => number;
  private emitted = 0;
  private recent: number[] = [];
  private intervalMs: number;

  constructor(private opts: EmitterOptions) {
    this.rand = mulberry32(opts.seed ?? 1337);
    this.intervalMs = opts.intervalMs ?? 2000;
  }

  get running(): boolean {
    return this.timer !== undefined;
  }

  get count(): number {
    return this.emitted;
  }

  start(): void {
    if (this.timer) return;
    this.tick(); // emit immediately so the UI reacts on click
    this.timer = setInterval(() => this.tick(), this.intervalMs);
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  setInterval(ms: number): void {
    this.intervalMs = ms;
    if (this.timer) {
      this.stop();
      this.timer = setInterval(() => this.tick(), this.intervalMs);
    }
  }

  private pickIndex(): number {
    const { items } = this.opts.persona;
    const exploit = Math.min(1, this.emitted / EXPLORATION_HORIZON);
    const weights = items.map((it, i) => {
      if (this.recent.includes(i)) return 0;
      // Blend uniform exploration with affinity^2 exploitation.
      return (1 - exploit) * 1 + exploit * (0.05 + it.affinity ** 2) * 3;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let r = this.rand() * total;
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i];
      if (r <= 0) return i;
    }
    return weights.length - 1;
  }

  private behaviour(item: PersonaItem): { dwellMs: number; interaction: Interaction } {
    const noise = this.rand();
    const a = Math.min(1, Math.max(0, item.affinity + (noise - 0.5) * 0.2));
    // Low affinity: 0.4–1.5 s flick. High affinity: up to ~25 s (rewatch).
    const dwellMs = Math.round(400 + a ** 1.6 * 24000 * (0.6 + this.rand() * 0.6));
    const roll = this.rand();
    let interaction: Interaction = 'none';
    if (a < 0.2) interaction = roll < 0.7 ? 'skip' : 'none';
    else if (a > 0.85) interaction = roll < 0.35 ? 'save' : roll < 0.6 ? 'share' : roll < 0.9 ? 'like' : 'comment';
    else if (a > 0.6) interaction = roll < 0.5 ? 'like' : 'none';
    return { dwellMs, interaction };
  }

  private tick(): void {
    const idx = this.pickIndex();
    this.recent = [...this.recent, idx].slice(-NO_REPEAT_WINDOW);
    const item = this.opts.persona.items[idx];
    const { dwellMs, interaction } = this.behaviour(item);
    this.emitted++;
    const event: FeedEvent = {
      sessionId: this.opts.sessionId,
      source: 'simulation',
      platform: item.platform,
      kind: item.kind,
      ts: Date.now(),
      author: item.author,
      caption: item.caption,
      hashtags: item.hashtags,
      sponsored: item.sponsored ?? false,
      advertiser: item.advertiser,
      dwellMs,
      interaction,
    };
    void this.opts.onEvent(event);
  }
}
