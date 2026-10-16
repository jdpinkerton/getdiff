import type { Interaction } from '@/shared/types';
import {
  ActiveItemTracker,
  DOMFeedObserver,
  TelemetryEmitter,
  cleanText,
  hashtagsFrom,
  type ActiveItemSource,
  type FeedItemExtractor,
  type FeedItemPartial,
} from './observer';

/*
 * YouTube markup (audited against live youtube.com, Oct 2026):
 *  - Home / channel grids: ytd-rich-item-renderer > yt-lockup-view-model; title in
 *    yt-lockup-metadata-view-model h3[title]; no #video-title any more.
 *  - Search: ytd-video-renderer (legacy #video-title, ytd-channel-name whose #text
 *    duplicates the name into a hidden tooltip), plus Shorts shelves of
 *    ytm-shorts-lockup-view-model and standalone ad units (ytd-ad-slot-renderer,
 *    ytd-search-pyv-renderer) with feed-ad-metadata-view-model + "Sponsored" badge.
 *  - Shorts player: ONE ytd-reel-video-renderer is recycled for every short, so
 *    viewport observation never fires — tracked by URL instead (see ActiveItemTracker).
 */

const AD_MARKERS =
  'ytd-ad-slot-renderer, ytd-search-pyv-renderer, ytd-in-feed-ad-layout-renderer, feed-ad-metadata-view-model, ad-badge-view-model, .badge-style-type-ad, [aria-label*="Sponsored"]';

function lines(el: HTMLElement): string[] {
  return (el.innerText ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

function hostnameOf(text: string): string {
  if (!/^https?:\/\/|\.[a-z]{2,}(\/|$)/i.test(text)) return text; // a brand name, not a URL
  try {
    return new URL(text.startsWith('http') ? text : `https://${text}`).hostname.replace(/^www\./, '');
  } catch {
    return text;
  }
}

function extractAd(el: HTMLElement): FeedItemPartial {
  const meta = el.querySelector<HTMLElement>('feed-ad-metadata-view-model');
  const metaSpans = meta ? [...meta.querySelectorAll<HTMLElement>(':scope > div > span')] : [];
  const headlineEl = meta?.querySelector<HTMLElement>('[class*="Headline"]') ?? metaSpans[0];
  const descriptionEl = meta?.querySelector<HTMLElement>('[class*="Description"]') ?? metaSpans[1];
  const ls = lines(el).filter((l) => !/^(Sponsored|Ad|Visit site|Learn more|Watch|Shop now|Install)\b/.test(l));
  const headline = cleanText(headlineEl?.textContent) || ls[0] || '';
  const description = cleanText(descriptionEl?.textContent);
  const detailsLine = cleanText(el.querySelector('ad-details-line-view-model')?.textContent);
  const advertiser = detailsLine ? hostnameOf(detailsLine.split(/\s+[·•]\s+/)[0]) : 'YouTube advertiser';
  const caption =
    [headline, description && description !== headline ? description : ''].filter(Boolean).join(' — ') || `Ad by ${advertiser}`;
  return {
    source: 'extension',
    platform: 'youtube',
    kind: 'ad',
    ts: Date.now(),
    author: advertiser,
    caption,
    hashtags: hashtagsFrom(caption),
    sponsored: true,
    advertiser,
    interaction: 'none',
  };
}

function titleOf(el: HTMLElement): string {
  const legacy = el.querySelector<HTMLElement>('#video-title');
  if (legacy) return cleanText(legacy.getAttribute('title') || legacy.textContent);
  const lockupHeading = el.querySelector<HTMLElement>('yt-lockup-metadata-view-model h3[title], h3[title]');
  if (lockupHeading) return cleanText(lockupHeading.getAttribute('title'));
  const lockupTitle = el.querySelector<HTMLElement>('[class*="LockupMetadataViewModelTitle"], a[title][href*="/shorts/"], a[title][href*="/watch"]');
  if (lockupTitle) return cleanText(lockupTitle.getAttribute('title') || lockupTitle.textContent);
  return cleanText(el.querySelector('h3')?.textContent);
}

function channelOf(el: HTMLElement): string {
  const named = el.querySelector<HTMLElement>('ytd-channel-name a, ytd-channel-name #text');
  if (named) return cleanText(named.textContent);
  const handle = [...el.querySelectorAll<HTMLAnchorElement>('a[href^="/@"]')].map((a) => cleanText(a.textContent)).find(Boolean);
  if (handle) return handle.replace(/^@/, '');
  // Home-feed lockups: first metadata row is the channel, second is views · age.
  const rows = el.querySelectorAll<HTMLElement>('[class*="ContentMetadataViewModelMetadataRow"]');
  if (rows.length >= 2) return cleanText(rows[0].querySelector('span[role="text"], a, span')?.textContent ?? rows[0].textContent);
  return '';
}

const YOUTUBE_EXTRACTOR: FeedItemExtractor = {
  selector: [
    'ytd-rich-item-renderer',
    'ytd-video-renderer',
    'ytd-ad-slot-renderer',
    'ytd-search-pyv-renderer',
    'ytm-shorts-lockup-view-model',
  ].join(', '),
  extract(element) {
    if (element.matches(AD_MARKERS) || element.querySelector(AD_MARKERS) || lines(element).includes('Sponsored')) {
      return extractAd(element);
    }

    const title = titleOf(element);
    const author = channelOf(element);
    if (!title && !author) return null; // skeleton placeholder, not yet hydrated

    let interaction: Interaction = 'none';
    if (element.querySelector('button[aria-pressed="true"][aria-label*="dislike" i]')) interaction = 'dislike';
    else if (element.querySelector('button[aria-pressed="true"][aria-label*="like" i]')) interaction = 'like';

    return {
      source: 'extension',
      platform: 'youtube',
      kind: 'video',
      ts: Date.now(),
      author: author || 'YouTube creator',
      caption: title || `YouTube video by ${author}`,
      hashtags: hashtagsFrom(title),
      sponsored: element.innerText?.includes('Includes paid promotion') ?? false,
      interaction,
    };
  },
};

/** "Some title - YouTube" → "Some title" (strip notification counts like "(3) "). */
function docTitleStem(): string {
  return document.title.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube\s*$/, '').trim();
}

const YOUTUBE_ACTIVE: ActiveItemSource = {
  activeKey() {
    const { pathname, search } = location;
    const shorts = pathname.match(/^\/shorts\/([\w-]+)/);
    if (shorts) return `shorts:${shorts[1]}`;
    if (pathname === '/watch') {
      const v = new URLSearchParams(search).get('v');
      return v ? `watch:${v}` : null;
    }
    return null;
  },

  extractActive() {
    const key = this.activeKey() ?? '';
    const stem = docTitleStem();
    const isShorts = key.startsWith('shorts:');
    const root = document.querySelector<HTMLElement>(isShorts ? 'ytd-reel-video-renderer' : 'ytd-watch-metadata, ytd-watch-flexy');
    const shownTitle = cleanText(
      root?.querySelector(isShorts ? 'yt-shorts-video-title-view-model' : 'h1')?.textContent,
    );
    // The recycled renderer can briefly show the previous item; trust it only
    // when it agrees with the page title, which YouTube updates with the URL.
    const confident = Boolean(shownTitle && stem && (shownTitle === stem || stem.startsWith(shownTitle) || shownTitle.startsWith(stem)));
    const caption = confident ? shownTitle : stem;
    if (!caption || caption === 'YouTube') return null;

    let author = '';
    if (confident && root) {
      author = channelOf(root);
    }
    const descTags = [...(root?.querySelectorAll<HTMLAnchorElement>('a[href^="/hashtag/"]') ?? [])].map((a) => cleanText(a.textContent).replace(/^#/, ''));
    const sponsored = confident && root ? lines(root).some((l) => /^(Sponsored|Includes paid promotion)$/.test(l)) : false;

    let interaction: Interaction = 'none';
    if (confident && root) {
      if (root.querySelector('dislike-button-view-model button[aria-pressed="true"], button[aria-pressed="true"][aria-label*="dislike" i]')) interaction = 'dislike';
      else if (root.querySelector('like-button-view-model button[aria-pressed="true"], button[aria-pressed="true"][aria-label^="like" i]')) interaction = 'like';
    }

    const item: FeedItemPartial = {
      source: 'extension',
      platform: 'youtube',
      kind: sponsored ? 'ad' : 'video',
      ts: Date.now(),
      author: author || (isShorts ? 'YouTube Shorts creator' : 'YouTube creator'),
      caption,
      hashtags: [...new Set([...hashtagsFrom(caption), ...descTags.filter(Boolean)])],
      sponsored,
      advertiser: sponsored ? author || undefined : undefined,
      interaction,
    };
    return { item, confident };
  },

  activeVideo() {
    return document.querySelector<HTMLVideoElement>(
      location.pathname.startsWith('/shorts/') ? 'ytd-reel-video-renderer video' : '#movie_player video',
    );
  },
};

const emitter = new TelemetryEmitter();
emitter.start();
new DOMFeedObserver(YOUTUBE_EXTRACTOR, emitter).start();
new ActiveItemTracker(YOUTUBE_ACTIVE, emitter).start();
