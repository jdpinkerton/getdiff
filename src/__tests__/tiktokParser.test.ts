import { describe, expect, it } from 'vitest';
import { parseDateSafe, parseTikTokJson } from '@/parser/tiktok';
import { buildSampleTikTokData } from '@/parser/sampleArchive';

const sum = (m: number[][]) => m.flat().reduce((a, b) => a + b, 0);

describe('parseTikTokJson', () => {
  it('reads the bundled synthetic export (legacy "Activity / Video Browsing History" layout)', () => {
    const s = parseTikTokJson(buildSampleTikTokData(), 'user_data.json');
    expect(s.inferredInterests).toContain('Software Development');
    expect(s.inferredInterests).toHaveLength(9);
    expect(s.advertisers).toEqual(expect.arrayContaining(['BetterHelp', 'REI Co-op', 'Wealthfront']));
    expect(s.stats.totalItemsViewed).toBe(450);
    // Favorite Videos is not watch history and must not be double-counted.
    expect(sum(s.activityHeatmap)).toBe(450);
    expect(s.stats.firstActivity).toBeLessThanOrEqual(s.stats.lastActivity!);
  });

  it('reads the newer "Your Activity / Watch History" layout with a pipe-separated AdInterestCategories string', () => {
    const data = {
      'Your Activity': {
        'Watch History': {
          VideoList: [
            { Date: '2026-03-01 21:15:00', Link: 'https://www.tiktokv.com/share/video/1/' },
            { Date: '2026-03-02 07:05:00', Link: 'https://www.tiktokv.com/share/video/2/' },
            { Date: 'not a date', Link: 'x' },
          ],
        },
        'Like List': { ItemFavoriteList: [{ date: '2026-03-01 21:16:00', link: 'x' }] },
      },
      'Ads and data': {
        'Ad Interests': { AdInterestCategories: 'Outdoor Recreation | Personal Finance|Software & Apps' },
        'Off TikTok Activity': {
          OffTikTokActivityDataList: [
            { TimeStamp: '2026-02-01 10:00:00', Source: 'Patagonia', Event: 'Purchase' },
            { TimeStamp: '2026-02-02 10:00:00', Source: 'Calm', Event: 'Launch' },
          ],
        },
      },
    };
    const s = parseTikTokJson(data, 'user_data_tiktok.json');
    expect(s.inferredInterests).toEqual(['Outdoor Recreation', 'Personal Finance', 'Software & Apps']);
    expect(s.advertisers).toEqual(['Patagonia', 'Calm']);
    expect(s.stats.totalItemsViewed).toBe(2); // likes aren't views; bad dates are skipped
    const sunday9pm = new Date('2026-03-01T21:15:00');
    expect(s.activityHeatmap[sunday9pm.getDay()][21]).toBe(1);
  });

  it('treats TikTok empty-section placeholders as empty, and never throws on junk', () => {
    const s = parseTikTokJson({ 'Ads and data': { 'Ad Interests': { AdInterestCategories: 'None' }, 'Advertiser List': 'No data' } }, 'x');
    expect(s.inferredInterests).toEqual([]);
    expect(s.advertisers).toEqual([]);
    expect(() => parseTikTokJson({ Activity: 5, 'Watch History': null } as never, 'x')).not.toThrow();
    expect(parseTikTokJson({}, 'x').stats.totalItemsViewed).toBe(0);
  });
});

describe('parseDateSafe', () => {
  it('handles TikTok, UTC-suffixed, ISO and epoch inputs', () => {
    expect(parseDateSafe('2026-01-02 03:04:05 UTC')).toBe(Date.UTC(2026, 0, 2, 3, 4, 5));
    expect(parseDateSafe('2026-01-02T03:04:05.000Z')).toBe(Date.UTC(2026, 0, 2, 3, 4, 5));
    expect(parseDateSafe(1_700_000_000)).toBe(1_700_000_000_000);
    expect(parseDateSafe(1_700_000_000_000)).toBe(1_700_000_000_000);
    expect(parseDateSafe('garbage')).toBeNull();
    expect(parseDateSafe(undefined)).toBeNull();
  });
});
