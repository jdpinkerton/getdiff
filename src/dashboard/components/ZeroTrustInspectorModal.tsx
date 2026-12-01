import { useEffect, useState, type ReactNode } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Lock,
  Download,
  Copy,
  Check,
  X,
  HardDrive,
  Cpu,
  Radio,
  FileCheck,
  Sparkles,
  Zap,
  Ban,
  Eye,
} from 'lucide-react';
import { networkMonitor, fingerprintProfile, type CspStatus, type NetworkCategory } from '@/shared/networkMonitor';
import { useNetworkAudit } from '../hooks';
import { useDialogFocus } from '../useDialogFocus';
import type { ShadowProfile } from '@/shared/types';

interface ZeroTrustInspectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessionId: string;
  sessionEventCount: number;
  profile?: ShadowProfile;
}

type Filter = 'all' | 'blocked' | 'local_asset' | 'other';

const CATEGORY_LABEL: Record<NetworkCategory, string> = {
  local_asset: 'Local Asset',
  model_weights: 'Model File',
  telemetry_probe: 'Probe',
  blocked: 'Blocked',
  external: 'External',
};

const CATEGORY_STYLE: Record<NetworkCategory, string> = {
  local_asset: 'bg-zinc-800 text-zinc-400',
  model_weights: 'bg-purple-500/10 text-purple-300 ring-1 ring-purple-500/20',
  telemetry_probe: 'bg-cyan-500/10 text-cyan-300 ring-1 ring-cyan-500/20',
  blocked: 'bg-amber-500/10 text-amber-300 ring-1 ring-amber-500/20',
  external: 'bg-red-500/10 text-red-300 ring-1 ring-red-500/30',
};

export function ZeroTrustInspectorModal({
  isOpen,
  onClose,
  sessionId,
  sessionEventCount,
  profile,
}: ZeroTrustInspectorModalProps) {
  const { logs, stats } = useNetworkAudit();
  const [filter, setFilter] = useState<Filter>('all');
  const [copiedHash, setCopiedHash] = useState(false);
  const [probing, setProbing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [showTechDetails, setShowTechDetails] = useState(false);
  const [csp, setCsp] = useState<CspStatus | null>(null);
  const [probeBaseline, setProbeBaseline] = useState<number | null>(null);
  const dialogRef = useDialogFocus(isOpen, onClose);

  useEffect(() => {
    if (isOpen) void networkMonitor.getCspStatus().then(setCsp);
  }, [isOpen]);

  if (!isOpen) return null;

  const cspActive = csp?.metaPolicy != null;
  const leakFree = stats.externalRequestsCompleted === 0;
  // Count distinct probe channels (fetch / beacon / image) blocked since the probe ran.
  const probeBlocks =
    probeBaseline === null
      ? null
      : new Set(
          logs
            .filter((l) => l.category === 'blocked' && l.timestamp >= probeBaseline)
            .map((l) => l.url.match(/getdiff-airgap-probe.*[?&]via=(\w+)/)?.[1])
            .filter(Boolean),
        ).size;

  const filteredLogs = logs.filter((log) => {
    if (filter === 'all') return true;
    if (filter === 'blocked') return log.category === 'blocked';
    if (filter === 'local_asset') return log.category === 'local_asset';
    return log.category !== 'blocked' && log.category !== 'local_asset';
  });

  const handleRunProbe = () => {
    if (probing) return;
    setProbing(true);
    setProbeBaseline(Date.now());
    networkMonitor.runAirgapProbe();
    setTimeout(() => setProbing(false), 800);
  };

  const handleExportReceipt = async () => {
    setDownloading(true);
    try {
      const receipt = await networkMonitor.buildAuditReceipt(sessionId, sessionEventCount, profile);
      const blob = new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `getdiff-audit-receipt-${sessionId || 'session'}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyFingerprint = async () => {
    await navigator.clipboard.writeText(await fingerprintProfile(profile));
    setCopiedHash(true);
    setTimeout(() => setCopiedHash(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Zero-Trust Network Inspector"
        tabIndex={-1}
        className="relative flex max-h-[92vh] w-full max-w-4xl flex-col rounded-xl border border-zinc-700/80 bg-zinc-950 text-zinc-100 shadow-2xl shadow-green-950/20"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-6 py-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex size-10 items-center justify-center rounded-lg ring-1 ${cspActive && leakFree ? 'bg-green-500/10 text-green-400 ring-green-500/30' : 'bg-amber-500/10 text-amber-400 ring-amber-500/30'}`}
            >
              {cspActive && leakFree ? <ShieldCheck className="size-6" /> : <ShieldAlert className="size-6" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-mono text-base font-bold text-zinc-100">Zero-Trust Network Inspector</h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] ring-1 ${cspActive ? 'bg-green-500/10 text-green-300 ring-green-500/30' : 'bg-amber-500/10 text-amber-300 ring-amber-500/30'}`}
                >
                  <span className={`size-1.5 rounded-full ${cspActive ? 'bg-green-400 animate-pulse' : 'bg-amber-400'}`} />
                  {csp === null ? 'CHECKING…' : cspActive ? 'CSP ENFORCED' : 'CSP MISSING'}
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                The browser blocks traffic to unapproved sites; this panel shows what was requested and what was blocked.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
            title="Close Inspector"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Metric cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div
              className={`rounded-lg border p-4 ${cspActive ? 'border-green-500/30 bg-green-950/20' : 'border-amber-500/30 bg-amber-950/20'}`}
            >
              <div className="flex items-center justify-between text-xs text-zinc-300/80">
                <span className="font-mono uppercase tracking-wider">1 · Enforcement</span>
                <Ban className={`size-4 ${cspActive ? 'text-green-400' : 'text-amber-400'}`} />
              </div>
              <div className={`mt-2 font-mono text-xl font-extrabold ${cspActive ? 'text-green-400' : 'text-amber-400'}`}>
                {csp === null ? '…' : cspActive ? 'Policy active' : 'No policy'}
              </div>
              <p className="mt-1 text-[11px] text-zinc-400">
                Page: {cspActive ? 'meta tag ✓' : 'meta tag ✗'} · Workers:{' '}
                {csp?.headerPresent === null || csp === null
                  ? 'unknown'
                  : csp.headerPresent
                    ? 'HTTP header ✓'
                    : 'HTTP header ✗ (host must send it)'}
              </p>
            </div>

            <div className={`rounded-lg border p-4 ${leakFree ? 'border-zinc-800 bg-zinc-900/60' : 'border-red-500/40 bg-red-950/30'}`}>
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span className="font-mono uppercase tracking-wider">2 · Observed</span>
                <Eye className="size-4 text-cyan-400" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className={`font-mono text-3xl font-bold ${leakFree ? 'text-zinc-100' : 'text-red-400'}`}>
                  {stats.externalRequestsCompleted}
                </span>
                <span className="text-xs text-zinc-500">completed requests to unapproved sites</span>
              </div>
              <p className="mt-1 text-[11px] text-zinc-500">
                {stats.totalRequests} requests seen · {stats.localAssetRequests} local ·{' '}
                {stats.observedExternalPayloadBytes} B sent externally
              </p>
            </div>

            <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span className="font-mono uppercase tracking-wider">Local Storage</span>
                <HardDrive className="size-4 text-purple-400" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-xl font-bold text-zinc-100">IndexedDB</span>
                <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">Dexie v4</span>
              </div>
              <p className="mt-1 text-[11px] text-zinc-500">
                {sessionEventCount} events in session{' '}
                <code className="font-mono text-zinc-400">{sessionId ? sessionId.slice(0, 10) + '…' : 'none'}</code>
              </p>
            </div>
          </div>

          {/* Airgap probe */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800/90 bg-zinc-900/40 p-3.5">
            <div className="flex items-center gap-3">
              <Zap className="size-5 text-cyan-400" />
              <div>
                <p className="text-xs font-semibold text-zinc-200">Airgap Probe</p>
                <p className="text-[11px] text-zinc-400">
                  Tries to reach <code className="font-mono">example.com</code> three ways (fetch, beacon, image). All
                  three should be blocked.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {probeBlocks !== null && !probing && (
                <span className={`font-mono text-xs ${probeBlocks >= 3 ? 'text-green-400' : 'text-amber-400'}`}>
                  {probeBlocks >= 3 ? `✓ ${probeBlocks}/3 blocked` : `⚠ ${probeBlocks}/3 blocked`}
                </span>
              )}
              <button
                type="button"
                onClick={handleRunProbe}
                aria-disabled={probing}
                className="flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 hover:text-white aria-disabled:opacity-50"
              >
                <Radio className={`size-3.5 ${probing ? 'animate-pulse text-cyan-400' : ''}`} />
                {probing ? 'Probing…' : 'Run Airgap Probe'}
              </button>
            </div>
          </div>

          {/* Audit receipt */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800/90 bg-zinc-900/40 p-3.5">
            <div className="flex items-center gap-3">
              <FileCheck className="size-5 text-green-400" />
              <div>
                <p className="text-xs font-semibold text-zinc-200">Audit Receipt</p>
                <p className="text-[11px] text-zinc-400">
                  SHA-256 fingerprint of your current shadow profile plus this audit's findings. Unsigned: anyone can
                  recompute it to confirm the data hasn't changed.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyFingerprint}
                className="flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 hover:text-white"
              >
                {copiedHash ? <Check className="size-3.5 text-green-400" /> : <Copy className="size-3.5" />}
                {copiedHash ? 'Copied!' : 'Copy Fingerprint'}
              </button>
              <button
                type="button"
                onClick={handleExportReceipt}
                disabled={downloading}
                className="flex items-center gap-1.5 rounded-md bg-green-600 px-3 py-1.5 text-xs font-medium text-black transition hover:bg-green-500 disabled:opacity-50"
              >
                <Download className="size-3.5" />
                Export Receipt (.json)
              </button>
            </div>
          </div>

          {/* Log */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-zinc-300">Network Log</h3>
                <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                  main-thread fetch/XHR + CSP blocks
                </span>
              </div>
              <div className="flex rounded border border-zinc-800 bg-zinc-900 p-0.5 font-mono text-[10px]">
                {(['all', 'blocked', 'local_asset', 'other'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className={`rounded px-2 py-0.5 transition ${filter === f ? 'bg-zinc-800 font-semibold text-white' : 'text-zinc-500 hover:text-zinc-300'}`}
                  >
                    {f === 'all' ? 'All' : f === 'blocked' ? 'Blocked' : f === 'local_asset' ? 'Local' : 'Other'}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-64 overflow-y-auto rounded-lg border border-zinc-800/80 bg-black/60 font-mono text-xs">
              {filteredLogs.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-8 text-center text-zinc-500">
                  <ShieldCheck className="mb-2 size-8 text-zinc-600" />
                  <p className="font-sans text-xs text-zinc-400">No entries match this filter.</p>
                </div>
              ) : (
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 border-b border-zinc-800 bg-zinc-900/90 text-[10px] text-zinc-500 backdrop-blur-sm">
                    <tr>
                      <th className="px-3 py-2 font-semibold">TYPE</th>
                      <th className="px-3 py-2 font-semibold">TARGET</th>
                      <th className="px-3 py-2 font-semibold">CATEGORY</th>
                      <th className="px-3 py-2 text-right font-semibold">SENT</th>
                      <th className="px-3 py-2 text-right font-semibold">STATUS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-900 text-[11px]">
                    {filteredLogs.map((log) => (
                      <tr key={log.id} className="transition hover:bg-zinc-900/40" title={log.notes}>
                        <td className="whitespace-nowrap px-3 py-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${log.type === 'csp' ? 'bg-amber-500/10 text-amber-400 ring-1 ring-amber-500/20' : log.method === 'GET' || log.method === 'HEAD' ? 'bg-blue-500/10 text-blue-400 ring-1 ring-blue-500/20' : 'bg-yellow-500/10 text-yellow-400 ring-1 ring-yellow-500/20'}`}
                          >
                            {log.type === 'csp' ? log.method : `${log.type.toUpperCase()} ${log.method}`}
                          </span>
                        </td>
                        <td className="max-w-[340px] truncate px-3 py-2" title={log.url}>
                          <span className="text-zinc-300">{log.url}</span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <span className={`rounded px-1.5 py-0.5 text-[10px] ${CATEGORY_STYLE[log.category]}`}>
                            {CATEGORY_LABEL[log.category]}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          <span className={log.violation && log.requestBytes > 0 ? 'font-semibold text-red-400' : 'text-zinc-400'}>
                            {log.requestBytes} B
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right text-[10px]">
                          {log.category === 'blocked' ? (
                            <span className="text-amber-400">blocked</span>
                          ) : log.status === 0 ? (
                            <span className="text-zinc-500">not sent</span>
                          ) : (
                            <span className={log.status && log.status < 400 ? 'text-green-400' : 'text-amber-400'}>
                              {log.status}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* How it works / limits */}
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
            <button
              type="button"
              onClick={() => setShowTechDetails(!showTechDetails)}
              className="flex w-full items-center justify-between text-left"
            >
              <div className="flex items-center gap-2">
                <Cpu className="size-4 text-green-400" />
                <span className="text-xs font-semibold text-zinc-200">How this works, and what it can't see</span>
              </div>
              <span className="text-xs text-zinc-500 hover:text-zinc-300">{showTechDetails ? 'Hide' : 'Learn More'}</span>
            </button>

            {showTechDetails && (
              <div className="mt-3 space-y-3 border-t border-zinc-800 pt-3 text-xs text-zinc-400">
                <Detail icon={<Ban className="size-3.5" />} tone="green" title="Enforcement (Content-Security-Policy)">
                  The browser itself refuses connections, images, scripts, frames and form posts to any site except this
                  one and the public model-file hosts (Hugging Face, GitHub raw). The policy is sent as a page meta tag
                  and as an HTTP header; only the header covers the background workers.
                </Detail>
                <Detail icon={<Eye className="size-3.5" />} tone="blue" title="Observation (this log)">
                  Main-thread <code>fetch</code>/<code>XMLHttpRequest</code> calls are logged, plus every request the
                  browser blocks on this page. Requests made inside workers — including WebLLM model downloads — do not
                  appear here, though the policy still applies to them.
                </Detail>
                <Detail icon={<Sparkles className="size-3.5" />} tone="purple" title="On-device AI">
                  Gemini Nano runs inside Chrome; WebLLM runs open-weight models on your GPU via WebGPU. The only network
                  use is the one-time model download, which carries no personal data.
                </Detail>
                <Detail icon={<Lock className="size-3.5" />} tone="zinc" title="Local storage (not encrypted)">
                  Events, archives and profiles live in this browser's IndexedDB, unencrypted, like any site data.
                  Anyone with access to your browser profile could read them. &ldquo;Reset Session&rdquo; or clearing
                  site data deletes them.
                </Detail>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-zinc-800/80 bg-zinc-950 px-6 py-3 text-[11px] text-zinc-500">
          <div className="flex items-center gap-1.5 font-mono">
            <span className={`size-2 rounded-full ${cspActive && leakFree ? 'bg-green-400' : 'bg-amber-400'}`} />
            <span>
              {cspActive ? 'Policy enforced' : 'Policy not detected'} ·{' '}
              {leakFree ? 'no requests to unapproved sites observed' : 'unapproved request observed — see log'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-zinc-800 px-3 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

const TONES = {
  green: 'bg-green-500/10 text-green-400',
  blue: 'bg-blue-500/10 text-blue-400',
  purple: 'bg-purple-500/10 text-purple-400',
  zinc: 'bg-zinc-800 text-zinc-300',
} as const;

function Detail({
  icon,
  tone,
  title,
  children,
}: {
  icon: ReactNode;
  tone: keyof typeof TONES;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <div className={`mt-0.5 rounded p-1 ${TONES[tone]}`}>{icon}</div>
      <div>
        <strong className="font-medium text-zinc-200">{title}:</strong> {children}
      </div>
    </div>
  );
}
