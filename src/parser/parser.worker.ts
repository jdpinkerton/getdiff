import type { WorkerInMessage, WorkerOutMessage } from './types';
import { parseArchiveSelection } from './archive';
import { parseTikTokJson } from './tiktok';

self.onmessage = async (event: MessageEvent<WorkerInMessage>) => {
  try {
    const data = event.data;
    const summary = data.type === 'parse-sample'
      ? parseTikTokJson(JSON.parse(data.jsonText) as Record<string, unknown>, data.fileName)
      : await parseArchiveSelection(data.files, (progress) => self.postMessage({ type: 'progress', progress } satisfies WorkerOutMessage));
    self.postMessage({ type: 'success', summary } satisfies WorkerOutMessage);
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'Unable to read this export.' } satisfies WorkerOutMessage);
  }
};
