import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, Compass, ExternalLink, GitCompareArrows, History, Lock } from 'lucide-react';
import { db } from '@/shared/db';
import { engineController } from '@/ai/engine';
import { isExtensionPage, isSidePanelPage, useExtensionBridge, useProfilerStatus, useSimulation } from './hooks';
import { FeedStream } from './components/FeedStream';
import { EngineSelector } from './components/EngineSelector';
import { SimulationControls } from './components/SimulationControls';
import { ShadowProfilePanel } from './components/ShadowProfilePanel';

import { HistoryView } from './components/HistoryView';
import { IdentityDiffView } from './components/IdentityDiffView';
import { ZeroTrustInspectorModal } from './components/ZeroTrustInspectorModal';
import { HudPreviewModal } from './components/HudPreviewModal';
import {
  GuidedTour,
  TourInvite,
  buildTourSteps,
  markTourSeen,
  readTourSeen,
  tourRequestedInUrl,
  type TourStep,
} from './components/GuidedTour';
import { parseSampleArchiveData } from '@/parser/client';
import { CloseSidePanelButton, ExtensionControls, TurnOffHelp } from './components/ExtensionControls';

let demoExportLoading: Promise<void> | null = null;
/** Make sure an archive with official interests exists (the tour's History/Diff steps need one). */
function ensureDemoExport(): Promise<void> {
  demoExportLoading ??= (async () => {
    const any = await db.archives.filter((a) => a.inferredInterests.length > 0).count();
    if (any === 0) await parseSampleArchiveData();
  })().finally(() => {
    demoExportLoading = null;
  });
  return demoExportLoading;
}

type Tab = 'live' | 'history' | 'diff';
type LiveSubPane = 'profile' | 'stream' | 'controls';

const TABS: { id: Tab; label: string; sub: string; icon: typeof Activity }[] = [
  { id: 'live', label: 'Live Mode', sub: "What they're testing on you now", icon: Activity },
  { id: 'history', label: 'History Mode', sub: 'What they admit they know', icon: History },
  { id: 'diff', label: 'Identity Diff', sub: 'Official vs. inferred', icon: GitCompareArrows },
];

function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid size-8 place-items-center rounded-md bg-zinc-900 font-mono text-sm font-bold ring-1 ring-zinc-700">
        <span className="leading-none text-red-400">-</span>
        <span className="-mt-1 leading-none text-green-400">+</span>
      </div>
      <div>
        <h1 className="font-mono text-lg font-bold leading-none tracking-tight">
          get<span className="text-green-400">diff</span>
        </h1>
        {!compact && <p className="text-[11px] text-zinc-500">Zero-Trust Algorithmic Auditor</p>}
      </div>
    </div>
  );
}

function ZeroTrustBadge({ onClick, compact = false }: { onClick: () => void; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group inline-flex items-center gap-1.5 rounded-full bg-green-500/10 px-3 py-1 font-mono text-[11px] text-green-300 ring-1 ring-green-500/30 transition hover:bg-green-500/20 hover:ring-green-500/50 hover:text-green-200"
      title="Open the Zero-Trust Network Inspector: see the enforced network policy, run an airgap probe, and review the request log."
    >
      <span className="size-1.5 rounded-full bg-green-400 animate-pulse" />
      <Lock className="size-3 text-green-400" />
      <span className={`${compact ? '' : 'hidden sm:inline'} whitespace-nowrap`}>{compact ? '100% local' : 'Network-locked · 100% local'}</span>
      {!compact && <span className="whitespace-nowrap sm:hidden">100% local</span>}
      {!compact && (
        <span className="hidden rounded bg-green-500/20 px-1 py-0.2 text-[9px] uppercase tracking-wider text-green-300 group-hover:bg-green-500/30 sm:inline">
          Inspect
        </span>
      )}
    </button>
  );
}

function LiveView({ sim, onPreviewHud }: { sim: ReturnType<typeof useSimulation>; onPreviewHud?: () => void }) {
  const { busy } = useProfilerStatus();
  // A Reset from any HUD / other dashboard starts a fresh live session here too.
  const extBridge = useExtensionBridge(sim.sessionId, sim.sourceMode === 'extension', () => {
    if (sim.sourceMode === 'extension') void sim.reset(undefined, { propagate: false });
  });
  const sid = sim.sessionId ?? '';
  const [subPane, setSubPane] = useState<LiveSubPane>('profile');

  const events = useLiveQuery(
    () => db.events.where('sessionId').equals(sid).reverse().sortBy('ts').then((a) => a.slice(0, 40)),
    [sid],
    [],
  );
  const total = useLiveQuery(() => db.events.where('sessionId').equals(sid).count(), [sid], 0);
  const profile = useLiveQuery(
    () => db.profiles.where('sessionId').equals(sid).reverse().sortBy('ts').then((a) => a[0]),
    [sid],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-500/20 bg-sky-500/5 px-3 py-2 text-xs text-zinc-300">
        <p>
          <strong className="text-sky-300">{sim.sourceMode === 'simulation' ? (sim.running ? 'Demo running' : 'Demo paused') : 'Your feed'}</strong>
          {' · '}{sim.sourceMode === 'simulation'
            ? 'Synthetic activity, not your account. Watch the profile change as new items arrive.'
            : 'Browse YouTube, TikTok or Reddit with the extension enabled to capture activity.'}
        </p>
        <span className="text-zinc-400">Profile → Import an export → Compare</span>
      </div>
      {/* Compact sub-navigation shown in Chrome Side Panel / narrow viewports (< 1024px) */}
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-zinc-900 p-1 ring-1 ring-zinc-800 lg:hidden">
        <button
          type="button"
          aria-pressed={subPane === 'profile'}
          onClick={() => setSubPane('profile')}
          className={`rounded-md px-2.5 py-1.5 font-mono text-xs font-medium transition ${
            subPane === 'profile' ? 'bg-zinc-800 text-green-400' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Shadow Profile
        </button>
        <button
          type="button"
          aria-pressed={subPane === 'stream'}
          onClick={() => setSubPane('stream')}
          className={`rounded-md px-2.5 py-1.5 font-mono text-xs font-medium transition ${
            subPane === 'stream' ? 'bg-zinc-800 text-sky-400' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Feed Stream ({total})
        </button>
        <button
          type="button"
          aria-pressed={subPane === 'controls'}
          onClick={() => setSubPane('controls')}
          className={`rounded-md px-2.5 py-1.5 font-mono text-xs font-medium transition ${
            subPane === 'controls' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Source & AI
        </button>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[280px_minmax(0,1fr)_minmax(0,1.3fr)]">
        <div
          className={`${
            subPane === 'controls' ? 'flex' : 'hidden'
          } min-h-0 flex-col gap-4 overflow-y-auto lg:flex`}
        >
          <SimulationControls
            sim={sim}
            extensionInstalled={extBridge.installed}
            extensionVersion={extBridge.version}
            extensionEventCount={extBridge.eventCount}
            onPreviewHud={onPreviewHud}
          />
          <EngineSelector />
        </div>
        <div className={`${subPane === 'stream' ? 'flex' : 'hidden'} min-h-0 flex-col lg:flex`}>
          <FeedStream events={events} total={total} running={sim.running || sim.sourceMode === 'extension'} />
        </div>
        <div className={`${subPane === 'profile' ? 'flex' : 'hidden'} min-h-0 flex-col lg:flex`}>
          <ShadowProfilePanel
            profile={profile}
            busy={busy}
            persona={sim.sourceMode === 'simulation' ? sim.persona : undefined}
          />
        </div>
      </div>
    </div>
  );
}

export function App() {
  const [tab, setTab] = useState<Tab>('live');
  const [historyArchiveId, setHistoryArchiveId] = useState<number | null>(null);
  const [diffArchiveId, setDiffArchiveId] = useState<number | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [hudPreviewOpen, setHudPreviewOpen] = useState(false);
  const closeHudPreview = useCallback(() => setHudPreviewOpen(false), []);
  const sim = useSimulation();
  const sid = sim.sessionId ?? '';
  const sidePanel = isSidePanelPage();

  // Guided tour: auto-starts with ?tour, otherwise a one-time invite for first
  // visits to the hosted demo (never inside the extension's own pages).
  const tourAllowed = !isExtensionPage();
  const [helpOpen, setHelpOpen] = useState(
    () => isExtensionPage() && new URLSearchParams(window.location.search).get('help') === 'off',
  );
  const [tourOpen, setTourOpen] = useState(() => tourAllowed && tourRequestedInUrl());
  const [inviteOpen, setInviteOpen] = useState(() => tourAllowed && !tourRequestedInUrl() && !readTourSeen());
  const tourSteps = useMemo(() => buildTourSteps(ensureDemoExport), []);
  const startTour = useCallback(() => {
    setInviteOpen(false);
    markTourSeen();
    setTourOpen(true);
  }, []);
  const endTour = useCallback(() => {
    setTourOpen(false);
    setHudPreviewOpen(false);
    setInspectorOpen(false);
    markTourSeen();
  }, []);
  const showTourStep = useCallback((step: TourStep) => {
    setTab(step.tab);
    setHudPreviewOpen(Boolean(step.hudPreview));
    setInspectorOpen(Boolean(step.inspector));
  }, []);

  const eventCount = useLiveQuery(
    () => db.events.where('sessionId').equals(sid).count(),
    [sid],
    0,
  );
  const profile = useLiveQuery(
    () => db.profiles.where('sessionId').equals(sid).reverse().sortBy('ts').then((a) => a[0]),
    [sid],
  );

  useEffect(() => {
    void engineController.probe();
  }, []);

  const handleOpenFullTab = () => {
    window.open(window.location.pathname + '?mode=full', '_blank');
  };

  return (
    <div className="mx-auto flex h-dvh max-w-[1600px] flex-col gap-3 p-3 sm:gap-4 sm:p-4">
      <header className="flex flex-wrap items-center justify-between gap-2.5">
        <Logo compact={sidePanel} />
        <nav
          aria-label="Dashboard views"
          className={`order-last grid w-full grid-cols-3 gap-1 rounded-lg bg-zinc-900 p-1 ring-1 ring-zinc-800 sm:order-none sm:flex sm:w-auto ${
            sidePanel ? 'order-last grid w-full grid-cols-3' : ''
          }`}
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center justify-center gap-1 rounded-md px-1.5 py-2 text-left transition sm:justify-start sm:gap-2 sm:px-3 ${
                sidePanel ? 'justify-center gap-1.5 px-1.5' : ''
              } ${tab === t.id ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}
            >
              <t.icon className={`${sidePanel ? '' : 'hidden sm:block'} size-4 shrink-0`} />
              <span>
                <span className="block whitespace-nowrap text-xs font-medium leading-tight sm:text-sm">
                  {sidePanel ? t.label.replace(' Mode', '') : t.label}
                </span>
                <span className="hidden text-[10px] leading-tight text-zinc-500 xl:block">{t.sub}</span>
              </span>
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {tourAllowed && (
            <button
              type="button"
              onClick={startTour}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-sky-500/10 px-2.5 py-1 font-mono text-[11px] text-sky-300 ring-1 ring-sky-500/30 transition hover:bg-sky-500/20"
              title="60-second guided tour"
            >
              <Compass className="size-3" /> Tour
            </button>
          )}
          {isExtensionPage() && !sidePanel && <ExtensionControls sidePanel={false} onShowHelp={() => setHelpOpen(true)} />}
          {sidePanel && (
            <button
              type="button"
              onClick={handleOpenFullTab}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-zinc-900 px-2.5 py-1 font-mono text-[11px] text-zinc-300 ring-1 ring-zinc-700 transition hover:bg-zinc-800 hover:text-white"
              title="Open getdiff in a full-width 3-column browser tab"
            >
              <ExternalLink className="size-3" /> Full
            </button>
          )}
          <ZeroTrustBadge compact={sidePanel} onClick={() => setInspectorOpen(true)} />
          {sidePanel && <CloseSidePanelButton />}
        </div>
      </header>
      {sidePanel && <ExtensionControls sidePanel wide onShowHelp={() => setHelpOpen(true)} />}

      <main className="flex min-h-0 flex-1 flex-col">
        {/* LiveView stays mounted so the simulation keeps running across tabs. */}
        <div className={tab === 'live' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
          <LiveView sim={sim} onPreviewHud={sidePanel ? undefined : () => setHudPreviewOpen(true)} />
        </div>
        {tab === 'history' && (
          <HistoryView selectedArchiveId={historyArchiveId} onSelectArchive={setHistoryArchiveId} onGoToDiff={(id) => { setDiffArchiveId(id ?? null); setTab('diff'); }} />
        )}
        {tab === 'diff' && (
          <IdentityDiffView
            sessionId={sid}
            simulated={sim.sourceMode === 'simulation'}
            selectedArchiveId={diffArchiveId}
            onSelectArchive={setDiffArchiveId}
            onGoToHistory={(id) => { setHistoryArchiveId(id ?? null); setTab('history'); }}
          />
        )}
      </main>

      <footer className={`${sidePanel ? 'hidden' : 'flex'} items-center justify-between text-[11px] text-zinc-600`}>
        <span>100% Client-Side Sousveillance · No accounts, no upload, no telemetry</span>
        <span className="hidden font-mono sm:inline">IndexedDB · JSZip Web Worker · WebLLM · Gemini Nano</span>
      </footer>

      <TurnOffHelp open={helpOpen} onClose={() => setHelpOpen(false)} />
      <GuidedTour steps={tourSteps} open={tourOpen} onClose={endTour} onShowStep={showTourStep} />
      {inviteOpen && !tourOpen && (
        <TourInvite
          onStart={startTour}
          onDismiss={() => {
            setInviteOpen(false);
            markTourSeen();
          }}
        />
      )}

      <HudPreviewModal
        isOpen={hudPreviewOpen}
        onClose={closeHudPreview}
        sessionId={sid}
        onReset={() => void sim.reset()}
      />

      <ZeroTrustInspectorModal
        isOpen={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        sessionId={sid}
        sessionEventCount={eventCount ?? 0}
        profile={profile}
      />
    </div>
  );
}
