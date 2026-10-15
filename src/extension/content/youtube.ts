import type { FeedEvent, Interaction } from '@/shared/types';
import { DOMFeedObserver, type FeedItemExtractor, type TelemetryContext } from './observer';

const YOUTUBE_EXTRACTOR: FeedItemExtractor = {
  selector: 'ytd-rich-item-renderer, ytd-video-renderer, ytd-reel-video-renderer',
  extract(element: HTMLElement, _ctx: TelemetryContext): Omit<FeedEvent, 'sessionId' | 'dwellMs'> | null {
    // 1. Title / Caption
    const titleEl = element.querySelector<HTMLElement>('#video-title, h1.title, yt-formatted-string[id="description-inline"], #title');
    const title = titleEl?.textContent?.trim() || '';

    // 2. Author / Channel
    const channelEl = element.querySelector<HTMLElement>('ytd-channel-name #text, #channel-name, a[href^="/@"]');
    const author = channelEl?.textContent?.trim().replace(/^@/, '') || 'YouTube Creator';

    if (!title && !channelEl) return null;

    // 3. Hashtags (extracted from title and description)
    const matches = title.match(/#[\w\d]+/g) || [];
    const hashtags = matches.map((m) => m.slice(1));

    // 4. Sponsored Detection
    const adBadge = element.querySelector('.badge-style-type-ad, ytd-ad-slot-renderer, [aria-label*="Sponsored"]');
    const hasAdText = element.innerText?.includes('Sponsored') || element.innerText?.includes('Includes paid promotion');
    const sponsored = Boolean(adBadge || hasAdText);

    // 5. Interaction
    let interaction: Interaction = 'none';
    const likeBtn = element.querySelector('button[aria-pressed="true"][aria-label*="like" i]');
    const dislikeBtn = element.querySelector('button[aria-pressed="true"][aria-label*="dislike" i]');
    if (dislikeBtn) interaction = 'dislike';
    else if (likeBtn) interaction = 'like';

    return {
      source: 'extension',
      platform: 'youtube',
      kind: sponsored ? 'ad' : 'video',
      ts: Date.now(),
      author,
      caption: title || `YouTube video by ${author}`,
      hashtags,
      sponsored,
      advertiser: sponsored ? author : undefined,
      interaction,
    };
  },
};

const observer = new DOMFeedObserver(YOUTUBE_EXTRACTOR);
observer.start();
