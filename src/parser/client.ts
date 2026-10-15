import { db } from '@/shared/db';
import type { GdprArchiveSummary } from '@/shared/types';
import type { ParseProgress, WorkerInMessage, WorkerOutMessage } from './types';
import { buildSampleTikTokData } from './sampleArchive';

export async function parseArchiveFile(
  file: File,
  onProgress?: (progress: ParseProgress) => void,
): Promise<GdprArchiveSummary> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./parser.worker.ts', import.meta.url), { type: 'module' });

    worker.onmessage = async (event: MessageEvent<WorkerOutMessage>) => {
      const data = event.data;
      if (data.type === 'progress') {
        onProgress?.(data.progress);
      } else if (data.type === 'success') {
        try {
          const id = await db.archives.add(data.summary);
          data.summary.id = id;
          worker.terminate();
          resolve(data.summary);
        } catch (dbErr) {
          worker.terminate();
          reject(dbErr);
        }
      } else if (data.type === 'error') {
        worker.terminate();
        reject(new Error(data.message));
      }
    };

    worker.onerror = (err) => {
      worker.terminate();
      reject(new Error(`Worker execution failed: ${err.message}`));
    };

    const msg: WorkerInMessage = { type: 'parse', file };
    worker.postMessage(msg);
  });
}

export async function parseSampleArchiveData(
  onProgress?: (progress: ParseProgress) => void,
): Promise<GdprArchiveSummary> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./parser.worker.ts', import.meta.url), { type: 'module' });

    worker.onmessage = async (event: MessageEvent<WorkerOutMessage>) => {
      const data = event.data;
      if (data.type === 'progress') {
        onProgress?.(data.progress);
      } else if (data.type === 'success') {
        try {
          const id = await db.archives.add(data.summary);
          data.summary.id = id;
          worker.terminate();
          resolve(data.summary);
        } catch (dbErr) {
          worker.terminate();
          reject(dbErr);
        }
      } else if (data.type === 'error') {
        worker.terminate();
        reject(new Error(data.message));
      }
    };

    worker.onerror = (err) => {
      worker.terminate();
      reject(new Error(`Worker execution failed: ${err.message}`));
    };

    const sampleData = buildSampleTikTokData();
    const jsonText = JSON.stringify(sampleData);
    const msg: WorkerInMessage = {
      type: 'parse-sample',
      jsonText,
      fileName: 'sample-tiktok-export.zip (synthetic)',
    };
    worker.postMessage(msg);
  });
}
