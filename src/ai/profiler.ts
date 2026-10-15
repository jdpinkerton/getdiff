import { db } from '@/shared/db';
import type { EngineController } from './engine';

/**
 * Inference orchestrator. Call `notify(sessionId)` whenever new FeedEvents
 * land in IndexedDB (from the simulation now, the extension bridge in Phase 3).
 * Calls are coalesced: if an LLM is mid-inference, the next run happens once
 * it finishes using the latest events — never more than one in flight.
 */

export interface ProfilerSnapshot {
  busy: boolean;
  runs: number;
}

export class Profiler {
  private running = false;
  private pendingSession?: string;
  private listeners = new Set<() => void>();
  private snapshot: ProfilerSnapshot = { busy: false, runs: 0 };

  constructor(private controller: EngineController) {}

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  getSnapshot = () => this.snapshot;

  private set(patch: Partial<ProfilerSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((l) => l());
  }

  notify(sessionId: string): void {
    this.pendingSession = sessionId;
    if (!this.running) void this.loop();
  }

  private async loop(): Promise<void> {
    this.running = true;
    this.set({ busy: true });
    try {
      while (this.pendingSession) {
        const sessionId = this.pendingSession;
        this.pendingSession = undefined;
        const events = await db.events.where('sessionId').equals(sessionId).sortBy('ts');
        if (events.length === 0) continue;
        const t0 = performance.now();
        const { draft, engine, detail } = await this.controller.infer(events);
        // Session may have been reset while we were inferring.
        if ((await db.events.where('sessionId').equals(sessionId).count()) === 0) continue;
        await db.profiles.add({
          ...draft,
          sessionId,
          ts: Date.now(),
          engine,
          engineDetail: detail,
          basedOnEventCount: events.length,
          latencyMs: Math.round(performance.now() - t0),
        });
        this.set({ runs: this.snapshot.runs + 1 });
      }
    } catch (err) {
      console.error('[getdiff] profiler loop failed', err);
    } finally {
      this.running = false;
      this.set({ busy: false });
    }
  }
}
