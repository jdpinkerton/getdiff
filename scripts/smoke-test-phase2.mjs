import { createServer } from 'vite';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const { buildSampleTikTokData } = await server.ssrLoadModule('/src/parser/sampleArchive.ts');
  const { parseTikTokJson } = await server.ssrLoadModule('/src/parser/tiktok.ts');

  console.log('Testing Phase 2 TikTok export parsing…');
  const sampleData = buildSampleTikTokData();
  const summary = parseTikTokJson(sampleData, 'sample-tiktok-export.zip');

  console.log('Parsed platform:', summary.platform);
  console.log('Total items viewed:', summary.stats.totalItemsViewed);
  console.log('Inferred interests count:', summary.inferredInterests.length, summary.inferredInterests);
  console.log('Advertisers count:', summary.advertisers.length, summary.advertisers.slice(0, 5));

  // Check heatmap
  let nonZeroCells = 0;
  let totalHeatmapViews = 0;
  for (let d = 0; d < 7; d++) {
    for (let h = 0; h < 24; h++) {
      if (summary.activityHeatmap[d][h] > 0) {
        nonZeroCells++;
        totalHeatmapViews += summary.activityHeatmap[d][h];
      }
    }
  }
  console.log(`Heatmap active cells: ${nonZeroCells}/168, total recorded views: ${totalHeatmapViews}`);

  if (summary.stats.totalItemsViewed !== 450) {
    throw new Error(`Expected 450 items, got ${summary.stats.totalItemsViewed}`);
  }
  if (summary.inferredInterests.length === 0) {
    throw new Error('Inferred interests should not be empty');
  }
  if (summary.advertisers.length === 0) {
    throw new Error('Advertisers should not be empty');
  }

  console.log('\n Phase 2 parsing test passed with flying colors!');
} finally {
  await server.close();
}
