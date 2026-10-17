/**
 * User controls for the browser extension, stored in chrome.storage.local so
 * the background worker, every content script and the Side Panel agree.
 *
 *  - pausedEverywhere: nothing is observed or shown on any site.
 *  - disabledSites:    nothing is observed or shown on these sites (e.g. "tiktok.com").
 *  - overlayHidden:    auditing continues, but the in-page overlay isn't drawn.
 *  - hudPos / hudSize: where the user dragged / how they resized the overlay.
 */
export interface ExtensionSettings {
  pausedEverywhere: boolean;
  disabledSites: string[];
  overlayHidden: boolean;
  hudPos: { left: number; top: number } | null;
  hudSize: { width: number; height: number } | null;
}

export const SETTINGS_KEY = 'getdiff.settings';

export const DEFAULT_SETTINGS: ExtensionSettings = {
  pausedEverywhere: false,
  disabledSites: [],
  overlayHidden: false,
  hudPos: null,
  hudSize: null,
};

/** "www.tiktok.com" / "m.youtube.com" / "old.reddit.com" → "tiktok.com" / "youtube.com" / "reddit.com". */
export function siteOf(hostOrUrl: string): string {
  let host = hostOrUrl;
  try {
    if (hostOrUrl.includes('://')) host = new URL(hostOrUrl).hostname;
  } catch {
    /* treat as hostname */
  }
  const parts = host.toLowerCase().split('.').filter(Boolean);
  return parts.slice(-2).join('.');
}

/** Sites the extension's content scripts run on (see manifest.json). */
export const AUDITED_SITES = ['tiktok.com', 'youtube.com', 'reddit.com'];

export function normalizeSettings(raw: unknown): ExtensionSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<ExtensionSettings>;
  return {
    pausedEverywhere: Boolean(r.pausedEverywhere),
    disabledSites: Array.isArray(r.disabledSites) ? r.disabledSites.filter((s) => typeof s === 'string') : [],
    overlayHidden: Boolean(r.overlayHidden),
    hudPos: r.hudPos && Number.isFinite(r.hudPos.left) && Number.isFinite(r.hudPos.top) ? r.hudPos : null,
    hudSize: r.hudSize && Number.isFinite(r.hudSize.width) && Number.isFinite(r.hudSize.height) ? r.hudSize : null,
  };
}

/** Is getdiff observing this site? */
export function isAuditing(s: ExtensionSettings, site: string): boolean {
  return !s.pausedEverywhere && !s.disabledSites.includes(site);
}

/** Should the in-page overlay be drawn on this site? */
export function showsOverlay(s: ExtensionSettings, site: string): boolean {
  return isAuditing(s, site) && !s.overlayHidden;
}

export function describeState(s: ExtensionSettings, site: string | null): string {
  if (s.pausedEverywhere) return 'Paused everywhere';
  if (site && s.disabledSites.includes(site)) return `Off on ${site}`;
  if (site && AUDITED_SITES.includes(site)) return s.overlayHidden ? `Auditing ${site} · overlay hidden` : `Auditing ${site}`;
  return s.overlayHidden ? 'On · overlay hidden' : 'On';
}

const hasStorage = () => typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);

export async function loadSettings(): Promise<ExtensionSettings> {
  if (!hasStorage()) return { ...DEFAULT_SETTINGS };
  try {
    const res = await chrome.storage.local.get(SETTINGS_KEY);
    return normalizeSettings(res?.[SETTINGS_KEY]);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** Read-modify-write; returns the saved settings. */
export async function updateSettings(
  change: Partial<ExtensionSettings> | ((s: ExtensionSettings) => Partial<ExtensionSettings>),
): Promise<ExtensionSettings> {
  const current = await loadSettings();
  const patch = typeof change === 'function' ? change(current) : change;
  const next = normalizeSettings({ ...current, ...patch });
  if (hasStorage()) {
    try {
      await chrome.storage.local.set({ [SETTINGS_KEY]: next });
    } catch {
      /* extension context gone */
    }
  }
  return next;
}

export function setSiteEnabled(site: string, enabled: boolean) {
  return updateSettings((s) => ({
    disabledSites: enabled ? s.disabledSites.filter((x) => x !== site) : [...new Set([...s.disabledSites, site])],
  }));
}

/** Subscribe to settings changes from any context. Returns an unsubscribe function. */
export function onSettingsChanged(cb: (s: ExtensionSettings) => void): () => void {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return () => {};
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'local' && SETTINGS_KEY in changes) cb(normalizeSettings(changes[SETTINGS_KEY].newValue));
  };
  try {
    chrome.storage.onChanged.addListener(listener);
  } catch {
    return () => {};
  }
  return () => {
    try {
      chrome.storage.onChanged.removeListener(listener);
    } catch {
      /* ignore */
    }
  };
}
