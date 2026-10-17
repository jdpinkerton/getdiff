import { useEffect, useState } from 'react';
import { Copy, Download } from 'lucide-react';

/** Served next to index.html by `npm run build:all` (scripts/package.mjs). */
export const EXTENSION_ZIP = './getdiff-extension.zip';

/** Is the packaged extension available on this host? (Absent under `npm run dev`.) */
export function useExtensionZipAvailable(): boolean | null {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(EXTENSION_ZIP, { method: 'HEAD', cache: 'no-store' })
      .then((r) => !cancelled && setOk(r.ok && !(r.headers.get('content-type') ?? '').includes('text/html')))
      .catch(() => !cancelled && setOk(false));
    return () => {
      cancelled = true;
    };
  }, []);
  return ok;
}

function CopyChip({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="inline-flex items-center gap-1 rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200 ring-1 ring-zinc-700 hover:bg-zinc-700"
      title="Copy — browsers don't allow pages to link to chrome:// URLs"
    >
      {text}
      <Copy className="size-2.5 text-zinc-400" />
      {copied && <span className="text-green-400">copied</span>}
    </button>
  );
}

/**
 * How to install the browser extension without building anything: download
 * the packaged zip from this same site, unzip, Load unpacked.
 */
export function ExtensionInstallSteps({ compact = false }: { compact?: boolean }) {
  const available = useExtensionZipAvailable();

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      {available === false ? (
        <p className="text-[11px] leading-relaxed text-zinc-400">
          The packaged extension isn't on this server (dev mode). Run{' '}
          <code className="text-zinc-200">npm run build:all</code> and load the{' '}
          <code className="text-zinc-200">dist-extension</code> folder, or use <code className="text-zinc-200">npm start</code>.
        </p>
      ) : (
        <a
          href={EXTENSION_ZIP}
          download="getdiff-extension.zip"
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-green-500/15 px-3 py-1.5 text-xs font-medium text-green-300 ring-1 ring-green-500/30 transition hover:bg-green-500/25"
        >
          <Download className="size-3.5" /> Download the extension (.zip)
        </a>
      )}
      <ol className="list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-zinc-400 marker:text-zinc-600">
        <li>
          Unzip it (Windows: right-click → <em>Extract All</em>).
        </li>
        <li>
          Open <CopyChip text="chrome://extensions" /> in Chrome, Edge or Brave and turn on <strong className="text-zinc-300">Developer mode</strong>.
        </li>
        <li>
          Click <strong className="text-zinc-300">Load unpacked</strong> and pick the unzipped folder.
        </li>
        <li>Open TikTok, YouTube or Reddit — the <span className="font-mono text-green-300">-+ getdiff</span> pill appears bottom-right.</li>
      </ol>
      <p className="text-[10px] leading-relaxed text-zinc-500">
        Drag it anywhere; right-click for options. To switch it off, click its <span className="font-mono">×</span> or
        right-click the getdiff toolbar icon. It runs inside Chrome, so closing the dashboard doesn't stop it.
      </p>
      {!compact && (
        <p className="text-[10px] leading-relaxed text-zinc-500">
          It runs entirely in your browser and has no server to talk to. Click its toolbar icon to open the dashboard in Chrome's
          side panel.
        </p>
      )}
    </div>
  );
}
