import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  GitCompareArrows,
  Sparkles,
  Split,
  Eye,
} from 'lucide-react';
import { db } from '@/shared/db';
import type { GdprArchiveSummary } from '@/shared/types';
import { parseSampleArchiveData } from '@/parser/client';
import { Chip, Panel } from './ui';
import { computeIdentityDiff } from '../lib/identityDiff';

export function IdentityDiffView({
  sessionId,
  simulated,
  selectedArchiveId,
  onSelectArchive,
  onGoToHistory,
}: {
  sessionId: string;
  simulated: boolean;
  selectedArchiveId: number | null;
  onSelectArchive: (id: number | null) => void;
  onGoToHistory: (id?: number) => void;
}) {
  const [viewMode, setViewMode] = useState<'split' | 'unified'>('split');

  // Load latest shadow profile for active session
  const profile = useLiveQuery(
    () => db.profiles.where('sessionId').equals(sessionId).reverse().sortBy('ts').then((a) => a[0] ?? null),
    [sessionId],
  );

  // Load latest GDPR archive
  const archiveRows = useLiveQuery(() => db.archives.reverse().sortBy('importedAt'));
  const archives = archiveRows ?? [];

  // Default to the newest archive that actually lists inferred interests — a
  // Google Takeout import has none, which would make the diff vacuous.
  const archive: GdprArchiveSummary | undefined =
    (selectedArchiveId ? archives.find((a) => a.id === selectedArchiveId) : undefined) ??
    archives.find((a) => a.inferredInterests.length > 0) ??
    archives[0];

  // Compute diff comparison
  const diff = useMemo(() => {
    if (!archive?.inferredInterests.length || !profile?.tags.length) return null;
    return computeIdentityDiff(archive?.inferredInterests ?? [], profile?.tags ?? []);
  }, [archive, profile]);

  if (archiveRows === undefined || profile === undefined) {
    return <p role="status" className="my-auto p-6 text-center text-sm text-zinc-400">Loading your local comparison…</p>;
  }

  if (!archive && !profile) {
    return (
      <div className="rounded-xl border border-dashed border-zinc-800 p-12 text-center my-auto">
        <GitCompareArrows className="size-10 text-zinc-600 mx-auto mb-3" />
        <h3 className="text-base font-semibold text-zinc-300">Identity Diff Requires Data</h3>
        <p className="mt-1 text-xs text-zinc-500 max-w-md mx-auto">
          Start the Live Mode simulation or import an official GDPR export in History Mode to view the side-by-side delta.
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto scroll-thin pb-4">
      {/* Top Header / Selector */}
      <p className="rounded-lg border border-sky-500/20 bg-sky-500/5 px-3 py-2 text-xs text-zinc-300">
        Feed source: <strong className="text-sky-300">{simulated ? 'synthetic demo, not your account' : 'browser extension'}</strong>. Compare data from the same person and platform for a meaningful result.
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
        <div>
          <div className="flex items-center gap-2">
            <GitCompareArrows className="size-4 text-green-400" />
            <h2 className="font-mono text-sm font-semibold uppercase tracking-wider text-zinc-200">
              Identity Diff · Official Audit vs. Live Telemetry
            </h2>
          </div>
          <p className="font-mono text-[11px] text-zinc-500 mt-0.5">
            Compare interests listed in your export (<span className="text-red-400 font-bold">-</span>) with getdiff’s estimates from observed content (<span className="text-green-400 font-bold">+</span>).
          </p>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {archives.length > 0 && (
            <select
              aria-label="Archive to compare"
              value={archive?.id}
              onChange={(e) => onSelectArchive(Number(e.target.value))}
              className="min-w-0 max-w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-300"
            >
              {archives.map((a) => (
                <option key={a.id} value={a.id}>
                  Archive: {a.fileName}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-1 rounded-md bg-zinc-950 p-1 ring-1 ring-zinc-800">
            <button
              type="button"
              onClick={() => setViewMode('split')}
              aria-pressed={viewMode === 'split'}
              className={`flex items-center gap-1 rounded px-2 py-0.5 font-mono text-xs ${
                viewMode === 'split' ? 'bg-zinc-800 text-zinc-200' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Split className="size-3" /> Split Diff
            </button>
            <button
              type="button"
              onClick={() => setViewMode('unified')}
              aria-pressed={viewMode === 'unified'}
              className={`flex items-center gap-1 rounded px-2 py-0.5 font-mono text-xs ${
                viewMode === 'unified' ? 'bg-zinc-800 text-zinc-200' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <FileText className="size-3" /> Unified Diff
            </button>
          </div>
        </div>
      </div>

      {/* Warning if one side is missing */}
      {!archive && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>
              Missing History Mode data! Drop a GDPR export or load the synthetic demo to see the official side of the diff.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void parseSampleArchiveData()}
              className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2.5 py-1 text-xs font-semibold text-amber-200 hover:bg-amber-500/30"
            >
              <Sparkles className="size-3" /> Load Demo Archive
            </button>
            <button
              type="button"
              onClick={() => onGoToHistory()}
              className="underline text-amber-300 hover:text-amber-100"
            >
              Go to Dropzone →
            </button>
          </div>
        </div>
      )}

      {/* Delta Metrics Bar */}
      {archive && archive.inferredInterests.length === 0 && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
          <h3 className="font-semibold">This archive has no official interest tags to compare</h3>
          <p className="mt-1 text-xs leading-relaxed text-zinc-300">
            {archive.platform === 'google' ? 'Google Takeout activity files contain history, not Google’s inferred interests. ' : ''}
            Missing tags do not mean the platform knows nothing about you. View this archive’s activity in History Mode, or select a TikTok archive with interests to try the comparison.
          </p>
          <button type="button" onClick={() => onGoToHistory(archive.id)} className="mt-3 rounded-md bg-amber-500/15 px-3 py-2 text-xs font-medium ring-1 ring-amber-500/30">View archive in History Mode →</button>
        </div>
      )}
      {archive && !profile?.tags.length && (
        <p role="status" className="rounded-lg border border-zinc-700 p-3 text-xs text-zinc-300">Waiting for enough feed activity. In Live Mode, run the demo or browse a supported site with the extension enabled.</p>
      )}
      {diff && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
            <span className="font-mono text-[10px] uppercase text-zinc-400">Matched interests</span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-zinc-200">{diff.matches.length}</span>
              <span className="text-xs text-zinc-500">tags agreed</span>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
            <span className="font-mono text-[10px] uppercase text-red-400">Only in export (-)</span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-red-400">{diff.officialOnly.length}</span>
              <span className="text-xs text-zinc-400">not observed yet</span>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
            <span className="font-mono text-[10px] uppercase text-green-400">Only in feed estimates (+)</span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-green-400">{diff.liveOnly.length}</span>
              <span className="text-xs text-zinc-400">not listed in export</span>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
            <span className="font-mono text-[10px] uppercase text-sky-400">Tag overlap</span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-sky-400">{diff.similarity}%</span>
              <span className="text-xs text-zinc-400">shared signals</span>
            </div>
          </div>
        </div>
      )}

      {/* The Core Diff Presentation */}
      {diff && viewMode === 'split' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Official Left Column (-) */}
          <Panel
            title="History Mode: Official GDPR Export"
            icon={<span className="font-mono font-bold text-red-400 text-sm">-</span>}
            right={<span className="font-mono text-[11px] text-zinc-500">{archive ? archive.fileName : 'None'}</span>}
            className="border-red-500/20 bg-zinc-950"
          >
            <div className="divide-y divide-zinc-800/80 font-mono text-xs">
              <div className="bg-red-950/20 px-3 py-1.5 text-[11px] text-red-300">
                @@ What the platform officially admits in writing @@
              </div>

              {diff.matches.map((m) => (
                <div key={m.official} className="flex items-center justify-between px-3 py-2 bg-zinc-900/40 text-zinc-300">
                  <div className="flex items-center gap-2">
                    <span className="text-zinc-600 font-bold select-none">=</span>
                    <span>{m.official}</span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] text-emerald-400 font-sans">
                    <CheckCircle2 className="size-3" /> Matched
                  </span>
                </div>
              ))}

              {diff.officialOnly.map((off) => (
                <div key={off} className="flex items-center justify-between px-3 py-2 bg-red-950/20 text-red-300">
                  <div className="flex items-center gap-2">
                    <span className="text-red-400 font-bold select-none">-</span>
                    <span>{off}</span>
                  </div>
                  <span className="text-[10px] text-zinc-500 font-sans">Not in live feed</span>
                </div>
              ))}
            </div>
          </Panel>

          {/* Live Right Column (+) */}
          <Panel
            title="Live Mode: Real-Time Inferred Shadow Profile"
            icon={<span className="font-mono font-bold text-green-400 text-sm">+</span>}
            right={<span className="font-mono text-[11px] text-zinc-500">n={profile?.basedOnEventCount ?? 0}</span>}
            className="border-green-500/20 bg-zinc-950"
          >
            <div className="divide-y divide-zinc-800/80 font-mono text-xs">
              <div className="bg-green-950/20 px-3 py-1.5 text-[11px] text-green-300">
                @@ What getdiff estimates from observed content @@
              </div>

              {diff.matches.map((m) => (
                <div key={m.live} className="flex items-center justify-between px-3 py-2 bg-zinc-900/40 text-zinc-300">
                  <div className="flex items-center gap-2">
                    <span className="text-zinc-600 font-bold select-none">=</span>
                    <span>{m.live}</span>
                  </div>
                  <span className="font-mono text-[10px] text-zinc-500">{Math.round(m.confidence * 100)}%</span>
                </div>
              ))}

              {diff.liveOnly.map((live) => (
                <div key={live.label} className="flex flex-col gap-1 px-3 py-2 bg-green-950/20 text-green-300">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-green-400 font-bold select-none">+</span>
                      <span className="font-semibold">{live.label}</span>
                    </div>
                    <div className="flex items-center gap-2 font-sans">
                      <Chip tone="green">{live.category}</Chip>
                      <span className="font-mono text-[10px] text-zinc-400">{Math.round(live.confidence * 100)}%</span>
                    </div>
                  </div>
                  {live.evidence.length > 0 && (
                    <div className="ml-4 truncate text-[10px] text-zinc-500">
                      signals: {live.evidence.join(' · ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Panel>
        </div>
      ) : diff ? (
        /* Unified Git Diff View */
        <Panel
          title="Unified Identity Diff"
          icon={<GitCompareArrows className="size-3.5" />}
          className="bg-zinc-950 border-zinc-800 font-mono text-xs"
        >
          <div className="bg-zinc-900 px-4 py-2 border-b border-zinc-800 text-[11px] text-zinc-400">
            --- a/official-gdpr-profile.json
            <br />
            +++ b/live-inferred-shadow-profile.json
          </div>

          <div className="divide-y divide-zinc-850">
            {diff.matches.map((m) => (
              <div key={m.official} className="flex items-center gap-3 px-4 py-1.5 text-zinc-300 hover:bg-zinc-900/50">
                <span className="text-zinc-600 select-none w-4"> </span>
                <span>{m.official}</span>
                <span className="ml-auto text-[10px] font-sans text-zinc-500">matched</span>
              </div>
            ))}

            {diff.officialOnly.map((off) => (
              <div key={off} className="flex items-center gap-3 px-4 py-1.5 bg-red-950/25 text-red-300">
                <span className="text-red-400 font-bold select-none w-4">-</span>
                <span>{off}</span>
                <span className="ml-auto text-[10px] font-sans text-red-400/70">official only</span>
              </div>
            ))}

            {diff.liveOnly.map((live) => (
              <div key={live.label} className="flex items-center gap-3 px-4 py-1.5 bg-green-950/25 text-green-300">
                <span className="text-green-400 font-bold select-none w-4">+</span>
                <span>{live.label}</span>
                <span className="ml-auto text-[10px] font-sans text-green-400/80">
                  {live.category} ({Math.round(live.confidence * 100)}%)
                </span>
              </div>
            ))}
          </div>
        </Panel>
      ) : null}

      {/* Explanatory Callout Card */}
      {diff && diff.additionalSignals.length > 0 && (
        <Panel title="Other inferred signals · outside the interest comparison">
          <div className="space-y-3 p-4 text-xs text-zinc-400">
            <p>These demographic, psychological and commercial estimates have no equivalent field in the exported interest list. They are excluded from the overlap score.</p>
            <div className="flex flex-wrap gap-2">{diff.additionalSignals.map((tag) => <Chip key={tag.label} tone="amber">{tag.label}</Chip>)}</div>
          </div>
        </Panel>
      )}
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
        <h4 className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-zinc-300">
          <Eye className="size-4 text-green-400" /> Why does the Identity Diff matter?
        </h4>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
          Exported interests and estimated interests describe different evidence, often from different time periods. Similar labels are matched approximately, with exact wording preferred. Tag overlap is the Jaccard similarity between interest concepts; it measures agreement, not profiling accuracy. Other signal categories are excluded. A difference does not prove hidden targeting, and feed estimates do not reveal the platform’s internal model.
        </p>
      </div>
    </div>
  );
}
