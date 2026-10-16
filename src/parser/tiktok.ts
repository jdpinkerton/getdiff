import type { GdprArchiveSummary } from '@/shared/types';

/**
 * Parses an official TikTok data export (user_data.json / user_data_tiktok.json).
 *
 * TikTok has renamed sections across export versions (e.g. "Activity" →
 * "Your Activity", "Video Browsing History" → "Watch History", interests as a
 * list vs. a single "AdInterestCategories" string), so instead of one fixed
 * path the parser walks the whole document and matches section names by
 * pattern. Extracts:
 * - inferred / ad interests
 * - advertisers (advertiser lists + "Off-TikTok Activity" data sources)
 * - a 7×24 activity heatmap + stats from watch history
 */

export function parseDateSafe(raw: unknown): number | null {
  if (typeof raw === 'number' && !Number.isNaN(raw)) {
    return raw > 1e11 ? raw : raw * 1000;
  }
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;

  // Handles ISO, "YYYY-MM-DD HH:mm:ss" (local time) and "YYYY-MM-DD HH:mm:ss UTC"
  const normalized = s.replace(/\s+UTC$/, 'Z').replace(' ', 'T');
  const ms = new Date(normalized).getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function createEmptyHeatmap(): number[][] {
  // 7 rows (0: Sun, 1: Mon, ..., 6: Sat), 24 cols (00:00 to 23:00)
  return Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
}

const INTEREST_KEY = /^(inferred[\s_]*interests?|ad[\s_]*interests?([\s_]*categor(y|ies))?|interest[\s_]*list)$/i;
const ADVERTISER_KEY = /^(advertisers?([\s_]*list)?)$/i;
const OFF_PLATFORM_KEY = /^off[\s_-]*tiktok[\s_]*activity/i;
const WATCH_KEY = /^(watch[\s_]*history|video[\s_]*browsing[\s_]*history)$/i;
const DATE_KEY = /^(date|time|timestamp)$/i;
const LABEL_SPLIT = /\s*[|\n]\s*|\s*,\s*(?=[A-Z])/;
/** Placeholders TikTok writes when a section is empty. */
const EMPTY_VALUES = new Set(['', 'none', 'n/a', 'no data', 'no interests', 'null']);

type Json = unknown;

/** Strings out of whatever shape a label section takes: string list, "a | b" string, [{Interest: x}], {List: [...]}. */
function collectLabels(value: Json, preferKeys: RegExp, out: string[]): void {
  if (typeof value === 'string') {
    for (const part of value.split(LABEL_SPLIT)) {
      const t = part.trim();
      if (!EMPTY_VALUES.has(t.toLowerCase())) out.push(t);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === 'string') collectLabels(item, preferKeys, out);
      else if (item && typeof item === 'object') {
        const entries = Object.entries(item as Record<string, Json>);
        const preferred = entries.find(([k]) => preferKeys.test(k)) ?? entries.find(([, v]) => typeof v === 'string');
        if (preferred && typeof preferred[1] === 'string') collectLabels(preferred[1], preferKeys, out);
      }
    }
    return;
  }
  if (value && typeof value === 'object') {
    for (const v of Object.values(value as Record<string, Json>)) collectLabels(v, preferKeys, out);
  }
}

/** The first array found at or (one or two levels) below `value`, e.g. {VideoList: [...]}. */
function findList(value: Json, depth = 0): Json[] {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object' || depth > 2) return [];
  for (const v of Object.values(value as Record<string, Json>)) {
    const list = findList(v, depth + 1);
    if (list.length) return list;
  }
  return [];
}

function dateOf(item: Json): number | null {
  if (!item || typeof item !== 'object') return null;
  for (const [k, v] of Object.entries(item as Record<string, Json>)) {
    if (DATE_KEY.test(k)) return parseDateSafe(v);
  }
  return null;
}

function walk(value: Json, visit: (key: string, value: Json) => boolean, depth = 0): void {
  if (!value || typeof value !== 'object' || depth > 8) return;
  if (Array.isArray(value)) return; // sections are object keys; don't descend into data lists
  for (const [k, v] of Object.entries(value as Record<string, Json>)) {
    // visit returns true when it consumed the section
    if (!visit(k, v)) walk(v, visit, depth + 1);
  }
}

export function parseTikTokJson(data: Record<string, unknown>, fileName: string): GdprArchiveSummary {
  const inferredInterests: string[] = [];
  const advertisers: string[] = [];
  const heatmap = createEmptyHeatmap();

  let totalItemsViewed = 0;
  let firstActivity: number | undefined;
  let lastActivity: number | undefined;

  walk(data, (key, value) => {
    if (INTEREST_KEY.test(key)) {
      collectLabels(value, /interest|categor|name/i, inferredInterests);
      return true;
    }
    if (ADVERTISER_KEY.test(key)) {
      collectLabels(value, /advertiser|name/i, advertisers);
      return true;
    }
    if (OFF_PLATFORM_KEY.test(key)) {
      // Businesses that sent TikTok data about your activity elsewhere.
      for (const item of findList(value)) {
        const src = item && typeof item === 'object' ? (item as Record<string, Json>).Source ?? (item as Record<string, Json>).source : undefined;
        if (typeof src === 'string' && !EMPTY_VALUES.has(src.trim().toLowerCase())) advertisers.push(src.trim());
      }
      return true;
    }
    if (WATCH_KEY.test(key)) {
      for (const item of findList(value)) {
        const ts = dateOf(item);
        if (ts === null) continue;
        totalItemsViewed++;
        firstActivity = firstActivity === undefined ? ts : Math.min(firstActivity, ts);
        lastActivity = lastActivity === undefined ? ts : Math.max(lastActivity, ts);
        const d = new Date(ts);
        heatmap[d.getDay()][d.getHours()]++;
      }
      return true;
    }
    return false;
  });

  return {
    importedAt: Date.now(),
    platform: 'tiktok',
    fileName,
    inferredInterests: [...new Set(inferredInterests)].filter(Boolean),
    advertisers: [...new Set(advertisers)].filter(Boolean),
    activityHeatmap: heatmap,
    stats: {
      totalItemsViewed,
      firstActivity,
      lastActivity,
    },
  };
}
