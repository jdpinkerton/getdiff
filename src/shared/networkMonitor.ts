/**
 * Zero-Trust Network Monitor for getdiff.
 *
 * Two layers, with deliberately different strengths:
 *
 * 1. ENFORCEMENT — a Content-Security-Policy (defined in `vite.config.ts`,
 *    delivered both as a <meta> tag and as an HTTP header) tells the browser
 *    to *block* any connection, image, script, frame or form submission to an
 *    origin outside the allowlist (this origin + the public model-weight hosts).
 *    The HTTP header form also governs the Web Workers (WebLLM, archive parser),
 *    which a <meta> tag cannot reach.
 *
 * 2. OBSERVATION — this module wraps `window.fetch` / `XMLHttpRequest` on the
 *    main thread and listens for `securitypolicyviolation` events, so the
 *    Inspector can show what was requested and what the browser blocked.
 *
 * Known observation blind spots (enforcement still applies to them):
 *  - Requests made inside Web Workers (e.g. WebLLM model-shard downloads) are
 *    not logged here; the worker has its own global scope.
 *  - WebSocket / sendBeacon / <img> requests are not wrapped; they only appear
 *    in the log if the CSP blocks them.
 */

/** Origins allowed by the CSP besides 'self'. Keep in sync with vite.config.ts. */
export const MODEL_HOST_PATTERNS = [
  'huggingface.co',
  '.huggingface.co',
  '.hf.co',
  'raw.githubusercontent.com',
];

export type NetworkCategory =
  | 'local_asset'
  | 'model_weights'
  | 'telemetry_probe'
  | 'blocked'
  | 'external';

export interface NetworkLogEntry {
  id: string;
  timestamp: number;
  type: 'fetch' | 'xhr' | 'csp';
  method: string;
  url: string;
  requestBytes: number;
  responseBytes?: number;
  /** HTTP status; 0 = request never completed (blocked / network error). */
  status?: number;
  durationMs?: number;
  category: NetworkCategory;
  /** True if this request reached a non-allowlisted origin (should never happen). */
  violation: boolean;
  notes?: string;
}

export interface NetworkAuditStats {
  /** Main-thread fetch/XHR calls observed. */
  totalRequests: number;
  localAssetRequests: number;
  /** Request-body bytes successfully sent to non-allowlisted origins (expected 0). */
  observedExternalPayloadBytes: number;
  /** Successful requests to non-allowlisted origins (expected 0). */
  externalRequestsCompleted: number;
  /** Attempts the browser blocked via CSP (includes airgap probes). */
  blockedAttempts: number;
  activeSince: number;
}

export interface CspStatus {
  /** Policy text from the <meta http-equiv> tag, if present. */
  metaPolicy: string | null;
  /** True if the server also sends the policy as an HTTP header (covers workers). */
  headerPresent: boolean | null;
}

type Listener = (logs: NetworkLogEntry[], stats: NetworkAuditStats) => void;

const newId = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 9)}`;

function hostMatches(host: string, pattern: string): boolean {
  return pattern.startsWith('.') ? host.endsWith(pattern) : host === pattern;
}

/** Canonical serialization used for every profile fingerprint (copy + export). */
export async function fingerprintProfile(profile: unknown): Promise<string> {
  const json = profile === undefined ? 'EMPTY_PROFILE' : JSON.stringify(profile);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

class NetworkMonitor {
  private logs: NetworkLogEntry[] = [];
  private listeners = new Set<Listener>();
  private initialized = false;

  private stats: NetworkAuditStats = {
    totalRequests: 0,
    localAssetRequests: 0,
    observedExternalPayloadBytes: 0,
    externalRequestsCompleted: 0,
    blockedAttempts: 0,
    activeSince: Date.now(),
  };

  public init(): void {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    this.patchFetch();
    this.patchXHR();
    this.listenForCspViolations();
  }

  public getLogs(): NetworkLogEntry[] {
    return [...this.logs];
  }

  public getStats(): NetworkAuditStats {
    return { ...this.stats };
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.getLogs(), this.getStats());
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Reads the active CSP from the meta tag and checks whether the HTTP header is sent too. */
  public async getCspStatus(): Promise<CspStatus> {
    const meta = document.querySelector<HTMLMetaElement>('meta[http-equiv="Content-Security-Policy"]');
    let headerPresent: boolean | null = null;
    try {
      const res = await fetch(window.location.href, { method: 'HEAD', cache: 'no-store' });
      headerPresent = res.headers.has('content-security-policy');
    } catch {
      headerPresent = null;
    }
    return { metaPolicy: meta?.content ?? null, headerPresent };
  }

  /**
   * Fires harmless requests at an external origin through three different
   * channels (fetch, sendBeacon, image). With the CSP active, the browser must
   * block all three; each block shows up in the log as a CSP entry.
   */
  public runAirgapProbe(): void {
    const base = `https://example.com/getdiff-airgap-probe?t=${Date.now()}`;
    void fetch(`${base}&via=fetch`, { mode: 'no-cors', cache: 'no-store' }).catch(() => {
      /* expected: blocked by CSP */
    });
    try {
      navigator.sendBeacon?.(`${base}&via=beacon`, 'probe');
    } catch {
      /* expected: blocked by CSP */
    }
    const img = new Image();
    img.src = `${base}&via=image`;
  }

  private notify(): void {
    const logs = this.getLogs();
    const stats = this.getStats();
    for (const listener of this.listeners) {
      try {
        listener(logs, stats);
      } catch (err) {
        console.error('[getdiff network monitor] Listener error:', err);
      }
    }
  }

  private categorize(rawUrl: string): { category: NetworkCategory; external: boolean; notes: string } {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl, window.location.href);
    } catch {
      return { category: 'external', external: true, notes: 'Unparseable URL' };
    }

    if (parsed.protocol === 'blob:' || parsed.protocol === 'data:' || parsed.origin === window.location.origin) {
      return { category: 'local_asset', external: false, notes: 'Same-origin asset / worker bundle' };
    }
    if (parsed.pathname.includes('getdiff-airgap-probe')) {
      return { category: 'telemetry_probe', external: false, notes: 'Synthetic airgap probe (should be blocked)' };
    }
    if (MODEL_HOST_PATTERNS.some((p) => hostMatches(parsed.hostname, p))) {
      return {
        category: 'model_weights',
        external: false,
        notes: 'Public open-weight model file (allowlisted read-only download)',
      };
    }
    return { category: 'external', external: true, notes: 'Request to non-allowlisted origin' };
  }

  private calculateBodySize(body: BodyInit | Document | null | undefined): number {
    if (!body) return 0;
    try {
      if (typeof body === 'string') return new TextEncoder().encode(body).length;
      if (body instanceof Blob) return body.size;
      if (body instanceof ArrayBuffer) return body.byteLength;
      if (ArrayBuffer.isView(body)) return body.byteLength;
      if (body instanceof URLSearchParams) return new TextEncoder().encode(body.toString()).length;
      if (body instanceof FormData) {
        let n = 0;
        body.forEach((v, k) => {
          n += k.length + (typeof v === 'string' ? new TextEncoder().encode(v).length : v.size);
        });
        return n;
      }
    } catch {
      return 0;
    }
    return 0;
  }

  private record(entry: NetworkLogEntry): void {
    this.logs.unshift(entry);
    if (this.logs.length > 200) this.logs.pop();

    if (entry.type !== 'csp') this.stats.totalRequests++;
    if (entry.category === 'local_asset') this.stats.localAssetRequests++;
    if (entry.category === 'blocked') this.stats.blockedAttempts++;
    if (entry.violation) {
      this.stats.externalRequestsCompleted++;
      this.stats.observedExternalPayloadBytes += entry.requestBytes;
    }

    this.notify();
  }

  private listenForCspViolations(): void {
    // When several policies apply (e.g. the extension's manifest CSP plus the
    // page's <meta> CSP), the browser reports one violation per policy for the
    // same blocked request. Log each blocked request once.
    const recent = new Map<string, number>();
    document.addEventListener('securitypolicyviolation', (e: SecurityPolicyViolationEvent) => {
      const key = `${e.effectiveDirective}|${e.blockedURI}`;
      const now = Date.now();
      const last = recent.get(key);
      recent.set(key, now);
      if (last !== undefined && now - last < 1000) return;
      this.record({
        id: newId('csp'),
        timestamp: Date.now(),
        type: 'csp',
        method: e.effectiveDirective,
        url: e.blockedURI || '(inline)',
        requestBytes: 0,
        status: 0,
        category: 'blocked',
        violation: false,
        notes: `Blocked by Content-Security-Policy (${e.effectiveDirective})`,
      });
    });
  }

  private patchFetch(): void {
    const originalFetch = window.fetch.bind(window);

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const startTime = performance.now();
      const id = newId('req');
      const timestamp = Date.now();

      let url = '';
      let method = 'GET';
      if (typeof input === 'string') url = input;
      else if (input instanceof URL) url = input.href;
      else if (input instanceof Request) {
        url = input.url;
        method = input.method;
      }
      if (init?.method) method = init.method.toUpperCase();
      const bodySize = this.calculateBodySize(init?.body);
      const { category, external, notes } = this.categorize(url);

      try {
        const response = await originalFetch(input, init);
        const contentLength = response.headers.get('content-length');
        this.record({
          id,
          timestamp,
          type: 'fetch',
          method,
          url,
          requestBytes: bodySize,
          responseBytes: contentLength ? parseInt(contentLength, 10) : undefined,
          status: response.status,
          durationMs: Math.round(performance.now() - startTime),
          category,
          violation: external,
          notes,
        });
        return response;
      } catch (err) {
        this.record({
          id,
          timestamp,
          type: 'fetch',
          method,
          url,
          requestBytes: bodySize,
          status: 0,
          durationMs: Math.round(performance.now() - startTime),
          category,
          violation: false, // never completed
          notes: `${notes} — did not complete (${err instanceof Error ? err.message : 'network error'})`,
        });
        throw err;
      }
    };
  }

  private patchXHR(): void {
    const proto = XMLHttpRequest.prototype;
    const originalOpen = proto.open;
    const originalSend = proto.send;
    const meta = new WeakMap<XMLHttpRequest, { method: string; url: string }>();
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const monitor = this;

    proto.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
      meta.set(this, { method: method.toUpperCase(), url: typeof url === 'string' ? url : url.href });
      // `rest` forwards the optional async/user/password args unchanged.
      return (originalOpen as (...a: unknown[]) => void).call(this, method, url, ...rest);
    } as typeof proto.open;

    proto.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
      const info = meta.get(this) ?? { method: 'GET', url: '' };
      const startTime = performance.now();
      const timestamp = Date.now();
      const requestBytes = monitor.calculateBodySize(body);
      this.addEventListener('loadend', () => {
        const { category, external, notes } = monitor.categorize(info.url);
        const contentLength = this.getResponseHeader('content-length');
        monitor.record({
          id: newId('xhr'),
          timestamp,
          type: 'xhr',
          method: info.method,
          url: info.url,
          requestBytes,
          responseBytes: contentLength ? parseInt(contentLength, 10) : undefined,
          status: this.status,
          durationMs: Math.round(performance.now() - startTime),
          category,
          violation: external && this.status !== 0,
          notes,
        });
      });
      return originalSend.call(this, body);
    };
  }

  /**
   * Builds an audit receipt. This is an UNSIGNED record: the SHA-256 value is a
   * fingerprint of the current shadow profile that anyone can recompute from
   * the same data. It shows the data hasn't changed; it does not prove who made it.
   */
  public async buildAuditReceipt(sessionId: string, sessionEventCount: number, profile: unknown) {
    const csp = await this.getCspStatus();
    return {
      format: 'getdiff-audit-receipt',
      version: '2.0.0',
      generatedAt: new Date().toISOString(),
      signed: false,
      sessionId,
      eventsInSession: sessionEventCount,
      profileFingerprint: {
        algorithm: 'SHA-256',
        serialization: 'JSON.stringify(profile) with no whitespace',
        value: await fingerprintProfile(profile),
      },
      enforcement: {
        cspMetaTag: csp.metaPolicy !== null,
        cspHttpHeader: csp.headerPresent,
        policy: csp.metaPolicy,
      },
      observation: {
        scope: 'Main-thread fetch/XHR plus CSP violation events. Worker requests are not logged.',
        requestsObserved: this.stats.totalRequests,
        localAssetRequests: this.stats.localAssetRequests,
        externalRequestsCompleted: this.stats.externalRequestsCompleted,
        observedExternalPayloadBytes: this.stats.observedExternalPayloadBytes,
        blockedAttempts: this.stats.blockedAttempts,
        monitoringSince: new Date(this.stats.activeSince).toISOString(),
      },
      environment: {
        webGpuAvailable: 'gpu' in navigator,
        indexedDbAvailable: 'indexedDB' in window,
      },
    };
  }
}

export const networkMonitor = new NetworkMonitor();
