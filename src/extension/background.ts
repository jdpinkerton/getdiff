import type { ExtensionFeedMessage, ExtensionMessage } from './types';

let capturedCount = 0;
const dashboardPorts = new Set<chrome.runtime.Port>();

console.log('[getdiff] Background service worker initialized');

// Set badge style
chrome.action?.setBadgeBackgroundColor?.({ color: '#22c55e' });

// 1. Maintain long-lived Port connections from dashboard tab(s)
chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'getdiff-dashboard') {
    dashboardPorts.add(port);
    console.log(`[getdiff] Dashboard port connected. Active ports: ${dashboardPorts.size}`);

    port.onDisconnect.addListener(() => {
      dashboardPorts.delete(port);
      console.log(`[getdiff] Dashboard port disconnected. Remaining ports: ${dashboardPorts.size}`);
    });
  }
});

// 2. Listen for messages from content scripts
chrome.runtime.onMessage.addListener(
  (
    message: ExtensionMessage,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response?: unknown) => void,
  ) => {
    if (message.type === 'GETDIFF_FEED_TELEMETRY') {
      handleFeedTelemetry(message);
      sendResponse({ received: true });
      return true;
    }

    if (message.type === 'GETDIFF_PING') {
      sendResponse({ type: 'GETDIFF_PONG', version: chrome.runtime.getManifest().version });
      return true;
    }
  },
);

async function handleFeedTelemetry(message: ExtensionFeedMessage) {
  capturedCount++;
  try {
    chrome.action?.setBadgeText?.({ text: String(capturedCount) });
  } catch {
    // Ignore action errors if badge not supported
  }

  console.log(`[getdiff] Relaying ${message.event.platform} feed item: "${message.event.caption.slice(0, 40)}" (ports: ${dashboardPorts.size})`);

  // Direct delivery via active Ports (100% reliable across ports and origins)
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
