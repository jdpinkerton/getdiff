import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { db, clearLiveData, getSetting, setSetting } from '@/shared/db';
import { engineController } from '@/ai/engine';
import { Profiler } from '@/ai/profiler';
import { PERSONAS, SimulationEmitter, getPersona } from '@/simulation';
import type { FeedEvent } from '@/shared/types';
import type {
  ExtensionFeedMessage,
  ExtensionHistorySyncMessage,
  ExtensionMessage,
  ExtensionPongMessage,
  ExtensionResetMessage,
} from '@/extension/types';

type BridgePayload =
  | ExtensionFeedMessage
  | ExtensionHistorySyncMessage
  | ExtensionPongMessage
  | ExtensionResetMessage;
import { networkMonitor } from '@/shared/networkMonitor';

export const profiler = new Profiler(engineController);

const SPEEDS = { 1: 2000, 2: 1000, 4: 500 } as const;
export type Speed = keyof typeof SPEEDS;

export type LiveSourceMode = 'simulation' | 'extension';

const newSessionId = (prefix = 'sim') => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export const isExtensionPage = () =>
  typeof window !== 'undefined' && window.location.protocol === 'chrome-extension:';

export const isSidePanelPage = () =>
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mode') === 'sidepanel';

let lastLocalResetAt = 0;

/**
 * Ask the extension to clear its shared live buffer (background badge + every
 * in-page HUD). Inside the Side Panel / extension tab we can message the
 * background directly; on localhost the bridge content script relays it.
 */
function notifyExtensionReset() {
  lastLocalResetAt = Date.now();
  if (isExtensionPage() && typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
    chrome.runtime.sendMessage({ type: 'GETDIFF_RESET' }).catch(() => {});
  } else {
    window.postMessage({ type: 'GETDIFF_RESET_REQUEST' }, '*');
  }
}

/** True if a GETDIFF_RESET broadcast is just the echo of our own reset. */
const isOwnResetEcho = () => Date.now() - lastLocalResetAt < 2000;

/**
 * Owns the Live Stream state: toggles between Simulated Demo and
 * Real Manifest V3 Extension feed telemetry.
 */
export function useSimulation() {
  const defaultMode: LiveSourceMode = isExtensionPage() ? 'extension' : 'simulation';
  const [sourceMode, setSourceMode] = useState<LiveSourceMode>(defaultMode);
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
      const savedMode = await getSetting<LiveSourceMode | null>('sim.sourceMode', null);
      const mode: LiveSourceMode = isSidePanelPage() ? 'extension' : (savedMode ?? defaultMode);
      const pid = await getSetting('sim.personaId', PERSONAS[0].id);
      let sid = await getSetting<string | null>('sim.sessionId', null);
      if (!sid || (mode === 'extension' && sid.startsWith('sim-'))) {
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
  }, [build, defaultMode]);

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
    async (pid: string = personaId, opts: { propagate?: boolean } = {}) => {
      if (sourceMode === 'extension' && opts.propagate !== false) {
        notifyExtensionReset();
      }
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
 * Listens for messages from the Chrome Extension (either directly via
 * chrome.runtime.connect when running inside the Side Panel / extension tab,
 * or via window.postMessage from bridge.ts when running on localhost).
 */
export function useExtensionBridge(
  activeSessionId: string | null,
  enabled: boolean,
  onReset?: () => void,
) {
  const [installed, setInstalled] = useState(() => isExtensionPage());
  const [version, setVersion] = useState<string | null>(() => {
    try {
      return typeof chrome !== 'undefined' && chrome.runtime?.getManifest
        ? chrome.runtime.getManifest().version
        : null;
    } catch {
      return null;
    }
  });
  const [eventCount, setEventCount] = useState(0);
  const seenKeys = useRef<Set<string>>(new Set());
  const onResetRef = useRef(onReset);
  onResetRef.current = onReset;

  useEffect(() => {
    // Wait until the session id has been restored from IndexedDB; connecting
    // earlier would file the background's history sync under a throwaway id.
    if (!activeSessionId) return;

    const ingestEvent = async (raw: FeedEvent) => {
      const targetSid = enabled ? activeSessionId : 'ext-live';
      const key = `${targetSid}:${raw.platform}:${raw.ts}:${raw.caption.slice(0, 40)}`;
      if (seenKeys.current.has(key)) return false;
      seenKeys.current.add(key);

      // Persistent de-dup: the background replays its whole buffer every time
      // a Side Panel / dashboard (re)connects, so skip rows already stored.
      const existing = await db.events
        .where('ts')
        .equals(raw.ts)
        .filter((e) => e.sessionId === targetSid && e.platform === raw.platform && e.caption === raw.caption)
        .count();
      if (existing > 0) return false;

      const feedEvent: FeedEvent = {
        ...raw,
        sessionId: targetSid,
        source: 'extension',
      };
      await db.events.add(feedEvent);
      return targetSid;
    };

    const handleExtensionPayload = async (data: BridgePayload) => {
      if (data?.type === 'GETDIFF_RESET') {
        seenKeys.current.clear();
        if (!isOwnResetEcho()) onResetRef.current?.();
      } else if (data?.type === 'GETDIFF_PONG') {
        setInstalled(true);
        setVersion(data.version);
      } else if (data?.type === 'GETDIFF_FEED_TELEMETRY' && data.event) {
        const targetSid = await ingestEvent(data.event);
        if (targetSid) {
          setEventCount((c) => c + 1);
          profiler.notify(targetSid);
        }
      } else if (data?.type === 'GETDIFF_HISTORY_SYNC' && Array.isArray(data.events)) {
        let lastSid: string | false = false;
        let added = 0;
        for (const ev of data.events) {
          const sid = await ingestEvent(ev);
          if (sid) {
            lastSid = sid;
            added++;
          }
        }
        if (added > 0 && lastSid) {
          setEventCount((c) => c + added);
          profiler.notify(lastSid);
        }
      }
    };

    // 1. Direct chrome.runtime Port when running inside extension Side Panel or extension tab
    let directPort: chrome.runtime.Port | null = null;
    if (isExtensionPage() && typeof chrome !== 'undefined' && chrome.runtime?.connect) {
      try {
        setInstalled(true);
        if (chrome.runtime.getManifest) {
          setVersion(chrome.runtime.getManifest().version);
        }
        directPort = chrome.runtime.connect({ name: 'getdiff-dashboard' });
        directPort.onMessage.addListener((msg: ExtensionMessage) => {
          if (
            msg.type === 'GETDIFF_FEED_TELEMETRY' ||
            msg.type === 'GETDIFF_HISTORY_SYNC' ||
            msg.type === 'GETDIFF_PONG' ||
            msg.type === 'GETDIFF_RESET'
          ) {
            void handleExtensionPayload(msg);
          }
        });
      } catch (err) {
        console.warn('[getdiff] Direct runtime port failed, falling back to postMessage', err);
      }
    }

    // 2. window.postMessage listener (for localhost dashboard via bridge.ts)
    const handleWindowMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as BridgePayload;
      if (
        data?.type === 'GETDIFF_PONG' ||
        data?.type === 'GETDIFF_FEED_TELEMETRY' ||
        data?.type === 'GETDIFF_HISTORY_SYNC' ||
        data?.type === 'GETDIFF_RESET'
      ) {
        void handleExtensionPayload(data);
      }
    };

    window.addEventListener('message', handleWindowMessage);

    const ping = () => window.postMessage({ type: 'GETDIFF_PING' }, '*');
    ping();
    const interval = setInterval(ping, 3000);

    return () => {
      window.removeEventListener('message', handleWindowMessage);
      clearInterval(interval);
      try {
        directPort?.disconnect();
      } catch {
        // Ignore
      }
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
