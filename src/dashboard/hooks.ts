import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { db, clearLiveData, getSetting, setSetting } from '@/shared/db';
import { engineController } from '@/ai/engine';
import { Profiler } from '@/ai/profiler';
import { PERSONAS, SimulationEmitter, getPersona } from '@/simulation';
import type { FeedEvent } from '@/shared/types';
import type { ExtensionFeedMessage, ExtensionPongMessage } from '@/extension/types';
import { networkMonitor } from '@/shared/networkMonitor';

export const profiler = new Profiler(engineController);

const SPEEDS = { 1: 2000, 2: 1000, 4: 500 } as const;
export type Speed = keyof typeof SPEEDS;

export type LiveSourceMode = 'simulation' | 'extension';

const newSessionId = (prefix = 'sim') => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/**
 * Owns the Live Stream state: toggles between Simulated Demo and
 * Real Manifest V3 Extension feed telemetry.
 */
export function useSimulation() {
  const [sourceMode, setSourceMode] = useState<LiveSourceMode>('simulation');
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

  // Restore session on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const mode = await getSetting<LiveSourceMode>('sim.sourceMode', 'simulation');
      const pid = await getSetting('sim.personaId', PERSONAS[0].id);
      let sid = await getSetting<string | null>('sim.sessionId', null);
      if (!sid) {
        sid = newSessionId(mode === 'extension' ? 'ext' : 'sim');
        await setSetting('sim.sessionId', sid);
      }
      if (cancelled) return;
      setSourceMode(mode);
      setPersonaId(pid);
      setSessionId(sid);

      if (mode === 'simulation') {
        build(pid, sid, 1);
        emitter.current?.start();
        setRunning(true);
      }
    })();
    return () => {
      cancelled = true;
      emitter.current?.stop();
    };
  }, [build]);

  const setSource = useCallback(
    async (mode: LiveSourceMode) => {
      setSourceMode(mode);
      await setSetting('sim.sourceMode', mode);
      if (mode === 'extension') {
        emitter.current?.stop();
        setRunning(false);
        const sid = newSessionId('ext');
        await setSetting('sim.sessionId', sid);
        setSessionId(sid);
      } else {
        const sid = newSessionId('sim');
        await setSetting('sim.sessionId', sid);
        setSessionId(sid);
        build(personaId, sid, speed);
        emitter.current?.start();
        setRunning(true);
      }
    },
    [build, personaId, speed],
  );

  const play = useCallback(() => {
    if (sourceMode === 'simulation') {
      emitter.current?.start();
      setRunning(true);
    }
  }, [sourceMode]);

  const pause = useCallback(() => {
    if (sourceMode === 'simulation') {
      emitter.current?.stop();
      setRunning(false);
    }
  }, [sourceMode]);

  const reset = useCallback(
    async (pid: string = personaId) => {
      emitter.current?.stop();
      await clearLiveData();
      const sid = newSessionId(sourceMode === 'extension' ? 'ext' : 'sim');
      await setSetting('sim.sessionId', sid);
      await setSetting('sim.personaId', pid);
      setPersonaId(pid);
      setSessionId(sid);
      if (sourceMode === 'simulation') {
        build(pid, sid, speed);
        emitter.current?.start();
        setRunning(true);
      }
    },
    [build, personaId, sourceMode, speed],
  );

  const setSpeed = useCallback((s: Speed) => {
    setSpeedState(s);
    emitter.current?.setInterval(SPEEDS[s]);
  }, []);

  return {
    sourceMode,
    setSource,
    personaId,
    persona: getPersona(personaId),
    sessionId,
    running,
    speed,
    play,
    pause,
    reset,
    setSpeed,
  };
}

/**
 * Listens for messages from the Chrome Extension bridge script.
 * Automatically ingests incoming FeedEvents into IndexedDB and triggers profiling.
 */
export function useExtensionBridge(activeSessionId: string | null, enabled: boolean) {
  const [installed, setInstalled] = useState(false);
  const [version, setVersion] = useState<string | null>(null);
  const [eventCount, setEventCount] = useState(0);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as ExtensionFeedMessage | ExtensionPongMessage;

      if (data?.type === 'GETDIFF_PONG') {
        setInstalled(true);
        setVersion(data.version);
      }

      if (data?.type === 'GETDIFF_FEED_TELEMETRY' && data.event) {
        setEventCount((c) => c + 1);
        console.log(`[getdiff] Dashboard received ${data.event.platform} telemetry:`, data.event.caption, {
          enabled,
          activeSessionId,
        });

        const targetSid = (enabled && activeSessionId) ? activeSessionId : 'ext-live';
        const feedEvent: FeedEvent = {
          ...data.event,
          sessionId: targetSid,
          source: 'extension',
        };

        await db.events.add(feedEvent);
        profiler.notify(targetSid);
      }
    };

    window.addEventListener('message', handleMessage);

    // Ping for extension presence
    const ping = () => window.postMessage({ type: 'GETDIFF_PING' }, '*');
    ping();
    const interval = setInterval(ping, 3000);

    return () => {
      window.removeEventListener('message', handleMessage);
      clearInterval(interval);
    };
  }, [activeSessionId, enabled]);

  return { installed, version, eventCount };
}

export function useEngine() {
  return useSyncExternalStore(engineController.subscribe, engineController.getSnapshot);
}

export function useProfilerStatus() {
  return useSyncExternalStore(profiler.subscribe, profiler.getSnapshot);
}

export function useNetworkAudit() {
  const [data, setData] = useState(() => ({
    logs: networkMonitor.getLogs(),
    stats: networkMonitor.getStats(),
  }));

  useEffect(() => {
    return networkMonitor.subscribe((logs, stats) => {
      setData({ logs, stats });
    });
  }, []);

  return data;
}
