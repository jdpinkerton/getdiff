import { db } from '@/shared/db';
import type { GdprArchiveSummary } from '@/shared/types';
import type { ParseProgress, WorkerInMessage, WorkerOutMessage } from './types';
import { buildSampleTikTokData } from './sampleArchive';

export async function parseArchiveFile(
  file: File | File[],
  onProgress?: (progress: ParseProgress) => void,
  signal?: AbortSignal,
): Promise<GdprArchiveSummary> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./parser.worker.ts', import.meta.url), { type: 'module' });
    const abort = () => { worker.terminate(); reject(new DOMException('Import cancelled', 'AbortError')); };
    if (signal?.aborted) { abort(); return; }
    signal?.addEventListener('abort', abort, { once: true });
    const cleanup = () => { signal?.removeEventListener('abort', abort); worker.terminate(); };

    worker.onmessage = async (event: MessageEvent<WorkerOutMessage>) => {
      const data = event.data;
      if (data.type === 'progress') {
        onProgress?.(data.progress);
      } else if (data.type === 'success') {
        try {
          const id = await db.archives.add(data.summary);
          data.summary.id = id;
          cleanup();
          resolve(data.summary);
        } catch (dbErr) {
          cleanup();
          reject(dbErr);
        }
      } else if (data.type === 'error') {
        cleanup();
        reject(new Error(data.message));
      }
    };

    worker.onerror = (err) => {
      cleanup();
      reject(new Error(`Worker execution failed: ${err.message}`));
    };

    const msg: WorkerInMessage = { type: 'parse', files: Array.isArray(file) ? file : [file] };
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
