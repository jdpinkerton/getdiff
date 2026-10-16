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

/**
 * Clears the shared live-session buffer everywhere: background buffer + badge,
 * every in-page HUD (via chrome.storage.onChanged), and every connected
 * dashboard / Side Panel (broadcast over their Ports).
 */
export interface ExtensionResetMessage {
  type: 'GETDIFF_RESET';
}

export type ExtensionMessage =
  | ExtensionResetMessage
  | ExtensionFeedMessage
  | ExtensionHistorySyncMessage
  | ExtensionPingMessage
  | ExtensionPongMessage
  | ExtensionOpenSidePanelMessage
  | ExtensionOpenDashboardMessage;
