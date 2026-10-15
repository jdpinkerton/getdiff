import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, GitCompareArrows, History, Lock } from 'lucide-react';
import { db } from '@/shared/db';
import { engineController } from '@/ai/engine';
import { useExtensionBridge, useProfilerStatus, useSimulation } from './hooks';
import { FeedStream } from './components/FeedStream';
import { EngineSelector } from './components/EngineSelector';
import { SimulationControls } from './components/SimulationControls';
import { ShadowProfilePanel } from './components/ShadowProfilePanel';

import { HistoryView } from './components/HistoryView';
import { IdentityDiffView } from './components/IdentityDiffView';

type Tab = 'live' | 'history' | 'diff';

const TABS: { id: Tab; label: string; sub: string; icon: typeof Activity }[] = [
  { id: 'live', label: 'Live Mode', sub: "What they're testing on you now", icon: Activity },
  { id: 'history', label: 'History Mode', sub: 'What they admit they know', icon: History },
  { id: 'diff', label: 'Identity Diff', sub: 'Official vs. inferred', icon: GitCompareArrows },
];

function Logo() {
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
        <p className="text-[11px] text-zinc-500">Zero-Trust Algorithmic Auditor</p>
      </div>
    </div>
  );
}

import { ZeroTrustInspectorModal } from './components/ZeroTrustInspectorModal';

function ZeroTrustBadge({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group inline-flex items-center gap-1.5 rounded-full bg-green-500/10 px-3 py-1 font-mono text-[11px] text-green-300 ring-1 ring-green-500/30 transition hover:bg-green-500/20 hover:ring-green-500/50 hover:text-green-200"
      title="Click to open the Zero-Trust Network Inspector and verify 0 bytes of user data leave this browser tab."
    >
      <span className="size-1.5 rounded-full bg-green-400 animate-pulse" />
      <Lock className="size-3 text-green-400" />
      <span>0 bytes sent · 100% local</span>
      <span className="rounded bg-green-500/20 px-1 py-0.2 text-[9px] uppercase tracking-wider text-green-300 group-hover:bg-green-500/30">
        Inspect
      </span>
    </button>
  );
}

function LiveView({ sim }: { sim: ReturnType<typeof useSimulation> }) {
  const { busy } = useProfilerStatus();
  const extBridge = useExtensionBridge(sim.sessionId, sim.sourceMode === 'extension');
  const sid = sim.sessionId ?? '';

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
    <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[280px_minmax(0,1fr)_minmax(0,1.3fr)]">
      <div className="flex flex-col gap-4">
        <SimulationControls
          sim={sim}
          extensionInstalled={extBridge.installed}
          extensionVersion={extBridge.version}
          extensionEventCount={extBridge.eventCount}
        />
        <EngineSelector />
      </div>
      <FeedStream events={events} total={total} running={sim.running || sim.sourceMode === 'extension'} />
      <ShadowProfilePanel profile={profile} busy={busy} persona={sim.persona} />
    </div>
  );
}

export function App() {
  const [tab, setTab] = useState<Tab>('live');
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const sim = useSimulation();
  const sid = sim.sessionId ?? '';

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

  return (
    <div className="mx-auto flex h-screen max-w-[1600px] flex-col gap-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <Logo />
        <nav className="flex gap-1 rounded-lg bg-zinc-900 p-1 ring-1 ring-zinc-800">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-left transition ${tab === t.id ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}
            >
              <t.icon className="size-4" />
              <span>
                <span className="block text-sm font-medium leading-tight">
                  {t.label}
                </span>
                <span className="block text-[10px] leading-tight text-zinc-500">{t.sub}</span>
              </span>
            </button>
          ))}
        </nav>
        <ZeroTrustBadge onClick={() => setInspectorOpen(true)} />
      </header>

      <main className="flex min-h-0 flex-1 flex-col">
        {/* LiveView stays mounted so the simulation keeps running across tabs. */}
        <div className={tab === 'live' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
          <LiveView sim={sim} />
        </div>
        {tab === 'history' && (
          <HistoryView onGoToDiff={() => setTab('diff')} />
        )}
        {tab === 'diff' && (
          <IdentityDiffView
            sessionId={sid}
            onGoToHistory={() => setTab('history')}
          />
        )}
      </main>

      <footer className="flex items-center justify-between text-[11px] text-zinc-600">
        <span>100% Client-Side Sousveillance · No accounts, no upload, no telemetry</span>
        <span className="font-mono">IndexedDB · JSZip Web Worker · WebLLM · Gemini Nano</span>
      </footer>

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
