import type { FeedEvent } from '@/shared/types';
import { PERSONAS, SimulationEmitter } from '@/simulation';

export function ev(partial: Partial<FeedEvent> & Pick<FeedEvent, 'caption'>): FeedEvent {
  return {
    sessionId: 't',
    source: 'simulation',
    platform: 'tiktok',
    kind: 'video',
    ts: 0,
    author: 'someone',
    hashtags: [],
    sponsored: false,
    dwellMs: 4000,
    interaction: 'none',
    ...partial,
  };
}

/** Run a persona's emitter synchronously for `n` ticks with a fixed seed. */
export function simulate(personaIndex: number, n: number, seed = 42): FeedEvent[] {
  const out: FeedEvent[] = [];
  const em = new SimulationEmitter({ persona: PERSONAS[personaIndex], sessionId: 's', seed, onEvent: (e) => void out.push(e) });
  // tick() is private; start/stop emits exactly one event per call.
  for (let i = 0; i < n; i++) {
    em.start();
    em.stop();
  }
  return out;
}
