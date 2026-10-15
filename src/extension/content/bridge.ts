import type { ExtensionMessage } from '../types';

/**
 * Bridge script injected into the getdiff Dashboard tab.
 * Bridges messages between the Chrome extension background runtime and the
 * web page's React application via window.postMessage.
 */

console.log('[getdiff] Dashboard bridge content script initialized');

// 1. Forward incoming feed telemetry from background worker to the dashboard page
chrome.runtime.onMessage.addListener((message: ExtensionMessage) => {
  if (message.type === 'GETDIFF_FEED_TELEMETRY') {
    window.postMessage(message, '*');
  }
});

// 2. Announce extension presence to the page
function announcePresence() {
  window.postMessage(
    {
      type: 'GETDIFF_PONG',
      version: chrome.runtime.getManifest().version,
    },
    '*',
  );
}

// 3. Listen for page pings
window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  if (event.data?.type === 'GETDIFF_PING') {
    announcePresence();
  }
});

// Announce immediately on load
announcePresence();
