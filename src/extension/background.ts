import type { ExtensionFeedMessage, ExtensionMessage } from './types';

let capturedCount = 0;

console.log('[getdiff] Service worker initialized');

// Set badge style
chrome.action?.setBadgeBackgroundColor?.({ color: '#22c55e' });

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
});

async function handleFeedTelemetry(message: ExtensionFeedMessage) {
  capturedCount++;
  try {
    chrome.action?.setBadgeText?.({ text: String(capturedCount) });
  } catch {
    // Ignore action errors if badge not supported
  }

  // Find all open getdiff dashboard tabs (localhost or 127.0.0.1)
  const dashboardTabs = await chrome.tabs.query({
    url: ['http://localhost:*/*', 'http://127.0.0.1:*/*'],
  });

  for (const tab of dashboardTabs) {
    if (tab.id) {
      chrome.tabs.sendMessage(tab.id, message).catch(() => {
        // Tab might not have bridge injected yet, safely ignore
      });
    }
  }
}
