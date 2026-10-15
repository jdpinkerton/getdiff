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

// Simple fuzzy matching between official interests and live inferred tags
function isSemanticMatch(official: string, live: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const o = norm(official);
  const l = norm(live);

  if (o === l || o.includes(l) || l.includes(o)) return true;

  // Domain synonym clusters
  const clusters = [
    ['software', 'code', 'programming', 'developer', 'tech'],
    ['hiking', 'camping', 'outdoor', 'trail', 'mountain'],
    ['finance', 'investing', 'money', 'stocks', '401k'],
    ['skiing', 'snowboard', 'snowsports', 'winter'],
    ['fitness', 'gym', 'workout', 'lifting', 'calisthenics'],
    ['anime', 'manga', 'otaku', 'webtoon'],
    ['beer', 'craftbeer', 'brewery'],
    ['coffee', 'espresso', 'tea'],
    ['mindfulness', 'mentalhealth', 'therapy', 'wellness'],
  ];

  for (const c of clusters) {
    const oMatch = c.some((w) => o.includes(w));
    const lMatch = c.some((w) => l.includes(w));
    if (oMatch && lMatch) return true;
  }

  return false;
}

export function IdentityDiffView({
  sessionId,
  onGoToHistory,
}: {
  sessionId: string;
  onGoToHistory: () => void;
}) {
  const [viewMode, setViewMode] = useState<'split' | 'unified'>('split');

  // Load latest shadow profile for active session
  const profile = useLiveQuery(
    () => db.profiles.where('sessionId').equals(sessionId).reverse().sortBy('ts').then((a) => a[0]),
    [sessionId],
  );

  // Load latest GDPR archive
  const archives = useLiveQuery(() => db.archives.reverse().sortBy('importedAt'), [], []);
  const [selectedArchiveId, setSelectedArchiveId] = useState<number | null>(null);

  const archive: GdprArchiveSummary | undefined =
    archives.find((a) => (selectedArchiveId ? a.id === selectedArchiveId : true)) ?? archives[0];

  // Compute diff comparison
  const diff = useMemo(() => {
    if (!archive && !profile) return null;

    const officialList = archive?.inferredInterests ?? [];
    const liveTags = profile?.tags ?? [];
    const liveLabels = liveTags.map((t) => t.label);

    const matches: Array<{ official: string; live: string; confidence: number }> = [];
    const officialOnly: string[] = [];
    const liveOnly: Array<{ label: string; category: string; confidence: number; evidence: string[] }> = [];

    // Find matched and official-only
    for (const off of officialList) {
      const match = liveTags.find((l) => isSemanticMatch(off, l.label));
      if (match) {
        matches.push({ official: off, live: match.label, confidence: match.confidence });
      } else {
        officialOnly.push(off);
      }
    }

    // Find live-only (hidden/subconscious signals)
    for (const lt of liveTags) {
      const isMatched = matches.some((m) => m.live === lt.label);
      if (!isMatched) {
        liveOnly.push({
          label: lt.label,
          category: lt.category,
          confidence: lt.confidence,
          evidence: lt.evidence,
        });
      }
    }

    const totalDistinct = new Set([...officialList, ...liveLabels]).size;
    const similarity = totalDistinct > 0 ? Math.round((matches.length / totalDistinct) * 100) : 0;

    return { matches, officialOnly, liveOnly, similarity, totalDistinct };
  }, [archive, profile]);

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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
        <div>
          <div className="flex items-center gap-2">
            <GitCompareArrows className="size-4 text-green-400" />
            <h2 className="font-mono text-sm font-semibold uppercase tracking-wider text-zinc-200">
              Identity Diff · Official Audit vs. Live Telemetry
            </h2>
          </div>
          <p className="font-mono text-[11px] text-zinc-500 mt-0.5">
            Comparing what platforms admit on paper (<span className="text-red-400 font-bold">-</span>) against what their real-time algorithm is testing on you (<span className="text-green-400 font-bold">+</span>).
          </p>
        </div>

        <div className="flex items-center gap-2">
          {archives.length > 0 && (
            <select
              value={archive?.id}
              onChange={(e) => setSelectedArchiveId(Number(e.target.value))}
              className="rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-300"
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
              className={`flex items-center gap-1 rounded px-2 py-0.5 font-mono text-xs ${
                viewMode === 'split' ? 'bg-zinc-800 text-zinc-200' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Split className="size-3" /> Split Diff
            </button>
            <button
              type="button"
              onClick={() => setViewMode('unified')}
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
              onClick={onGoToHistory}
              className="underline text-amber-300 hover:text-amber-100"
            >
              Go to Dropzone →
            </button>
          </div>
        </div>
      )}

      {/* Delta Metrics Bar */}
      {diff && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
            <span className="font-mono text-[10px] uppercase text-zinc-500">Confirmed Overlap</span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-zinc-200">{diff.matches.length}</span>
              <span className="text-xs text-zinc-500">tags agreed</span>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
            <span className="font-mono text-[10px] uppercase text-red-400">Official Admitted Only (-)</span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-red-400">{diff.officialOnly.length}</span>
              <span className="text-xs text-zinc-500">stale/declared</span>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
            <span className="font-mono text-[10px] uppercase text-green-400">Live Shadow Inferred (+)</span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-green-400">{diff.liveOnly.length}</span>
              <span className="text-xs text-zinc-500">unadmitted/latent</span>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3">
            <span className="font-mono text-[10px] uppercase text-sky-400">Jaccard Alignment</span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-bold text-sky-400">{diff.similarity}%</span>
              <span className="text-xs text-zinc-500">congruence</span>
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
                    <CheckCircle2 className="size-3" /> Confirmed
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
                @@ What their algorithm is actually testing on your attention @@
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
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
        <h4 className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-zinc-300">
          <Eye className="size-4 text-green-400" /> Why does the Identity Diff matter?
        </h4>
        <p className="mt-2 text-xs leading-relaxed text-zinc-400">
          Social media platforms frequently maintain a sanitized list of generic ad tags (e.g., <em>"Software Development"</em>, <em>"Outdoor Recreation"</em>) in their official privacy settings. However, real-time algorithmic targeting works on subconscious, high-velocity behavioral triggers (e.g., <em>"Burnout & Career Change"</em>, <em>"Late-Night Isolation"</em>, <em>"Financial Anxiety"</em>). The <strong>Identity Diff</strong> exposes the discrepancy between what Big Tech admits they know and what their models are actually monetizing.
        </p>
      </div>
    </div>
  );
}
