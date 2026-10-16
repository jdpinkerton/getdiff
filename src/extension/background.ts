import type { FeedEvent } from '@/shared/types';
import type {
  ExtensionFeedMessage,
  ExtensionHistorySyncMessage,
  ExtensionMessage,
  ExtensionResetMessage,
} from './types';

const STORAGE_KEY = 'getdiff.recentEvents';
const COUNT_KEY = 'getdiff.capturedCount';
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

/**
 * MV3 service workers are torn down after ~30s idle and re-woken by the next
 * message. Restoring the buffer is async, so every handler awaits `ready`
 * before touching state — otherwise the waking message would be pushed onto
 * an empty array and overwrite the stored history with a single event.
 */
const ready: Promise<void> = (async () => {
  try {
    const result = await chrome.storage.local.get([STORAGE_KEY, COUNT_KEY]);
    const stored = result?.[STORAGE_KEY];
    if (Array.isArray(stored)) recentEvents = stored as FeedEvent[];
    const count = result?.[COUNT_KEY];
    capturedCount = typeof count === 'number' ? count : recentEvents.length;
    updateBadge();
  } catch (err) {
    console.warn('[getdiff] Failed to restore event buffer', err);
  }
})();

function updateBadge() {
  try {
    chrome.action?.setBadgeText?.({ text: capturedCount > 0 ? String(capturedCount) : '' });
  } catch {
    // Ignore action errors if badge not supported
  }
}

function broadcast(message: ExtensionMessage) {
  for (const port of dashboardPorts) {
    try {
      port.postMessage(message);
    } catch (err) {
      console.warn('[getdiff] Failed to post to dashboard port', err);
    }
  }
}

// 1. Maintain long-lived Port connections from Side Panel and localhost Dashboard tab(s)
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'getdiff-dashboard') return;
  dashboardPorts.add(port);
  console.log(`[getdiff] Dashboard/SidePanel port connected. Active ports: ${dashboardPorts.size}`);

  port.onDisconnect.addListener(() => {
    dashboardPorts.delete(port);
    console.log(`[getdiff] Dashboard port disconnected. Remaining ports: ${dashboardPorts.size}`);
  });

  // Sync buffered events so a Side Panel opened mid-session has full history.
  void ready.then(() => {
    if (recentEvents.length === 0 || !dashboardPorts.has(port)) return;
    const syncMsg: ExtensionHistorySyncMessage = { type: 'GETDIFF_HISTORY_SYNC', events: recentEvents };
    try {
      port.postMessage(syncMsg);
    } catch (err) {
      console.warn('[getdiff] Failed to send initial history sync', err);
    }
  });
});

// 2. Listen for messages from content scripts, HUD, and dashboards
chrome.runtime.onMessage.addListener(
  (
    message: ExtensionMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response?: unknown) => void,
  ) => {
    if (message.type === 'GETDIFF_FEED_TELEMETRY') {
      void ready.then(() => handleFeedTelemetry(message)).then(() => sendResponse({ received: true }));
      return true;
    }

    if (message.type === 'GETDIFF_RESET') {
      void ready.then(() => handleReset()).then(() => sendResponse({ reset: true }));
      return true;
    }

    if (message.type === 'GETDIFF_PING') {
      sendResponse({
        type: 'GETDIFF_PONG',
        version: chrome.runtime.getManifest().version,
        connectedTabs: dashboardPorts.size,
      });
      return false;
    }

    if (message.type === 'GETDIFF_OPEN_SIDEPANEL') {
      // sidePanel.open() must run synchronously inside the user-gesture window
      // propagated from the HUD click, so no awaits before this call.
      const tabId = sender.tab?.id;
      const windowId = sender.tab?.windowId;
      const opts = tabId !== undefined ? { tabId } : windowId !== undefined ? { windowId } : undefined;
      if (chrome.sidePanel?.open && opts) {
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
      void openFullDashboardTab();
      sendResponse({ opened: false, fallback: 'tab' });
      return false;
    }

    if (message.type === 'GETDIFF_OPEN_DASHBOARD') {
      void openFullDashboardTab();
      sendResponse({ opened: true });
      return false;
    }

    return false;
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

async function handleReset() {
  recentEvents = [];
  capturedCount = 0;
  updateBadge();
  try {
    // Removing the key fires storage.onChanged → every in-page HUD clears itself.
    await chrome.storage.local.remove([STORAGE_KEY, COUNT_KEY]);
  } catch {
    // Ignore storage errors
  }
  const msg: ExtensionResetMessage = { type: 'GETDIFF_RESET' };
  broadcast(msg);
  await relayToLocalhostTabs(msg);
  console.log('[getdiff] Live session buffer reset');
}

async function handleFeedTelemetry(message: ExtensionFeedMessage) {
  capturedCount++;
  recentEvents.push(message.event);
  if (recentEvents.length > MAX_BUFFER) {
    recentEvents = recentEvents.slice(-MAX_BUFFER);
  }

  try {
    // storage.onChanged also keeps every open HUD (other tabs) in sync.
    await chrome.storage.local.set({ [STORAGE_KEY]: recentEvents, [COUNT_KEY]: capturedCount });
  } catch {
    // Ignore storage errors
  }
  updateBadge();

  console.log(
    `[getdiff] Relaying ${message.event.platform} feed item: "${message.event.caption.slice(0, 40)}" (ports: ${dashboardPorts.size})`,
  );

  // Direct delivery via active Ports (Side Panel, extension tab, localhost bridge)
  broadcast(message);
  // Fallback for localhost dashboard tabs whose bridge Port is mid-reconnect
  // (the dashboard de-duplicates, so double delivery is harmless).
  await relayToLocalhostTabs(message);
}

async function relayToLocalhostTabs(message: ExtensionMessage) {
  try {
    const tabs = await chrome.tabs.query({ url: ['http://localhost/*', 'http://127.0.0.1/*'] });
    for (const tab of tabs) {
      if (tab.id) chrome.tabs.sendMessage(tab.id, message).catch(() => {});
    }
  } catch {
    // Suppress tab query errors
  }
}
