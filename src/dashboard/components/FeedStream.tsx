import {
  Bookmark,
  Clock,
  FastForward,
  Heart,
  Highlighter,
  Megaphone,
  MessageCircle,
  MousePointer,
  Radio,
  Share2,
  SkipForward,
  ThumbsDown,
} from 'lucide-react';
import type { FeedEvent, Interaction } from '@/shared/types';
import { Panel, PlatformBadge } from './ui';

const INTERACTION_ICON: Record<Interaction, { icon: typeof Heart; label: string; cls: string } | null> = {
  none: null,
  like: { icon: Heart, label: 'liked', cls: 'text-pink-400' },
  dislike: { icon: ThumbsDown, label: 'disliked', cls: 'text-red-400' },
  comment: { icon: MessageCircle, label: 'commented', cls: 'text-sky-400' },
  share: { icon: Share2, label: 'shared', cls: 'text-green-400' },
  save: { icon: Bookmark, label: 'saved', cls: 'text-amber-400' },
  skip: { icon: SkipForward, label: 'skipped', cls: 'text-zinc-500' },
};

/** Dwell is the core attention signal — visualized on a log-ish 0–25 s scale. */
function DwellBar({ ms, playbackRate }: { ms: number; playbackRate?: number }) {
  const effectiveMs = ms * (playbackRate ?? 1.0);
  const pct = Math.min(100, (Math.sqrt(effectiveMs / 1000) / Math.sqrt(25)) * 100);
  const color = effectiveMs > 10000 ? 'bg-red-400' : effectiveMs > 4000 ? 'bg-amber-400' : 'bg-zinc-500';

  return (
    <div className="flex items-center gap-2">
      <Clock className="size-3 text-zinc-500" />
      <div className="h-1 w-20 overflow-hidden rounded-full bg-zinc-800">
        <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="font-mono text-[10px] text-zinc-400">
        {(ms / 1000).toFixed(1)}s
        {playbackRate && playbackRate !== 1.0 && (
          <span className="ml-1 text-emerald-400 font-semibold">({playbackRate}×)</span>
        )}
      </span>
    </div>
  );
}

function FeedCard({ e }: { e: FeedEvent }) {
  const inter = INTERACTION_ICON[e.interaction];

  return (
    <li
      className={`animate-feed-in rounded-lg border p-3 ${
        e.sponsored
          ? 'border-amber-500/30 bg-amber-500/5'
          : e.interaction === 'dislike'
          ? 'border-red-500/20 bg-red-950/10'
          : 'border-zinc-800 bg-zinc-950/50'
      }`}
    >
      <div className="mb-1.5 flex items-center gap-2">
        <PlatformBadge platform={e.platform} />
        <span className="truncate text-xs text-zinc-400">@{e.author}</span>

        {/* Badges */}
        <div className="ml-auto flex items-center gap-1.5">
          {e.playbackRate && e.playbackRate !== 1.0 && (
            <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300 ring-1 ring-emerald-500/30">
              <FastForward className="size-2.5" /> {e.playbackRate}× speed
            </span>
          )}

          {e.hoverMs && e.hoverMs > 500 && (
            <span className="inline-flex items-center gap-0.5 rounded bg-sky-500/10 px-1.5 py-0.5 font-mono text-[10px] text-sky-300 ring-1 ring-sky-500/30">
              <MousePointer className="size-2.5" /> {(e.hoverMs / 1000).toFixed(1)}s hover
            </span>
          )}

          {e.textSelected && (
            <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-300 ring-1 ring-amber-500/30">
              <Highlighter className="size-2.5" /> text highlight
            </span>
          )}

          {e.sponsored && (
            <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-300">
              <Megaphone className="size-3" /> Sponsored
            </span>
          )}
        </div>
      </div>

      <p className="text-sm leading-snug text-zinc-200">{e.caption}</p>

      {e.hashtags.length > 0 && (
        <p className="mt-1 truncate font-mono text-[11px] text-sky-400/80">
          {e.hashtags.map((h) => `#${h.replace(/\s+/g, '')}`).join(' ')}
        </p>
      )}

      <div className="mt-2 flex items-center justify-between">
        <DwellBar ms={e.dwellMs} playbackRate={e.playbackRate} />
        {inter && (
          <span className={`inline-flex items-center gap-1 text-[11px] ${inter.cls}`}>
            <inter.icon className="size-3" /> {inter.label}
          </span>
        )}
      </div>
    </li>
  );
}

export function FeedStream({
  events,
  total,
  running,
}: {
  events: FeedEvent[];
  total: number;
  running: boolean;
}) {
  return (
    <Panel
      title="Feed Telemetry"
      icon={<Radio className={`size-3.5 ${running ? 'text-red-400 animate-pulse' : ''}`} />}
      right={<span className="font-mono text-[11px] text-zinc-500">{total} impressions</span>}
      className="min-h-0"
    >
      {events.length === 0 ? (
        <p className="p-6 text-center text-sm text-zinc-500">Waiting for feed events…</p>
      ) : (
        <ul className="scroll-thin flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
          {events.map((e) => (
            <FeedCard key={e.id} e={e} />
          ))}
        </ul>
      )}
    </Panel>
  );
}
