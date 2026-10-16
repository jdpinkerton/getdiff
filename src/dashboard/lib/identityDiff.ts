import type { InferredTag } from '@/shared/types';

/**
 * Pure comparison logic behind the Identity Diff view: what a platform admits
 * in its export (official interests) vs. what the live profiler inferred.
 */

/** Lower-case word tokens; '&', '/', punctuation and hyphens all separate words. */
export function tokens(label: string): string[] {
  return label
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1);
}

/** Crude stemmer: enough to equate "Outdoors"/"outdoor", "Investing"/"investment", "Gaming"/"games". */
function stem(t: string): string {
  return t.replace(/(ments?|ings?|ers?|ies|es|s)$/, '') || t;
}

// Topic clusters: two labels match if each has a whole word from the same cluster.
const CLUSTERS: string[][] = [
  ['software', 'coding', 'code', 'programming', 'programmer', 'developer', 'development', 'engineering', 'tech', 'technology', 'techtok'],
  ['hiking', 'hike', 'camping', 'camp', 'outdoor', 'outdoors', 'trail', 'trails', 'mountain', 'mountains', 'backpacking'],
  ['finance', 'financial', 'investing', 'investment', 'money', 'stocks', '401k', 'budgeting', 'saving'],
  ['skiing', 'ski', 'snowboard', 'snowboarding', 'snowsports'],
  ['fitness', 'gym', 'workout', 'workouts', 'lifting', 'calisthenics', 'bodybuilding'],
  ['anime', 'manga', 'otaku', 'webtoon', 'webtoons'],
  ['beer', 'craftbeer', 'brewery', 'breweries'],
  ['coffee', 'espresso', 'cafe'],
  ['mindfulness', 'meditation', 'mentalhealth', 'mental', 'therapy', 'wellness', 'wellbeing'],
  ['career', 'careers', 'jobs', 'job', 'upskilling', 'certification'],
  ['travel', 'traveling', 'travelling', 'vacation', 'trips'],
  ['gaming', 'games', 'videogames', 'esports'],
  ['fashion', 'apparel', 'clothing', 'style', 'ootd'],
  ['beauty', 'makeup', 'skincare', 'cosmetics'],
  ['food', 'cooking', 'recipes', 'baking', 'mealprep'],
];
const CLUSTER_SETS = CLUSTERS.map((c) => new Set(c));

export function isSemanticMatch(official: string, live: string): boolean {
  const o = tokens(official);
  const l = tokens(live);
  if (!o.length || !l.length) return false;
  if (o.join(' ') === l.join(' ')) return true;

  // Shared meaningful word (stemmed), e.g. "Personal Finance" ↔ "Finance & Investing".
  const STOP = new Set(['and', 'the', 'of', 'for', 'in', 'on', 'market', 'interest', 'interests', 'general', 'other', 'lives', 'culture', 'content']);
  const ls = new Set(l.filter((t) => !STOP.has(t)).map(stem));
  if (o.some((t) => !STOP.has(t) && ls.has(stem(t)))) return true;

  // Same topic cluster, whole words only (so "Team Sports" never matches "Tea").
  return CLUSTER_SETS.some((c) => o.some((t) => c.has(t)) && l.some((t) => c.has(t)));
}

export interface IdentityDiff {
  matches: Array<{ official: string; live: string; confidence: number }>;
  officialOnly: string[];
  liveOnly: InferredTag[];
  /** matched pairs ÷ distinct concepts (each matched pair counts once). 0–100. */
  similarity: number;
  totalDistinct: number;
}

export function computeIdentityDiff(officialInterests: string[], liveTags: InferredTag[]): IdentityDiff {
  const official = [...new Set(officialInterests.map((s) => s.trim()).filter(Boolean))];
  const matches: IdentityDiff['matches'] = [];
  const officialOnly: string[] = [];
  const matchedLive = new Set<string>();

  for (const off of official) {
    // Prefer the most confident live tag that matches.
    const match = [...liveTags].sort((a, b) => b.confidence - a.confidence).find((l) => isSemanticMatch(off, l.label));
    if (match) {
      matches.push({ official: off, live: match.label, confidence: match.confidence });
      matchedLive.add(match.label);
    } else {
      officialOnly.push(off);
    }
  }

  const liveOnly = liveTags.filter((t) => !matchedLive.has(t.label));
  // A matched pair is one shared concept, however many official labels map onto it.
  const sharedConcepts = matchedLive.size;
  const totalDistinct = sharedConcepts + officialOnly.length + liveOnly.length;
  const similarity = totalDistinct > 0 ? Math.round((sharedConcepts / totalDistinct) * 100) : 0;

  return { matches, officialOnly, liveOnly, similarity, totalDistinct };
}
