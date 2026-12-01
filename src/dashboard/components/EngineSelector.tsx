import { Cpu, LoaderCircle, ShieldCheck, TriangleAlert, Zap } from 'lucide-react';
import { ENGINE_INFO, engineController } from '@/ai/engine';
import type { EngineKind } from '@/shared/types';
import { useEngine } from '../hooks';
import { Panel } from './ui';

const ICON: Record<EngineKind, typeof Cpu> = { 'chrome-ai': Zap, webllm: ShieldCheck, heuristic: Cpu };
const ORDER: EngineKind[] = ['chrome-ai', 'webllm', 'heuristic'];

export function EngineSelector() {
  const snap = useEngine();

  return (
    <Panel title="Local AI Engine" icon={<Cpu className="size-3.5" />}>
      <div className="grid gap-2 p-3">
        <p className="text-xs leading-relaxed text-zinc-400">Works immediately with the keyword scorer. Local AI models are optional; WebLLM downloads about 1.1 GB on first use.</p>
        {ORDER.map((kind) => {
          const info = ENGINE_INFO[kind];
          const avail = snap.availability[kind];
          const Icon = ICON[kind];
          const active = snap.active === kind;
          const unavailable = avail?.availability === 'unavailable';
          const status = active ? snap.status : undefined;
          return (
            <button
              key={kind}
              type="button"
              aria-pressed={active}
              disabled={unavailable || (active && status?.state === 'loading')}
              onClick={() => void engineController.select(kind)}
              title={avail?.reason}
              className={`group rounded-lg border p-2.5 text-left transition ${
                active ? 'border-green-500/50 bg-green-500/5' : 'border-zinc-800 hover:border-zinc-600'
              } disabled:cursor-not-allowed`}
            >
              <div className="flex items-center gap-2">
                <Icon className={`size-4 ${active ? 'text-green-400' : 'text-zinc-400'}`} />
                <span className="text-sm font-medium">{info.label}</span>
                <span className="ml-auto font-mono text-[10px] uppercase text-zinc-500">
                  {active && status?.state === 'loading' ? (
                    <LoaderCircle className="size-3.5 animate-spin text-green-400" />
                  ) : active && status?.state === 'ready' ? (
                    <span className="text-green-400">● active</span>
                  ) : active && status?.state === 'error' ? (
                    <span className="text-red-400">error</span>
                  ) : avail ? (
                    avail.availability
                  ) : (
                    'probing…'
                  )}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-zinc-500">{info.tagline}</p>
              {unavailable && avail?.reason && <p className="mt-1 text-[11px] text-zinc-500">{avail.reason}</p>}
              {active && status?.state === 'loading' && (
                <div className="mt-2">
                  <div className="h-1 overflow-hidden rounded-full bg-zinc-800">
                    <div className="h-full bg-green-400 transition-all" style={{ width: `${Math.round((status.progress ?? 0) * 100)}%` }} />
                  </div>
                  {status.message && <p className="mt-1 truncate font-mono text-[10px] text-zinc-500">{status.message}</p>}
                </div>
              )}
              {active && status?.state === 'error' && (
                <p className="mt-1 text-[11px] text-red-400">{status.message} — using deterministic fallback.</p>
              )}
            </button>
          );
        })}
        {snap.lastFallbackReason && (
          <p className="flex items-start gap-1.5 rounded-md bg-amber-500/10 p-2 text-[11px] text-amber-300">
            <TriangleAlert className="mt-px size-3.5 shrink-0" />
            Last LLM call failed ({snap.lastFallbackReason}); showing deterministic result.
          </p>
        )}
      </div>
    </Panel>
  );
}
