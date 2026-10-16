import type { FeedEvent } from '@/shared/types';

export interface ExtensionFeedMessage {
  type: 'GETDIFF_FEED_TELEMETRY';
  event: FeedEvent;
}

export interface ExtensionHistorySyncMessage {
  type: 'GETDIFF_HISTORY_SYNC';
  events: FeedEvent[];
}

export interface ExtensionPingMessage {
  type: 'GETDIFF_PING';
}

export interface ExtensionPongMessage {
  type: 'GETDIFF_PONG';
  version: string;
  connectedTabs: number;
}

export interface ExtensionOpenSidePanelMessage {
  type: 'GETDIFF_OPEN_SIDEPANEL';
}

export interface ExtensionOpenDashboardMessage {
  type: 'GETDIFF_OPEN_DASHBOARD';
}

export type ExtensionMessage =
  | ExtensionFeedMessage
  | ExtensionHistorySyncMessage
  | ExtensionPingMessage
  | ExtensionPongMessage
  | ExtensionOpenSidePanelMessage
  | ExtensionOpenDashboardMessage;
