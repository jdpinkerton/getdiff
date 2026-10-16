import { describe, expect, it } from 'vitest';
import { parseGoogleJson } from '@/parser/google';

const watched = (title: string, channel: string, time: string) => ({
  header: 'YouTube',
  title: `Watched ${title}`,
  subtitles: [{ name: channel, url: 'https://www.youtube.com/channel/x' }],
  time,
});

describe('parseGoogleJson (Takeout watch-history.json)', () => {
  const data = [
    watched('Colorado Trail day 1', 'Trail Notes', '2026-05-01T22:10:00.000Z'),
    watched('Index funds explained', 'The Money Guy', '2026-05-02T12:00:00.000Z'),
    { header: 'YouTube', title: 'Watched Winter Park Hiking', titleUrl: 'https://x', details: [{ name: 'From Google Ads' }], time: '2026-05-03T09:00:00.000Z' },
    { header: 'YouTube', title: 'Watched https://www.youtube.com/watch?v=removed', time: '2026-05-04T09:00:00.000Z' },
  ];

  it('does not mistake watched channels for advertisers', () => {
    const s = parseGoogleJson(data, 'watch-history.json');
    expect(s.advertisers).not.toContain('Trail Notes');
    expect(s.advertisers).not.toContain('The Money Guy');
  });

  it('collects ads marked "From Google Ads"', () => {
    expect(parseGoogleJson(data, 'watch-history.json').advertisers).toEqual(['Winter Park Hiking']);
  });

  it('counts every timestamped entry and leaves inferred interests empty (Takeout has none)', () => {
    const s = parseGoogleJson(data, 'watch-history.json');
    expect(s.stats.totalItemsViewed).toBe(4);
    expect(s.inferredInterests).toEqual([]);
    expect(s.platform).toBe('google');
  });

  it('tolerates non-array input', () => {
    expect(parseGoogleJson({ nope: true }, 'x').stats.totalItemsViewed).toBe(0);
  });
});
