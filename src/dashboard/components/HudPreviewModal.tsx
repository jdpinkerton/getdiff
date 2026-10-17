import { useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Lock, Megaphone, X } from 'lucide-react';
import { db } from '@/shared/db';
import type { FeedEvent, Platform } from '@/shared/types';
import { InPageHud } from '@/extension/content/hud';

const HOST: Record<Platform, string> = {
  tiktok: 'tiktok.com/foryou',
  youtube: 'youtube.com/shorts',
  reddit: 'reddit.com',
  instagram: 'instagram.com/reels',
};

/** Deterministic two-stop gradient per author so each "video" looks distinct. */
function swatch(seed: string): string {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const a = h % 360;
  return `linear-gradient(160deg, hsl(${a} 45% 28%), hsl(${(a + 60) % 360} 55% 12%))`;
}

/**
 * Recruiter-facing preview of the browser extension: the real in-page HUD
 * (same module the content scripts mount on TikTok/YouTube/Reddit) attached
 * to a mock feed, driven by the running simulation. No extension needed.
 */
export function HudPreviewModal({
  isOpen,
  onClose,
  sessionId,
  onReset,
}: {
  isOpen: boolean;
  onClose: () => void;
  sessionId: string;
  onReset: () => void;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const hudRef = useRef<InPageHud | null>(null);
  const lastIdRef = useRef<number>(0);
  const actionsRef = useRef({ onClose, onReset });
  actionsRef.current = { onClose, onReset };

  const events = useLiveQuery(
    () => (isOpen ? db.events.where('sessionId').equals(sessionId).sortBy('ts') : Promise.resolve([] as FeedEvent[])),
    [sessionId, isOpen],
    [] as FeedEvent[],
  );

  // Mount the HUD once per open; tear it down on close.
  useEffect(() => {
    if (!isOpen || !frameRef.current) return;
    const hud = new InPageHud({
      container: frameRef.current,
      syncStorage: false,
      actions: {
        openSidePanel: () => actionsRef.current.onClose(),
        openDashboard: () => actionsRef.current.onClose(),
        reset: () => actionsRef.current.onReset(),
        close: () => actionsRef.current.onClose(),
      },
    });
    hud.mount();
    hudRef.current = hud;
    lastIdRef.current = -1;
    return () => {
      hud.unmount();
      hudRef.current = null;
    };
  }, [isOpen]);

  // First batch hydrates silently; afterwards every new event flashes the pill.
  useEffect(() => {
    const hud = hudRef.current;
    if (!hud || !events) return;
    if (lastIdRef.current === -1) {
      hud.loadEvents(events);
      hud.setExpanded(true);
    } else {
      for (const e of events) if ((e.id ?? 0) > lastIdRef.current) hud.onFeedEvent(e);
      if (events.length === 0) hud.loadEvents([]);
    }
    lastIdRef.current = events.reduce((m, e) => Math.max(m, e.id ?? 0), 0);
  }, [events]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  const current = events?.[events.length - 1];
  const platform: Platform = current?.platform ?? 'tiktok';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-md sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="In-page HUD preview"
    >
      <div
        className="flex h-full max-h-[720px] w-full max-w-[1000px] flex-col overflow-hidden rounded-xl border border-zinc-700 bg-zinc-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mock browser chrome */}
        <div className="flex items-center gap-3 border-b border-zinc-800 bg-zinc-900 px-3 py-2">
          <div className="flex gap-1.5">
            <span className="size-2.5 rounded-full bg-red-400/70" />
            <span className="size-2.5 rounded-full bg-amber-400/70" />
            <span className="size-2.5 rounded-full bg-green-400/70" />
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md bg-zinc-950 px-2.5 py-1 font-mono text-[11px] text-zinc-400 ring-1 ring-zinc-800">
            <Lock className="size-3 shrink-0" />
            <span className="truncate">https://www.{HOST[platform]}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            aria-label="Close preview"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="border-b border-zinc-800 bg-zinc-900/60 px-4 py-2 text-[11px] leading-snug text-zinc-400">
          <span className="font-semibold text-zinc-200">Extension preview.</span> This is the real in-page HUD the
          extension injects on TikTok, YouTube and Reddit, fed here by the simulated persona. Click, drag or right-click the pill; resize it from the corner when expanded; <span className="font-mono text-green-300">◧ Side Panel</span> returns to the dashboard.
        </div>

        {/* Mock feed; the HUD mounts into this relatively positioned frame */}
        <div ref={frameRef} className="relative min-h-0 flex-1 overflow-hidden bg-[#0f0f0f]">
          <div className="flex h-full items-center justify-center p-4 md:justify-start md:pl-[12%]">
            {current ? (
              <article
                key={current.id}
                className="animate-feed-in relative flex aspect-[9/16] h-full max-h-[520px] flex-col justify-end overflow-hidden rounded-2xl p-4 text-white shadow-xl ring-1 ring-white/10"
                style={{ background: swatch(current.author) }}
              >
                {current.sponsored && (
                  <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-black">
                    <Megaphone className="size-3" /> Sponsored
                  </span>
                )}
                <div className="text-sm font-semibold">@{current.author}</div>
                <p className="mt-1 line-clamp-4 text-[13px] leading-snug text-white/90">{current.caption}</p>
                {current.hashtags.length > 0 && (
                  <p className="mt-1 truncate text-[12px] font-medium text-white/80">
                    {current.hashtags.map((t) => `#${t}`).join(' ')}
                  </p>
                )}
              </article>
            ) : (
              <p className="font-mono text-xs text-zinc-500">Waiting for the simulated feed…</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
