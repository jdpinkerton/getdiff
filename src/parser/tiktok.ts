import type { GdprArchiveSummary } from '@/shared/types';

/**
 * Parses official TikTok GDPR/CCPA export JSON (from user_data.json or unzipped archive).
 * Extracts:
 * - Inferred Interests (from "Ads and data" -> "Inferred Interests")
 * - Targeted Advertisers (from "Ads and data" -> "Advertiser List" / "Advertisers")
 * - 7x24 Activity Heatmap & Stats (from "Activity" -> "Video Browsing History")
 */

export function parseDateSafe(raw: unknown): number | null {
  if (typeof raw === 'number' && !Number.isNaN(raw)) {
    return raw > 1e11 ? raw : raw * 1000;
  }
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;

  // Handles "YYYY-MM-DD HH:mm:ss" or "YYYY-MM-DD HH:mm:ss UTC"
  const normalized = s.replace(' UTC', 'Z').replace(' ', 'T');
  const d = new Date(normalized);
  const ms = d.getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function createEmptyHeatmap(): number[][] {
  // 7 rows (0: Sun, 1: Mon, ..., 6: Sat), 24 cols (00:00 to 23:00)
  return Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
}

export function parseTikTokJson(data: Record<string, unknown>, fileName: string): GdprArchiveSummary {
  const inferredInterests: string[] = [];
  const advertisers: string[] = [];
  const heatmap = createEmptyHeatmap();

  let totalItemsViewed = 0;
  let firstActivity: number | undefined;
  let lastActivity: number | undefined;

  // 1. Extract Inferred Interests
  const adsData = (data['Ads and data'] ?? data['Ads'] ?? data['App Settings']) as Record<string, unknown> | undefined;
  if (adsData && typeof adsData === 'object') {
    const rawInterests = (adsData['Inferred Interests'] ?? adsData['inferred_interests']) as Record<string, unknown> | unknown[] | undefined;
    if (Array.isArray(rawInterests)) {
      rawInterests.forEach((item) => {
        if (typeof item === 'string') inferredInterests.push(item);
        else if (item && typeof item === 'object' && 'Interest' in item) inferredInterests.push(String((item as { Interest: unknown }).Interest));
      });
    } else if (rawInterests && typeof rawInterests === 'object') {
      const list = (rawInterests['Interest List'] ?? rawInterests['interest_list']) as unknown;
      if (Array.isArray(list)) {
        list.forEach((item) => typeof item === 'string' && inferredInterests.push(item));
      }
    }

    // 2. Extract Advertisers
    const rawAdvertisers = (adsData['Advertiser List'] ?? adsData['Advertisers'] ?? adsData['advertiser_list']) as Record<string, unknown> | unknown[] | undefined;
    if (Array.isArray(rawAdvertisers)) {
      rawAdvertisers.forEach((item) => {
        if (typeof item === 'string') advertisers.push(item);
        else if (item && typeof item === 'object' && 'Advertiser' in item) advertisers.push(String((item as { Advertiser: unknown }).Advertiser));
      });
    } else if (rawAdvertisers && typeof rawAdvertisers === 'object') {
      const list = (rawAdvertisers['Advertisers'] ?? rawAdvertisers['advertisers']) as unknown;
      if (Array.isArray(list)) {
        list.forEach((item) => typeof item === 'string' && advertisers.push(item));
      }
    }
  }

  // 3. Extract Video Browsing History for Activity Heatmap
  const activity = data['Activity'] as Record<string, unknown> | undefined;
  if (activity && typeof activity === 'object') {
    const rawHistory = (activity['Video Browsing History'] ?? activity['video_browsing_history']) as Record<string, unknown> | unknown[] | undefined;
    let list: unknown[] = [];
    if (Array.isArray(rawHistory)) {
      list = rawHistory;
    } else if (rawHistory && typeof rawHistory === 'object') {
      const inner = (rawHistory['VideoList'] ?? rawHistory['video_list']) as unknown;
      if (Array.isArray(inner)) list = inner;
    }

    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const dateStr = (item as { Date?: unknown; date?: unknown }).Date ?? (item as { Date?: unknown; date?: unknown }).date;
      const ts = parseDateSafe(dateStr);
      if (ts !== null) {
        totalItemsViewed++;
        firstActivity = firstActivity === undefined ? ts : Math.min(firstActivity, ts);
        lastActivity = lastActivity === undefined ? ts : Math.max(lastActivity, ts);

        const d = new Date(ts);
        const day = d.getDay(); // 0 = Sun, 6 = Sat
        const hour = d.getHours(); // 0..23
        heatmap[day][hour]++;
      }
    }
  }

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
