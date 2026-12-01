import type { FeedEvent, InferredTag } from '@/shared/types';
import type { ProfileDraft } from '@/ai/engine';
import { heuristicDraft } from '@/ai/engines/heuristic';

const STORAGE_KEY = 'getdiff.recentEvents';
const MAX_EVENTS = 150; // mirrors MAX_BUFFER in background.ts

export type HudMenuAction =
  | 'toggle'
  | 'sidepanel'
  | 'dashboard'
  | 'hide-overlay'
  | 'disable-site'
  | 'pause-all'
  | 'reset-layout'
  | 'reset-data'
  | 'close-preview';

export interface HudOptions {
  /** Mount inside this element (absolutely positioned) instead of fixed over the page. */
  container?: HTMLElement;
  /** Follow the extension's chrome.storage buffer (default true; off for the web demo). */
  syncStorage?: boolean;
  /** Site label used in menus ("Turn off on tiktok.com"). Omit outside the extension. */
  site?: string;
  /** Override actions (the web demo has no extension to message). */
  actions?: {
    openSidePanel?: () => void;
    openDashboard?: () => void;
    reset?: () => void;
    /** Web demo: the × closes the preview instead of offering extension controls. */
    close?: () => void;
  };
  /** Extension: turn off / hide requests, handled by the content-script controller. */
  onControl?: (action: 'hide-overlay' | 'disable-site' | 'pause-all') => void;
  /** Persisted layout (extension: chrome.storage settings; demo: memory). */
  layout?: { pos: { left: number; top: number } | null; size: { width: number; height: number } | null };
  onLayoutChange?: (layout: { pos: { left: number; top: number } | null; size: { width: number; height: number } | null }) => void;
}

const MARGIN = 12;
const DRAG_THRESHOLD = 4;

/**
 * In-Page Floating Sousveillance HUD (Shadow DOM)
 *
 * A floating pill (bottom-right by default) that expands into a live
 * mini-auditor. The user can drag it anywhere, resize the expanded card,
 * right-click for a menu, and close it with × (hide, turn off for this site,
 * or pause everywhere). Layout persists across pages.
 *
 * Rendering keeps one DOM structure per view (pill / card) and patches only
 * the live regions on new events, so drags, resizes, scroll position and
 * focus survive the HUD updating every few seconds.
 */
export class InPageHud {
  private host: HTMLElement | null = null;
  private shadow: ShadowRoot | null = null;
  private events: FeedEvent[] = [];
  private profile: ProfileDraft | null = null;
  private expanded = false;
  private activeTab: 'profile' | 'stream' = 'profile';
  private lastFlashEvent: FeedEvent | null = null;
  private flashTimer: ReturnType<typeof setTimeout> | null = null;
  private builtView = '';
  private pos: { left: number; top: number } | null;
  private size: { width: number; height: number } | null;
  /** True once the user has dragged the HUD (otherwise it docks bottom-right). */
  private userPositioned: boolean;
  private suppressClick = false;
  private resizeObserver: ResizeObserver | null = null;
  private storageUnsub: (() => void) | null = null;
  private readonly onWindowResize = () => this.place(true);

  constructor(private readonly opts: HudOptions = {}) {
    this.pos = opts.layout?.pos ?? null;
    this.size = opts.layout?.size ?? null;
    this.userPositioned = Boolean(this.pos);
  }

  public mount(): void {
    if (typeof document === 'undefined' || this.host) return;
    const { container } = this.opts;
    if (!container && document.getElementById('getdiff-hud-host')) return;

    const mountHost = () => {
      if (this.host || (!container && document.getElementById('getdiff-hud-host'))) return;
      const host = document.createElement('div');
      if (container) {
        host.className = 'getdiff-hud-host';
        host.style.cssText = 'all: initial; position: absolute; z-index: 20; right: 14px; bottom: 14px; pointer-events: none;';
        container.appendChild(host);
      } else {
        host.id = 'getdiff-hud-host';
        host.style.cssText = 'all: initial; position: fixed; z-index: 2147483646; right: 18px; bottom: 18px; pointer-events: none;';
        (document.body ?? document.documentElement).appendChild(host);
      }
      this.host = host;
      this.shadow = host.attachShadow({ mode: 'open' });
      this.shadow.addEventListener('contextmenu', (e) => this.onContextMenu(e as MouseEvent));
      this.shadow.addEventListener('pointerdown', (e) => this.onPointerDown(e as PointerEvent));
      this.shadow.addEventListener('keydown', (e) => {
        if ((e as KeyboardEvent).key === 'Escape') this.closeMenu();
      });
      window.addEventListener('resize', this.onWindowResize);
      if (this.opts.syncStorage !== false) this.hydrateFromStorage();
      this.render();
    };

    if (document.body) mountHost();
    else window.addEventListener('DOMContentLoaded', mountHost, { once: true });
  }

  public unmount(): void {
    if (this.flashTimer) clearTimeout(this.flashTimer);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.storageUnsub?.();
    this.storageUnsub = null;
    window.removeEventListener('resize', this.onWindowResize);
    this.host?.remove();
    this.host = null;
    this.shadow = null;
    this.builtView = '';
  }

  public get mounted(): boolean {
    return Boolean(this.host);
  }

  /** Replace the event list without flashing (initial hydrate from a dashboard). */
  public loadEvents(events: FeedEvent[]): void {
    this.events = events.slice(-MAX_EVENTS);
    this.recomputeProfile();
  }

  public setExpanded(expanded: boolean): void {
    this.expanded = expanded;
    this.render();
  }

  /** Apply a layout change made elsewhere (another tab, "Reset position" from the toolbar). */
  public setLayout(layout: HudOptions['layout']): void {
    this.pos = layout?.pos ?? null;
    this.size = layout?.size ?? null;
    this.userPositioned = Boolean(this.pos);
    this.builtView = '';
    this.render();
  }

  public onFeedEvent(event: FeedEvent): void {
    // Optimistic local append for an instant flash; the background's storage
    // write follows within milliseconds and replaces this list via onChanged.
    this.events.push(event);
    if (this.events.length > MAX_EVENTS) this.events = this.events.slice(-MAX_EVENTS);
    this.lastFlashEvent = event;
    if (this.flashTimer) clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => {
      this.lastFlashEvent = null;
      this.render();
    }, 4500);
    this.recomputeProfile();
  }

  /**
   * chrome.storage.local (written by the background worker) is the source of
   * truth shared by every tab's HUD: initial hydrate + live onChanged sync keeps
   * a second TikTok/YouTube/Reddit tab current and propagates Reset everywhere.
   */
  private hydrateFromStorage(): void {
    try {
      chrome.storage?.local?.get?.([STORAGE_KEY], (res) => {
        const stored = res?.[STORAGE_KEY];
        if (Array.isArray(stored) && stored.length > 0 && this.events.length === 0) {
          this.events = (stored as FeedEvent[]).slice(-MAX_EVENTS);
          this.recomputeProfile();
        }
      });
      const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
        if (area !== 'local' || !(STORAGE_KEY in changes)) return;
        const next = changes[STORAGE_KEY].newValue;
        this.events = Array.isArray(next) ? (next as FeedEvent[]).slice(-MAX_EVENTS) : [];
        if (this.events.length === 0) this.lastFlashEvent = null;
        this.recomputeProfile();
      };
      chrome.storage?.onChanged?.addListener(listener);
      this.storageUnsub = () => chrome.storage?.onChanged?.removeListener(listener);
    } catch {
      // Ignore if storage unavailable (e.g. extension reloaded under this tab)
    }
  }

  private recomputeProfile(): void {
    if (this.events.length === 0) {
      this.profile = null;
      this.render();
      return;
    }
    try {
      this.profile = heuristicDraft(this.events);
    } catch (err) {
      console.warn('[getdiff HUD] Profile inference error:', err);
    }
    this.render();
  }

  // ── Actions ──────────────────────────────────────────────────────────────

  private openSidePanel(): void {
    if (this.opts.actions?.openSidePanel) {
      this.opts.actions.openSidePanel();
      return;
    }
    try {
      chrome.runtime.sendMessage({ type: 'GETDIFF_OPEN_SIDEPANEL' }).catch(() => {});
      // Collapse in-page drawer so it doesn't overlap the native Side Panel
      this.setExpanded(false);
    } catch {
      // Ignore
    }
  }

  private openFullDashboard(): void {
    if (this.opts.actions?.openDashboard) {
      this.opts.actions.openDashboard();
      return;
    }
    try {
      chrome.runtime.sendMessage({ type: 'GETDIFF_OPEN_DASHBOARD' }).catch(() => {});
    } catch {
      // Ignore
    }
  }

  private clearSession(): void {
    this.events = [];
    this.profile = null;
    this.lastFlashEvent = null;
    this.render();
    if (this.opts.actions?.reset) {
      this.opts.actions.reset();
      return;
    }
    try {
      // Background clears its buffer + badge, removes the storage key (which
      // clears every other tab's HUD) and tells open dashboards / Side Panels.
      chrome.runtime.sendMessage({ type: 'GETDIFF_RESET' }).catch(() => {});
    } catch {
      // Ignore (extension context invalidated)
    }
  }

  private runAction(action: HudMenuAction): void {
    this.closeMenu();
    switch (action) {
      case 'toggle':
        this.setExpanded(!this.expanded);
        break;
      case 'sidepanel':
        this.openSidePanel();
        break;
      case 'dashboard':
        this.openFullDashboard();
        break;
      case 'reset-layout':
        this.pos = null;
        this.size = null;
        this.userPositioned = false;
        this.builtView = '';
        this.render();
        this.persistLayout();
        break;
      case 'reset-data':
        this.clearSession();
        break;
      case 'close-preview':
        this.opts.actions?.close?.();
        break;
      case 'hide-overlay':
      case 'disable-site':
      case 'pause-all':
        this.opts.onControl?.(action);
        break;
    }
  }

  private persistLayout(): void {
    this.opts.onLayoutChange?.({ pos: this.userPositioned ? this.pos : null, size: this.size });
  }

  // ── Menus ────────────────────────────────────────────────────────────────

  private menuItems(kind: 'context' | 'close'): Array<{ action: HudMenuAction; label: string; hint?: string } | 'sep'> {
    const isDemo = Boolean(this.opts.actions?.close);
    const site = this.opts.site ?? 'this site';
    const controls: Array<{ action: HudMenuAction; label: string; hint?: string }> = isDemo
      ? [{ action: 'close-preview', label: 'Close preview' }]
      : [
          { action: 'hide-overlay', label: 'Hide overlay', hint: 'keep auditing' },
          { action: 'disable-site', label: `Turn off on ${site}`, hint: 'stop tracking here' },
          { action: 'pause-all', label: 'Pause getdiff everywhere' },
        ];
    if (kind === 'close') return controls;
    return [
      { action: 'toggle', label: this.expanded ? 'Collapse to pill' : 'Expand overlay' },
      { action: 'sidepanel', label: isDemo ? 'Back to dashboard' : 'Open side panel' },
      ...(isDemo ? [] : [{ action: 'dashboard' as const, label: 'Open full dashboard' }]),
      'sep',
      ...controls,
      'sep',
      { action: 'reset-layout', label: 'Reset position & size' },
      { action: 'reset-data', label: 'Clear session data' },
    ];
  }

  private openMenu(kind: 'context' | 'close', clientX: number, clientY: number): void {
    if (!this.shadow || !this.host) return;
    this.closeMenu();
    const menu = document.createElement('div');
    menu.className = 'gd-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', kind === 'close' ? 'Close getdiff overlay' : 'getdiff menu');
    const items = this.menuItems(kind);
    menu.innerHTML = `${kind === 'close' ? '<div class="gd-menu-title">Close the overlay…</div>' : ''}${items
      .map((it) =>
        it === 'sep'
          ? '<div class="gd-menu-sep" role="separator"></div>'
          : `<button class="gd-menu-item" role="menuitem" data-action="${it.action}">${escapeHtml(it.label)}${
              it.hint ? `<span class="gd-menu-hint">${escapeHtml(it.hint)}</span>` : ''
            }</button>`,
      )
      .join('')}`;
    menu.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (btn) this.runAction(btn.dataset.action as HudMenuAction);
    });
    // Position relative to the host (works both fixed on a page and inside the demo frame).
    const hr = this.host.getBoundingClientRect();
    menu.style.left = `${clientX - hr.left}px`;
    menu.style.top = `${clientY - hr.top}px`;
    this.shadow.appendChild(menu);
    // Keep the menu on screen.
    const mr = menu.getBoundingClientRect();
    const bounds = this.bounds();
    if (mr.right > bounds.right - 4) menu.style.left = `${clientX - hr.left - mr.width}px`;
    if (mr.bottom > bounds.bottom - 4) menu.style.top = `${clientY - hr.top - mr.height}px`;
    menu.querySelector<HTMLElement>('.gd-menu-item')?.focus();

    const dismiss = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return;
      if (e.type === 'pointerdown' && e.composedPath().includes(menu)) return;
      this.closeMenu();
    };
    setTimeout(() => {
      window.addEventListener('pointerdown', dismiss, true);
      window.addEventListener('keydown', dismiss, true);
      window.addEventListener('scroll', dismiss, true);
      window.addEventListener('blur', dismiss);
    });
    this.menuCleanup = () => {
      window.removeEventListener('pointerdown', dismiss, true);
      window.removeEventListener('keydown', dismiss, true);
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('blur', dismiss);
      menu.remove();
    };
  }

  private menuCleanup: (() => void) | null = null;

  private closeMenu(): void {
    this.menuCleanup?.();
    this.menuCleanup = null;
  }

  private onContextMenu(e: MouseEvent): void {
    if ((e.target as HTMLElement).closest('.gd-menu')) return;
    e.preventDefault();
    e.stopPropagation();
    this.openMenu('context', e.clientX, e.clientY);
  }

  // ── Drag & layout ────────────────────────────────────────────────────────

  private bounds(): { left: number; top: number; right: number; bottom: number } {
    const c = this.opts.container;
    if (c) {
      const r = c.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    }
    return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  }

  /**
   * Position the host. Without a user position it docks bottom-right (via
   * right/bottom, so it follows window resizes). With one, it uses left/top
   * clamped so the whole HUD stays on screen; `fit` also pulls it back in
   * after it grows (expanding, resizing).
   */
  private place(fit = true): void {
    const host = this.host;
    if (!host) return;
    if (!this.pos) {
      host.style.left = 'auto';
      host.style.top = 'auto';
      host.style.right = this.opts.container ? '14px' : '18px';
      host.style.bottom = this.opts.container ? '14px' : '18px';
      return;
    }
    const b = this.bounds();
    const r = host.getBoundingClientRect();
    const width = r.width || 200;
    const height = r.height || 40;
    let left = this.pos.left;
    let top = this.pos.top;
    const maxLeft = b.right - b.left - (fit ? width : 60) - MARGIN;
    const maxTop = b.bottom - b.top - (fit ? height : 40) - MARGIN;
    left = Math.max(MARGIN, Math.min(left, maxLeft));
    top = Math.max(MARGIN, Math.min(top, maxTop));
    host.style.right = 'auto';
    host.style.bottom = 'auto';
    host.style.left = `${left}px`;
    host.style.top = `${top}px`;
  }

  private currentPos(): { left: number; top: number } {
    const host = this.host!;
    const r = host.getBoundingClientRect();
    const b = this.bounds();
    return { left: r.left - b.left, top: r.top - b.top };
  }

  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    const handle = target.closest('[data-drag]');
    if (!handle || target.closest('[data-nodrag]')) return;
    const start = { x: e.clientX, y: e.clientY };
    const origin = this.currentPos();
    let dragging = false;

    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      if (!dragging && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      if (!dragging) {
        dragging = true;
        this.closeMenu();
        this.host?.classList.add('gd-dragging');
      }
      ev.preventDefault();
      this.pos = { left: origin.left + dx, top: origin.top + dy };
      this.userPositioned = true;
      this.place(true);
    };
    const up = () => {
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      if (dragging) {
        this.host?.classList.remove('gd-dragging');
        this.pos = this.currentPos();
        this.suppressClick = true;
        setTimeout(() => (this.suppressClick = false), 0);
        this.persistLayout();
      }
    };
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
  }

  private watchCardSize(card: HTMLElement): void {
    this.resizeObserver?.disconnect();
    let first = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    this.resizeObserver = new ResizeObserver(() => {
      if (first) {
        first = false;
        return;
      }
      const width = Math.round(card.offsetWidth);
      const height = Math.round(card.offsetHeight);
      if (this.size && this.size.width === width && this.size.height === height) return;
      this.size = { width, height };
      // Growing a docked card would push its top-left off screen: pin it where it is.
      if (!this.pos) {
        this.pos = this.currentPos();
      }
      this.place(false);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => this.persistLayout(), 300);
    });
    this.resizeObserver.observe(card);
  }

  // ── Rendering ────────────────────────────────────────────────────────────

  private render(): void {
    if (!this.shadow) return;
    const view = this.expanded ? 'card' : 'pill';
    if (this.builtView !== view) {
      this.build(view);
      this.builtView = view;
    }
    this.patch();
    this.place(true);
  }

  /** Static structure for a view (rebuilt only when switching pill ↔ card). */
  private build(view: 'pill' | 'card'): void {
    const shadow = this.shadow!;
    this.closeMenu();
    this.resizeObserver?.disconnect();
    // Docked HUDs stay docked when switching views; user-placed ones keep their corner.
    if (!this.userPositioned) this.pos = null;

    if (view === 'pill') {
      shadow.innerHTML = `
        <style>${HUD_STYLES}</style>
        <div class="gd-pill-wrap" data-drag title="Drag to move · right-click for options">
          <button class="gd-pill" id="gd-expand-btn" title="Expand the getdiff overlay (drag to move)">
            <span class="gd-logo"><span class="gd-minus">-</span><span class="gd-plus">+</span></span>
            <span class="gd-brand">get<b>diff</b></span>
            <span class="gd-dot"></span>
            <span class="gd-count" id="gd-count"></span>
            <span id="gd-flash"></span>
          </button>
          <button class="gd-sidepanel-quick" id="gd-sidepanel-btn" data-nodrag title="Open resizable Chrome Side Panel next to this page">
            ◧ Side Panel
          </button>
          <button class="gd-close" id="gd-close-btn" data-nodrag title="Close the overlay" aria-label="Close the getdiff overlay">×</button>
        </div>`;
      shadow.getElementById('gd-expand-btn')?.addEventListener('click', () => {
        if (this.suppressClick) return;
        this.setExpanded(true);
      });
      shadow.getElementById('gd-sidepanel-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.openSidePanel();
      });
    } else {
      shadow.innerHTML = `
        <style>${HUD_STYLES}</style>
        <div class="gd-card" id="gd-card" role="region" aria-label="getdiff overlay">
          <div class="gd-header" data-drag title="Drag to move · right-click for options">
            <div class="gd-header-left">
              <span class="gd-logo"><span class="gd-minus">-</span><span class="gd-plus">+</span></span>
              <div>
                <div class="gd-title">get<b>diff</b> <span class="gd-badge">LIVE HUD</span></div>
                <div class="gd-subtitle">Drag to move · resize from the corner</div>
              </div>
            </div>
            <div class="gd-header-actions" data-nodrag>
              <button class="gd-action-btn gd-action-primary" id="gd-open-sidepanel" title="Open resizable native Side Panel next to this page">◧ Side Panel</button>
              <button class="gd-action-btn" id="gd-open-full" title="Open full 3-column dashboard in tab">↗ Full</button>
              <button class="gd-icon-btn" id="gd-minimize" title="Minimize to pill" aria-label="Minimize to pill">—</button>
              <button class="gd-icon-btn gd-icon-close" id="gd-close-btn" title="Close the overlay" aria-label="Close the getdiff overlay">×</button>
            </div>
          </div>
          <div class="gd-tabs">
            <button class="gd-tab" id="gd-tab-profile"></button>
            <button class="gd-tab" id="gd-tab-stream"></button>
          </div>
          <div class="gd-body" id="gd-body"></div>
          <div class="gd-footer">
            <span class="gd-zero-trust" title="The HUD and feed observer make no network requests; telemetry only goes to the extension's own background worker.">🔒 Local only · no network calls</span>
            <button class="gd-link-btn" id="gd-clear"></button>
          </div>
          <div class="gd-grip" aria-hidden="true"></div>
        </div>`;
      const card = shadow.getElementById('gd-card')!;
      if (this.size) {
        card.style.width = `${this.size.width}px`;
        card.style.height = `${this.size.height}px`;
      }
      shadow.getElementById('gd-minimize')?.addEventListener('click', () => this.setExpanded(false));
      shadow.getElementById('gd-open-sidepanel')?.addEventListener('click', () => this.openSidePanel());
      shadow.getElementById('gd-open-full')?.addEventListener('click', () => this.openFullDashboard());
      shadow.getElementById('gd-tab-profile')?.addEventListener('click', () => {
        this.activeTab = 'profile';
        this.render();
      });
      shadow.getElementById('gd-tab-stream')?.addEventListener('click', () => {
        this.activeTab = 'stream';
        this.render();
      });
      shadow.getElementById('gd-clear')?.addEventListener('click', () => this.clearSession());
      this.watchCardSize(card);
    }

    shadow.getElementById('gd-close-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.opts.actions?.close) {
        this.opts.actions.close();
        return;
      }
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      this.openMenu('close', r.left, r.bottom + 4);
    });
  }

  /** Update only the live regions of the current view. */
  private patch(): void {
    const shadow = this.shadow!;
    const count = this.events.length;
    const topTags = this.getTopTags(7);
    const topTag = topTags[0];

    if (!this.expanded) {
      const countEl = shadow.getElementById('gd-count');
      if (countEl) countEl.textContent = String(count);
      const flash = shadow.getElementById('gd-flash');
      if (flash) {
        flash.innerHTML = this.lastFlashEvent
          ? `<span class="gd-flash">
               <span class="gd-flash-dwell">${(this.lastFlashEvent.dwellMs / 1000).toFixed(1)}s${
                 this.lastFlashEvent.playbackRate ? ` · ${this.lastFlashEvent.playbackRate}×` : ''
               }</span>
               <span class="gd-flash-text">@${escapeHtml(this.lastFlashEvent.author)}</span>
               ${topTag ? `<span class="gd-flash-tag">+${escapeHtml(topTag.label)} ${Math.round(topTag.confidence * 100)}%</span>` : ''}
             </span>`
          : `<span class="gd-flash-idle">${
              topTag ? `+${escapeHtml(topTag.label)} (${Math.round(topTag.confidence * 100)}%)` : 'Watching feed…'
            }</span>`;
      }
      return;
    }

    const tp = shadow.getElementById('gd-tab-profile');
    const ts = shadow.getElementById('gd-tab-stream');
    if (tp) {
      tp.textContent = `Shadow Profile${topTags.length ? ` (${topTags.length})` : ''}`;
      tp.classList.toggle('active', this.activeTab === 'profile');
    }
    if (ts) {
      ts.textContent = `Telemetry Stream (${count})`;
      ts.classList.toggle('active', this.activeTab === 'stream');
    }
    const clear = shadow.getElementById('gd-clear');
    if (clear) clear.textContent = `Reset (${count})`;

    const body = shadow.getElementById('gd-body');
    if (body) {
      const key = `${this.activeTab}`;
      const keepScroll = body.dataset.tab === key ? body.scrollTop : 0;
      body.innerHTML = this.activeTab === 'profile' ? this.renderProfileTab(topTags) : this.renderStreamTab();
      body.dataset.tab = key;
      body.scrollTop = keepScroll;
    }
  }

  private getTopTags(limit = 7): InferredTag[] {
    if (!this.profile) return [];
    return this.profile.tags.slice(0, limit);
  }

  private renderProfileTab(topTags: InferredTag[]): string {
    if (!this.profile || topTags.length === 0) {
      return `
        <div class="gd-empty">
          <div class="gd-empty-title">Waiting for feed dwell events…</div>
          <div class="gd-empty-sub">Scroll naturally through videos or posts. Every item you pause on (&ge; 0.4s) updates your local shadow profile here in real time.</div>
        </div>
      `;
    }

    const vulns = this.profile.psychographics.vulnerabilities;
    const vulnsHtml =
      vulns.length > 0
        ? `<div class="gd-vuln-box">
             <div class="gd-section-label gd-amber">⚠ Possible Sensitive Signals</div>
             <div class="gd-chips">
               ${vulns.map((v: string) => `<span class="gd-chip-vuln">${escapeHtml(v)}</span>`).join('')}
             </div>
           </div>`
        : '';

    const tagsHtml = topTags
      .map((t) => {
        const pct = Math.round(t.confidence * 100);
        const catClass = `gd-cat-${t.category}`;
        return `
          <div class="gd-tag-row">
            <div class="gd-tag-top">
              <span class="gd-tag-label">${escapeHtml(t.label)}</span>
              <span class="gd-tag-meta">
                <span class="gd-cat-pill ${catClass}">${escapeHtml(t.category)}</span>
                <span class="gd-pct">${pct}%</span>
              </span>
            </div>
            <div class="gd-bar-bg">
              <div class="gd-bar-fill ${catClass}" style="width: ${pct}%"></div>
            </div>
          </div>
        `;
      })
      .join('');

    return `
      <div class="gd-summary">${escapeHtml(this.profile.summary)}</div>
      <div class="gd-empty-sub">Content estimates, not the platform's private profile. Scores are signal strength, not probabilities.</div>
      ${vulnsHtml}
      <div class="gd-section-label">Inferred Content Signals</div>
      <div class="gd-tag-list">${tagsHtml}</div>
    `;
  }

  private renderStreamTab(): string {
    if (this.events.length === 0) {
      return `
        <div class="gd-empty">
          <div class="gd-empty-title">No feed items captured yet</div>
          <div class="gd-empty-sub">Scroll past a video or post to record dwell time, playback speed, hover residence, and ad labels.</div>
        </div>
      `;
    }

    const recent = [...this.events].reverse().slice(0, 15);
    return `<div class="gd-stream-list">
      ${recent
        .map((e) => {
          const dwellSec = (e.dwellMs / 1000).toFixed(1);
          const badges: string[] = [];
          if (e.sponsored) badges.push(`<span class="gd-mini-badge gd-badge-ad">AD</span>`);
          if (e.playbackRate && e.playbackRate !== 1) {
            badges.push(`<span class="gd-mini-badge gd-badge-speed">${e.playbackRate}× speed</span>`);
          }
          if (e.hoverMs && e.hoverMs >= 500) {
            badges.push(`<span class="gd-mini-badge gd-badge-hover">${(e.hoverMs / 1000).toFixed(1)}s hover</span>`);
          }
          if (e.textSelected) {
            badges.push(`<span class="gd-mini-badge gd-badge-sel">highlighted</span>`);
          }
          if (e.interaction === 'like') {
            badges.push(`<span class="gd-mini-badge gd-badge-like">♥ liked</span>`);
          } else if (e.interaction === 'dislike') {
            badges.push(`<span class="gd-mini-badge gd-badge-dislike">✖ disliked</span>`);
          }

          return `
            <div class="gd-stream-item">
              <div class="gd-stream-top">
                <span class="gd-stream-author">@${escapeHtml(e.author)}</span>
                <span class="gd-stream-dwell">${dwellSec}s dwell</span>
              </div>
              <div class="gd-stream-caption">${escapeHtml(e.caption.slice(0, 110))}</div>
              ${badges.length ? `<div class="gd-stream-badges">${badges.join('')}</div>` : ''}
            </div>
          `;
        })
        .join('')}
    </div>`;
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const HUD_STYLES = `
  * { box-sizing: border-box; font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  .gd-pill-wrap {
    pointer-events: auto;
    cursor: grab;
    user-select: none;
    max-width: 100%;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    background: rgba(9, 9, 11, 0.92);
    border: 1px solid rgba(63, 63, 70, 0.85);
    border-radius: 9999px;
    padding: 4px 6px 4px 10px;
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(34, 197, 94, 0.15);
    backdrop-filter: blur(12px);
    color: #f4f4f5;
    font-size: 12px;
  }
  .gd-pill {
    all: unset;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    color: #f4f4f5;
  }
  .gd-logo {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    border-radius: 5px;
    background: #18181b;
    border: 1px solid #3f3f46;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-weight: 700;
    font-size: 11px;
  }
  .gd-minus { color: #f87171; }
  .gd-plus { color: #4ade80; }
  .gd-brand {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
    color: #e4e4e7;
  }
  .gd-brand b { color: #4ade80; font-weight: 700; }
  .gd-dot {
    width: 7px;
    height: 7px;
    border-radius: 9999px;
    background: #4ade80;
    box-shadow: 0 0 8px #4ade80;
  }
  .gd-count {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11px;
    background: #27272a;
    color: #d4d4d8;
    padding: 1px 6px;
    border-radius: 9999px;
  }
  .gd-flash, .gd-flash-idle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    max-width: 240px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .gd-flash-idle { color: #a1a1aa; }
  .gd-flash-dwell {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    color: #38bdf8;
    font-weight: 600;
  }
  .gd-flash-text { color: #d4d4d8; flex-shrink: 0; max-width: 90px; overflow: hidden; text-overflow: ellipsis; }
  .gd-flash-tag {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    color: #4ade80;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-weight: 600;
  }
  .gd-sidepanel-quick {
    all: unset;
    cursor: pointer;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10px;
    font-weight: 600;
    color: #86efac;
    background: rgba(34, 197, 94, 0.14);
    border: 1px solid rgba(34, 197, 94, 0.35);
    padding: 3px 8px;
    border-radius: 9999px;
    transition: background 0.15s;
  }
  .gd-sidepanel-quick:hover {
    background: rgba(34, 197, 94, 0.28);
  }

  /* Expanded Card */
  .gd-card {
    position: relative;
    pointer-events: auto;
    width: 370px;
    height: 510px;
    min-width: 300px;
    min-height: 240px;
    max-width: calc(100vw - 24px);
    max-height: calc(100vh - 24px);
    resize: both;
    display: flex;
    flex-direction: column;
    background: rgba(9, 9, 11, 0.96);
    border: 1px solid #3f3f46;
    border-radius: 14px;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.8), 0 0 0 1px rgba(34, 197, 94, 0.2);
    backdrop-filter: blur(16px);
    color: #f4f4f5;
    overflow: hidden;
  }
  .gd-header {
    cursor: grab;
    user-select: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    border-bottom: 1px solid #27272a;
    background: #09090b;
  }
  .gd-header-left {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .gd-title {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 13px;
    font-weight: 700;
    color: #f4f4f5;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .gd-title b { color: #4ade80; }
  .gd-badge {
    font-size: 9px;
    padding: 1px 5px;
    border-radius: 4px;
    background: rgba(34, 197, 94, 0.15);
    color: #86efac;
    border: 1px solid rgba(34, 197, 94, 0.3);
  }
  .gd-subtitle {
    font-size: 10px;
    color: #71717a;
  }
  .gd-header-actions {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .gd-action-btn, .gd-icon-btn {
    all: unset;
    cursor: pointer;
    font-size: 10px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    padding: 4px 7px;
    border-radius: 6px;
    background: #18181b;
    color: #d4d4d8;
    border: 1px solid #27272a;
    transition: all 0.15s;
  }
  .gd-action-btn:hover, .gd-icon-btn:hover {
    background: #27272a;
    color: #ffffff;
  }
  .gd-action-primary {
    background: rgba(34, 197, 94, 0.15);
    color: #86efac;
    border-color: rgba(34, 197, 94, 0.35);
    font-weight: 600;
  }
  .gd-action-primary:hover {
    background: rgba(34, 197, 94, 0.25);
    color: #bbf7d0;
  }
  .gd-tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    background: #18181b;
    padding: 3px;
    border-bottom: 1px solid #27272a;
  }
  .gd-tab {
    all: unset;
    cursor: pointer;
    text-align: center;
    font-size: 11px;
    font-weight: 600;
    padding: 5px 8px;
    border-radius: 6px;
    color: #a1a1aa;
  }
  .gd-tab.active {
    background: #27272a;
    color: #f4f4f5;
  }
  .gd-body {
    padding: 12px;
    overflow-y: auto;
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .gd-empty {
    padding: 24px 12px;
    text-align: center;
  }
  .gd-empty-title {
    font-size: 12px;
    font-weight: 600;
    color: #d4d4d8;
    margin-bottom: 4px;
  }
  .gd-empty-sub {
    font-size: 11px;
    color: #71717a;
    line-height: 1.45;
  }
  .gd-summary {
    font-size: 11.5px;
    line-height: 1.45;
    color: #e4e4e7;
    background: #18181b;
    border: 1px solid #27272a;
    border-radius: 8px;
    padding: 8px 10px;
  }
  .gd-section-label {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #a1a1aa;
  }
  .gd-amber { color: #fbbf24; margin-bottom: 5px; }
  .gd-vuln-box {
    background: rgba(245, 158, 11, 0.08);
    border: 1px solid rgba(245, 158, 11, 0.25);
    border-radius: 8px;
    padding: 7px 9px;
  }
  .gd-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .gd-chip-vuln {
    font-size: 10px;
    background: rgba(245, 158, 11, 0.15);
    color: #fcd34d;
    padding: 2px 6px;
    border-radius: 4px;
  }
  .gd-tag-list {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .gd-tag-row {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .gd-tag-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 11.5px;
  }
  .gd-tag-label {
    font-weight: 500;
    color: #f4f4f5;
  }
  .gd-tag-meta {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10px;
  }
  .gd-pct { color: #a1a1aa; }
  .gd-cat-pill {
    padding: 1px 5px;
    border-radius: 4px;
    font-size: 9px;
  }
  .gd-cat-interest { background: rgba(56, 189, 248, 0.15); color: #7dd3fc; }
  .gd-cat-psychographic { background: rgba(192, 132, 252, 0.15); color: #d8b4fe; }
  .gd-cat-commercial { background: rgba(74, 222, 128, 0.15); color: #86efac; }
  .gd-cat-demographic { background: rgba(251, 191, 36, 0.15); color: #fde68a; }
  .gd-bar-bg {
    height: 4px;
    background: #27272a;
    border-radius: 9999px;
    overflow: hidden;
  }
  .gd-bar-fill {
    height: 100%;
    border-radius: 9999px;
  }
  .gd-bar-fill.gd-cat-interest { background: #38bdf8; }
  .gd-bar-fill.gd-cat-psychographic { background: #c084fc; }
  .gd-bar-fill.gd-cat-commercial { background: #4ade80; }
  .gd-bar-fill.gd-cat-demographic { background: #fbbf24; }

  /* Stream Tab */
  .gd-stream-list {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .gd-stream-item {
    background: #18181b;
    border: 1px solid #27272a;
    border-radius: 8px;
    padding: 7px 9px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .gd-stream-top {
    display: flex;
    justify-content: space-between;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10.5px;
  }
  .gd-stream-author { color: #a1a1aa; font-weight: 600; }
  .gd-stream-dwell { color: #4ade80; }
  .gd-stream-caption {
    font-size: 11px;
    color: #e4e4e7;
    line-height: 1.35;
    word-break: break-word;
  }
  .gd-stream-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .gd-mini-badge {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 9.5px;
    padding: 1px 5px;
    border-radius: 4px;
  }
  .gd-badge-ad { background: rgba(251, 191, 36, 0.15); color: #fcd34d; }
  .gd-badge-speed { background: rgba(56, 189, 248, 0.15); color: #7dd3fc; }
  .gd-badge-hover { background: rgba(192, 132, 252, 0.15); color: #d8b4fe; }
  .gd-badge-sel { background: rgba(52, 211, 153, 0.15); color: #6ee7b7; }
  .gd-badge-like { background: rgba(244, 63, 94, 0.15); color: #fda4af; }
  .gd-badge-dislike { background: rgba(239, 68, 68, 0.2); color: #fca5a5; }

  .gd-footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 7px 12px;
    border-top: 1px solid #27272a;
    background: #09090b;
    font-size: 10px;
    color: #71717a;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  .gd-zero-trust { color: #86efac; }
  .gd-link-btn {
    all: unset;
    cursor: pointer;
    color: #a1a1aa;
  }
  .gd-link-btn:hover { color: #f4f4f5; text-decoration: underline; }

  :host(.gd-dragging) .gd-pill-wrap, :host(.gd-dragging) .gd-header { cursor: grabbing; }
  :host(.gd-dragging) * { user-select: none; }
  .gd-close {
    all: unset;
    cursor: pointer;
    width: 18px;
    height: 18px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 9999px;
    color: #a1a1aa;
    font-size: 15px;
    line-height: 1;
  }
  .gd-close:hover, .gd-close:focus-visible { background: #27272a; color: #fafafa; }
  .gd-icon-close:hover { background: rgba(239, 68, 68, 0.2); color: #fecaca; border-color: rgba(239, 68, 68, 0.4); }
  .gd-grip {
    position: absolute;
    right: 2px;
    bottom: 2px;
    width: 10px;
    height: 10px;
    pointer-events: none;
    background: linear-gradient(135deg, transparent 50%, #52525b 50%, #52525b 60%, transparent 60%, transparent 75%, #52525b 75%, #52525b 85%, transparent 85%);
  }
  .gd-menu {
    position: absolute;
    pointer-events: auto;
    z-index: 10;
    min-width: 220px;
    padding: 4px;
    background: #18181b;
    border: 1px solid #3f3f46;
    border-radius: 10px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.6);
    color: #e4e4e7;
    font-size: 12px;
  }
  .gd-menu-title {
    padding: 6px 10px 4px;
    font-size: 10px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #71717a;
  }
  .gd-menu-item {
    all: unset;
    box-sizing: border-box;
    display: flex;
    width: 100%;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    padding: 6px 10px;
    border-radius: 6px;
    cursor: pointer;
    color: #e4e4e7;
    font-size: 12px;
  }
  .gd-menu-item:hover, .gd-menu-item:focus-visible { background: #27272a; color: #fff; }
  .gd-menu-hint { font-size: 10px; color: #71717a; }
  .gd-menu-sep { height: 1px; margin: 4px 6px; background: #27272a; }
`;
