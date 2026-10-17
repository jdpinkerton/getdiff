// Synthetic feed pages for scripts/e2e-extension.mjs.
// Markup is a trimmed copy of the real structure each platform served in
// Oct 2026 (element names, data-e2e hooks, attributes) with invented content.
// Each "screen" is exactly one viewport tall so one scroll = one item.

const SCREEN = 'display:block;box-sizing:border-box;height:100vh;padding:40px;border-bottom:1px solid #333;overflow:hidden';
const page = (title, body) =>
  `<!doctype html><html><head><title>${title}</title></head><body style="margin:0;background:#0f0f0f;color:#eee;font:20px sans-serif">${body}<div style="height:100vh"></div></body></html>`;
const thumb = '<div style="width:480px;height:270px;background:#222;border-radius:12px;margin-bottom:14px"></div>';

// ---- YouTube home grid (yt-lockup-view-model, no #video-title) -------------
export const YT_HOME_ITEMS = [
  ['devlife_ana', 'Quiet quitting my software engineering job #burnout #techlife'],
  ['trailjunkie', 'Weekend camping escape from the Denver grind #hiking'],
  ['codewithmo', 'Why every senior developer is burned out #programming'],
  ['fintok', 'How I paid off student loans on a tech salary #personalfinance'],
  ['gymbro', 'Push pull legs split for desk workers #fitness'],
  ['animeclips', 'Best anime of the season ranked #anime #manga'],
  ['devlife_ana', 'Remote work layoffs again #techlayoffs'],
  ['calmcoder', 'Anxiety relief meditation for developers #mentalhealth'],
];
const ytLockup = ([channel, title]) => `
  <ytd-rich-item-renderer style="${SCREEN}"><div id="content"><yt-lockup-view-model>
    <a href="/watch?v=x">${thumb}</a>
    <yt-lockup-metadata-view-model><div class="ytLockupMetadataViewModelTextContainer">
      <h3 class="ytLockupMetadataViewModelHeadingReset" title="${title}"><a href="/watch?v=x" class="ytLockupMetadataViewModelTitle"><span role="text">${title}</span></a></h3>
      <div class="ytLockupMetadataViewModelMetadata"><yt-content-metadata-view-model>
        <div class="ytContentMetadataViewModelMetadataRow"><span role="text"><a href="/@${channel}">${channel}</a></span></div>
        <div class="ytContentMetadataViewModelMetadataRow"><span role="text">12k views</span><span> • </span><span role="text">2 days ago</span></div>
      </yt-content-metadata-view-model></div>
    </div></yt-lockup-metadata-view-model>
  </yt-lockup-view-model></div></ytd-rich-item-renderer>`;
// Thirty screens so the pipeline tests never run out of feed.
export const YT_HOME_HTML = page(
  'YouTube',
  Array.from({ length: 30 }, (_, i) => {
    const [c, t] = YT_HOME_ITEMS[i % YT_HOME_ITEMS.length];
    return ytLockup([c, i < YT_HOME_ITEMS.length ? t : `${t} (part ${Math.floor(i / YT_HOME_ITEMS.length) + 1})`]);
  }).join(''),
);

// ---- YouTube search (legacy renderer + ad slot + Shorts lockup) -------------
export const YT_SEARCH_HTML = page(
  'hiking colorado - YouTube',
  `
  <ytd-video-renderer style="${SCREEN}">${thumb}
    <a id="video-title" title="3 Days in Colorado's Most Remote Wilderness"><yt-formatted-string>3 Days in Colorado's Most Remote Wilderness</yt-formatted-string></a>
    <ytd-channel-name id="channel-name"><div id="container"><div id="text-container">
      <yt-formatted-string id="text" title="Trail Notes"><a href="/@trailnotes">Trail Notes</a></yt-formatted-string></div>
      <tp-yt-paper-tooltip><div id="tooltip" class="hidden"> Trail Notes </div></tp-yt-paper-tooltip></div></ytd-channel-name>
  </ytd-video-renderer>
  <ytd-ad-slot-renderer style="${SCREEN}"><div id="fulfilled-layout"><ytd-in-feed-ad-layout-renderer>${thumb}
    <feed-ad-metadata-view-model><div>
      <span class="ytwFeedAdMetadataViewModelHostTextsStyleCompactHeadline"><a>Hiking in Winter Park Colorado</a></span>
      <span class="ytwFeedAdMetadataViewModelHostTextsStyleCompactDescription"><a>Your Rocky Mountain vacation starts here.</a></span>
      <div><ad-badge-view-model><badge-shape><div>Sponsored</div></badge-shape></ad-badge-view-model>
      <ad-details-line-view-model><span>https://www.examplemountainresort.com</span></ad-details-line-view-model></div>
    </div></feed-ad-metadata-view-model>
  </ytd-in-feed-ad-layout-renderer></div></ytd-ad-slot-renderer>
  <ytm-shorts-lockup-view-model style="${SCREEN}"><a href="/shorts/abc">${thumb}</a>
    <h3><a href="/shorts/abc" title="We all have that friend #mountains #hiking #colorado"><span role="text">We all have that friend #mountains #hiking #colorado</span></a></h3>
    <div><span role="text">26k views</span></div>
  </ytm-shorts-lockup-view-model>`,
);

// ---- YouTube Shorts player: ONE recycled renderer --------------------------
export const YT_SHORTS = [
  { id: 'aaa111', title: 'Skiing down a 14er #skiing #colorado', channel: 'alpinesends' },
  { id: 'bbb222', title: 'Desk stretches for burnout #wellness', channel: 'deskyoga' },
  { id: 'ccc333', title: 'Budget meal prep for the week #mealprep', channel: 'cheapeats' },
];
export const ytShortsHtml = (s) =>
  page(
    `${s.title} - YouTube`,
    `<ytd-shorts><div id="shorts-inner-container"><div id="0"><div id="reel-overlay-container">
      <ytd-reel-video-renderer id="reel-video-renderer" style="${SCREEN}"><video></video>
        <yt-reel-metapanel-view-model>
          <yt-reel-channel-bar-view-model><a href="/@${s.channel}">@${s.channel}</a></yt-reel-channel-bar-view-model>
          <yt-shorts-video-title-view-model>${s.title}</yt-shorts-video-title-view-model>
        </yt-reel-metapanel-view-model>
        <reel-action-bar-view-model><like-button-view-model><button aria-pressed="false" aria-label="like this video">♥</button></like-button-view-model></reel-action-bar-view-model>
      </ytd-reel-video-renderer></div></div></div></ytd-shorts>`,
  ).replace('<div style="height:100vh"></div>', '');

// ---- TikTok For You ----------------------------------------------------------
export const TIKTOK_ITEMS = [
  { handle: 'trail.mia', name: 'Mia 🏔', desc: 'sunrise on the divide ', tags: ['hiking', 'colorado'], liked: true },
  { handle: 'rei', name: 'REI', desc: 'Gear up for winter ', tags: ['outdoors'], ad: true },
  { handle: 'deskbound', name: 'Sam', desc: 'pov: your 4th meeting about meetings ', tags: ['corporatelife', 'burnout'], saved: true },
  { handle: 'mangaden', name: 'Ren', desc: 'top 5 underrated manga ', tags: ['manga', 'anime'] },
];
const tiktokArticle = (it, i) => `
  <article id="one-column-item-${i}" data-scroll-index="${i}" data-e2e="recommend-list-item-container" style="${SCREEN}">
    <section><video></video></section>
    <div><a href="/@${it.handle}">${it.name}</a>
      <div data-e2e="video-desc"><span data-e2e="desc-span-${i}_-1">${it.desc}</span>${it.tags
        .map((t) => `<a data-e2e="search-common-link" href="/tag/${t}"><p>#${t}</p></a><span> </span>`)
        .join('')}</div>
      ${it.ad ? '<div><span>Sponsored</span></div>' : ''}
    </div>
    <section>
      <a data-e2e="video-author-avatar" href="/@${it.handle}"></a>
      <div role="button" data-e2e="like-icon" aria-pressed="${it.liked ? 'true' : 'false'}" aria-label="Like video" style="display:inline-block;width:40px;height:40px;border-radius:50%;background:#333;cursor:pointer"></div>
      <div role="button" data-e2e="favorite-icon" aria-pressed="${it.saved ? 'true' : 'false'}"></div>
    </section>
  </article>`;
// Like buttons behave like TikTok's: optimistic toggle on click, then a
// "server confirmation" a moment later. window.__likeLog records every state
// change so the test can prove nothing (e.g. the extension) flips it back.
const TIKTOK_LIKE_SCRIPT = `<script>
  window.__likeLog = [];
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-e2e="like-icon"]');
    if (!btn) return;
    const next = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', String(next));
    window.__likeLog.push({ t: Date.now(), pressed: next, by: 'user-click' });
    setTimeout(() => window.__likeLog.push({ t: Date.now(), pressed: btn.getAttribute('aria-pressed') === 'true', by: 'server-confirm' }), 1500);
  });
  new MutationObserver((ms) => {
    for (const m of ms) if (m.attributeName === 'aria-pressed' && m.target.matches('[data-e2e="like-icon"]'))
      window.__likeLog.push({ t: Date.now(), pressed: m.target.getAttribute('aria-pressed') === 'true', by: 'mutation' });
  }).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['aria-pressed'] });
</script>`;
export const TIKTOK_HTML = page('TikTok - Make Your Day', TIKTOK_ITEMS.map(tiktokArticle).join('') + TIKTOK_LIKE_SCRIPT);

// ---- Reddit (shreddit) -------------------------------------------------------
export const REDDIT_ITEMS = [
  { sub: 'r/cscareerquestions', author: 'tired_dev', title: 'Anyone else completely burned out after the latest layoffs?', vote: 'up' },
  { ad: true, author: 'ExampleVPN', title: 'Protect your browsing with ExampleVPN — 70% off' },
  { sub: 'r/14ers', author: 'summit_sam', title: 'First winter summit of Quandary — conditions report' },
  { sub: 'r/personalfinance', author: 'loan_free', title: 'Paid off $60k in student loans, here is the spreadsheet', vote: 'down' },
];
const redditPost = (p) =>
  p.ad
    ? `<shreddit-ad-post author="${p.author}" style="${SCREEN}"><a slot="title">${p.title}</a><span>Promoted</span></shreddit-ad-post>`
    : `<shreddit-post post-title="${p.title}" subreddit-prefixed-name="${p.sub}" author="${p.author}" data-vote="${p.vote ?? ''}" style="${SCREEN}"><a slot="title" id="post-title-1">${p.title}</a></shreddit-post>`;
export const REDDIT_HTML = page(
  'Reddit - The heart of the internet',
  REDDIT_ITEMS.map(redditPost).join('') +
    // Vote buttons live in each post's open shadow root, as on real Reddit.
    `<script>for (const p of document.querySelectorAll('shreddit-post')) {
      const r = p.attachShadow({ mode: 'open' }); const v = p.dataset.vote;
      r.innerHTML = '<button upvote aria-pressed="' + (v === 'up') + '">up</button><button downvote aria-pressed="' + (v === 'down') + '">down</button><slot></slot>';
    }</script>`,
);
