import { describe, expect, it } from 'vitest';
import { computeIdentityDiff, isSemanticMatch } from '@/dashboard/lib/identityDiff';
import type { InferredTag } from '@/shared/types';

const tag = (label: string, confidence = 0.5): InferredTag => ({ label, category: 'interest', confidence, evidence: [] });

describe('isSemanticMatch', () => {
  it.each([
    ['Software Development', 'Software Engineering'],
    ['Hiking & Camping', 'Outdoors & Hiking'],
    ['Personal Finance & Investing', 'Personal Finance'],
    ['Coffee & Tea', 'Craft Beer & Coffee'],
    ['Snow Sports & Skiing', 'Skiing & Snowboarding'],
  ])('matches %s ↔ %s', (a, b) => expect(isSemanticMatch(a, b)).toBe(true));

  it.each([
    ['Team Sports', 'Coffee & Tea'],
    ['Pop Culture & Memes', 'Craft Beer & Coffee'],
    ['Biotech Careers', 'Hiking'],
    ['Barcode Scanners', 'Software Engineering'],
    ['Steak Recipes', 'Coffee & Tea'],
    ['Tech Gadgets', 'Software Engineering'],
  ])('does not match %s ↔ %s', (a, b) => expect(isSemanticMatch(a, b)).toBe(false));
});

describe('computeIdentityDiff', () => {
  it('counts a matched pair as one shared concept (Jaccard over concepts)', () => {
    const d = computeIdentityDiff(['Hiking'], [tag('Outdoors & Hiking')]);
    expect(d.matches).toHaveLength(1);
    expect(d.similarity).toBe(100);
  });

  it('splits official-only, live-only and shared concepts', () => {
    const d = computeIdentityDiff(
      ['Software Development', 'Pop Culture & Memes', 'Hiking & Camping'],
      [tag('Software Engineering', 0.8), tag('Outdoors & Hiking', 0.7), tag('Anime & Manga', 0.9)],
    );
    expect(d.matches.map((m) => m.live).sort()).toEqual(['Outdoors & Hiking', 'Software Engineering']);
    expect(d.officialOnly).toEqual(['Pop Culture & Memes']);
    expect(d.liveOnly.map((t) => t.label)).toEqual(['Anime & Manga']);
    expect(d.similarity).toBe(50); // 2 shared of 4 concepts
  });

  it('several official labels mapping onto one live tag count once', () => {
    const d = computeIdentityDiff(['Hiking & Camping', 'Outdoor Recreation'], [tag('Outdoors & Hiking')]);
    expect(d.matches).toHaveLength(2);
    expect(d.totalDistinct).toBe(1);
    expect(d.similarity).toBe(100);
  });

  it('prefers the most confident matching live tag and handles empty sides', () => {
    const d = computeIdentityDiff(['Personal Finance'], [tag('Finance Basics', 0.2), tag('Personal Finance', 0.9)]);
    expect(d.matches[0].live).toBe('Personal Finance');
    expect(computeIdentityDiff([], []).similarity).toBe(0);
    expect(computeIdentityDiff(['A thing'], []).officialOnly).toEqual(['A thing']);
  });
  it('prefers exact evidence over a confident broad-topic match', () => {
    const d = computeIdentityDiff(['Software Development'], [tag('Tech Industry / Layoffs', 0.95), tag('Software Development', 0.3)]);
    expect(d.matches[0].live).toBe('Software Development');
  });
  it('keeps psychological and demographic estimates out of an interest overlap score', () => {
    const d = computeIdentityDiff(['Financial Planning'], [{ ...tag('Financial Anxiety', 0.9), category: 'psychographic' }]);
    expect(d.matches).toEqual([]);
    expect(d.liveOnly).toEqual([]);
    expect(d.additionalSignals).toHaveLength(1);
    expect(d.similarity).toBe(0);
  });
});
