import { BlobReader, ZipReader, type FileEntry } from '@zip.js/zip.js/index-native.js';
import type { GdprArchiveSummary } from '@/shared/types';
import type { ParseProgress } from './types';
import { GoogleActivityCollector } from './google';
import { collectGoogleHtml } from './googleHtml';
import { parseTikTokJson } from './tiktok';

const MAX_FILE_BYTES = 64 * 1024 * 1024;
const MAX_TOTAL_BYTES = 256 * 1024 * 1024;
const GOOGLE_FILE = /^(watch-history|search-history|myactivity)\.(json|html)$/i;
const TIKTOK_FILE = /^user_data[^/]*\.json$/i;
const baseName = (path: string) => path.replace(/\\/g, '/').split('/').pop() ?? '';

/** A Blob reader seeks within the ZIP; unrelated GB-sized media is never loaded. */
export async function parseArchiveSelection(files: File[], report: (p: ParseProgress) => void = () => {}): Promise<GdprArchiveSummary> {
  if (!files.length || files.length > 30) throw new Error('Choose between 1 and 30 files or export parts.');
  const google = new GoogleActivityCollector();
  let tiktok: GdprArchiveSummary | undefined;
  let googleFiles = 0;
  let skipped = 0;
  let totalBytes = 0;
  const formats = new Set<string>();
  const displayName = files.length === 1 ? files[0].name : `${files.length} export files (combined)`;
  const progress = (message: string, percent: number) => report({ stage: 'parsing', message, percent });

  async function consume(name: string, text: string) {
    const isHtml = /\.html$/i.test(name);
    if (isHtml) {
      if (!collectGoogleHtml(text, google)) throw new Error('No Google Takeout activity cards found in this HTML file. Choose an original watch-history.html or MyActivity.html export.');
      googleFiles++; formats.add('HTML');
    } else {
      let data: unknown;
      try { data = JSON.parse(text); } catch { throw new Error('An activity file is not valid JSON. Choose the original unedited export or its ZIP.'); }
      if (Array.isArray(data)) { google.addJson(data); googleFiles++; formats.add('JSON'); }
      else if (data && typeof data === 'object') {
        if (tiktok) throw new Error('Import one TikTok export at a time. Multiple files are supported for Google Takeout parts.');
        const summary = parseTikTokJson(data as Record<string, unknown>, displayName);
        if (!summary.stats.totalItemsViewed && !summary.inferredInterests.length && !summary.advertisers.length) throw new Error('No supported TikTok sections or Google activity list found in this JSON file.');
        tiktok = summary;
      } else throw new Error('Unsupported JSON structure. Choose a TikTok export or Google activity list.');
    }
    if (tiktok && googleFiles) throw new Error('Select Google Takeout files together, or import a TikTok export separately. Platforms cannot be combined in one import.');
  }

  function reserve(size: number) {
    if (!Number.isSafeInteger(size) || size < 0) throw new Error('The archive contains an invalid history-file size.');
    if (size > MAX_FILE_BYTES) throw new Error('A history file exceeds 64 MB. Export a smaller date range or split the history into smaller files.');
    totalBytes += size;
    if (totalBytes > MAX_TOTAL_BYTES) throw new Error('Selected history files exceed 256 MB uncompressed. Import fewer parts at a time.');
  }

  for (let part = 0; part < files.length; part++) {
    const file = files[part];
    progress(`Inspecting export part ${part + 1} of ${files.length}…`, 5 + part / files.length * 85);
    if (/\.(json|html)$/i.test(file.name)) {
      reserve(file.size);
      await consume(file.name, await file.text());
      continue;
    }
    if (!/\.zip$/i.test(file.name)) throw new Error('Choose ZIP, JSON or Google Takeout HTML files. Mailboxes, media and documents are not activity exports.');
    const reader = new ZipReader(new BlobReader(file), { useWebWorkers: false });
    try {
      const candidates = new Map<string, FileEntry>();
      let entries = 0;
      for await (const entry of reader.getEntriesGenerator()) {
        if (++entries > 100_000) throw new Error('This archive contains too many files. Extract its history folder locally and select only the activity files.');
        if (entry.directory) continue;
        const name = baseName(entry.filename);
        if (!GOOGLE_FILE.test(name) && !TIKTOK_FILE.test(name)) continue;
        const key = entry.filename.replace(/\.(json|html)$/i, '').toLowerCase();
        // Prefer JSON when an export includes the same logical file in both formats.
        if (!candidates.has(key) || /\.json$/i.test(name)) candidates.set(key, entry);
      }
      if (!candidates.size) { skipped++; continue; }
      for (const entry of candidates.values()) {
        reserve(entry.uncompressedSize);
        const decoder = new TextDecoder();
        const chunks: string[] = [];
        let written = 0;
        await entry.getData(new WritableStream<Uint8Array>({
          write(chunk) {
            written += chunk.byteLength;
            if (written > MAX_FILE_BYTES) throw new Error('A decompressed history file exceeds the 64 MB import limit.');
            chunks.push(decoder.decode(chunk, { stream: true }));
          },
          close() { chunks.push(decoder.decode()); },
        }), { useWebWorkers: false, checkSignature: true });
        totalBytes += Math.max(0, written - entry.uncompressedSize);
        if (totalBytes > MAX_TOTAL_BYTES) throw new Error('Decompressed history exceeds the 256 MB import limit.');
        await consume(entry.filename, chunks.join(''));
        progress(`Read ${googleFiles || 1} activity files locally…`, 5 + (part + 0.8) / files.length * 85);
      }
    } finally { await reader.close(); }
  }
  if (tiktok) return tiktok;
  const summary = google.summary(displayName);
  if (!googleFiles) throw new Error('No supported activity files found. Select the Takeout part containing watch-history, search-history or MyActivity (JSON or HTML), or a TikTok user_data JSON export. Unrelated media and mail parts are ignored.');
  if (!summary.stats.totalItemsViewed) throw new Error('No dated activity could be read. The export may be empty or use an unsupported date format. Try a JSON export; ambiguous dates are not guessed.');
  if (summary.importDetails) Object.assign(summary.importDetails, { filesRead: googleFiles, filesSkipped: skipped, formats: [...formats] });
  report({ stage: 'done', message: 'Import complete', percent: 100 });
  return summary;
}
