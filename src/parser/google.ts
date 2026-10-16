import type { GdprArchiveSummary } from '@/shared/types';
import { createEmptyHeatmap, parseDateSafe } from './tiktok';

/**
 * Parses Google Takeout activity JSON (YouTube watch-history.json,
 * search-history.json or a My Activity export).
 *
 * Takeout activity files are a list of {header, title, titleUrl, subtitles,
 * details, time}. `subtitles` names the *channel* for a watched video — not an
 * advertiser. Ads appear as entries whose `details` say "From Google Ads"
 * (or that sit under an "Ads" header); only those feed the advertiser list.
 * Takeout activity files don't contain Google's inferred interests, so that
 * list stays empty for Google imports.
 */

interface TakeoutEntry {
  header?: unknown;
  title?: unknown;
  subtitles?: Array<{ name?: unknown }>;
  details?: Array<{ name?: unknown }>;
  time?: unknown;
}

function isAdEntry(e: TakeoutEntry): boolean {
  if (typeof e.header === 'string' && /^(google )?ads$/i.test(e.header.trim())) return true;
  return Array.isArray(e.details) && e.details.some((d) => typeof d?.name === 'string' && /from google ads/i.test(d.name));
}

function advertiserOf(e: TakeoutEntry): string | null {
  const sub = Array.isArray(e.subtitles) ? e.subtitles.find((s) => typeof s?.name === 'string')?.name : undefined;
  if (typeof sub === 'string' && sub.trim() && !sub.startsWith('http')) return sub.trim();
  if (typeof e.title === 'string') {
    const t = e.title.replace(/^(Watched|Viewed|Visited|Clicked)\s+/i, '').trim();
    if (t && !t.startsWith('http')) return t.slice(0, 80);
  }
  return null;
}

export function parseGoogleJson(data: unknown, fileName: string): GdprArchiveSummary {
  const advertisers: string[] = [];
  const heatmap = createEmptyHeatmap();

  let totalItemsViewed = 0;
  let firstActivity: number | undefined;
  let lastActivity: number | undefined;

  const entries = Array.isArray(data) ? data : [];

  for (const raw of entries) {
    if (!raw || typeof raw !== 'object') continue;
    const entry = raw as TakeoutEntry;

    if (isAdEntry(entry)) {
      const adv = advertiserOf(entry);
      if (adv) advertisers.push(adv);
    }

    const ts = parseDateSafe(entry.time);
    if (ts !== null) {
      totalItemsViewed++;
      firstActivity = firstActivity === undefined ? ts : Math.min(firstActivity, ts);
      lastActivity = lastActivity === undefined ? ts : Math.max(lastActivity, ts);
      const d = new Date(ts);
      heatmap[d.getDay()][d.getHours()]++;
    }
  }

  return {
    importedAt: Date.now(),
    platform: 'google',
    fileName,
    inferredInterests: [],
    advertisers: [...new Set(advertisers)].slice(0, 50),
    activityHeatmap: heatmap,
    stats: {
      totalItemsViewed,
      firstActivity,
      lastActivity,
    },
  };
}
