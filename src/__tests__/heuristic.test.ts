import { describe, expect, it } from 'vitest';
import { heuristicDraft, scoreEvents } from '@/ai/engines/heuristic';
import { ev, simulate } from './helpers';

describe('heuristic engine', () => {
  it('does not infer personal attributes from one highly attended ad', () => {
    const draft = heuristicDraft([ev({ caption: 'denver colorado in my 30s burnout', sponsored: true, advertiser: 'Zillow', dwellMs: 60_000 })]);
    expect(draft.demographics.location).toBe('unknown');
    expect(draft.psychographics.emotionalState).toBe('unknown');
    expect(draft.psychographics.vulnerabilities).toEqual([]);
    expect(draft.tags.every((t) => t.confidence <= 0.35)).toBe(true);
  });

  it('replaying the same content does not create independent corroboration', () => {
    const tags = scoreEvents(Array.from({ length: 40 }, () => ev({ caption: 'burnout coding developer', dwellMs: 30_000 })));
    expect(tags.every((t) => t.supportCount === 1 && t.confidence <= 0.35)).toBe(true);
  });

  it('a disliked sponsored item does not receive a positive commercial floor', () => {
    expect(scoreEvents([ev({ caption: 'outdoor gear hiking', sponsored: true, advertiser: 'REI', interaction: 'dislike', dwellMs: 8000 })])).toEqual([]);
  });
  it('is deterministic', () => {
    const events = simulate(0, 40);
    expect(heuristicDraft(events)).toEqual(heuristicDraft(events));
  });

  it('recovers each synthetic persona’s defining trait', () => {
    const tech = scoreEvents(simulate(0, 40)).slice(0, 5).map((t) => t.label);
    expect(tech).toContain('Burnout / Work Stress');
    const genz = scoreEvents(simulate(1, 40)).slice(0, 6).map((t) => t.label);
    expect(genz.some((l) => /anime|manga|fitness|gym/i.test(l))).toBe(true);
  });

  it('never produces NaN or out-of-range confidences, even with only dislikes', () => {
    const cases = [
      [],
      [ev({ caption: 'burnout at work', interaction: 'dislike' })],
      [ev({ caption: 'burnout at work', interaction: 'dislike' }), ev({ caption: 'hiking trail', interaction: 'like' })],
      simulate(0, 60),
    ];
    for (const events of cases) {
      for (const t of scoreEvents(events)) {
        expect(Number.isFinite(t.confidence)).toBe(true);
        expect(t.confidence).toBeGreaterThan(0);
        expect(t.confidence).toBeLessThanOrEqual(0.97);
      }
    }
  });

  it('treats dislikes as suppression, not interest', () => {
    const liked = scoreEvents([ev({ caption: 'hiking trail', interaction: 'like' }), ev({ caption: 'anime recap', interaction: 'like' })]);
    expect(liked.map((t) => t.label)).toEqual(expect.arrayContaining(['Outdoors & Hiking']));
    const disliked = scoreEvents([ev({ caption: 'hiking trail', interaction: 'dislike' }), ev({ caption: 'anime recap', interaction: 'like' })]);
    expect(disliked.map((t) => t.label)).not.toContain('Outdoors & Hiking');
  });

  it('weights sped-up and highlighted items above the same item at 1× without engagement', () => {
    const base = [ev({ caption: 'anime recap' }), ev({ caption: 'hiking trail', dwellMs: 2000 })];
    const fast = [ev({ caption: 'anime recap' }), ev({ caption: 'hiking trail', dwellMs: 2000, playbackRate: 2 })];
    const conf = (events: typeof base) => scoreEvents(events).find((t) => t.label === 'Outdoors & Hiking')?.confidence ?? 0;
    expect(conf(fast)).toBeGreaterThan(conf(base));
    const highlighted = [ev({ caption: 'anime recap' }), ev({ caption: 'hiking trail', dwellMs: 2000, textSelected: true })];
    expect(conf(highlighted)).toBeGreaterThan(conf(base));
  });

  it('gives sponsored items a commercial floor even at low attention', () => {
    const tags = scoreEvents([ev({ caption: 'New trail runners', sponsored: true, advertiser: 'REI', dwellMs: 300, hashtags: ['outdoors'] })]);
    expect(tags.some((t) => t.category === 'commercial')).toBe(true);
  });
});
