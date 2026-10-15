import type { FeedEvent } from '@/shared/types';

export interface ExtensionFeedMessage {
  type: 'GETDIFF_FEED_TELEMETRY';
  event: FeedEvent;
}

export interface ExtensionPingMessage {
  type: 'GETDIFF_PING';
}

export interface ExtensionPongMessage {
  type: 'GETDIFF_PONG';
  version: string;
  connectedTabs: number;
}

export type ExtensionMessage =
  | ExtensionFeedMessage
  | ExtensionPingMessage
  | ExtensionPongMessage;
