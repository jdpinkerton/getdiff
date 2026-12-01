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
  ['software', 'coding', 'code', 'programming', 'programmer', 'developer', 'development', 'engineering', 'techtok'],
  ['gadgets', 'gadget', 'devices', 'device', 'electronics', 'hardware'],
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
  return matchScore(official, live) > 0;
}

function matchScore(official: string, live: string): number {
  const o = tokens(official);
  const l = tokens(live);
  if (!o.length || !l.length) return 0;
  if (o.join(' ') === l.join(' ')) return 100;

  // Shared meaningful word (stemmed), e.g. "Personal Finance" ↔ "Finance & Investing".
  const STOP = new Set(['and', 'the', 'of', 'for', 'in', 'on', 'market', 'interest', 'interests', 'general', 'other', 'lives', 'culture', 'content', 'tech', 'technology']);
  const ls = new Set(l.filter((t) => !STOP.has(t)).map(stem));
  const shared = o.filter((t) => !STOP.has(t) && ls.has(stem(t))).length;
  if (shared) return 50 + shared;

  // Same topic cluster, whole words only (so "Team Sports" never matches "Tea").
  return CLUSTER_SETS.some((c) => o.some((t) => c.has(t)) && l.some((t) => c.has(t))) ? 10 : 0;
}

export interface IdentityDiff {
  matches: Array<{ official: string; live: string; confidence: number }>;
  officialOnly: string[];
  liveOnly: InferredTag[];
  additionalSignals: InferredTag[];
  /** matched pairs ÷ distinct concepts (each matched pair counts once). 0–100. */
  similarity: number;
  totalDistinct: number;
}

export function computeIdentityDiff(officialInterests: string[], liveTags: InferredTag[]): IdentityDiff {
  const official = [...new Set(officialInterests.map((s) => s.trim()).filter(Boolean))];
  const matches: IdentityDiff['matches'] = [];
  const officialOnly: string[] = [];
  const matchedLive = new Set<string>();
  const interests = liveTags.filter((tag) => tag.category === 'interest');

  for (const off of official) {
    // Exact wording outranks broad topic similarity; confidence only breaks ties.
    const match = [...interests].sort((a, b) => matchScore(off, b.label) - matchScore(off, a.label) || b.confidence - a.confidence).find((l) => isSemanticMatch(off, l.label));
    if (match) {
      matches.push({ official: off, live: match.label, confidence: match.confidence });
      matchedLive.add(match.label);
    } else {
      officialOnly.push(off);
    }
  }

  const liveOnly = interests.filter((t) => !matchedLive.has(t.label));
  // A matched pair is one shared concept, however many official labels map onto it.
  const sharedConcepts = matchedLive.size;
  const totalDistinct = sharedConcepts + officialOnly.length + liveOnly.length;
  const similarity = totalDistinct > 0 ? Math.round((sharedConcepts / totalDistinct) * 100) : 0;

  return { matches, officialOnly, liveOnly, additionalSignals: liveTags.filter((tag) => tag.category !== 'interest'), similarity, totalDistinct };
}
