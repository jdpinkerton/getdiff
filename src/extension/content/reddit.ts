import type { FeedEvent, Interaction } from '@/shared/types';
import { DOMFeedObserver, type FeedItemExtractor, type TelemetryContext } from './observer';

const REDDIT_EXTRACTOR: FeedItemExtractor = {
  selector: 'shreddit-post, div[data-testid="post-container"], [data-testid="post-unit"]',
  extract(element: HTMLElement, _ctx: TelemetryContext): Omit<FeedEvent, 'sessionId' | 'dwellMs'> | null {
    // 1. Post Title
    const titleEl = element.querySelector<HTMLElement>('a[slot="title"], h1, h3, [slot="text-body"]');
    const title = titleEl?.textContent?.trim() || '';

    // 2. Subreddit / Author
    const subEl = element.querySelector<HTMLElement>('a[href*="/r/"], [data-testid="subreddit-name"]');
    const author =
      element.getAttribute('subreddit-prefixed-name') ||
      subEl?.textContent?.trim() ||
      'r/reddit';

    if (!title && !subEl) return null;

    // 3. Hashtags / Keywords in post
    const matches = title.match(/#[\w\d]+/g) || [];
    const hashtags = matches.map((m) => m.slice(1));

    // 4. Promoted / Ad Detection
    const isPromoted =
      element.getAttribute('promoted') === 'true' ||
      Boolean(element.querySelector('[data-testid="promoted-post"], [class*="promoted"]')) ||
      element.innerText?.includes('Promoted');

    // 5. Interaction (Upvote / Downvote)
    let interaction: Interaction = 'none';
    const upvoted = element.querySelector('button[aria-pressed="true"][aria-label*="upvote" i], button[data-click-id="upvote"][aria-pressed="true"]');
    const downvoted = element.querySelector('button[aria-pressed="true"][aria-label*="downvote" i], button[data-click-id="downvote"][aria-pressed="true"]');
    if (downvoted) interaction = 'dislike';
    else if (upvoted) interaction = 'like';

    return {
      source: 'extension',
      platform: 'reddit',
      kind: isPromoted ? 'ad' : 'post',
      ts: Date.now(),
      author,
      caption: title || `Reddit post in ${author}`,
      hashtags,
      sponsored: isPromoted,
      advertiser: isPromoted ? author : undefined,
      interaction,
    };
  },
};

const observer = new DOMFeedObserver(REDDIT_EXTRACTOR);
observer.start();
