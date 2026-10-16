import type { ExtensionMessage } from '../types';

/**
 * Bridge script injected into the getdiff Dashboard tab.
 * Bridges messages between the Chrome extension background runtime and the
 * web page's React application via window.postMessage.
 */

console.log('[getdiff] Dashboard bridge content script initialized');

let port: chrome.runtime.Port | null = null;

function connectPort() {
  try {
    port = chrome.runtime.connect({ name: 'getdiff-dashboard' });
    console.log('[getdiff] Bridge connected to extension background service worker via Port');

    port.onMessage.addListener((message: ExtensionMessage) => {
      if (message.type === 'GETDIFF_FEED_TELEMETRY') {
        console.log(`[getdiff] Bridge forwarding ${message.event.platform} event to page:`, message.event.caption);
        window.postMessage(message, '*');
      } else if (message.type === 'GETDIFF_HISTORY_SYNC') {
        console.log(`[getdiff] Bridge forwarding ${message.events.length} buffered events to page`);
        window.postMessage(message, '*');
      } else if (message.type === 'GETDIFF_RESET') {
        window.postMessage(message, '*');
      }
    });

    port.onDisconnect.addListener(() => {
      console.log('[getdiff] Bridge port disconnected, reconnecting in 1s…');
      port = null;
      setTimeout(connectPort, 1000);
    });
  } catch (err) {
    console.warn('[getdiff] Bridge port connection failed', err);
    setTimeout(connectPort, 2000);
  }
}

connectPort();

// Also listen for one-off runtime messages as a fallback
chrome.runtime.onMessage.addListener((message: ExtensionMessage) => {
  if (message.type === 'GETDIFF_FEED_TELEMETRY' || message.type === 'GETDIFF_RESET') {
    window.postMessage(message, '*');
  }
});

// Announce extension presence to the page
function announcePresence() {
  window.postMessage(
    {
      type: 'GETDIFF_PONG',
      version: chrome.runtime.getManifest().version,
    },
    '*',
  );
}

window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  if (event.data?.type === 'GETDIFF_PING') {
    announcePresence();
  } else if (event.data?.type === 'GETDIFF_RESET_REQUEST') {
    // Dashboard "Clear Feed" → clear the background buffer + every in-page HUD.
    chrome.runtime.sendMessage({ type: 'GETDIFF_RESET' }).catch(() => {});
  }
});

// Announce immediately on script load
announcePresence();
