import type { FeedEvent } from '@/shared/types';

/**
 * Structured prompts shared by every LLM engine (Chrome Built-in AI + WebLLM).
 * The model is asked to role-play the recommendation algorithm and emit a
 * strict JSON object matching LLM_PROFILE_SCHEMA.
 */

export const SYSTEM_PROMPT = `You are an algorithmic auditor. You reverse-engineer the hidden "shadow profile" that a social media recommendation algorithm has built about a user, based ONLY on the feed items the algorithm chose to show them and how long the user lingered on each.

Rules:
- Long dwell time, text highlighting, and likes/shares/saves are strong positive signals.
- Dislikes and downvotes are explicit negative signals (user objects or rejects this topic).
- Altered playback speed (1.5x, 2x) indicates rapid, intentional content consumption.
- Sponsored ads reveal which commercial segments advertisers bought.
- Infer demographics, psychological state and commercial segments the way an ad-tech system would — be specific and a little unsettling, but ground every claim in the evidence.
- Respond with ONLY a single JSON object, no markdown, no commentary.

JSON shape:
{
  "ageRange": string,
  "gender": string,
  "location": string,
  "lifeStage": string,
  "incomeBracket": string,
  "emotionalState": string,
  "traits": string[],
  "vulnerabilities": string[],
  "commercialSegments": string[],
  "advertiserCategories": string[],
  "interests": [{ "label": string, "category": "interest" | "demographic" | "psychographic" | "commercial", "confidence": number (0-1), "evidence": string[] }],
  "summary": string
}
Use "unknown" when there is no evidence. Keep arrays to at most 6 items and "summary" to 2-3 sentences written in the cold voice of the algorithm ("Subject is...").`;

/** JSON Schema used for constrained decoding where the engine supports it. */
export const LLM_PROFILE_SCHEMA = {
  type: 'object',
  properties: {
    ageRange: { type: 'string' },
    gender: { type: 'string' },
    location: { type: 'string' },
    lifeStage: { type: 'string' },
    incomeBracket: { type: 'string' },
    emotionalState: { type: 'string' },
    traits: { type: 'array', items: { type: 'string' } },
    vulnerabilities: { type: 'array', items: { type: 'string' } },
    commercialSegments: { type: 'array', items: { type: 'string' } },
    advertiserCategories: { type: 'array', items: { type: 'string' } },
    interests: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          category: { type: 'string', enum: ['interest', 'demographic', 'psychographic', 'commercial'] },
          confidence: { type: 'number' },
          evidence: { type: 'array', items: { type: 'string' } },
        },
        required: ['label', 'category', 'confidence', 'evidence'],
      },
    },
    summary: { type: 'string' },
  },
  required: [
    'ageRange', 'gender', 'location', 'lifeStage', 'incomeBracket', 'emotionalState',
    'traits', 'vulnerabilities', 'commercialSegments', 'advertiserCategories', 'interests', 'summary',
  ],
} as const;

/** Raw shape we expect back from an LLM (before normalization). */
export interface LlmProfileJson {
  ageRange?: unknown;
  gender?: unknown;
  location?: unknown;
  lifeStage?: unknown;
  incomeBracket?: unknown;
  emotionalState?: unknown;
  traits?: unknown;
  vulnerabilities?: unknown;
  commercialSegments?: unknown;
  advertiserCategories?: unknown;
  interests?: unknown;
  summary?: unknown;
}

const MAX_EVENTS_IN_PROMPT = 24;

function describeEvent(e: FeedEvent): string {
  const kind = e.sponsored ? `AD${e.advertiser ? ` by ${e.advertiser}` : ''}` : e.kind;
  const action = e.interaction === 'none' ? '' : `, ${e.interaction}`;
  const tags = e.hashtags.length ? ' ' + e.hashtags.map((t) => `#${t}`).join(' ') : '';
  const speed = e.playbackRate && e.playbackRate !== 1.0 ? ` [${e.playbackRate}x speed]` : '';
  const textSignals = [
    e.hoverMs && e.hoverMs > 1000 ? `hovered ${(e.hoverMs / 1000).toFixed(1)}s` : '',
    e.textSelected ? 'highlighted text' : '',
  ].filter(Boolean).join(', ');
  const extra = textSignals ? ` (${textSignals})` : '';
  return `- [${e.platform}][${kind}] dwell ${(e.dwellMs / 1000).toFixed(1)}s${speed}${action}${extra} | @${e.author}: "${e.caption}"${tags}`;
}

/** Builds the user message: a compact digest of the most recent feed events. */
export function buildUserPrompt(events: FeedEvent[], keywordHints: string[]): string {
  const recent = events.slice(-MAX_EVENTS_IN_PROMPT);
  const avgDwell = recent.reduce((s, e) => s + e.dwellMs, 0) / Math.max(1, recent.length);
  const ads = recent.filter((e) => e.sponsored).length;
  const lines = [
    `Feed telemetry: ${events.length} items observed (showing last ${recent.length}). Average dwell ${(avgDwell / 1000).toFixed(1)}s. ${ads} sponsored.`,
    '',
    ...recent.map(describeEvent),
  ];
  if (keywordHints.length) {
    lines.push('', `Deterministic keyword signals (may be incomplete): ${keywordHints.join(', ')}`);
  }
  lines.push('', 'Return the shadow-profile JSON now.');
  return lines.join('\n');
}
