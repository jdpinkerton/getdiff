import type { GdprArchiveSummary } from '@/shared/types';
import { createEmptyHeatmap, parseDateSafe } from './tiktok';

interface TakeoutEntry {
  header?: unknown; title?: unknown; titleUrl?: unknown;
  subtitles?: unknown; details?: unknown; time?: unknown;
}

function namedValues(value: unknown): string[] {
  return Array.isArray(value) ? value.flatMap((item: unknown) => {
    if (!item || typeof item !== 'object' || !('name' in item) || typeof item.name !== 'string') return [];
    return [item.name.trim()];
  }) : [];
}

/** English Takeout HTML dates include an explicit timezone; never guess a missing one. */
export function parseGoogleDate(raw: unknown): number | null {
  if (typeof raw !== 'string') return parseDateSafe(raw);
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) return parseDateSafe(raw);
  const m = raw.replace(/\u00a0|\u202f/g, ' ').trim().match(/^([A-Za-z]+) (\d{1,2}), (\d{4}),? (\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)\s+(UTC|GMT|[ECMP][SD]T|GMT[+-]\d{2}:?\d{2})$/i);
  if (!m) return null;
  const month = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[1].slice(0, 3).toLowerCase());
  const hour = Number(m[4]);
  if (month < 0 || hour < 1 || hour > 12 || Number(m[5]) > 59 || Number(m[6] ?? 0) > 59) return null;
  const local = Date.UTC(Number(m[3]), month, Number(m[2]), hour % 12 + (m[7].toUpperCase() === 'PM' ? 12 : 0), Number(m[5]), Number(m[6] ?? 0));
  if (new Date(local).getUTCDate() !== Number(m[2])) return null;
  const zones: Record<string, number> = { UTC: 0, GMT: 0, EST: -300, EDT: -240, CST: -360, CDT: -300, MST: -420, MDT: -360, PST: -480, PDT: -420 };
  const zone = m[8].toUpperCase();
  const offset = zones[zone] ?? (() => {
    const z = zone.match(/^GMT([+-])(\d{2}):?(\d{2})$/);
    return z && Number(z[2]) <= 23 && Number(z[3]) <= 59 ? (z[1] === '+' ? 1 : -1) * (Number(z[2]) * 60 + Number(z[3])) : NaN;
  })();
  return Number.isFinite(offset) ? local - offset * 60_000 : null;
}

/** One collector per import: overlapping files/parts do not inflate the activity count. */
export class GoogleActivityCollector {
  private seen = new Set<string>();
  private advertisers = new Set<string>();
  private sources = new Map<string, number>();
  private products = new Map<string, number>();
  private heatmap = createEmptyHeatmap();
  private count = 0;
  private first?: number;
  private last?: number;
  duplicatesSkipped = 0;
  invalidEntries = 0;

  add(raw: unknown): void {
    if (!raw || typeof raw !== 'object') { this.invalidEntries++; return; }
    const e = raw as TakeoutEntry;
    const ts = parseGoogleDate(e.time);
    if (ts === null || !Number.isFinite(new Date(ts).getTime())) { this.invalidEntries++; return; }
    const title = typeof e.title === 'string' ? e.title.trim() : '';
    const header = typeof e.header === 'string' ? e.header.trim() : 'Google activity';
    const key = JSON.stringify([ts, header, title, typeof e.titleUrl === 'string' ? e.titleUrl : '']);
    if (this.seen.has(key)) { this.duplicatesSkipped++; return; }
    if (this.seen.size >= 500_000) throw new Error('This selection exceeds 500,000 activity records. Import a smaller date range or fewer export parts.');
    this.seen.add(key);
    this.count++;
    this.first = this.first === undefined ? ts : Math.min(this.first, ts);
    this.last = this.last === undefined ? ts : Math.max(this.last, ts);
    const date = new Date(ts);
    this.heatmap[date.getDay()][date.getHours()]++;
    this.products.set(header, (this.products.get(header) ?? 0) + 1);
    const names = namedValues(e.subtitles);
    const ad = /^(google )?ads$/i.test(header) || namedValues(e.details).some((d) => /from google ads/i.test(d));
    if (ad) {
      const label = names[0] || title.replace(/^(Watched|Viewed|Visited|Clicked)\s+/i, '');
      if (label && !label.startsWith('http')) this.advertisers.add(label.slice(0, 160));
    } else if (/youtube/i.test(header) && names[0]) {
      const label = names[0].slice(0, 160);
      this.sources.set(label, (this.sources.get(label) ?? 0) + 1);
    }
  }

  addJson(data: unknown): void {
    if (!Array.isArray(data)) throw new Error('Expected a Google activity JSON list. Choose watch-history.json, search-history.json or MyActivity.json.');
    for (const entry of data) this.add(entry);
  }

  summary(fileName: string): GdprArchiveSummary {
    const ranked = (map: Map<string, number>) => [...map].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([label, count]) => ({ label, count }));
    return {
      importedAt: Date.now(), platform: 'google', fileName, inferredInterests: [],
      advertisers: [...this.advertisers].slice(0, 50), activityHeatmap: this.heatmap,
      stats: { totalItemsViewed: this.count, firstActivity: this.first, lastActivity: this.last },
      importDetails: { filesRead: 1, filesSkipped: 0, duplicatesSkipped: this.duplicatesSkipped, invalidEntries: this.invalidEntries, formats: ['JSON'], activityTypes: ranked(this.products), topSources: ranked(this.sources) },
    };
  }
}

export function parseGoogleJson(data: unknown, fileName: string): GdprArchiveSummary {
  const collector = new GoogleActivityCollector();
  // Preserve the helper's historical tolerance; imports validate separately.
  if (Array.isArray(data)) collector.addJson(data);
  return collector.summary(fileName);
}
