import type { Interaction } from '@/shared/types';
import { DOMFeedObserver, TelemetryEmitter, cleanText, hashtagsFrom, type FeedItemExtractor } from './observer';

/*
 * TikTok markup (audited against live tiktok.com/foryou, Oct 2026):
 *  - each video is article[data-e2e="recommend-list-item-container"] (one per
 *    screen, data-scroll-index), so viewport observation works;
 *  - caption: [data-e2e="video-desc"] with hashtags as a[href^="/tag/"];
 *  - author: a[href^="/@handle"] (display name as text, handle in the href);
 *  - like / favourite: [data-e2e="like-icon"|"favorite-icon"][aria-pressed="true"].
 */
const TIKTOK_EXTRACTOR: FeedItemExtractor = {
  selector: 'article[data-e2e="recommend-list-item-container"], [data-e2e="recommend-list-item-container"], [data-e2e="feed-item"]',
  extract(element) {
    const authorLink = [...element.querySelectorAll<HTMLAnchorElement>('a[href*="/@"]')].find((a) =>
      /\/@[^/?#]+/.test(a.getAttribute('href') ?? ''),
    );
    const handle = authorLink?.getAttribute('href')?.match(/\/@([^/?#]+)/)?.[1] ?? '';
    const uniqueId = cleanText(
      element.querySelector('[data-e2e="video-author-uniqueid"], [data-e2e="author-uniqueid"]')?.textContent,
    );
    const author = (uniqueId || handle || cleanText(authorLink?.textContent) || 'tiktok_user').replace(/^@/, '');

    const descEl = element.querySelector<HTMLElement>('[data-e2e="video-desc"], [data-e2e="browse-video-desc"]');
    const caption = (descEl?.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!caption && !authorLink) return null;

    const tagLinks = [...element.querySelectorAll<HTMLAnchorElement>('a[href*="/tag/"]')]
      .map((a) => cleanText(a.textContent).replace(/^#/, ''))
      .filter(Boolean);
    const hashtags = [...new Set([...tagLinks, ...hashtagsFrom(caption)])];

    const text = element.innerText ?? '';
    const sponsored = Boolean(
      element.querySelector('[data-e2e="feed-ad"], [data-e2e*="ad-tag"], [class*="AdTag"], [class*="ad-badge"]') ||
        /(^|\n)\s*(Sponsored|Ad|Promoted)\s*(\n|$)/.test(text) ||
        text.includes('Paid partnership'),
    );

    let interaction: Interaction = 'none';
    if (element.querySelector('[data-e2e="favorite-icon"][aria-pressed="true"], [data-e2e="bookmark-icon"][aria-pressed="true"]')) {
      interaction = 'save';
    } else if (element.querySelector('[data-e2e="like-icon"][aria-pressed="true"]')) {
      interaction = 'like';
    }

    return {
      source: 'extension',
      platform: 'tiktok',
      kind: sponsored ? 'ad' : 'video',
      ts: Date.now(),
      author,
      caption: caption || `TikTok by @${author}`,
      hashtags,
      sponsored,
      advertiser: sponsored ? author : undefined,
      interaction,
    };
  },
};

const emitter = new TelemetryEmitter();
emitter.start();
new DOMFeedObserver(TIKTOK_EXTRACTOR, emitter).start();
