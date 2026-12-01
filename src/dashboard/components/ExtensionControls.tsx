import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Copy, Power, X } from 'lucide-react';
import { useDialogFocus } from '../useDialogFocus';
import {
  AUDITED_SITES,
  DEFAULT_SETTINGS,
  describeState,
  isAuditing,
  loadSettings,
  onSettingsChanged,
  setSiteEnabled,
  siteOf,
  updateSettings,
  type ExtensionSettings,
} from '@/shared/extensionSettings';

/** The audited site in the tab next to this Side Panel (null for other sites / full tab). */
function useActiveSite(): string | null {
  const [site, setSite] = useState<string | null>(null);
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.tabs?.query) return;
    const refresh = () =>
      chrome.tabs
        .query({ active: true, currentWindow: true })
        .then(([tab]) => {
          const s = tab?.url ? siteOf(tab.url) : null;
          setSite(s && AUDITED_SITES.includes(s) ? s : null);
        })
        .catch(() => setSite(null));
    void refresh();
    const onActivated = () => void refresh();
    const onUpdated = (_id: number, info: { url?: string }) => info.url && void refresh();
    chrome.tabs.onActivated.addListener(onActivated);
    chrome.tabs.onUpdated.addListener(onUpdated);
    return () => {
      chrome.tabs.onActivated.removeListener(onActivated);
      chrome.tabs.onUpdated.removeListener(onUpdated);
    };
  }, []);
  return site;
}

export function useExtensionSettings(): ExtensionSettings {
  const [s, setS] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  useEffect(() => {
    void loadSettings().then(setS);
    return onSettingsChanged(setS);
  }, []);
  return s;
}

function closeSidePanel() {
  // Chrome 141+ has sidePanel.close(); earlier versions close the panel on window.close().
  try {
    const sp = chrome.sidePanel as unknown as { close?: (o: { windowId: number }) => Promise<void> };
    if (sp?.close) {
      void chrome.windows.getCurrent().then((w) => (w.id !== undefined ? sp.close!({ windowId: w.id }) : window.close()));
      return;
    }
  } catch {
    /* fall through */
  }
  window.close();
}

interface MenuItem {
  label: string;
  hint?: string;
  checked?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

/**
 * Status chip + menu for the extension's on/off controls, shown in the Side
 * Panel and the extension's full-tab dashboard. Right-clicking anywhere in the
 * Side Panel opens the same menu.
 */
export function CloseSidePanelButton() {
  return (
    <button
      type="button"
      onClick={closeSidePanel}
      className="rounded-full p-1 text-zinc-400 ring-1 ring-zinc-700 hover:bg-zinc-800 hover:text-zinc-100"
      title="Close the side panel"
      aria-label="Close the side panel"
    >
      <X className="size-3.5" />
    </button>
  );
}

export function ExtensionControls({
  sidePanel,
  onShowHelp,
  wide = false,
}: {
  sidePanel: boolean;
  onShowHelp: () => void;
  /** Full-width status bar (Side Panel) instead of a header chip. */
  wide?: boolean;
}) {
  const settings = useExtensionSettings();
  const site = useActiveSite();
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const chipRef = useRef<HTMLButtonElement>(null);

  const on = site ? isAuditing(settings, site) : !settings.pausedEverywhere;
  const items: Array<MenuItem | 'sep'> = [
    {
      label: settings.pausedEverywhere ? 'Resume getdiff' : 'Pause getdiff everywhere',
      onSelect: () => void updateSettings({ pausedEverywhere: !settings.pausedEverywhere }),
    },
    {
      label: site ? `Audit ${site}` : 'Audit this site',
      hint: site ? undefined : 'open TikTok, YouTube or Reddit',
      checked: Boolean(site && !settings.disabledSites.includes(site)),
      disabled: !site || settings.pausedEverywhere,
      onSelect: () => site && void setSiteEnabled(site, settings.disabledSites.includes(site)),
    },
    {
      label: 'Show in-page overlay',
      checked: !settings.overlayHidden,
      onSelect: () => void updateSettings({ overlayHidden: !settings.overlayHidden }),
    },
    { label: 'Reset overlay position & size', onSelect: () => void updateSettings({ hudPos: null, hudSize: null }) },
    ...(settings.disabledSites.length
      ? [{ label: `Turn back on: ${settings.disabledSites.join(', ')}`, onSelect: () => void updateSettings({ disabledSites: [] }) }]
      : []),
    'sep',
    { label: 'How to turn getdiff off completely…', onSelect: onShowHelp },
    ...(sidePanel ? [{ label: 'Close side panel', onSelect: closeSidePanel }] : []),
  ];

  const openAt = useCallback((x: number, y: number) => setMenu({ x, y }), []);

  // Right-click anywhere in the Side Panel → this menu (native menu kept for text fields / selections).
  useEffect(() => {
    if (!sidePanel) return;
    const onContext = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable="true"]')) return;
      if ((window.getSelection()?.toString() ?? '').trim()) return;
      e.preventDefault();
      openAt(e.clientX, e.clientY);
    };
    document.addEventListener('contextmenu', onContext);
    return () => document.removeEventListener('contextmenu', onContext);
  }, [sidePanel, openAt]);

  return (
    <>
      <button
        ref={chipRef}
        type="button"
        onClick={() => {
          const r = chipRef.current!.getBoundingClientRect();
          openAt(r.left, r.bottom + 4);
        }}
        className={`${wide ? 'flex w-full justify-between rounded-lg py-1.5' : 'inline-flex rounded-full py-1'} items-center gap-1 whitespace-nowrap px-2.5 font-mono text-[11px] ring-1 transition ${
          on
            ? 'bg-green-500/10 text-green-300 ring-green-500/30 hover:bg-green-500/20'
            : 'bg-zinc-800 text-zinc-300 ring-zinc-600 hover:bg-zinc-700'
        }`}
        title="getdiff on/off controls (also: right-click anywhere in the panel)"
        aria-haspopup="menu"
      >
        <Power className={`size-3 ${on ? 'text-green-400' : 'text-zinc-400'}`} />
        <span className={`${wide ? 'flex-1 text-left' : 'max-w-[150px]'} truncate`}>{describeState(settings, site)}</span>
        <ChevronDown className="size-3" />
      </button>
      {menu && <ControlsMenu x={menu.x} y={menu.y} items={items} onClose={() => setMenu(null)} />}
    </>
  );
}

function ControlsMenu({ x, y, items, onClose }: { x: number; y: number; items: Array<MenuItem | 'sep'>; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)),
      top: Math.max(8, y + r.height > window.innerHeight - 8 ? y - r.height : y),
    });
    el.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
    const away = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return;
      if (e.type === 'pointerdown' && el.contains(e.target as Node)) return;
      onClose();
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', away, true);
    window.addEventListener('blur', away);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', away, true);
      window.removeEventListener('blur', away);
    };
  }, [x, y, onClose]);

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="getdiff controls"
      className="fixed z-[80] min-w-[240px] rounded-lg border border-zinc-700 bg-zinc-900 p-1 shadow-2xl"
      style={pos}
    >
      {items.map((it, i) =>
        it === 'sep' ? (
          <div key={i} role="separator" className="mx-1.5 my-1 h-px bg-zinc-800" />
        ) : (
          <button
            key={i}
            type="button"
            role={it.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
            aria-checked={it.checked}
            disabled={it.disabled}
            onClick={() => {
              it.onSelect();
              onClose();
            }}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800 focus-visible:bg-zinc-800 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span className="w-3 text-green-400">{it.checked ? '✓' : ''}</span>
            <span className="flex-1">{it.label}</span>
            {it.hint && <span className="text-[10px] text-zinc-500">{it.hint}</span>}
          </button>
        ),
      )}
    </div>
  );
}

function CopyText({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        })
      }
      className="inline-flex items-center gap-1 rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200 ring-1 ring-zinc-700 hover:bg-zinc-700"
    >
      {text} <Copy className="size-3 text-zinc-400" /> {copied && <span className="text-green-400">copied</span>}
    </button>
  );
}

/** Explains what keeps running where, and the ways to switch each part off. */
export function TurnOffHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialogRef = useDialogFocus(open, onClose);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="How to turn getdiff off"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-zinc-700 bg-zinc-950 p-5 text-sm text-zinc-300 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold text-zinc-100">Turning getdiff off</h2>
          <button type="button" onClick={onClose} className="rounded p-1 text-zinc-400 hover:bg-zinc-800" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <p className="text-[13px] leading-relaxed text-zinc-400">
          getdiff has two separate parts. The <strong className="text-zinc-200">dashboard</strong> you start with{' '}
          <code className="text-zinc-200">npm start</code> stops when you close that terminal. The{' '}
          <strong className="text-zinc-200">browser extension</strong> (the floating pill and the side panel) lives inside Chrome
          and keeps running whenever Chrome is open, until you turn it off.
        </p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-[13px] leading-relaxed">
          <li>
            <strong className="text-zinc-200">Hide the overlay</strong>: click the pill's <span className="font-mono">×</span> → Hide
            overlay. Auditing continues; the pill is gone.
          </li>
          <li>
            <strong className="text-zinc-200">Turn it off for one site</strong>: <span className="font-mono">×</span> → Turn off on
            tiktok.com. Nothing on that site is observed; the toolbar icon shows <span className="font-mono">OFF</span> there.
          </li>
          <li>
            <strong className="text-zinc-200">Pause everywhere</strong>: <span className="font-mono">×</span> → Pause, or right-click
            the getdiff toolbar icon → Pause getdiff everywhere.
          </li>
          <li>
            <strong className="text-zinc-200">Switch the extension off entirely</strong>: open <CopyText text="chrome://extensions" />{' '}
            and flip getdiff's toggle (or click Remove). Reload any open TikTok/YouTube/Reddit tabs afterwards so no script is
            left running in them.
          </li>
        </ol>
        <p className="mt-3 text-[12px] text-zinc-500">
          Turn things back on from the same places: the toolbar icon's right-click menu or this panel's status menu.
        </p>
      </div>
    </div>
  );
}
