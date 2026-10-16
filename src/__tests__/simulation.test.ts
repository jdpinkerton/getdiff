import { describe, expect, it } from 'vitest';
import { simulate } from './helpers';

describe('SimulationEmitter', () => {
  it('is reproducible per seed', () => {
    const strip = (es: ReturnType<typeof simulate>) => es.map(({ ts: _ts, ...rest }) => rest);
    expect(strip(simulate(0, 25, 7))).toEqual(strip(simulate(0, 25, 7)));
    expect(strip(simulate(0, 25, 7))).not.toEqual(strip(simulate(0, 25, 8)));
  });

  it('converges: late impressions dwell longer than early (exploration → exploitation)', () => {
    const es = simulate(0, 80, 3);
    const avg = (xs: typeof es) => xs.reduce((a, e) => a + e.dwellMs, 0) / xs.length;
    expect(avg(es.slice(50))).toBeGreaterThan(avg(es.slice(0, 15)));
  });

  it('never repeats an item within its no-repeat window', () => {
    const es = simulate(1, 60, 9);
    for (let i = 1; i < es.length; i++) expect(es[i].caption).not.toBe(es[i - 1].caption);
  });
});
