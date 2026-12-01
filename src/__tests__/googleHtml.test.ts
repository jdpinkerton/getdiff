import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { GoogleActivityCollector, parseGoogleDate } from '@/parser/google';
import { collectGoogleHtml } from '@/parser/googleHtml';
import { parseArchiveSelection } from '@/parser/archive';

const card = (title: string, time = 'Oct 1, 2026, 3:02:01 PM CDT', ad = false) => `<div class="outer-cell"><div class="mdl-grid"><div class="header-cell"><p>YouTube<br></p></div><div class="content-cell mdl-typography--body-1">Watched <a href="https://www.youtube.com/watch?v=synthetic">${title}</a><br><a href="https://www.youtube.com/channel/synthetic">Synthetic &amp; Channel</a><br>${time}<br></div><div class="content-cell mdl-typography--caption">${ad ? 'From Google Ads' : 'Products: YouTube'}</div></div></div>`;

describe('Takeout HTML and multi-file imports', () => {
  it('parses explicit timezone dates, including noon/midnight, without guessing unknown zones', () => {
    expect(parseGoogleDate('Oct 1, 2026, 3:02:01 PM CDT')).toBe(Date.UTC(2026, 9, 1, 20, 2, 1));
    expect(parseGoogleDate('Oct 1, 2026, 12:00:00 AM UTC')).toBe(Date.UTC(2026, 9, 1));
    expect(parseGoogleDate('Oct 1, 2026, 12:00:00 PM GMT+0530')).toBe(Date.UTC(2026, 9, 1, 6, 30));
    expect(parseGoogleDate('Feb 31, 2026, 3:02:01 PM UTC')).toBeNull();
    expect(parseGoogleDate('Oct 1, 2026, 3:02:01 PM UNKNOWN')).toBeNull();
  });

  it('decodes HTML entities, records channels as sources and keeps them out of advertiser lists', () => {
    const c = new GoogleActivityCollector();
    expect(collectGoogleHtml(card('Synthetic &lt;script&gt; title'), c)).toBe(1);
    const s = c.summary('synthetic.html');
    expect(s.stats.totalItemsViewed).toBe(1);
    expect(s.advertisers).toEqual([]);
    expect(s.importDetails?.topSources).toEqual([{ label: 'Synthetic & Channel', count: 1 }]);
  });

  it('recognizes ads and counts malformed dated cards separately', () => {
    const c = new GoogleActivityCollector();
    collectGoogleHtml(card('Synthetic ad', undefined, true) + card('Broken', 'invalid date'), c);
    expect(c.summary('x').advertisers).toEqual(['Synthetic & Channel']);
    expect(c.summary('x').importDetails?.invalidEntries).toBe(1);
  });

  it('merges ZIP parts, skips unrelated files and de-duplicates overlapping activity', async () => {
    const a = new JSZip().file('Takeout/YouTube/history/watch-history.html', card('Same video')).file('irrelevant.json', '{"private":true}');
    const b = new JSZip().file('Takeout/My Activity/YouTube/MyActivity.html', card('Same video') + card('Another video', 'Oct 2, 2026, 4:00:00 PM CDT'));
    const files = await Promise.all([a, b].map(async (zip, i) => new File([await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })], `part-${i}.zip`)));
    const s = await parseArchiveSelection(files);
    expect(s.stats.totalItemsViewed).toBe(2);
    expect(s.importDetails).toMatchObject({ filesRead: 2, duplicatesSkipped: 1, formats: ['HTML'] });
  });

  it('prefers JSON over HTML for the same logical file, and rejects unrelated metadata', async () => {
    const zip = new JSZip().file('watch-history.html', card('Ignore HTML'))
      .file('watch-history.json', JSON.stringify([{ header: 'YouTube', title: 'Watched synthetic', time: '2026-10-01T20:02:01Z' }]));
    const s = await parseArchiveSelection([new File([await zip.generateAsync({ type: 'arraybuffer' })], 'synthetic.zip')]);
    expect(s.importDetails?.formats).toEqual(['JSON']);
    await expect(parseArchiveSelection([new File(['{"settings":true}'], 'metadata.json')])).rejects.toThrow('No supported');
    const wrong = new JSZip().file('metadata.json', '{}');
    await expect(parseArchiveSelection([new File([await wrong.generateAsync({ type: 'arraybuffer' })], 'wrong.zip')])).rejects.toThrow('No supported activity');
  });

  it('does not load a large irrelevant Blob from a ZIP', async () => {
    const zip = new JSZip().file('watch-history.html', card('Synthetic')).file('unrelated-media.bin', new Uint8Array(1024 * 1024));
    const file = new File([await zip.generateAsync({ type: 'arraybuffer' })], 'synthetic.zip');
    // Whole-file reads would regress multi-GB compatibility. BlobReader must use slices.
    file.arrayBuffer = () => Promise.reject(new Error('Whole archive read forbidden'));
    expect((await parseArchiveSelection([file])).stats.totalItemsViewed).toBe(1);
  });
});
