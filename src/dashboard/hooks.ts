import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { db, clearLiveData, getSetting, setSetting } from '@/shared/db';
import { engineController } from '@/ai/engine';
import { Profiler } from '@/ai/profiler';
import { PERSONAS, SimulationEmitter, getPersona } from '@/simulation';

export const profiler = new Profiler(engineController);

const SPEEDS = { 1: 2000, 2: 1000, 4: 500 } as const;
export type Speed = keyof typeof SPEEDS;

const newSessionId = () => `sim-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/**
 * Owns the Simulated Live Stream: persona selection, play/pause, speed,
 * and the session id that ties FeedEvents to ShadowProfiles in IndexedDB.
 * Auto-starts on first load so visitors see the demo immediately.
 */
export function useSimulation() {
  const [personaId, setPersonaId] = useState(PERSONAS[0].id);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [speed, setSpeedState] = useState<Speed>(1);
  const emitter = useRef<SimulationEmitter | null>(null);

  const build = useCallback((pid: string, sid: string, spd: Speed) => {
    emitter.current?.stop();
    emitter.current = new SimulationEmitter({
      persona: getPersona(pid),
      sessionId: sid,
      intervalMs: SPEEDS[spd],
      seed: Date.now() & 0xffff,
      onEvent: async (e) => {
        await db.events.add(e);
        profiler.notify(sid);
      },
    });
  }, []);

  // Restore (or create) session on mount, then auto-play.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const pid = await getSetting('sim.personaId', PERSONAS[0].id);
      let sid = await getSetting<string | null>('sim.sessionId', null);
      if (!sid) {
        sid = newSessionId();
        await setSetting('sim.sessionId', sid);
      }
      if (cancelled) return;
      setPersonaId(pid);
      setSessionId(sid);
      build(pid, sid, 1);
      emitter.current?.start();
      setRunning(true);
    })();
    return () => {
      cancelled = true;
      emitter.current?.stop();
    };
  }, [build]);

  const play = useCallback(() => {
    emitter.current?.start();
    setRunning(true);
  }, []);

  const pause = useCallback(() => {
    emitter.current?.stop();
    setRunning(false);
  }, []);

  const reset = useCallback(
    async (pid: string = personaId) => {
      emitter.current?.stop();
      await clearLiveData();
      const sid = newSessionId();
      await setSetting('sim.sessionId', sid);
      await setSetting('sim.personaId', pid);
      setPersonaId(pid);
      setSessionId(sid);
      build(pid, sid, speed);
      emitter.current?.start();
      setRunning(true);
    },
    [build, personaId, speed],
  );

  const setSpeed = useCallback((s: Speed) => {
    setSpeedState(s);
    emitter.current?.setInterval(SPEEDS[s]);
  }, []);

  return { personaId, persona: getPersona(personaId), sessionId, running, speed, play, pause, reset, setSpeed };
}

export function useEngine() {
  return useSyncExternalStore(engineController.subscribe, engineController.getSnapshot);
}

export function useProfilerStatus() {
  return useSyncExternalStore(profiler.subscribe, profiler.getSnapshot);
}
