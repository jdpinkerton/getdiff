import { Pause, Play, RotateCcw, Users } from 'lucide-react';
import { PERSONAS } from '@/simulation';
import type { Speed, useSimulation } from '../hooks';
import { Panel } from './ui';

type Sim = ReturnType<typeof useSimulation>;

export function SimulationControls({ sim }: { sim: Sim }) {
  return (
    <Panel
      title="Simulated Live Stream"
      icon={<Users className="size-3.5" />}
      right={<span className="rounded bg-sky-500/10 px-1.5 py-0.5 font-mono text-[10px] text-sky-300 ring-1 ring-sky-500/30">DEMO MODE</span>}
    >
      <div className="space-y-3 p-3">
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
              className={`flex-1 rounded px-2 py-1 font-mono text-xs ${sim.speed === s ? 'bg-zinc-700 text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'}`}
            >
              {s}×
            </button>
          ))}
        </div>
      </div>
    </Panel>
  );
}
