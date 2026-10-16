import type { FeedEvent } from '@/shared/types';
import type { ExtensionFeedMessage } from '../types';
import { InPageHud } from './hud';

export interface TelemetryContext {
  dwellMs: number;
  playbackRate: number;
  hoverMs: number;
  textSelected: boolean;
}

export interface FeedItemExtractor {
  selector: string;
  extract(element: HTMLElement, ctx: TelemetryContext): Omit<FeedEvent, 'sessionId' | 'dwellMs'> | null;
}

export class DOMFeedObserver {
  private intersectionObserver: IntersectionObserver;
  private mutationObserver: MutationObserver;
  private activeEntries = new Map<HTMLElement, number>();
  private hoverEntries = new WeakMap<HTMLElement, { start?: number; total: number }>();
  private observedElements = new WeakSet<HTMLElement>();
  private hud = new InPageHud();

  constructor(private extractor: FeedItemExtractor) {
    this.intersectionObserver = new IntersectionObserver(
      (entries) => this.handleIntersections(entries),
      { threshold: 0.35 },
    );

    this.mutationObserver = new MutationObserver(() => this.scan());
  }

  start() {
    this.hud.mount();
    this.scan();
    this.mutationObserver.observe(document.body, { childList: true, subtree: true });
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
      if (!this.observedElements.has(el)) {
        this.observedElements.add(el);
        this.hoverEntries.set(el, { total: 0 });

        // Track cursor hover residence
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
            this.hoverEntries.set(el, entry);
          }
        });

        this.intersectionObserver.observe(el);
      }
    });
  }

  private handleIntersections(entries: IntersectionObserverEntry[]) {
    const now = Date.now();

    for (const entry of entries) {
      const el = entry.target as HTMLElement;

      if (entry.isIntersecting) {
        if (!this.activeEntries.has(el)) {
          this.activeEntries.set(el, now);
        }
      } else {
        const startTime = this.activeEntries.get(el);
        if (startTime) {
          const dwellMs = now - startTime;
          this.activeEntries.delete(el);

          if (dwellMs >= 400) {
            // 1. Video playback speed
            const video = el.querySelector<HTMLVideoElement>('video');
            const playbackRate = video && video.playbackRate ? video.playbackRate : 1.0;

            // 2. Mouse hover time
            const hover = this.hoverEntries.get(el);
            let hoverMs = hover ? hover.total : 0;
            if (hover?.start) hoverMs += now - hover.start;

            // 3. Text selection
            const sel = window.getSelection();
            const textSelected = Boolean(
              sel && sel.toString().trim().length >= 3 && el.contains(sel.anchorNode),
            );

            this.emit(el, { dwellMs, playbackRate, hoverMs, textSelected });
          }
        }
      }
    }
  }

  private emit(element: HTMLElement, ctx: TelemetryContext) {
    try {
      const partial = this.extractor.extract(element, ctx);
      if (!partial) return;

      const event: FeedEvent = {
        ...partial,
        sessionId: 'live-extension',
        dwellMs: ctx.dwellMs,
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

      const msg: ExtensionFeedMessage = {
        type: 'GETDIFF_FEED_TELEMETRY',
        event,
      };

      chrome.runtime.sendMessage(msg).catch((err: unknown) => {
        if (!String(err).includes('Receiving end does not exist')) {
          console.warn('[getdiff] Failed to dispatch feed telemetry', err);
        }
      });
    } catch (err) {
      console.warn('[getdiff] Extraction error', err);
    }
  }
}
