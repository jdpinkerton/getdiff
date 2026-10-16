import { describe, expect, it } from 'vitest';
import { extractJson, normalizeLlmProfile } from '@/ai/normalize';
import { heuristicDraft } from '@/ai/engines/heuristic';
import { simulate } from './helpers';

const fallback = heuristicDraft(simulate(0, 20));

describe('LLM output normalization', () => {
  it('recovers JSON wrapped in prose and code fences', () => {
    const j = extractJson('Sure! Here is the profile:\n```json\n{"ageRange":"25-34","interests":[]}\n```\nHope that helps.');
    expect(j.ageRange).toBe('25-34');
  });

  it('throws when there is no JSON object', () => {
    expect(() => extractJson('I cannot help with that.')).toThrow();
    expect(() => extractJson('[1,2,3]')).toThrow();
  });

  it('converts percentages, clamps confidences, defaults bad categories, and fills gaps from the fallback', () => {
    const p = normalizeLlmProfile(
      {
        ageRange: 'unknown',
        interests: [
          { label: 'Hiking', category: 'interest', confidence: 87 },
          { label: 'Weird', category: 'not-a-category', confidence: '0.4' },
          { label: '', confidence: 1 },
          { label: 'Too sure', confidence: 4.2 },
        ],
      } as never,
      fallback,
    );
    expect(p.demographics.ageRange).toBe(fallback.demographics.ageRange);
    const byLabel = Object.fromEntries(p.tags.map((t) => [t.label, t]));
    expect(byLabel.Hiking.confidence).toBe(0.87);
    expect(byLabel.Weird.category).toBe('interest');
    expect(byLabel.Weird.confidence).toBe(0.4);
    expect(byLabel['Too sure'].confidence).toBe(0.04);
    expect(p.tags.find((t) => t.label === '')).toBeUndefined();
    expect(p.summary).toBe(fallback.summary);
  });

  it('keeps the heuristic tags when the model returns none', () => {
    expect(normalizeLlmProfile({} as never, fallback).tags).toEqual(fallback.tags);
  });
});
