import type { InferredTag, TagCategory } from '@/shared/types';
import type { ProfileDraft } from './engine';
import type { LlmProfileJson } from './prompts';

/**
 * Turns untrusted LLM text into a validated ProfileDraft. Small on-device
 * models often wrap JSON in prose or code fences, omit fields or emit
 * confidences as percentages — this handles all of that, filling gaps from
 * the heuristic draft. Throws if no JSON object can be recovered.
 */

const CATEGORIES: TagCategory[] = ['interest', 'demographic', 'psychographic', 'commercial'];

export function extractJson(text: string): LlmProfileJson {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('LLM returned no JSON object');
  const parsed: unknown = JSON.parse(cleaned.slice(start, end + 1));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('LLM JSON was not an object');
  }
  return parsed as LlmProfileJson;
}

const str = (v: unknown, fallback: string): string => {
  if (typeof v !== 'string') return fallback;
  const s = v.trim();
  return s && s.toLowerCase() !== 'unknown' ? s.slice(0, 120) : fallback;
};

const strArr = (v: unknown, fallback: string[]): string[] => {
  if (!Array.isArray(v)) return fallback;
  const out = v.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((s) => s.trim().slice(0, 80));
  return out.length ? [...new Set(out)].slice(0, 6) : fallback;
};

function normConfidence(v: unknown): number {
  let n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN;
  if (!Number.isFinite(n)) return 0.5;
  if (n > 1) n = n / 100; // model answered in percent
  return Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;
}

function normTags(v: unknown): InferredTag[] {
  if (!Array.isArray(v)) return [];
  const tags: InferredTag[] = [];
  for (const raw of v) {
    if (typeof raw !== 'object' || raw === null) continue;
    const r = raw as Record<string, unknown>;
    const label = str(r.label, '');
    if (!label) continue;
    const category = CATEGORIES.includes(r.category as TagCategory) ? (r.category as TagCategory) : 'interest';
    tags.push({ label, category, confidence: normConfidence(r.confidence), evidence: strArr(r.evidence, []).slice(0, 4) });
  }
  return tags.sort((a, b) => b.confidence - a.confidence).slice(0, 16);
}

export function normalizeLlmProfile(json: LlmProfileJson, fallback: ProfileDraft): ProfileDraft {
  const fd = fallback.demographics;
  const llmTags = normTags(json.interests);
  return {
    demographics: {
      ageRange: str(json.ageRange, fd.ageRange),
      gender: str(json.gender, fd.gender),
      location: str(json.location, fd.location),
      lifeStage: str(json.lifeStage, fd.lifeStage),
      incomeBracket: str(json.incomeBracket, fd.incomeBracket),
    },
    psychographics: {
      emotionalState: str(json.emotionalState, fallback.psychographics.emotionalState),
      traits: strArr(json.traits, fallback.psychographics.traits),
      vulnerabilities: strArr(json.vulnerabilities, fallback.psychographics.vulnerabilities),
    },
    commercial: {
      segments: strArr(json.commercialSegments, fallback.commercial.segments),
      advertiserCategories: strArr(json.advertiserCategories, fallback.commercial.advertiserCategories),
    },
    tags: llmTags.length ? llmTags : fallback.tags,
    summary: str(json.summary, fallback.summary).slice(0, 600),
  };
}
