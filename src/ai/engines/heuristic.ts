import type { FeedEvent, InferredTag } from '@/shared/types';
import type { InferenceEngine, InferenceInput, ProfileDraft } from '../engine';
import { DEMOGRAPHIC_HINTS, TAXONOMY } from '../taxonomy';

/**
 * Deterministic fallback engine. Scores the keyword taxonomy against each
 * FeedEvent, weighted by dwell time and interaction. Always available, runs in
 * < 1 ms, and produces the same output for the same input.
 */

const INTERACTION_WEIGHT: Record<FeedEvent['interaction'], number> = {
  none: 1,
  like: 1.5,
  dislike: -1.8,
  comment: 1.8,
  share: 2,
  save: 2.2,
  skip: 0.2,
};

const VULNERABLE = new Set([
  'Burnout / Work Stress',
  'Loneliness / Social Isolation',
  'Body Image Sensitivity',
  'Financial Anxiety',
  'Escapism',
]);

const EMOTION_FOR: Record<string, string> = {
  'Burnout / Work Stress': 'Depleted, restless, seeking relief',
  'Loneliness / Social Isolation': 'Isolated, craving connection',
  'Self-Improvement Drive': 'Aspirational, insecurity-driven motivation',
  'Body Image Sensitivity': 'Self-critical about appearance',
  Escapism: 'Avoidant, seeking comfort content',
  'Financial Anxiety': 'Money-stressed, price-sensitive',
  'Career Change Ideation': 'Dissatisfied, contemplating change',
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Pre-compiled word-boundary regex per rule, plus a squashed form for hashtags. */
const COMPILED = TAXONOMY.map((rule) => ({
  rule,
  patterns: rule.keywords.map((k) => ({
    k,
    re: new RegExp(`(^|[^a-z0-9])${escape(k.toLowerCase())}($|[^a-z0-9])`),
    squashed: k.toLowerCase().replace(/[^a-z0-9]/g, ''),
  })),
}));

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Saturating confidence curve: more evidence → asymptotically 1. */
const toConfidence = (score: number) => 1 - Math.exp(-score / 3);

export function scoreEvents(events: FeedEvent[]): InferredTag[] {
  const scores = new Map<string, { tag: InferredTag; score: number; evidence: Set<string>; items: Set<string> }>();

  for (const e of events) {
    const text = [e.caption, e.author, e.advertiser ?? '', ...e.hashtags].join(' ').toLowerCase();
    // Hashtags glue words together (#sundayscaries) — compare squashed forms.
    const tags = e.hashtags.map(squash);

    // Normalize attention: factor in altered playback speed (2x speed = 2x content consumed per second)
    const playback = e.playbackRate && Number.isFinite(e.playbackRate) && e.playbackRate > 0 ? Math.min(4, e.playbackRate) : 1.0;
    let effectiveMs = Number.isFinite(e.dwellMs) ? Math.max(0, e.dwellMs) * playback : 0;

    // Reading attention signals (Reddit / text posts)
    if (e.hoverMs && Number.isFinite(e.hoverMs) && e.hoverMs > 0) {
      effectiveMs = Math.max(effectiveMs, e.hoverMs * 1.25);
    }
    if (e.textSelected) {
      effectiveMs *= 1.4;
    }

    const dwellFactor = Math.min(3, Math.max(0.15, effectiveMs / 4000));
    const attention = dwellFactor * INTERACTION_WEIGHT[e.interaction];

    for (const { rule, patterns } of COMPILED) {
      const hit = patterns.find(
        (p) => p.re.test(text) || tags.some((t) => t === p.squashed || (p.squashed.length >= 6 && t.includes(p.squashed))),
      );
      if (!hit) continue;
      // Ads are bought regardless of attention: commercial signal has a floor.
      const w = rule.category === 'commercial' && e.sponsored && attention >= 0 ? Math.max(0.5, attention) : attention;
      const entry = scores.get(rule.label) ?? {
        tag: { label: rule.label, category: rule.category, confidence: 0, evidence: [] },
        score: 0,
        evidence: new Set<string>(),
        items: new Set<string>(),
      };
      entry.score += w;
      if (w > 0) entry.items.add(JSON.stringify([e.platform, e.author, e.caption]));
      entry.evidence.add(e.sponsored && e.advertiser ? `ad: ${e.advertiser}` : hit.k);
      scores.set(rule.label, entry);
    }
  }

  const entries = [...scores.values()];
  const maxScore = Math.max(0, ...entries.map((e) => e.score));
  if (maxScore === 0) return [];
  const ceiling = Math.min(0.97, toConfidence(maxScore));

  return entries
    .map(({ tag, score, evidence, items }) => ({
      ...tag,
      // Relative to the strongest signal so tags stay distinguishable as
      // evidence accumulates, capped below certainty.
      confidence: Math.round(Math.min(items.size <= 1 ? 0.35 : items.size === 2 ? 0.55 : items.size < 5 ? 0.75 : items.size < 8 ? 0.9 : 0.97, ceiling * (Math.max(0, score) / maxScore) ** 0.7) * 100) / 100,
      supportCount: items.size,
      evidence: [...evidence].slice(0, 4),
    }))
    .filter((t) => t.confidence >= 0.15)
    .sort((a, b) => b.confidence - a.confidence);
}

export function heuristicDraft(events: FeedEvent[]): ProfileDraft {
  const tags = scoreEvents(events);
  const byCat = (c: InferredTag['category']) => tags.filter((t) => t.category === c);

  const demographics = { ageRange: 'unknown', gender: 'Undetermined', location: 'unknown', lifeStage: 'unknown', incomeBracket: 'unknown' };
  // Apply hints lowest-confidence first so the strongest signal wins conflicts.
  for (const t of [...byCat('demographic')].reverse()) {
    const hint = DEMOGRAPHIC_HINTS[t.label];
    if (hint && (t.supportCount ?? 0) >= 3 && t.confidence >= 0.6) Object.assign(demographics, hint);
  }

  const psych = byCat('psychographic');
  const supportedPsych = psych.filter((t) => (t.supportCount ?? 0) >= 3 && t.confidence >= 0.6);
  const commercial = byCat('commercial');
  const advertisers = [...new Set(events.filter((e) => e.sponsored && e.advertiser).map((e) => e.advertiser as string))];
  const interests = byCat('interest');

  const summary = events.length === 0
    ? 'Insufficient telemetry. Waiting for feed events…'
    : [
        `${events.length} feed impressions observed.`,
        interests.length ? `Content themes: ${interests.slice(0, 3).map((t) => t.label).join(', ')}.` : '',
        supportedPsych[0] ? `Repeated content signal: ${supportedPsych[0].label.toLowerCase()}.` : 'More distinct content is needed before estimating personal attributes.',
        commercial[0] ? `Possible ad themes: ${commercial.slice(0, 2).map((t) => t.label.replace('In-Market: ', '')).join(' + ')}.` : '',
      ].filter(Boolean).join(' ');

  return {
    demographics,
    psychographics: {
      emotionalState: supportedPsych[0] ? `Possible: ${EMOTION_FOR[supportedPsych[0].label] ?? supportedPsych[0].label}` : 'unknown',
      traits: psych.slice(0, 6).map((t) => t.label),
      vulnerabilities: supportedPsych.filter((t) => VULNERABLE.has(t.label)).map((t) => t.label),
    },
    commercial: {
      segments: commercial.slice(0, 6).map((t) => t.label),
      advertiserCategories: advertisers.slice(0, 6),
    },
    tags,
    summary,
  };
}

export class HeuristicEngine implements InferenceEngine {
  readonly kind = 'heuristic' as const;
  readonly label = 'Deterministic';
  readonly detail = 'heuristic-v2-evidence-bounded';

  async checkAvailability() {
    return { availability: 'available' as const };
  }

  async load() {}

  async infer({ events }: InferenceInput): Promise<ProfileDraft> {
    return heuristicDraft(events);
  }

  async dispose() {}
}
