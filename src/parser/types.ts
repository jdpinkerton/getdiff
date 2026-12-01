import type { GdprArchiveSummary } from '@/shared/types';

export interface ParseProgress {
  stage: 'reading' | 'unzipping' | 'parsing' | 'computing' | 'done';
  message: string;
  percent: number;
}

export type WorkerInMessage =
  | { type: 'parse'; files: File[] }
  | { type: 'parse-sample'; jsonText: string; fileName: string };

export type WorkerOutMessage =
  | { type: 'progress'; progress: ParseProgress }
  | { type: 'success'; summary: GdprArchiveSummary }
  | { type: 'error'; message: string };
