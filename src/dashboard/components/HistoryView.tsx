import { useEffect, useState, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Download,
  FileArchive,
  History,
  LoaderCircle,
  Megaphone,
  Sparkles,
  Tag,
  Trash2,
  UploadCloud,
  CheckCircle2,
} from 'lucide-react';
import { db } from '@/shared/db';
import type { GdprArchiveSummary } from '@/shared/types';
import { parseArchiveFile, parseSampleArchiveData } from '@/parser/client';
import { triggerSampleArchiveDownload } from '@/parser/sampleArchive';
import type { ParseProgress } from '@/parser/types';
import { ActivityHeatmap } from './ActivityHeatmap';
import { Chip, Panel, PlatformBadge } from './ui';

export function HistoryView({ onGoToDiff, selectedArchiveId, onSelectArchive }: {
  onGoToDiff?: (id?: number) => void;
  selectedArchiveId: number | null;
  onSelectArchive: (id: number | null) => void;
}) {
  const archives = useLiveQuery(() => db.archives.reverse().sortBy('importedAt'), [], []);
  const activeId = selectedArchiveId;
  const setActiveId = onSelectArchive;
  const [progress, setProgress] = useState<ParseProgress | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importingRef = useRef(false);
  const importAbortRef = useRef<AbortController | null>(null);
  useEffect(() => () => importAbortRef.current?.abort(), []);

  const activeArchive: GdprArchiveSummary | undefined =
    archives.find((a) => (activeId ? a.id === activeId : true)) ?? archives[0];

  const handleFiles = async (files: File[]) => {
    if (importingRef.current) return;
    importingRef.current = true;
    const controller = new AbortController();
    importAbortRef.current = controller;
    setProgress({ stage: 'reading', message: `Inspecting ${files.length} selected files locally…`, percent: 0 });
    setErrorMsg(null);
    try {
      const summary = await parseArchiveFile(files, (p) => setProgress(p), controller.signal);
      setProgress(null);
      if (summary.id) setActiveId(summary.id);
    } catch (err) {
      setProgress(null);
      setErrorMsg(err instanceof DOMException && err.name === 'AbortError' ? null : err instanceof Error ? err.message : String(err));
    } finally {
      importingRef.current = false;
      importAbortRef.current = null;
    }
  };

  const handleSample = async () => {
    if (importingRef.current) return;
    importingRef.current = true;
    setErrorMsg(null);
    try {
      const summary = await parseSampleArchiveData((p) => setProgress(p));
      setProgress(null);
      if (summary.id) setActiveId(summary.id);
    } catch (err) {
      setProgress(null);
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      importingRef.current = false;
    }
  };

  const handleDelete = async (id?: number) => {
    if (!id) return;
    await db.archives.delete(id);
    if (activeId === id) setActiveId(null);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto scroll-thin pb-4">
      {/* Top Banner: Dropzone & Fast Actions */}
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            if (e.dataTransfer.files?.length) void handleFiles(Array.from(e.dataTransfer.files));
          }}
          className={`relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
            dragActive
              ? 'border-green-400 bg-green-500/10'
              : 'border-zinc-800 bg-zinc-900/40 hover:border-zinc-700'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,.json,.html"
            multiple
            onChange={(e) => {
              if (e.target.files?.length) void handleFiles(Array.from(e.target.files));
              e.target.value = ''; // Allow retrying the same file after an error.
            }}
            className="hidden"
          />

          <UploadCloud className="size-10 text-zinc-500 mb-2" />
          <h3 className="text-base font-semibold text-zinc-200">
            Drag & Drop official platform archive
          </h3>
          <p className="mt-1 text-xs text-zinc-400 max-w-sm">
            Drop your official TikTok <code className="text-zinc-300">user_data.zip</code> or Google Takeout archive.
            Parsed locally in a Web Worker in this tab; the archive is never uploaded.
          </p>

          <p className="mt-2 max-w-lg text-xs leading-relaxed text-zinc-400">
            Google: select activity HTML or JSON files, or select multiple Takeout ZIP parts together. Only supported history files are read; unrelated media and mail are skipped. Overlapping activity is counted once. TikTok: choose a JSON export. Google activity does not include official interest tags.
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              disabled={progress !== null}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg bg-zinc-800 px-3.5 py-1.5 text-xs font-medium text-zinc-200 ring-1 ring-zinc-700 hover:bg-zinc-700 disabled:opacity-50"
            >
              Browse Files (.zip, .json, .html)
            </button>
            <button
              type="button"
              disabled={progress !== null}
              onClick={() => void handleSample()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-green-500/15 px-3.5 py-1.5 text-xs font-medium text-green-300 ring-1 ring-green-500/30 hover:bg-green-500/25 disabled:opacity-50"
            >
              <Sparkles className="size-3.5" /> Load Demo TikTok Export (1-Click)
            </button>
          </div>

          {progress && (
            <div role="status" className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-zinc-950/85 backdrop-blur-xs p-6">
              <LoaderCircle className="size-8 animate-spin text-green-400 mb-2" />
              <p className="font-mono text-xs text-zinc-300">{progress.message}</p>
              <div role="progressbar" aria-label="Import progress" aria-valuenow={Math.round(progress.percent)} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-1.5 w-full max-w-64 overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full bg-green-400 transition-all duration-300"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
              {importAbortRef.current && <button type="button" onClick={() => importAbortRef.current?.abort()} className="mt-4 rounded-md border border-zinc-600 px-3 py-2 text-xs text-zinc-200">Cancel import</button>}
            </div>
          )}
        </div>

        {/* Recruiter / Quick-test side card */}
        <div className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
          <div>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <FileArchive className="size-4 text-sky-400" />
              <h4 className="font-mono text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Try it with sample data
              </h4>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-zinc-400">
              Don't have your own personal TikTok or Google data export handy? Download our realistic synthetic sample
              export to test the dropzone drag-and-drop feature directly, or compare it against the live simulation!
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-zinc-800/80 flex items-center justify-between">
            <button
              type="button"
              onClick={() => void triggerSampleArchiveDownload()}
              className="inline-flex items-center gap-1.5 text-xs text-sky-400 hover:text-sky-300"
            >
              <Download className="size-3.5" /> Download sample-tiktok-export.zip
            </button>
            <span className="font-mono text-[10px] text-zinc-600">Synthetic data</span>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300">
          <strong>Parse Error:</strong> {errorMsg}
        </div>
      )}

      {/* Archives Loaded View */}
      {activeArchive ? (
        <div className="space-y-4">
          {/* Metadata bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <div className="flex items-center gap-3">
              <PlatformBadge platform={activeArchive.platform === 'google' ? 'youtube' : activeArchive.platform} />
              <div>
                <h3 className="font-mono text-sm font-semibold text-zinc-200">{activeArchive.fileName}</h3>
                <p className="font-mono text-[11px] text-zinc-500">
                  Imported {new Date(activeArchive.importedAt).toLocaleString()} · {activeArchive.stats.totalItemsViewed} total items recorded
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {archives.length > 1 && (
                <select
                  aria-label="Imported archive"
                  value={activeArchive.id}
                  onChange={(e) => setActiveId(Number(e.target.value))}
                  className="min-w-0 max-w-full rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-300"
                >
                  {archives.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.fileName} ({new Date(a.importedAt).toLocaleDateString()})
                    </option>
                  ))}
                </select>
              )}

              {onGoToDiff && (
                <button
                  type="button"
                  onClick={() => onGoToDiff(activeArchive.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-green-500/20 px-3 py-1 text-xs font-medium text-green-300 ring-1 ring-green-500/30 hover:bg-green-500/30"
                >
                  <CheckCircle2 className="size-3.5" /> Compare in Identity Diff →
                </button>
              )}

              <button
                type="button"
                onClick={() => { if (window.confirm('Delete this imported summary? Your original export file will not be changed.')) void handleDelete(activeArchive.id); }}
                title="Delete this archive"
                aria-label="Delete this archive"
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-800 hover:text-red-400"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          </div>

          {activeArchive.importDetails && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 text-xs text-zinc-300">
              <h3 className="font-semibold">What this import covers</h3>
              <p className="mt-1 leading-relaxed">{activeArchive.importDetails.filesRead} activity files · {activeArchive.importDetails.formats.join(' + ')} · {activeArchive.importDetails.duplicatesSkipped} duplicate records skipped · {activeArchive.importDetails.filesSkipped} selected parts without supported history.</p>
              {activeArchive.stats.firstActivity !== undefined && activeArchive.stats.lastActivity !== undefined && <p className="mt-1 text-zinc-400">Activity dates: {new Date(activeArchive.stats.firstActivity).toLocaleDateString()} – {new Date(activeArchive.stats.lastActivity).toLocaleDateString()}</p>}
              {activeArchive.importDetails.invalidEntries > 0 && <p className="mt-2 text-amber-300">{activeArchive.importDetails.invalidEntries} records had missing or unsupported dates and are excluded from these results.</p>}
              {!!activeArchive.importDetails.activityTypes.length && <div className="mt-3 flex flex-wrap gap-2">{activeArchive.importDetails.activityTypes.map((item) => <Chip key={item.label}>{item.label}: {item.count.toLocaleString()}</Chip>)}</div>}
              {!!activeArchive.importDetails.topSources.length && <details className="mt-3"><summary className="cursor-pointer py-1 text-sky-300">Most frequent YouTube channels</summary><p className="my-2 text-zinc-400">Observed channel frequency, not inferred interests or advertisers. Showing up to 20 channels.</p><ol className="space-y-1">{activeArchive.importDetails.topSources.map((item) => <li key={item.label} className="flex justify-between gap-4"><span className="break-words">{item.label}</span><span>{item.count.toLocaleString()}</span></li>)}</ol></details>}
            </div>
          )}

          {/* Activity Heatmap */}
          <Panel title="Official Activity Heatmap" icon={<History className="size-3.5" />} className="p-4">
            <ActivityHeatmap heatmap={activeArchive.activityHeatmap} />
          </Panel>

          {/* Two Columns: Official Interests vs Advertisers */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel
              title="Official Inferred Interests"
              icon={<Tag className="size-3.5 text-sky-400" />}
              right={<span className="font-mono text-[11px] text-zinc-500">{activeArchive.inferredInterests.length} tags</span>}
              className="p-4"
            >
              <p className="text-xs text-zinc-400 mb-3">
                Explicit interest buckets the platform officially assigned to your account in its ad-targeting settings:
              </p>
              {activeArchive.inferredInterests.length === 0 ? (
                <p className="text-xs text-zinc-600">
                  {activeArchive.platform === 'google'
                    ? "Google Takeout activity files don't include the interests Google infers (those live in My Ad Center), so the official side of the diff will be empty for this import."
                    : 'No inferred interests found in this export.'}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {activeArchive.inferredInterests.map((interest) => (
                    <Chip key={interest} tone="sky">
                      {interest}
                    </Chip>
                  ))}
                </div>
              )}
            </Panel>

            <Panel
              title="Targeting Advertisers"
              icon={<Megaphone className="size-3.5 text-amber-400" />}
              right={<span className="font-mono text-[11px] text-zinc-500">{activeArchive.advertisers.length} advertisers</span>}
              className="p-4"
            >
              <p className="text-xs text-zinc-400 mb-3">
                {activeArchive.platform === 'google'
                  ? 'Advertisers whose ads appear in this activity history (entries marked "From Google Ads"):'
                  : 'Advertisers listed in the export as targeting you, plus businesses that shared your off-platform activity with the platform:'}
              </p>
              {activeArchive.advertisers.length === 0 ? (
                <p className="text-xs text-zinc-600">No advertiser list found in this export.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {activeArchive.advertisers.map((adv) => (
                    <Chip key={adv} tone="amber">
                      {adv}
                    </Chip>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/30 p-12 text-center">
          <History className="size-10 text-zinc-600 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-zinc-300">No Archives Imported Yet</h3>
          <p className="mt-1 text-xs text-zinc-500 max-w-md mx-auto">
            Drop an official GDPR/CCPA data export zip above, or click{' '}
            <strong className="text-green-400">"Load Demo TikTok Export"</strong> to test the visualizer immediately.
          </p>
        </div>
      )}
    </div>
  );
}
