import type { ReactNode } from 'react';
import type { Platform } from '@/shared/types';

export function Panel({ title, icon, right, children, className = '' }: {
  title: string;
  icon?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`flex flex-col rounded-xl border border-zinc-800 bg-zinc-900/60 ${className}`}>
      <header className="flex items-center justify-between gap-2 border-b border-zinc-800 px-4 py-2.5">
        <h2 className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-zinc-400">
          {icon}
          {title}
        </h2>
        {right}
      </header>
      {children}
    </section>
  );
}

const PLATFORM_STYLE: Record<Platform, { label: string; cls: string }> = {
  tiktok: { label: 'TikTok', cls: 'bg-cyan-500/10 text-cyan-300 ring-cyan-500/30' },
  youtube: { label: 'YouTube', cls: 'bg-red-500/10 text-red-300 ring-red-500/30' },
  reddit: { label: 'Reddit', cls: 'bg-orange-500/10 text-orange-300 ring-orange-500/30' },
  instagram: { label: 'Instagram', cls: 'bg-fuchsia-500/10 text-fuchsia-300 ring-fuchsia-500/30' },
};

export function PlatformBadge({ platform }: { platform: Platform }) {
  const s = PLATFORM_STYLE[platform];
  return <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium ring-1 ${s.cls}`}>{s.label}</span>;
}

export function ConfidenceBar({ value, tone = 'green' }: { value: number; tone?: 'green' | 'red' | 'amber' | 'sky' }) {
  const color = { green: 'bg-green-400', red: 'bg-red-400', amber: 'bg-amber-400', sky: 'bg-sky-400' }[tone];
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
      <div className={`h-full rounded-full ${color} transition-all duration-700`} style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

export function Chip({ children, tone = 'zinc' }: { children: ReactNode; tone?: 'zinc' | 'red' | 'green' | 'amber' | 'sky' }) {
  const cls = {
    zinc: 'bg-zinc-800 text-zinc-300 ring-zinc-700',
    red: 'bg-red-500/10 text-red-300 ring-red-500/30',
    green: 'bg-green-500/10 text-green-300 ring-green-500/30',
    amber: 'bg-amber-500/10 text-amber-300 ring-amber-500/30',
    sky: 'bg-sky-500/10 text-sky-300 ring-sky-500/30',
  }[tone];
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs ring-1 ${cls}`}>{children}</span>;
}
