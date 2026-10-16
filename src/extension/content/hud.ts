import type { FeedEvent, InferredTag } from '@/shared/types';
import type { ProfileDraft } from '@/ai/engine';
import { heuristicDraft } from '@/ai/engines/heuristic';

const STORAGE_KEY = 'getdiff.recentEvents';
const MAX_EVENTS = 150; // mirrors MAX_BUFFER in background.ts

/**
 * In-Page Floating Sousveillance HUD (Shadow DOM)
 *
 * Renders a zero-conflict floating pill in the bottom-right corner of
 * TikTok, YouTube, and Reddit. Expands into a live mini-auditor showing
 * deduced shadow profile tags and real-time feed telemetry, with one-click
 * buttons to dock Chrome's native Side Panel or open the full dashboard tab.
 */
export interface HudOptions {
  /** Mount inside this element (absolutely positioned) instead of fixed over the page. */
  container?: HTMLElement;
  /** Follow the extension's chrome.storage buffer (default true; off for the web demo). */
  syncStorage?: boolean;
  /** Override the extension-messaging button actions (used by the web demo). */
  actions?: { openSidePanel?: () => void; openDashboard?: () => void; reset?: () => void };
}

export class InPageHud {
  private host: HTMLElement | null = null;
  private shadow: ShadowRoot | null = null;
  private events: FeedEvent[] = [];
  private profile: ProfileDraft | null = null;
  private expanded = false;
  private activeTab: 'profile' | 'stream' = 'profile';
  private lastFlashEvent: FeedEvent | null = null;
  private flashTimer: ReturnType<typeof setTimeout> | null = null;
  private renderedView = '';

  constructor(private readonly opts: HudOptions = {}) {}

  public mount(): void {
    if (typeof document === 'undefined') return;
    const { container } = this.opts;
    if (!container && document.getElementById('getdiff-hud-host')) return;

    const mountHost = () => {
      if (!container && document.getElementById('getdiff-hud-host')) return;
      const host = document.createElement('div');
      if (container) {
        host.className = 'getdiff-hud-host';
        host.style.cssText = 'all: initial; position: absolute; z-index: 20; bottom: 14px; right: 14px; max-width: calc(100% - 28px); pointer-events: none;';
        container.appendChild(host);
      } else {
        host.id = 'getdiff-hud-host';
        host.style.cssText = 'all: initial; position: fixed; z-index: 2147483646; bottom: 18px; right: 18px; max-width: calc(100vw - 36px); pointer-events: none;';
        document.documentElement.appendChild(host);
      }
      this.host = host;
      this.shadow = host.attachShadow({ mode: 'open' });
      if (this.opts.syncStorage !== false) this.hydrateFromStorage();
      this.render();
    };

    if (document.body) {
      mountHost();
    } else {
      window.addEventListener('DOMContentLoaded', mountHost, { once: true });
    }
  }

  public unmount(): void {
    if (this.flashTimer) clearTimeout(this.flashTimer);
    this.host?.remove();
    this.host = null;
    this.shadow = null;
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

  public onFeedEvent(event: FeedEvent): void {
    // Optimistic local append for an instant flash; the background's storage
    // write follows within milliseconds and replaces this list via onChanged.
    this.events.push(event);
    if (this.events.length > MAX_EVENTS) {
      this.events = this.events.slice(-MAX_EVENTS);
    }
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
      chrome.storage?.onChanged?.addListener((changes, area) => {
        if (area !== 'local' || !(STORAGE_KEY in changes)) return;
        const next = changes[STORAGE_KEY].newValue;
        this.events = Array.isArray(next) ? (next as FeedEvent[]).slice(-MAX_EVENTS) : [];
        if (this.events.length === 0) this.lastFlashEvent = null;
        this.recomputeProfile();
      });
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

  private openSidePanel(): void {
    if (this.opts.actions?.openSidePanel) {
      this.opts.actions.openSidePanel();
      return;
    }
    try {
      chrome.runtime.sendMessage({ type: 'GETDIFF_OPEN_SIDEPANEL' }).catch(() => {});
      // Collapse in-page drawer so it doesn't overlap the native Side Panel
      this.expanded = false;
      this.render();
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

  private getTopTags(limit = 7): InferredTag[] {
    if (!this.profile) return [];
    return this.profile.tags.slice(0, limit);
  }

  private render(): void {
    if (!this.shadow) return;
    // Full re-render replaces the drawer body; keep the user's scroll position.
    const sameView = this.renderedView === `${this.expanded}:${this.activeTab}`;
    const prevScroll = sameView ? (this.shadow.querySelector<HTMLElement>('.gd-body')?.scrollTop ?? 0) : 0;
    this.renderedView = `${this.expanded}:${this.activeTab}`;
    this.renderInner();
    const body = this.shadow.querySelector<HTMLElement>('.gd-body');
    if (body && prevScroll) body.scrollTop = prevScroll;
  }

  private renderInner(): void {
    if (!this.shadow) return;

    const count = this.events.length;
    const topTags = this.getTopTags(7);
    const topTag = topTags[0];

    const flashHtml = this.lastFlashEvent
      ? `<div class="gd-flash">
           <span class="gd-flash-dwell">${(this.lastFlashEvent.dwellMs / 1000).toFixed(1)}s${
             this.lastFlashEvent.playbackRate ? ` · ${this.lastFlashEvent.playbackRate}×` : ''
           }</span>
           <span class="gd-flash-text">@${escapeHtml(this.lastFlashEvent.author)}</span>
           ${topTag ? `<span class="gd-flash-tag">+${escapeHtml(topTag.label)} ${Math.round(topTag.confidence * 100)}%</span>` : ''}
         </div>`
      : topTag
        ? `<div class="gd-flash-idle">+${escapeHtml(topTag.label)} (${Math.round(topTag.confidence * 100)}%)</div>`
        : `<div class="gd-flash-idle">Watching feed…</div>`;

    if (!this.expanded) {
      this.shadow.innerHTML = `
        <style>${HUD_STYLES}</style>
        <div class="gd-pill-wrap">
          <button class="gd-pill" id="gd-expand-btn" title="Click to expand in-page getdiff Auditor">
            <span class="gd-logo"><span class="gd-minus">-</span><span class="gd-plus">+</span></span>
            <span class="gd-brand">get<b>diff</b></span>
            <span class="gd-dot"></span>
            <span class="gd-count">${count}</span>
            ${flashHtml}
          </button>
          <button class="gd-sidepanel-quick" id="gd-sidepanel-btn" title="Open resizable Chrome Side Panel next to this page">
            ◧ Side Panel
          </button>
        </div>
      `;

      this.shadow.getElementById('gd-expand-btn')?.addEventListener('click', () => {
        this.expanded = true;
        this.render();
      });
      this.shadow.getElementById('gd-sidepanel-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.openSidePanel();
      });
      return;
    }

    // Expanded Drawer State
    const bodyHtml =
      this.activeTab === 'profile' ? this.renderProfileTab(topTags) : this.renderStreamTab();

    this.shadow.innerHTML = `
      <style>${HUD_STYLES}</style>
      <div class="gd-card">
        <div class="gd-header">
          <div class="gd-header-left">
            <span class="gd-logo"><span class="gd-minus">-</span><span class="gd-plus">+</span></span>
            <div>
              <div class="gd-title">get<b>diff</b> <span class="gd-badge">LIVE HUD</span></div>
              <div class="gd-subtitle">100% Local Algorithmic Sousveillance</div>
            </div>
          </div>
          <div class="gd-header-actions">
            <button class="gd-action-btn gd-action-primary" id="gd-open-sidepanel" title="Open resizable native Side Panel next to this page">
              ◧ Side Panel
            </button>
            <button class="gd-action-btn" id="gd-open-full" title="Open full 3-column dashboard in tab">
              ↗ Full
            </button>
            <button class="gd-icon-btn" id="gd-minimize" title="Minimize to corner pill">
              —
            </button>
          </div>
        </div>

        <div class="gd-tabs">
          <button class="gd-tab ${this.activeTab === 'profile' ? 'active' : ''}" id="gd-tab-profile">
            Shadow Profile ${topTags.length ? `(${topTags.length})` : ''}
          </button>
          <button class="gd-tab ${this.activeTab === 'stream' ? 'active' : ''}" id="gd-tab-stream">
            Telemetry Stream (${count})
          </button>
        </div>

        <div class="gd-body">
          ${bodyHtml}
        </div>

        <div class="gd-footer">
          <span class="gd-zero-trust" title="The HUD and feed observer make no network requests; telemetry only goes to the extension's own background worker.">🔒 Local only · no network calls</span>
          <button class="gd-link-btn" id="gd-clear">Reset (${count})</button>
        </div>
      </div>
    `;

    this.shadow.getElementById('gd-minimize')?.addEventListener('click', () => {
      this.expanded = false;
      this.render();
    });
    this.shadow.getElementById('gd-open-sidepanel')?.addEventListener('click', () => {
      this.openSidePanel();
    });
    this.shadow.getElementById('gd-open-full')?.addEventListener('click', () => {
      this.openFullDashboard();
    });
    this.shadow.getElementById('gd-tab-profile')?.addEventListener('click', () => {
      this.activeTab = 'profile';
      this.render();
    });
    this.shadow.getElementById('gd-tab-stream')?.addEventListener('click', () => {
      this.activeTab = 'stream';
      this.render();
    });
    this.shadow.getElementById('gd-clear')?.addEventListener('click', () => {
      this.clearSession();
    });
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
             <div class="gd-section-label gd-amber">⚠ Targeted Vulnerabilities</div>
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
      ${vulnsHtml}
      <div class="gd-section-label">Inferred Targeting Signals</div>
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
    pointer-events: auto;
    width: 370px;
    max-width: 100%;
    max-height: 510px;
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
    max-height: 360px;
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
`;
