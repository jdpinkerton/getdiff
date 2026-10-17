import type { FeedEvent } from '@/shared/types';
import type { ExtensionFeedMessage } from '../types';
import { InPageHud } from './hud';
import {
  isAuditing,
  loadSettings,
  onSettingsChanged,
  setSiteEnabled,
  showsOverlay,
  siteOf,
  updateSettings,
  type ExtensionSettings,
} from '@/shared/extensionSettings';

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
 * One outbound channel per content script, shared by every tracker on the
 * page (a YouTube tab runs both the grid observer and the Shorts tracker).
 * The HUD is attached/detached by the content-script controller.
 */
export class TelemetryEmitter {
  hud: InPageHud | null = null;
  /** False while getdiff is turned off for this site: nothing is sent or shown. */
  active = true;

  emit(partial: FeedItemPartial, ctx: TelemetryContext, enteredAt: number) {
    if (!this.active) return;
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

    this.hud?.onFeedEvent(event);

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
  private running = false;
  /** Every listener this observer added, so stop() leaves the page untouched. */
  private cleanups: Array<() => void> = [];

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
      if (this.scanQueued || !this.running) return;
      this.scanQueued = true;
      requestAnimationFrame(() => {
        this.scanQueued = false;
        this.scan();
      });
    });
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.observedElements = new WeakSet();
    this.scan();
    this.mutationObserver.observe(document.body, { childList: true, subtree: true });
    // Tab hidden = the user isn't looking; flush whatever is on screen now.
    const onVisibility = () => {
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
    };
    document.addEventListener('visibilitychange', onVisibility);
    this.cleanups.push(() => document.removeEventListener('visibilitychange', onVisibility));
    console.log(`[getdiff] Feed observer active for: ${this.extractor.selector}`);
  }

  /** Stop observing and remove every listener (pending dwell is discarded, not sent). */
  stop() {
    if (!this.running) return;
    this.running = false;
    this.intersectionObserver.disconnect();
    this.mutationObserver.disconnect();
    this.activeEntries.clear();
    for (const fn of this.cleanups.splice(0)) fn();
    console.log('[getdiff] Feed observer stopped');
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

      const enter = () => {
        const entry = this.hoverEntries.get(el) ?? { total: 0 };
        entry.start = Date.now();
        this.hoverEntries.set(el, entry);
      };
      const leave = () => {
        const entry = this.hoverEntries.get(el);
        if (entry?.start) {
          entry.total += Date.now() - entry.start;
          entry.start = undefined;
        }
      };
      // Passive, read-only listeners: getdiff never intercepts page input.
      el.addEventListener('mouseenter', enter, { passive: true });
      el.addEventListener('mouseleave', leave, { passive: true });
      this.cleanups.push(() => {
        el.removeEventListener('mouseenter', enter);
        el.removeEventListener('mouseleave', leave);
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

  private cleanups: Array<() => void> = [];

  start() {
    if (this.timer) return;
    this.tick();
    this.timer = setInterval(() => this.tick(), this.pollMs);
    const onVisibility = () => {
      const now = Date.now();
      if (document.hidden) this.pauseClock(now);
      else if (this.key) this.visibleSince = now;
    };
    const onHide = () => this.finish(Date.now());
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onHide);
    this.cleanups.push(
      () => document.removeEventListener('visibilitychange', onVisibility),
      () => window.removeEventListener('pagehide', onHide),
    );
  }

  /** Stop tracking; the in-progress item is discarded (getdiff was turned off). */
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const fn of this.cleanups.splice(0)) fn();
    this.key = null;
    this.latest = null;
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


export interface Tracker {
  start(): void;
  stop(): void;
}

/**
 * Wires a platform's trackers to the user's on/off controls:
 *  - Off on this site / paused everywhere → trackers stopped (all listeners
 *    removed), overlay removed, nothing sent.
 *  - Overlay hidden → trackers keep running, overlay removed.
 * Changes made anywhere (overlay ×, right-click menu, toolbar icon menu, side
 * panel) apply live through chrome.storage.
 */
export function runContentScript(makeTrackers: (emitter: TelemetryEmitter) => Tracker[]): void {
  const site = siteOf(location.hostname);
  const emitter = new TelemetryEmitter();
  const trackers = makeTrackers(emitter);
  let settings: ExtensionSettings | null = null;
  let tracking = false;

  const hud = new InPageHud({
    site,
    onControl: (action) => void control(action),
    layout: { pos: null, size: null },
    onLayoutChange: (layout) => void updateSettings({ hudPos: layout.pos, hudSize: layout.size }),
  });

  async function control(action: 'hide-overlay' | 'disable-site' | 'pause-all') {
    const before = await loadSettings();
    if (action === 'hide-overlay') {
      await updateSettings({ overlayHidden: true });
      showToast('Overlay hidden. getdiff is still auditing this feed.', () => void updateSettings({ overlayHidden: before.overlayHidden }));
    } else if (action === 'disable-site') {
      await setSiteEnabled(site, false);
      showToast(`getdiff is off on ${site}. Nothing here is observed.`, () => void setSiteEnabled(site, true));
    } else {
      await updateSettings({ pausedEverywhere: true });
      showToast('getdiff is paused on every site.', () => void updateSettings({ pausedEverywhere: false }));
    }
  }

  function apply(next: ExtensionSettings) {
    const prev = settings;
    settings = next;
    const shouldTrack = isAuditing(next, site);
    const shouldShow = showsOverlay(next, site);

    emitter.active = shouldTrack;
    if (shouldTrack && !tracking) {
      for (const t of trackers) t.start();
      tracking = true;
    } else if (!shouldTrack && tracking) {
      for (const t of trackers) t.stop();
      tracking = false;
    }

    if (shouldShow) {
      if (!hud.mounted) {
        hud.setLayout({ pos: next.hudPos, size: next.hudSize });
        hud.mount();
      } else if (prev && (JSON.stringify(prev.hudPos) !== JSON.stringify(next.hudPos) || JSON.stringify(prev.hudSize) !== JSON.stringify(next.hudSize))) {
        // Layout changed elsewhere (another tab, or "Reset position" from the toolbar).
        hud.setLayout({ pos: next.hudPos, size: next.hudSize });
      }
      emitter.hud = hud;
    } else {
      emitter.hud = null;
      hud.unmount();
    }
  }

  void loadSettings().then(apply);
  onSettingsChanged(apply);
}

/** Small self-contained toast with Undo (lives outside the HUD, which may have just been removed). */
function showToast(message: string, undo: () => void): void {
  document.getElementById('getdiff-toast-host')?.remove();
  const host = document.createElement('div');
  host.id = 'getdiff-toast-host';
  host.style.cssText = 'all: initial; position: fixed; z-index: 2147483647; left: 50%; bottom: 24px; transform: translateX(-50%);';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      .t { display: flex; align-items: center; gap: 12px; padding: 10px 14px; background: #18181b; color: #e4e4e7;
           border: 1px solid #3f3f46; border-radius: 10px; box-shadow: 0 12px 32px rgba(0,0,0,.6);
           font: 12.5px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; max-width: 92vw; }
      .h { color: #a1a1aa; font-size: 11px; }
      button { all: unset; cursor: pointer; color: #86efac; font-weight: 600; padding: 2px 6px; border-radius: 6px; }
      button:hover, button:focus-visible { background: rgba(34,197,94,.15); }
      .x { color: #a1a1aa; font-weight: 400; }
    </style>
    <div class="t" role="status">
      <span><span class="g">-+</span> ${message}<br><span class="h">Turn it back on from the getdiff toolbar icon (right-click) or the side panel.</span></span>
      <button id="undo">Undo</button><button class="x" id="dismiss" aria-label="Dismiss">×</button>
    </div>`;
  document.documentElement.appendChild(host);
  const close = () => host.remove();
  root.getElementById('undo')?.addEventListener('click', () => {
    undo();
    close();
  });
  root.getElementById('dismiss')?.addEventListener('click', close);
  setTimeout(close, 9000);
}
