import type { GdprArchiveSummary } from '@/shared/types';
import { createEmptyHeatmap, parseDateSafe } from './tiktok';

/**
 * Parses Google Takeout archives (e.g. YouTube watch-history.json or MyActivity.json).
 */
export function parseGoogleJson(data: unknown, fileName: string): GdprArchiveSummary {
  const inferredInterests: string[] = [];
  const advertisers: string[] = [];
  const heatmap = createEmptyHeatmap();

  let totalItemsViewed = 0;
  let firstActivity: number | undefined;
  let lastActivity: number | undefined;

  const entries = Array.isArray(data) ? data : [];

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const timeStr = (entry as { time?: unknown }).time;
    const ts = parseDateSafe(timeStr);
    if (ts !== null) {
      totalItemsViewed++;
      firstActivity = firstActivity === undefined ? ts : Math.min(firstActivity, ts);
      lastActivity = lastActivity === undefined ? ts : Math.max(lastActivity, ts);

      const d = new Date(ts);
      heatmap[d.getDay()][d.getHours()]++;
    }

    // Google sometimes labels categories or channels in details or subtitles
    const subtitles = (entry as { subtitles?: Array<{ name?: string }> }).subtitles;
    if (Array.isArray(subtitles)) {
      for (const sub of subtitles) {
        if (sub?.name && !sub.name.startsWith('http')) {
          advertisers.push(sub.name);
        }
      }
    }
  }

  return {
    importedAt: Date.now(),
    platform: 'google',
    fileName,
    inferredInterests: [...new Set(inferredInterests)],
    advertisers: [...new Set(advertisers)].slice(0, 50),
    activityHeatmap: heatmap,
    stats: {
      totalItemsViewed,
      firstActivity,
      lastActivity,
    },
  };
}
