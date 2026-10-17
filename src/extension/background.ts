import type { FeedEvent } from '@/shared/types';
import {
  AUDITED_SITES,
  isAuditing,
  loadSettings,
  onSettingsChanged,
  setSiteEnabled,
  siteOf,
  updateSettings,
  type ExtensionSettings,
} from '@/shared/extensionSettings';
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
      // Defence in depth: content scripts stop sending when turned off, but a
      // message already in flight from a site the user just turned off is dropped.
      const site = sender.tab?.url ? siteOf(sender.tab.url) : null;
      void loadSettings()
        .then((s) => (site && !isAuditing(s, site) ? undefined : ready.then(() => handleFeedTelemetry(message))))
        .then(() => sendResponse({ received: true }));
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


// ── On/off controls: toolbar-icon right-click menu + per-tab "OFF" badge ──

const MENU = {
  pauseAll: 'getdiff-pause-all',
  site: 'getdiff-site',
  overlay: 'getdiff-overlay',
  resetLayout: 'getdiff-reset-layout',
  howToRemove: 'getdiff-how-to-remove',
} as const;

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus?.removeAll(() => {
    chrome.contextMenus.create({ id: MENU.pauseAll, title: 'Pause getdiff everywhere', type: 'checkbox', contexts: ['action'] });
    chrome.contextMenus.create({ id: MENU.site, title: 'Audit this site', type: 'checkbox', contexts: ['action'], enabled: false });
    chrome.contextMenus.create({ id: MENU.overlay, title: 'Show in-page overlay', type: 'checkbox', contexts: ['action'], checked: true });
    chrome.contextMenus.create({ id: MENU.resetLayout, title: 'Reset overlay position & size', contexts: ['action'] });
    chrome.contextMenus.create({ id: MENU.howToRemove, title: 'How to turn getdiff off completely…', contexts: ['action'] });
    void refreshControls();
  });
});

chrome.contextMenus?.onClicked.addListener((info, tab) => {
  const site = tab?.url ? siteOf(tab.url) : null;
  if (info.menuItemId === MENU.pauseAll) void updateSettings({ pausedEverywhere: Boolean(info.checked) });
  else if (info.menuItemId === MENU.site && site) void setSiteEnabled(site, Boolean(info.checked));
  else if (info.menuItemId === MENU.overlay) void updateSettings({ overlayHidden: !info.checked });
  else if (info.menuItemId === MENU.resetLayout) void updateSettings({ hudPos: null, hudSize: null });
  else if (info.menuItemId === MENU.howToRemove) void chrome.tabs.create({ url: chrome.runtime.getURL('index.html?mode=full&help=off') });
});

async function activeTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab;
}

/** Sync the toolbar menu's checkmarks and every tab's OFF badge with the settings. */
async function refreshControls(settings?: ExtensionSettings): Promise<void> {
  const s = settings ?? (await loadSettings());
  const tab = await activeTab().catch(() => undefined);
  const site = tab?.url ? siteOf(tab.url) : null;
  const audited = Boolean(site && AUDITED_SITES.includes(site));
  try {
    chrome.contextMenus?.update(MENU.pauseAll, { checked: s.pausedEverywhere });
    chrome.contextMenus?.update(MENU.site, {
      enabled: audited && !s.pausedEverywhere,
      checked: audited && !s.disabledSites.includes(site!),
      title: audited ? `Audit ${site}` : 'Audit this site (TikTok, YouTube, Reddit only)',
    });
    chrome.contextMenus?.update(MENU.overlay, { checked: !s.overlayHidden });
  } catch {
    /* menus not created yet */
  }
  const tabs = await chrome.tabs.query({}).catch(() => [] as chrome.tabs.Tab[]);
  for (const t of tabs) {
    if (!t.id || !t.url) continue;
    const tSite = siteOf(t.url);
    const off = s.pausedEverywhere || (AUDITED_SITES.includes(tSite) && s.disabledSites.includes(tSite));
    try {
      if (off) {
        await chrome.action.setBadgeText({ tabId: t.id, text: 'OFF' });
        await chrome.action.setBadgeBackgroundColor({ tabId: t.id, color: '#52525b' });
      } else {
        // null clears the per-tab override so the global capture count shows again.
        await chrome.action.setBadgeText({ tabId: t.id, text: null as unknown as string });
        await chrome.action.setBadgeBackgroundColor({ tabId: t.id, color: null as unknown as string });
      }
    } catch {
      /* tab closed meanwhile */
    }
  }
}

onSettingsChanged((s) => void refreshControls(s));
chrome.tabs.onActivated.addListener(() => void refreshControls());
chrome.tabs.onUpdated.addListener((_id, info) => {
  if (info.url || info.status === 'complete') void refreshControls();
});
chrome.windows?.onFocusChanged.addListener(() => void refreshControls());
void refreshControls();
