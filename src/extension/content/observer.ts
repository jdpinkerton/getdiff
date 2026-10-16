import type { FeedEvent } from '@/shared/types';
import type { ExtensionFeedMessage } from '../types';
import { InPageHud } from './hud';

export interface TelemetryContext {
  dwellMs: number;
  playbackRate: number;
  hoverMs: number;
  textSelected: boolean;
}

export type FeedItemPartial = Omit<FeedEvent, 'sessionId' | 'dwellMs'>;

export interface FeedItemExtractor {
  selector: string;
  extract(element: HTMLElement, ctx: TelemetryContext): FeedItemPartial | null;
}

/** Minimum on-screen time before an item counts as "seen" (filters scroll flicker). */
export const MIN_DWELL_MS = 400;

/** Collapse whitespace and keep the first non-empty line (YouTube duplicates names into hidden tooltips). */
export function cleanText(text: string | null | undefined): string {
  if (!text) return '';
  const firstLine = text
    .split('\n')
    .map((l) => l.trim())
    .find(Boolean);
  return (firstLine ?? '').replace(/\s+/g, ' ');
}

export function hashtagsFrom(text: string): string[] {
  return [...new Set((text.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((m) => m.slice(1)))];
}

/**
 * One HUD + one outbound channel per content script, shared by every tracker
 * on the page (a YouTube tab runs both the grid observer and the Shorts tracker).
 */
export class TelemetryEmitter {
  readonly hud = new InPageHud();

  start() {
    this.hud.mount();
  }

  emit(partial: FeedItemPartial, ctx: TelemetryContext, enteredAt: number) {
    const event: FeedEvent = {
      ...partial,
      ts: enteredAt,
      sessionId: 'live-extension',
      dwellMs: Math.round(ctx.dwellMs),
      playbackRate: ctx.playbackRate !== 1.0 ? ctx.playbackRate : undefined,
      hoverMs: ctx.hoverMs > 300 ? Math.round(ctx.hoverMs) : undefined,
      textSelected: ctx.textSelected || undefined,
    };

    const extraInfo = [
      event.playbackRate ? `${event.playbackRate}x speed` : '',
      event.hoverMs ? `hovered ${(event.hoverMs / 1000).toFixed(1)}s` : '',
      event.textSelected ? 'highlighted text' : '',
      event.interaction !== 'none' ? event.interaction : '',
    ]
      .filter(Boolean)
      .join(', ');
    console.log(
      `[getdiff] Emitting ${event.platform} item:`,
      event.caption,
      `(dwell ${(ctx.dwellMs / 1000).toFixed(1)}s${extraInfo ? `, ${extraInfo}` : ''})`,
    );

    this.hud.onFeedEvent(event);

    const msg: ExtensionFeedMessage = { type: 'GETDIFF_FEED_TELEMETRY', event };
    try {
      chrome.runtime.sendMessage(msg).catch((err: unknown) => {
        if (!String(err).includes('Receiving end does not exist')) {
          console.warn('[getdiff] Failed to dispatch feed telemetry', err);
        }
      });
    } catch {
      // Extension was reloaded under this tab — the old content script is orphaned.
    }
  }
}

function selectionInside(el: Element): boolean {
  const sel = window.getSelection();
  return Boolean(sel && sel.toString().trim().length >= 3 && sel.anchorNode && el.contains(sel.anchorNode));
}

/**
 * Scroll feeds where every item is its own DOM node (YouTube grids/search,
 * TikTok For You, Reddit). Dwell = time an item stays ≥35% in the viewport.
 */
export class DOMFeedObserver {
  private intersectionObserver: IntersectionObserver;
  private mutationObserver: MutationObserver;
  private activeEntries = new Map<HTMLElement, number>();
  private hoverEntries = new WeakMap<HTMLElement, { start?: number; total: number }>();
  private observedElements = new WeakSet<HTMLElement>();
  private scanQueued = false;

  constructor(
    private extractor: FeedItemExtractor,
    private emitter: TelemetryEmitter,
  ) {
    this.intersectionObserver = new IntersectionObserver(
      (entries) => this.handleIntersections(entries),
      { threshold: 0.35 },
    );
    // Feeds mutate constantly; batch rescans to one per frame.
    this.mutationObserver = new MutationObserver(() => {
      if (this.scanQueued) return;
      this.scanQueued = true;
      requestAnimationFrame(() => {
        this.scanQueued = false;
        this.scan();
      });
    });
  }

  start() {
    this.scan();
    this.mutationObserver.observe(document.body, { childList: true, subtree: true });
    // Tab hidden = the user isn't looking; flush whatever is on screen now.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.flushAll();
      } else {
        // IntersectionObserver only reports changes; re-observing yields a fresh
        // initial record for everything already on screen.
        this.intersectionObserver.disconnect();
        document.querySelectorAll<HTMLElement>(this.extractor.selector).forEach((el) => {
          if (this.observedElements.has(el)) this.intersectionObserver.observe(el);
        });
      }
    });
    console.log(`[getdiff] Feed observer active for: ${this.extractor.selector}`);
  }

  stop() {
    this.intersectionObserver.disconnect();
    this.mutationObserver.disconnect();
    this.activeEntries.clear();
  }

  private scan() {
    const elements = document.querySelectorAll<HTMLElement>(this.extractor.selector);
    elements.forEach((el) => {
      if (this.observedElements.has(el)) return;
      // Nested matches (e.g. an ad slot inside a grid item) are covered by the outer item.
      const outer = el.parentElement?.closest<HTMLElement>(this.extractor.selector);
      if (outer) return;
      this.observedElements.add(el);
      this.hoverEntries.set(el, { total: 0 });

      el.addEventListener('mouseenter', () => {
        const entry = this.hoverEntries.get(el) ?? { total: 0 };
        entry.start = Date.now();
        this.hoverEntries.set(el, entry);
      });
      el.addEventListener('mouseleave', () => {
        const entry = this.hoverEntries.get(el);
        if (entry?.start) {
          entry.total += Date.now() - entry.start;
          entry.start = undefined;
        }
      });

      this.intersectionObserver.observe(el);
    });
  }

  private handleIntersections(entries: IntersectionObserverEntry[]) {
    const now = Date.now();
    for (const entry of entries) {
      const el = entry.target as HTMLElement;
      if (entry.isIntersecting) {
        if (!this.activeEntries.has(el) && !document.hidden) this.activeEntries.set(el, now);
      } else {
        this.finish(el, now);
      }
    }
  }

  private flushAll() {
    const now = Date.now();
    for (const el of [...this.activeEntries.keys()]) this.finish(el, now);
  }

  private finish(el: HTMLElement, now: number) {
    const startTime = this.activeEntries.get(el);
    if (startTime === undefined) return;
    this.activeEntries.delete(el);
    const dwellMs = now - startTime;
    if (dwellMs < MIN_DWELL_MS) return;

    const video = el.querySelector<HTMLVideoElement>('video');
    const hover = this.hoverEntries.get(el);
    let hoverMs = hover ? hover.total : 0;
    if (hover?.start) hoverMs += now - hover.start;
    if (hover) hover.total = 0;

    const ctx: TelemetryContext = {
      dwellMs,
      playbackRate: video?.playbackRate || 1.0,
      hoverMs,
      textSelected: selectionInside(el),
    };
    try {
      const partial = this.extractor.extract(el, ctx);
      if (partial) this.emitter.emit(partial, ctx, startTime);
    } catch (err) {
      console.warn('[getdiff] Extraction error', err);
    }
  }
}

export interface ActiveItemSource {
  /** Stable id of the item currently filling the screen, or null if not on such a page. */
  activeKey(): string | null;
  /**
   * Metadata for the active item (sampled repeatedly while it is on screen).
   * `confident: false` means only partial info could be trusted (e.g. a
   * recycled renderer still showing the previous item); such samples never
   * replace a confident one.
   */
  extractActive(): { item: FeedItemPartial; confident: boolean } | null;
  /** The playing <video> for the active item, if any. */
  activeVideo(): HTMLVideoElement | null;
}

/**
 * Single-item players (YouTube Shorts, /watch) recycle one renderer element
 * and swap its content, so IntersectionObserver never sees anything leave.
 * Instead, track the URL-keyed active item: dwell = time it stayed active
 * while the tab was visible; metadata is sampled while it is active, so the
 * emitted event describes the item that was actually watched (not the next one).
 */
export class ActiveItemTracker {
  private key: string | null = null;
  private enteredAt = 0;
  private visibleMs = 0;
  private visibleSince: number | null = null;
  private latest: FeedItemPartial | null = null;
  private latestConfident = false;
  private maxRate = 1.0;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private source: ActiveItemSource,
    private emitter: TelemetryEmitter,
    private pollMs = 500,
  ) {}

  start() {
    this.tick();
    this.timer = setInterval(() => this.tick(), this.pollMs);
    document.addEventListener('visibilitychange', () => {
      const now = Date.now();
      if (document.hidden) this.pauseClock(now);
      else if (this.key) this.visibleSince = now;
    });
    window.addEventListener('pagehide', () => this.finish(Date.now()));
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.finish(Date.now());
  }

  private pauseClock(now: number) {
    if (this.visibleSince !== null) {
      this.visibleMs += now - this.visibleSince;
      this.visibleSince = null;
    }
  }

  tick() {
    const now = Date.now();
    const key = this.source.activeKey();
    if (key !== this.key) {
      this.finish(now);
      this.key = key;
      this.latest = null;
      this.latestConfident = false;
      this.maxRate = 1.0;
      this.enteredAt = now;
      this.visibleMs = 0;
      this.visibleSince = key && !document.hidden ? now : null;
    }
    if (!this.key) return;
    try {
      const sample = this.source.extractActive();
      if (sample && (sample.confident || !this.latestConfident)) {
        this.latest = sample.item;
        this.latestConfident = sample.confident;
      }
      const rate = this.source.activeVideo()?.playbackRate;
      if (rate && rate > this.maxRate) this.maxRate = rate;
    } catch (err) {
      console.warn('[getdiff] Active item sampling error', err);
    }
  }

  private finish(now: number) {
    if (!this.key) return;
    this.pauseClock(now);
    const dwellMs = this.visibleMs;
    const partial = this.latest;
    this.key = null;
    this.latest = null;
    if (!partial || dwellMs < MIN_DWELL_MS) return;
    this.emitter.emit(partial, { dwellMs, playbackRate: this.maxRate, hoverMs: 0, textSelected: false }, this.enteredAt);
  }
}
