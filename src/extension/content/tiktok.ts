import type { FeedEvent, Interaction } from '@/shared/types';
import { DOMFeedObserver, type FeedItemExtractor, type TelemetryContext } from './observer';

const TIKTOK_EXTRACTOR: FeedItemExtractor = {
  selector: '[data-e2e="recommend-list-item-container"], [class*="DivItemContainer"], [data-e2e="feed-item"]',
  extract(element: HTMLElement, _ctx: TelemetryContext): Omit<FeedEvent, 'sessionId' | 'dwellMs'> | null {
    // 1. Author
    const authorEl = element.querySelector<HTMLElement>('[data-e2e="video-author-uniqueid"], [data-e2e="author-uniqueid"], a[href*="/@"]');
    const author = authorEl?.textContent?.trim().replace(/^@/, '') || 'tiktok_user';

    // 2. Caption
    const descEl = element.querySelector<HTMLElement>('[data-e2e="video-desc"], [class*="video-desc"], [data-e2e="browse-video-desc"]');
    const caption = descEl?.textContent?.trim() || '';

    if (!caption && !authorEl) return null;

    // 3. Hashtags
    const tagElements = element.querySelectorAll<HTMLAnchorElement>('a[href*="/tag/"]');
    const hashtags: string[] = [];
    tagElements.forEach((t) => {
      const tagText = t.textContent?.trim().replace(/^#/, '');
      if (tagText) hashtags.push(tagText);
    });

    // 4. Sponsored Detection
    const adBadge = element.querySelector('[data-e2e="feed-ad"], [class*="sponsored"], [class*="ad-badge"]');
    const hasAdText = element.innerText?.includes('Sponsored') || element.innerText?.includes('Paid partnership');
    const sponsored = Boolean(adBadge || hasAdText);

    // 5. Interaction
    let interaction: Interaction = 'none';
    const liked = element.querySelector('[data-e2e="like-icon"][fill*="red"], [class*="liked"]');
    const saved = element.querySelector('[data-e2e="bookmark-icon"][fill*="yellow"], [class*="saved"]');
    const disliked = element.querySelector('[data-e2e="dislike-icon"][fill*="red"], [data-e2e="dislike-icon"][class*="active"], [class*="disliked"]');
    if (disliked) interaction = 'dislike';
    else if (saved) interaction = 'save';
    else if (liked) interaction = 'like';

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

const observer = new DOMFeedObserver(TIKTOK_EXTRACTOR);
observer.start();
