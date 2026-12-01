/**
 * Shared domain types for getdiff.
 * These interfaces are the contract between Simulation, the Extension bridge,
 * the AI engines, the GDPR parser and the Dashboard. Keep them framework-free.
 */

export type Platform = 'tiktok' | 'youtube' | 'reddit' | 'instagram';

/** Where a FeedEvent originated. */
export type EventSource = 'simulation' | 'extension';

export type FeedEventKind = 'video' | 'post' | 'ad';

export type Interaction = 'none' | 'like' | 'dislike' | 'comment' | 'share' | 'save' | 'skip';

/**
 * One observed item in a social feed — either synthesized by the simulation
 * or scraped from the DOM by the extension content script (Phase 3).
 */
export interface FeedEvent {
  /** Auto-incremented by IndexedDB. */
  id?: number;
  sessionId: string;
  source: EventSource;
  platform: Platform;
  kind: FeedEventKind;
  /** Epoch ms when the item entered the viewport. */
  ts: number;
  author: string;
  caption: string;
  hashtags: string[];
  /** True if the platform labelled it "Sponsored" / "Ad" / "Promoted". */
  sponsored: boolean;
  advertiser?: string;
  /** How long the item stayed in the viewport (ms). Primary attention signal. */
  dwellMs: number;
  /** Video playback rate if applicable (e.g. 1.0, 1.5, 2.0). */
  playbackRate?: number;
  /** Mouse hover residence over post content in milliseconds (especially for text feeds like Reddit). */
  hoverMs?: number;
  /** Whether the user highlighted text in this post. */
  textSelected?: boolean;
  interaction: Interaction;
}

export type TagCategory = 'interest' | 'demographic' | 'psychographic' | 'commercial';

/** One inferred attribute with confidence and supporting evidence. */
export interface InferredTag {
  label: string;
  category: TagCategory;
  /** 0..1 */
  confidence: number;
  /** Short human-readable evidence snippets (hashtags, advertisers, captions). */
  evidence: string[];
  /** Number of distinct positively weighted feed items, not a probability. */
  supportCount?: number;
}

export type EngineKind = 'heuristic' | 'chrome-ai' | 'webllm';

/** The "shadow profile" the algorithm appears to be targeting right now. */
export interface ShadowProfile {
  id?: number;
  sessionId: string;
  ts: number;
  engine: EngineKind;
  /** Model identifier or engine version string. */
  engineDetail: string;
  basedOnEventCount: number;
  /** Wall-clock inference latency in ms. */
  latencyMs: number;
  demographics: {
    ageRange: string;
    gender: string;
    location: string;
    lifeStage: string;
    incomeBracket: string;
  };
  psychographics: {
    emotionalState: string;
    traits: string[];
    vulnerabilities: string[];
  };
  commercial: {
    segments: string[];
    advertiserCategories: string[];
  };
  tags: InferredTag[];
  /** One-paragraph narrative written from the algorithm's point of view. */
  summary: string;
}

/** Official data from a GDPR/CCPA export. Populated by the parser in Phase 2. */
export interface GdprArchiveSummary {
  id?: number;
  importedAt: number;
  platform: Platform | 'google';
  fileName: string;
  inferredInterests: string[];
  advertisers: string[];
  /** Import coverage, not inferred interests. Optional for older stored archives. */
  importDetails?: {
    filesRead: number;
    filesSkipped: number;
    duplicatesSkipped: number;
    invalidEntries: number;
    formats: string[];
    activityTypes: Array<{ label: string; count: number }>;
    topSources: Array<{ label: string; count: number }>;
  };
  /** 7 (Sun..Sat) x 24 (hour) activity counts. */
  activityHeatmap: number[][];
  stats: {
    totalItemsViewed: number;
    firstActivity?: number;
    lastActivity?: number;
  };
}

/** Key/value app settings persisted locally. */
export interface SettingRow {
  key: string;
  value: unknown;
}
