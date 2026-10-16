import JSZip from 'jszip';
import type { GdprArchiveSummary } from '@/shared/types';
import type { WorkerInMessage, WorkerOutMessage } from './types';
import { parseTikTokJson } from './tiktok';
import { parseGoogleJson } from './google';

function report(stage: 'reading' | 'unzipping' | 'parsing' | 'computing' | 'done', message: string, percent: number) {
  const msg: WorkerOutMessage = { type: 'progress', progress: { stage, message, percent } };
  self.postMessage(msg);
}

self.onmessage = async (event: MessageEvent<WorkerInMessage>) => {
  const data = event.data;
  try {
    if (data.type === 'parse-sample') {
      report('parsing', 'Parsing sample archive JSON…', 50);
      const parsed = JSON.parse(data.jsonText) as Record<string, unknown>;
      report('computing', 'Building activity heatmap and interest sets…', 85);
      const summary = parseTikTokJson(parsed, data.fileName);
      report('done', 'Finished parsing', 100);
      const out: WorkerOutMessage = { type: 'success', summary };
      self.postMessage(out);
      return;
    }

    if (data.type === 'parse') {
      const { file } = data;
      const lowerName = file.name.toLowerCase();

      let summary: GdprArchiveSummary;

      if (lowerName.endsWith('.json')) {
        report('reading', 'Reading JSON file…', 20);
        const text = await file.text();
        report('parsing', 'Parsing JSON data…', 60);
        const parsed = JSON.parse(text) as unknown;

        if (Array.isArray(parsed)) {
          report('computing', 'Calculating YouTube activity metrics…', 85);
          summary = parseGoogleJson(parsed, file.name);
        } else {
          report('computing', 'Calculating TikTok activity heatmap…', 85);
          summary = parseTikTokJson(parsed as Record<string, unknown>, file.name);
        }
      } else {
        // Zip archive
        report('unzipping', 'Decompressing archive with JSZip…', 15);
        const zip = new JSZip();
        const zipContent = await zip.loadAsync(file);

        report('parsing', 'Locating export JSON files inside archive…', 45);

        // Find candidate files
        let targetFile: JSZip.JSZipObject | null = null;
        let isGoogle = false;

        for (const [path, obj] of Object.entries(zipContent.files)) {
          if (obj.dir) continue;
          const p = path.toLowerCase();
          if (p.includes('user_data') && p.endsWith('.json')) {
            targetFile = obj;
            break;
          }
          if ((p.includes('watch-history') || p.includes('myactivity')) && p.endsWith('.json')) {
            targetFile = obj;
            isGoogle = true;
            break;
          }
        }

        // Fallback: look for any .json file if no standard name matched
        if (!targetFile) {
          for (const [path, obj] of Object.entries(zipContent.files)) {
            if (!obj.dir && path.toLowerCase().endsWith('.json')) {
              targetFile = obj;
              break;
            }
          }
        }

        if (!targetFile) {
          const hasHtmlHistory = Object.keys(zipContent.files).some((p) => /(watch|search)-history\.html$|myactivity\.html$/i.test(p));
          throw new Error(
            hasHtmlHistory
              ? 'This Google Takeout archive contains HTML history files. Re-export with "Multiple formats → History: JSON" selected, then drop the new .zip here.'
              : 'No TikTok (user_data*.json) or Google Takeout JSON history files found inside the .zip archive. For TikTok, request your data in JSON format.',
          );
        }

        report('reading', `Extracting ${targetFile.name}…`, 65);
        const jsonText = await targetFile.async('text');

        report('parsing', 'Parsing JSON telemetry…', 80);
        const parsed = JSON.parse(jsonText) as unknown;

        report('computing', 'Building 7x24 activity heatmap and interest profiles…', 90);
        summary = isGoogle
          ? parseGoogleJson(parsed, file.name)
          : parseTikTokJson(parsed as Record<string, unknown>, file.name);
      }

      report('done', 'Import complete', 100);
      const out: WorkerOutMessage = { type: 'success', summary };
      self.postMessage(out);
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    const out: WorkerOutMessage = { type: 'error', message: errorMsg };
    self.postMessage(out);
  }
};
