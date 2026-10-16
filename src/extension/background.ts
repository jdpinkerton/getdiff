import type { FeedEvent } from '@/shared/types';
import type { ExtensionFeedMessage, ExtensionHistorySyncMessage, ExtensionMessage } from './types';

const STORAGE_KEY = 'getdiff.recentEvents';
const MAX_BUFFER = 150;

let capturedCount = 0;
let recentEvents: FeedEvent[] = [];
const dashboardPorts = new Set<chrome.runtime.Port>();

console.log('[getdiff] Background service worker initialized');

// Set badge style & enable Side Panel on toolbar action click
chrome.action?.setBadgeBackgroundColor?.({ color: '#22c55e' });
chrome.sidePanel
  ?.setPanelBehavior?.({ openPanelOnActionClick: true })
  .catch((err: unknown) => console.warn('[getdiff] sidePanel behavior error:', err));

// Restore buffered events from chrome.storage.local on service worker wake
chrome.storage?.local?.get([STORAGE_KEY], (result) => {
  const stored = result?.[STORAGE_KEY];
  if (Array.isArray(stored)) {
    recentEvents = stored as FeedEvent[];
    capturedCount = recentEvents.length;
    if (capturedCount > 0) {
      chrome.action?.setBadgeText?.({ text: String(capturedCount) });
    }
  }
});

// 1. Maintain long-lived Port connections from Side Panel and localhost Dashboard tab(s)
chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'getdiff-dashboard') {
    dashboardPorts.add(port);
    console.log(`[getdiff] Dashboard/SidePanel port connected. Active ports: ${dashboardPorts.size}`);

    // Immediately sync any buffered events so newly opened Side Panels have full history
    if (recentEvents.length > 0) {
      const syncMsg: ExtensionHistorySyncMessage = {
        type: 'GETDIFF_HISTORY_SYNC',
        events: recentEvents,
      };
      try {
        port.postMessage(syncMsg);
      } catch (err) {
        console.warn('[getdiff] Failed to send initial history sync', err);
      }
    }

    port.onDisconnect.addListener(() => {
      dashboardPorts.delete(port);
      console.log(`[getdiff] Dashboard port disconnected. Remaining ports: ${dashboardPorts.size}`);
    });
  }
});

// 2. Listen for messages from content scripts & HUD
chrome.runtime.onMessage.addListener(
  (
    message: ExtensionMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response?: unknown) => void,
  ) => {
    if (message.type === 'GETDIFF_FEED_TELEMETRY') {
      void handleFeedTelemetry(message);
      sendResponse({ received: true });
      return true;
    }

    if (message.type === 'GETDIFF_PING') {
      sendResponse({
        type: 'GETDIFF_PONG',
        version: chrome.runtime.getManifest().version,
        connectedTabs: dashboardPorts.size,
      });
      return true;
    }

    if (message.type === 'GETDIFF_OPEN_SIDEPANEL') {
      const tabId = sender.tab?.id;
      const windowId = sender.tab?.windowId;
      if (chrome.sidePanel?.open) {
        const opts = tabId ? { tabId } : windowId ? { windowId } : undefined;
        if (opts) {
          chrome.sidePanel
            .open(opts)
            .then(() => sendResponse({ opened: true }))
            .catch((err: unknown) => {
              console.warn('[getdiff] sidePanel.open failed, opening tab instead:', err);
              void openFullDashboardTab();
              sendResponse({ opened: false, fallback: 'tab' });
            });
          return true;
        }
      }
      void openFullDashboardTab();
      sendResponse({ opened: false, fallback: 'tab' });
      return true;
    }

    if (message.type === 'GETDIFF_OPEN_DASHBOARD') {
      void openFullDashboardTab();
      sendResponse({ opened: true });
      return true;
    }
  },
);

async function openFullDashboardTab() {
  try {
    const extUrl = chrome.runtime.getURL('index.html?mode=full');
    const tabs = await chrome.tabs.query({});
    const existing = tabs.find(
      (t) =>
        t.url &&
        (t.url.startsWith(extUrl) ||
          t.url.includes('localhost:5173') ||
          t.url.includes('127.0.0.1:5173')),
    );
    if (existing?.id) {
      await chrome.tabs.update(existing.id, { active: true });
      if (existing.windowId) {
        await chrome.windows.update(existing.windowId, { focused: true });
      }
      return;
    }
    await chrome.tabs.create({ url: extUrl });
  } catch (err) {
    console.warn('[getdiff] Failed to open full dashboard tab', err);
  }
}

async function handleFeedTelemetry(message: ExtensionFeedMessage) {
  capturedCount++;
  recentEvents.push(message.event);
  if (recentEvents.length > MAX_BUFFER) {
    recentEvents = recentEvents.slice(-MAX_BUFFER);
  }

  try {
    chrome.storage?.local?.set?.({ [STORAGE_KEY]: recentEvents });
  } catch {
    // Ignore storage errors
  }

  try {
    chrome.action?.setBadgeText?.({ text: String(capturedCount) });
  } catch {
    // Ignore action errors if badge not supported
  }

  console.log(
    `[getdiff] Relaying ${message.event.platform} feed item: "${message.event.caption.slice(0, 40)}" (ports: ${dashboardPorts.size})`,
  );

  // Direct delivery via active Ports (Side Panel + localhost bridge)
  for (const port of dashboardPorts) {
    try {
      port.postMessage(message);
    } catch (err) {
      console.warn('[getdiff] Failed to post to dashboard port', err);
    }
  }

  // Secondary fallback: query tabs matching localhost
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (tab.id && tab.url && (tab.url.includes('localhost') || tab.url.includes('127.0.0.1'))) {
        chrome.tabs.sendMessage(tab.id, message).catch(() => {});
      }
    }
  } catch {
    // Suppress tab query errors
  }
}
