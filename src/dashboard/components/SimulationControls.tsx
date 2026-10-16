import {
  Activity,
  Globe,
  PanelBottomOpen,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { PERSONAS } from '@/simulation';
import type { Speed, useSimulation } from '../hooks';
import { Panel } from './ui';

type Sim = ReturnType<typeof useSimulation>;

export function SimulationControls({
  sim,
  extensionInstalled,
  extensionVersion,
  extensionEventCount,
  onPreviewHud,
}: {
  onPreviewHud?: () => void;
  sim: Sim;
  extensionInstalled: boolean;
  extensionVersion: string | null;
  extensionEventCount: number;
}) {
  return (
    <Panel
      title="Feed Telemetry Source"
      icon={<Activity className="size-3.5" />}
      right={
        <div className="flex items-center gap-1">
          {sim.sourceMode === 'simulation' ? (
            <span className="rounded bg-sky-500/10 px-1.5 py-0.5 font-mono text-[10px] text-sky-300 ring-1 ring-sky-500/30">
              SIMULATED DEMO
            </span>
          ) : extensionInstalled ? (
            <span className="rounded bg-green-500/10 px-1.5 py-0.5 font-mono text-[10px] text-green-300 ring-1 ring-green-500/30">
              EXTENSION LIVE
            </span>
          ) : (
            <span className="rounded bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-300 ring-1 ring-amber-500/30">
              EXTENSION PENDING
            </span>
          )}
        </div>
      }
    >
      <div className="space-y-3 p-3">
        {/* Source Mode Selector */}
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-zinc-950 p-1 ring-1 ring-zinc-800">
          <button
            type="button"
            onClick={() => void sim.setSource('simulation')}
            className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
              sim.sourceMode === 'simulation'
                ? 'bg-zinc-800 text-zinc-100 shadow-xs'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <Sparkles className="size-3.5 text-sky-400" /> Simulated Demo
          </button>
          <button
            type="button"
            onClick={() => void sim.setSource('extension')}
            className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
              sim.sourceMode === 'extension'
                ? 'bg-zinc-800 text-zinc-100 shadow-xs'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <Globe className="size-3.5 text-green-400" /> Browser Extension
          </button>
        </div>

        {/* Content based on selected mode */}
        {sim.sourceMode === 'simulation' ? (
          <>
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500">Synthetic persona</span>
              <select
                value={sim.personaId}
                onChange={(e) => void sim.reset(e.target.value)}
                className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-200 focus:border-green-500 focus:outline-none"
              >
                {PERSONAS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-[11px] text-zinc-500">{sim.persona.tagline}</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={sim.running ? sim.pause : sim.play}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-green-500/15 px-3 py-1.5 text-sm font-medium text-green-300 ring-1 ring-green-500/30 hover:bg-green-500/25"
              >
                {sim.running ? <Pause className="size-4" /> : <Play className="size-4" />}
                {sim.running ? 'Pause' : 'Resume'}
              </button>
              <button
                type="button"
                onClick={() => void sim.reset()}
                title="Clear session and restart"
                className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm text-zinc-300 ring-1 ring-zinc-700 hover:bg-zinc-800"
              >
                <RotateCcw className="size-4" /> Reset
              </button>
            </div>

            <div className="flex items-center gap-1 rounded-md bg-zinc-950 p-1 ring-1 ring-zinc-800">
              {([1, 2, 4] as Speed[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => sim.setSpeed(s)}
                  className={`flex-1 rounded px-2 py-1 font-mono text-xs ${
                    sim.speed === s ? 'bg-zinc-700 text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {s}×
                </button>
              ))}
            </div>

            {onPreviewHud && (
              <button
                type="button"
                onClick={onPreviewHud}
                className="flex w-full items-center justify-center gap-1.5 rounded-md bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-200 ring-1 ring-sky-500/30 transition hover:bg-sky-500/20"
                title="See the in-page HUD the browser extension injects on TikTok, YouTube and Reddit"
              >
                <PanelBottomOpen className="size-3.5" /> Preview extension HUD
              </button>
            )}
          </>
        ) : (
          /* Extension Mode Controls */
          <div className="space-y-3">
            {extensionInstalled ? (
              <div className="rounded-lg border border-green-500/30 bg-green-500/10 p-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-green-300">
                  <span className="size-2 rounded-full bg-green-400 animate-pulse" />
                  Extension Connected (v{extensionVersion})
                </div>
                <p className="mt-1 text-[11px] text-zinc-400">
                  Listening to real feeds on TikTok, YouTube Shorts, and Reddit. As you scroll, dwell time and video metadata pipe into this dashboard automatically.
                </p>
                <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-zinc-500">
                  <span>Session captured: {extensionEventCount} items</span>
                  <button
                    type="button"
                    onClick={() => void sim.reset()}
                    className="text-zinc-400 hover:text-zinc-200 underline"
                  >
                    Clear Feed
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-amber-300 mb-1">
                  Extension Not Detected
                </div>
                <p className="text-[11px] text-zinc-400 mb-2 leading-relaxed">
                  To audit your real feeds, build and load the unpacked Manifest V3 extension in your browser:
                </p>
                <ol className="list-decimal list-inside space-y-1 font-mono text-[10px] text-zinc-400">
                  <li>Run <code className="text-zinc-200">npm run build:extension</code></li>
                  <li>Go to <code className="text-zinc-200">chrome://extensions</code></li>
                  <li>Enable <strong>Developer mode</strong> & click <strong>Load unpacked</strong></li>
                  <li>Select the <code className="text-zinc-200">dist-extension</code> directory</li>
                </ol>
                <p className="mt-2 text-[10px] text-zinc-500">
                  Once loaded, refresh this tab and open TikTok or YouTube!
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}
