import { useMemo, useRef, useState } from 'react';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);

export function ActivityHeatmap({ heatmap }: { heatmap: number[][] }) {
  const [hovered, setHovered] = useState<{ day: number; hour: number; count: number } | null>(null);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const cells = useRef<Array<HTMLButtonElement | null>>([]);

  // Find max value to normalize cell opacity
  const { maxVal, peakDay, peakHour } = useMemo(() => {
    let max = 0;
    let pDay = 0;
    let pHour = 0;

    for (let d = 0; d < 7; d++) {
      for (let h = 0; h < 24; h++) {
        const val = heatmap[d]?.[h] ?? 0;
        if (val > max) {
          max = val;
          pDay = d;
          pHour = h;
        }
      }
    }
    return { maxVal: Math.max(1, max), peakDay: pDay, peakHour: pHour };
  }, [heatmap]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
        <span className="font-mono text-[11px] text-zinc-500">Hourly activity distribution (7 days × 24 hrs)</span>
        <span className="font-mono text-[11px] text-zinc-400">
          Peak: <strong className="text-green-400">{DAYS[peakDay]} {String(peakHour).padStart(2, '0')}:00</strong> ({heatmap[peakDay]?.[peakHour] ?? 0} views)
        </span>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="inline-block min-w-[500px] w-full">
          {/* Hour labels */}
          <div className="grid grid-cols-[36px_repeat(24,1fr)] gap-1 text-[10px] font-mono text-zinc-500 mb-1">
            <span />
            {HOURS.map((h) => (
              <span key={h} className="text-center">
                {h % 4 === 0 ? h : ''}
              </span>
            ))}
          </div>

          {/* Days and cells */}
          <div className="flex flex-col gap-1">
            {DAYS.map((dayName, dayIdx) => (
              <div key={dayName} className="grid grid-cols-[36px_repeat(24,1fr)] items-center gap-1">
                <span className="font-mono text-[10px] text-zinc-500 text-right pr-2">{dayName}</span>
                {HOURS.map((hour) => {
                  const count = heatmap[dayIdx]?.[hour] ?? 0;
                  const intensity = count / maxVal;
                  let bg = 'bg-zinc-900 border-zinc-800/80';
                  if (count > 0) {
                    if (intensity < 0.25) bg = 'bg-emerald-950/60 border-emerald-900/60 text-emerald-300';
                    else if (intensity < 0.5) bg = 'bg-emerald-800/60 border-emerald-700/60 text-emerald-200';
                    else if (intensity < 0.75) bg = 'bg-emerald-600/70 border-emerald-500/70 text-emerald-100';
                    else bg = 'bg-emerald-400/90 border-emerald-300 text-zinc-950 font-bold';
                  }

                  return (
                    <button
                      key={hour}
                      type="button"
                      ref={(element) => { cells.current[dayIdx * 24 + hour] = element; }}
                      tabIndex={focusedIndex === dayIdx * 24 + hour ? 0 : -1}
                      aria-label={`${dayName} ${hour}:00 — ${count} items viewed`}
                      onFocus={() => { setFocusedIndex(dayIdx * 24 + hour); setHovered({ day: dayIdx, hour, count }); }}
                      onBlur={() => setHovered(null)}
                      onClick={() => setHovered({ day: dayIdx, hour, count })}
                      onKeyDown={(event) => {
                        const index = dayIdx * 24 + hour;
                        const next = { ArrowLeft: index - 1, ArrowRight: index + 1, ArrowUp: index - 24, ArrowDown: index + 24, Home: dayIdx * 24, End: dayIdx * 24 + 23 }[event.key];
                        if (next === undefined) return;
                        event.preventDefault();
                        cells.current[Math.max(0, Math.min(167, next))]?.focus();
                      }}
                      onMouseEnter={() => setHovered({ day: dayIdx, hour, count })}
                      onMouseLeave={() => setHovered(null)}
                      className={`h-4.5 rounded-xs border transition-transform hover:scale-125 hover:z-10 cursor-pointer ${bg}`}
                      title={`${dayName} ${hour}:00 — ${count} items viewed`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Hover tooltip bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-zinc-400 min-h-5 px-1">
        {hovered ? (
          <span>
            {DAYS[hovered.day]} at {String(hovered.hour).padStart(2, '0')}:00 —{' '}
            <strong className="text-emerald-400">{hovered.count} items viewed</strong>
          </span>
        ) : (
          <span className="text-zinc-400">Hover, tap or use arrow keys to inspect. Times use your device’s time zone.</span>
        )}
        <div className="flex items-center gap-1 text-[10px] text-zinc-500">
          <span>Less</span>
          <span className="inline-block size-2 rounded-xs bg-zinc-900 border border-zinc-800" />
          <span className="inline-block size-2 rounded-xs bg-emerald-950/80 border border-emerald-900" />
          <span className="inline-block size-2 rounded-xs bg-emerald-700/80 border border-emerald-600" />
          <span className="inline-block size-2 rounded-xs bg-emerald-400 border border-emerald-300" />
          <span>More</span>
        </div>
      </div>
    </div>
  );
}
