import type { FeedEvent } from '@/shared/types';
import type { ExtensionFeedMessage } from '../types';

export interface FeedItemExtractor {
  selector: string;
  extract(element: HTMLElement, dwellMs: number): Omit<FeedEvent, 'sessionId' | 'dwellMs'> | null;
}

export class DOMFeedObserver {
  private intersectionObserver: IntersectionObserver;
  private mutationObserver: MutationObserver;
  private activeEntries = new Map<HTMLElement, number>();
  private observedElements = new WeakSet<HTMLElement>();

  constructor(private extractor: FeedItemExtractor) {
    this.intersectionObserver = new IntersectionObserver(
      (entries) => this.handleIntersections(entries),
      { threshold: 0.35 },
    );

    this.mutationObserver = new MutationObserver(() => this.scan());
  }

  start() {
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
        this.intersectionObserver.observe(el);
      }
    });
  }

  private handleIntersections(entries: IntersectionObserverEntry[]) {
    const now = Date.now();

    for (const entry of entries) {
      const el = entry.target as HTMLElement;

      if (entry.isIntersecting) {
        // Element entered viewport
        if (!this.activeEntries.has(el)) {
          this.activeEntries.set(el, now);
        }
      } else {
        // Element left viewport
        const startTime = this.activeEntries.get(el);
        if (startTime) {
          const dwellMs = now - startTime;
          this.activeEntries.delete(el);

          // Emit if user paused for at least 400ms
          if (dwellMs >= 400) {
            this.emit(el, dwellMs);
          }
        }
      }
    }
  }

  private emit(element: HTMLElement, dwellMs: number) {
    try {
      const partial = this.extractor.extract(element, dwellMs);
      if (!partial) return;

      const event: FeedEvent = {
        ...partial,
        sessionId: 'live-extension',
        dwellMs,
      };

      console.log(`[getdiff] Emitting ${event.platform} item:`, event.caption, `(dwell ${(dwellMs/1000).toFixed(1)}s)`);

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
