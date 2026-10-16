import type { Interaction } from '@/shared/types';
import { DOMFeedObserver, TelemetryEmitter, cleanText, hashtagsFrom, type FeedItemExtractor } from './observer';

/*
 * Reddit ("shreddit") markup. reddit.com could not be opened from the audit
 * browser, so these selectors follow the web components as documented by
 * actively maintained userscripts (Oct 2026): posts are <shreddit-post> with
 * post-title / subreddit-prefixed-name / author attributes; promoted posts are
 * <shreddit-ad-post> (or carry promoted / is-promoted attributes). Vote buttons
 * live inside the post's open shadow root. Old-layout fallbacks are kept.
 */
const VOTE_PRESSED = (dir: 'up' | 'down') =>
  `button[aria-pressed="true"][aria-label*="${dir}vote" i], button[${dir}vote][aria-pressed="true"], button[data-click-id="${dir}vote"][aria-pressed="true"]`;

const REDDIT_EXTRACTOR: FeedItemExtractor = {
  selector: 'shreddit-post, shreddit-ad-post, div[data-testid="post-container"], [data-testid="post-unit"]',
  extract(element) {
    const title = cleanText(
      element.getAttribute('post-title') ||
        element.querySelector('[slot="title"], a[id^="post-title"], h1[id^="post-title"], h2, h3')?.textContent,
    );

    const community =
      element.getAttribute('subreddit-prefixed-name') ||
      cleanText(element.querySelector('[data-testid="subreddit-name"], a[href^="/r/"]')?.textContent) ||
      '';
    const isAdTag = element.tagName.toLowerCase() === 'shreddit-ad-post';
    const poster = element.getAttribute('author') || '';
    const author = community || (poster ? `u/${poster}` : isAdTag ? 'Reddit advertiser' : 'r/reddit');

    if (!title && !community && !isAdTag) return null;

    const sponsored =
      isAdTag ||
      ['promoted', 'is-promoted'].some((a) => element.hasAttribute(a) && element.getAttribute(a) !== 'false') ||
      Boolean(element.querySelector('[data-testid="promoted-post"], [data-testid="ad-post"]')) ||
      /(^|\n)\s*Promoted\s*(\n|$)/.test(element.innerText ?? '');

    // Vote state lives in the shadow root on new Reddit, in light DOM on old layouts.
    const scopes: ParentNode[] = [element, ...(element.shadowRoot ? [element.shadowRoot] : [])];
    let interaction: Interaction = 'none';
    if (scopes.some((s) => s.querySelector(VOTE_PRESSED('down')))) interaction = 'dislike';
    else if (scopes.some((s) => s.querySelector(VOTE_PRESSED('up')))) interaction = 'like';

    const advertiser = sponsored ? poster || community || 'Reddit advertiser' : undefined;

    return {
      source: 'extension',
      platform: 'reddit',
      kind: sponsored ? 'ad' : 'post',
      ts: Date.now(),
      author: sponsored && advertiser ? advertiser : author,
      caption: title || `Reddit post in ${author}`,
      hashtags: hashtagsFrom(title),
      sponsored,
      advertiser,
      interaction,
    };
  },
};

const emitter = new TelemetryEmitter();
emitter.start();
new DOMFeedObserver(REDDIT_EXTRACTOR, emitter).start();
