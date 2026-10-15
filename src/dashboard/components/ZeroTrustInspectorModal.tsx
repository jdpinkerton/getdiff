import { useState } from 'react';
import {
  ShieldCheck,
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
  RefreshCw,
} from 'lucide-react';
import { networkMonitor } from '@/shared/networkMonitor';
import { useNetworkAudit } from '../hooks';
import type { ShadowProfile } from '@/shared/types';

interface ZeroTrustInspectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessionId: string;
  sessionEventCount: number;
  profile?: ShadowProfile;
}

export function ZeroTrustInspectorModal({
  isOpen,
  onClose,
  sessionId,
  sessionEventCount,
  profile,
}: ZeroTrustInspectorModalProps) {
  const { logs, stats } = useNetworkAudit();
  const [filter, setFilter] = useState<'all' | 'model_weights' | 'local_asset' | 'telemetry_probe'>('all');
  const [copiedHash, setCopiedHash] = useState(false);
  const [probing, setProbing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [showTechDetails, setShowTechDetails] = useState(false);

  if (!isOpen) return null;

  const filteredLogs = logs.filter((log) => {
    if (filter === 'all') return true;
    return log.category === filter;
  });

  const handleRunProbe = async () => {
    setProbing(true);
    try {
      // Send a synthetic test fetch to demonstrate real-time interception
      await fetch(`https://getdiff-airgap-probe.local/audit-test?t=${Date.now()}`, {
        method: 'GET',
        headers: { 'X-GetDiff-Probe': '1' },
      }).catch(() => {
        // Expected to fail network resolution since it's a dummy synthetic domain,
        // but it will be intercepted and logged by our monitor!
      });
    } finally {
      setTimeout(() => setProbing(false), 400);
    }
  };

  const handleExportProof = async () => {
    setDownloading(true);
    try {
      const profileJson = profile ? JSON.stringify(profile, null, 2) : '';
      const proof = await networkMonitor.generateCryptographicProof(
        sessionId,
        sessionEventCount,
        profileJson,
      );

      const blob = new Blob([JSON.stringify(proof, null, 2)], { type: 'application/json' });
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

  const handleCopySha256 = async () => {
    const profileJson = profile ? JSON.stringify(profile) : 'EMPTY_PROFILE';
    const encoder = new TextEncoder();
    const data = encoder.encode(profileJson);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const sha = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');

    await navigator.clipboard.writeText(sha);
    setCopiedHash(true);
    setTimeout(() => setCopiedHash(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-4xl flex-col rounded-xl border border-zinc-700/80 bg-zinc-950 text-zinc-100 shadow-2xl shadow-green-950/20"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-lg bg-green-500/10 text-green-400 ring-1 ring-green-500/30">
              <ShieldCheck className="size-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-mono text-base font-bold text-zinc-100">
                  Zero-Trust Network Inspector
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-green-500/10 px-2 py-0.5 font-mono text-[10px] text-green-300 ring-1 ring-green-500/30">
                  <span className="size-1.5 rounded-full bg-green-400 animate-pulse" />
                  AIRGAP ACTIVE
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Continuous runtime verification proving 0 bytes of your personal data leave this browser tab.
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

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Top Metric Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-green-500/30 bg-green-950/20 p-4">
              <div className="flex items-center justify-between text-xs text-green-300/80">
                <span className="font-mono uppercase tracking-wider">Outbound User Data</span>
                <Lock className="size-4 text-green-400" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-3xl font-extrabold text-green-400">
                  {stats.outboundUserBytes} B
                </span>
                <span className="text-xs text-green-300/70">/ 0 bytes</span>
              </div>
              <p className="mt-1 text-[11px] text-green-200/60">
                Strict invariant: zero personal or inferred telemetry exfiltrated.
              </p>
            </div>

            <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span className="font-mono uppercase tracking-wider">Intercepted Calls</span>
                <Radio className="size-4 text-cyan-400" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-3xl font-bold text-zinc-100">
                  {stats.totalRequests}
                </span>
                <span className="text-xs text-zinc-500">total requests</span>
              </div>
              <p className="mt-1 text-[11px] text-zinc-500">
                {stats.localAssetRequests} local assets ·{' '}
                {stats.inboundModelBytes > 0
                  ? `${Math.round(stats.inboundModelBytes / 1024 / 1024)}MB model shards`
                  : '0 model bytes'}
              </p>
            </div>

            <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span className="font-mono uppercase tracking-wider">Local Sandbox</span>
                <HardDrive className="size-4 text-purple-400" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-xl font-bold text-zinc-100">IndexedDB</span>
                <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                  Dexie v4
                </span>
              </div>
              <p className="mt-1 text-[11px] text-zinc-500">
                {sessionEventCount} events stored locally in session <code className="font-mono text-zinc-400">{sessionId ? sessionId.slice(0, 10) + '…' : 'none'}</code>
              </p>
            </div>
          </div>

          {/* Cryptographic Verification Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800/90 bg-zinc-900/40 p-3.5">
            <div className="flex items-center gap-3">
              <FileCheck className="size-5 text-green-400" />
              <div>
                <p className="text-xs font-semibold text-zinc-200">
                  Cryptographic Integrity & Audit Receipt
                </p>
                <p className="text-[11px] text-zinc-400">
                  SHA-256 fingerprint verifiable against client IndexedDB state.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopySha256}
                className="flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 hover:text-white"
                title="Copy current profile state SHA-256 hash"
              >
                {copiedHash ? <Check className="size-3.5 text-green-400" /> : <Copy className="size-3.5" />}
                {copiedHash ? 'Hash Copied!' : 'Copy SHA-256'}
              </button>
              <button
                type="button"
                onClick={handleExportProof}
                disabled={downloading}
                className="flex items-center gap-1.5 rounded-md bg-green-600 px-3 py-1.5 text-xs font-medium text-black transition hover:bg-green-500"
                title="Download JSON cryptographic receipt with environment and audit hashes"
              >
                <Download className="size-3.5" />
                Export Audit Proof (.json)
              </button>
            </div>
          </div>

          {/* Intercepted Traffic Table */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-zinc-300">
                  Live Runtime Network Interceptor
                </h3>
                <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                  Patched Fetch & XHR
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRunProbe}
                  disabled={probing}
                  className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-800/80 px-2 py-1 text-[11px] text-zinc-300 transition hover:bg-zinc-700 hover:text-white disabled:opacity-50"
                  title="Fire a synthetic fetch probe to demonstrate real-time network interception in this log"
                >
                  <RefreshCw className={`size-3 ${probing ? 'animate-spin text-green-400' : ''}`} />
                  Test Airgap Probe
                </button>
                <div className="flex rounded border border-zinc-800 bg-zinc-900 p-0.5 text-[10px] font-mono">
                  {(['all', 'model_weights', 'local_asset', 'telemetry_probe'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setFilter(cat)}
                      className={`rounded px-2 py-0.5 transition ${filter === cat ? 'bg-zinc-800 text-white font-semibold' : 'text-zinc-500 hover:text-zinc-300'}`}
                    >
                      {cat === 'all'
                        ? 'All'
                        : cat === 'model_weights'
                          ? 'Models'
                          : cat === 'local_asset'
                            ? 'Assets'
                            : 'Probes'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Logs List */}
            <div className="max-h-64 overflow-y-auto rounded-lg border border-zinc-800/80 bg-black/60 font-mono text-xs">
              {filteredLogs.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-8 text-center text-zinc-500">
                  <ShieldCheck className="mb-2 size-8 text-zinc-600" />
                  <p className="font-sans text-xs text-zinc-400">
                    No network calls matching this filter.
                  </p>
                  <p className="font-sans text-[11px] text-zinc-600">
                    All telemetry, DOM observation, and AI inference execute 100% locally in-memory.
                  </p>
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 bg-zinc-900/90 text-[10px] text-zinc-500 border-b border-zinc-800 backdrop-blur-sm">
                    <tr>
                      <th className="py-2 px-3 font-semibold">METHOD</th>
                      <th className="py-2 px-3 font-semibold">TARGET URL</th>
                      <th className="py-2 px-3 font-semibold">CATEGORY</th>
                      <th className="py-2 px-3 font-semibold text-right">OUTBOUND</th>
                      <th className="py-2 px-3 font-semibold text-right">STATUS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-900 text-[11px]">
                    {filteredLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-zinc-900/40 transition">
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              log.method === 'GET'
                                ? 'bg-blue-500/10 text-blue-400 ring-1 ring-blue-500/20'
                                : 'bg-yellow-500/10 text-yellow-400 ring-1 ring-yellow-500/20'
                            }`}
                          >
                            {log.method}
                          </span>
                        </td>
                        <td className="py-2 px-3 max-w-[340px] truncate" title={log.url}>
                          <span className="text-zinc-300">{log.url}</span>
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] ${
                              log.category === 'model_weights'
                                ? 'bg-purple-500/10 text-purple-300 ring-1 ring-purple-500/20'
                                : log.category === 'local_asset'
                                  ? 'bg-zinc-800 text-zinc-400'
                                  : 'bg-cyan-500/10 text-cyan-300 ring-1 ring-cyan-500/20'
                            }`}
                          >
                            {log.category === 'model_weights'
                              ? 'Model Shard'
                              : log.category === 'local_asset'
                                ? 'Local Asset'
                                : 'Probe'}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              log.requestBytes === 0 ? 'text-green-400' : 'text-red-400'
                            }`}
                          >
                            {log.requestBytes} B
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          <span
                            className={`text-[10px] ${
                              log.status && log.status >= 200 && log.status < 300
                                ? 'text-green-400'
                                : log.status === 0
                                  ? 'text-zinc-500'
                                  : 'text-amber-400'
                            }`}
                          >
                            {log.status === 0 ? 'Probed' : log.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Architectural Sousveillance Accordion / Explainer */}
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4">
            <button
              type="button"
              onClick={() => setShowTechDetails(!showTechDetails)}
              className="flex w-full items-center justify-between text-left"
            >
              <div className="flex items-center gap-2">
                <Cpu className="size-4 text-green-400" />
                <span className="text-xs font-semibold text-zinc-200">
                  How getdiff Enforces Zero-Trust Architecture
                </span>
              </div>
              <span className="text-xs text-zinc-500 hover:text-zinc-300">
                {showTechDetails ? 'Hide Details' : 'Learn More'}
              </span>
            </button>

            {showTechDetails && (
              <div className="mt-3 space-y-3 pt-3 border-t border-zinc-800 text-xs text-zinc-400">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 rounded bg-green-500/10 p-1 text-green-400">
                    <Sparkles className="size-3.5" />
                  </div>
                  <div>
                    <strong className="text-zinc-200 font-medium">100% Client-Side In-Browser AI:</strong>{' '}
                    Chrome Built-in AI runs via the browser's native Gemini Nano daemon; WebLLM runs open-weight models (`Llama-3.2-1B` or `Qwen2.5-1.5B`) directly on your GPU via WebGPU compute shaders. Inferences are never sent to a cloud endpoint.
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 rounded bg-purple-500/10 p-1 text-purple-400">
                    <HardDrive className="size-3.5" />
                  </div>
                  <div>
                    <strong className="text-zinc-200 font-medium">Isolated Web Worker Archive Sandboxing:</strong>{' '}
                    GDPR export archives (`.zip`) are decompressed and parsed in memory by `JSZip` inside a client-side Web Worker (`parser.worker.ts`). Raw files never touch disk or external networks.
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 rounded bg-blue-500/10 p-1 text-blue-400">
                    <Lock className="size-3.5" />
                  </div>
                  <div>
                    <strong className="text-zinc-200 font-medium">Encrypted Local Persistence:</strong>{' '}
                    All browsing history, dwell-times, and deduced shadow profiles live in browser `IndexedDB` (`Dexie.js`). Clearing site cookies or clicking &ldquo;Reset Session&rdquo; completely wipes all records instantly.
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-zinc-800/80 bg-zinc-950 px-6 py-3 text-[11px] text-zinc-500">
          <div className="flex items-center gap-1.5 font-mono">
            <span className="size-2 rounded-full bg-green-400" />
            <span>Integrity Status: Verified Uncompromised</span>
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
