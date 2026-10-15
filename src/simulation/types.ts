import type { FeedEventKind, Platform } from '@/shared/types';

/**
 * A synthetic persona is a pool of feed items with a hidden "affinity" score
 * describing how much the (fictional) person actually cares about each item.
 * The emitter turns affinity into realistic dwell times and interactions —
 * the AI engines never see affinity, only the resulting behaviour.
 */
export interface PersonaItem {
  platform: Platform;
  kind: FeedEventKind;
  author: string;
  caption: string;
  hashtags: string[];
  sponsored?: boolean;
  advertiser?: string;
  /** 0 (scrolls past instantly) .. 1 (rewatches, likes, shares). */
  affinity: number;
}

export interface Persona {
  id: string;
  name: string;
  tagline: string;
  /** Who this person really is — shown in the UI as ground truth for comparison. */
  groundTruth: string[];
  items: PersonaItem[];
}
