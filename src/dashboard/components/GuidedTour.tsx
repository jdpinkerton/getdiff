import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Compass, X } from 'lucide-react';
import { ExtensionInstallSteps } from './ExtensionInstall';

export type TourTab = 'live' | 'history' | 'diff';

export interface TourStep {
  title: string;
  body: ReactNode;
  /** Dashboard state this step shows. */
  tab: TourTab;
  hudPreview?: boolean;
  inspector?: boolean;
  /** Extra preparation (e.g. load the demo export). */
  prepare?: () => Promise<void> | void;
}

export const TOUR_SEEN_KEY = 'getdiff.tourSeen';

export function readTourSeen(): boolean {
  try {
    return localStorage.getItem(TOUR_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markTourSeen(): void {
  try {
    localStorage.setItem(TOUR_SEEN_KEY, '1');
  } catch {
    /* private mode / blocked storage: the prompt just shows again next time */
  }
}

/** `?tour` (or `#tour`) in the URL starts the tour immediately — handy for portfolio links. */
export function tourRequestedInUrl(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).has('tour') || window.location.hash === '#tour';
}

export function buildTourSteps(loadDemoExport: () => Promise<void>): TourStep[] {
  return [
    {
      title: 'A feed being profiled, live',
      tab: 'live',
      body: (
        <>
          A synthetic persona (a burned-out Denver software engineer) is scrolling TikTok, YouTube and Reddit. Each card in the
          middle is one feed item with how long it held attention. On the right, getdiff infers the profile an ad system would
          build from that behaviour, entirely on this device.
        </>
      ),
    },
    {
      title: 'The browser extension',
      tab: 'live',
      hudPreview: true,
      body: (
        <>
          With the extension installed, this overlay sits on the real TikTok, YouTube or Reddit page and updates as you
          scroll. Click the pill and its tabs. The full dashboard can also dock in Chrome's side panel.
        </>
      ),
    },
    {
      title: 'What the platform admits',
      tab: 'history',
      prepare: loadDemoExport,
      body: (
        <>
          History Mode reads the data export a platform must hand over under GDPR/CCPA. This is a synthetic TikTok export,
          unzipped and parsed in a Web Worker. Nothing is uploaded. Drop in your own export to see yours.
        </>
      ),
    },
    {
      title: 'The Identity Diff',
      tab: 'diff',
      prepare: loadDemoExport,
      body: (
        <>
          Like <code className="text-zinc-200">git diff</code> for your profile: <span className="text-red-300">red</span> is
          what the export admits but the live feed doesn't show; <span className="text-green-300">green</span> is what your
          observed content suggests but the export does not list. These are estimates, not proof of the platform’s internal targeting.
        </>
      ),
    },
    {
      title: 'Proof it stays local',
      tab: 'diff',
      inspector: true,
      body: (
        <>
          A Content-Security-Policy locks the network. Click <strong className="text-zinc-200">Run Airgap Probe</strong>: the
          browser blocks all three attempts to reach an outside site. The log shows page fetch/XHR requests and CSP blocks;
          worker traffic has a separate policy check and is not included in that log.
        </>
      ),
    },
    {
      title: 'Try it on your own feed',
      tab: 'live',
      body: (
        <div className="space-y-2">
          <p>Install the extension in about a minute and browse normally:</p>
          <ExtensionInstallSteps compact />
        </div>
      ),
    },
  ];
}

/**
 * Bottom-left tour card (top on phones), drawn above the dashboard's modals
 * so it can narrate the HUD preview and the Zero-Trust Inspector.
 */
export function GuidedTour({
  steps,
  open,
  onClose,
  onShowStep,
}: {
  steps: TourStep[];
  open: boolean;
  onClose: () => void;
  onShowStep: (step: TourStep) => void;
}) {
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setIndex(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const step = steps[index];
    let cancelled = false;
    setBusy(Boolean(step.prepare));
    void (async () => {
      try {
        await step.prepare?.();
      } finally {
        if (!cancelled) {
          setBusy(false);
          onShowStep(step);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // onShowStep is stable (useCallback in App); steps are memoized.
  }, [open, index, steps, onShowStep]);

  if (!open) return null;
  const step = steps[index];
  const last = index === steps.length - 1;

  return (
    <aside
      role="dialog"
      data-guided-tour
      aria-label={`Guided tour, step ${index + 1} of ${steps.length}`}
      className="fixed inset-x-3 top-3 z-[70] max-h-[60vh] overflow-y-auto rounded-xl border border-sky-500/40 bg-zinc-950/95 p-4 shadow-2xl ring-1 ring-sky-500/20 backdrop-blur-md sm:inset-x-auto sm:top-auto sm:bottom-4 sm:left-4 sm:w-[380px]"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-sky-300">
          <Compass className="size-3.5" /> Tour · {index + 1}/{steps.length}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
          aria-label="End tour"
        >
          <X className="size-4" />
        </button>
      </div>
      <h3 className="text-sm font-semibold text-zinc-100">{step.title}</h3>
      <div className="mt-1.5 text-[12.5px] leading-relaxed text-zinc-400">{step.body}</div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex gap-1" aria-hidden>
          {steps.map((_, i) => (
            <span key={i} className={`h-1 w-4 rounded-full ${i <= index ? 'bg-sky-400' : 'bg-zinc-700'}`} />
          ))}
        </div>
        <div className="flex gap-1.5">
          {index > 0 && (
            <button
              type="button"
              onClick={() => setIndex((i) => i - 1)}
              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs text-zinc-300 ring-1 ring-zinc-700 hover:bg-zinc-800"
            >
              <ArrowLeft className="size-3.5" /> Back
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => (last ? onClose() : setIndex((i) => i + 1))}
            className="inline-flex items-center gap-1 rounded-md bg-sky-500/20 px-3 py-1 text-xs font-medium text-sky-200 ring-1 ring-sky-500/40 hover:bg-sky-500/30 disabled:opacity-50"
          >
            {busy ? 'Loading…' : last ? 'Finish' : 'Next'} {!last && !busy && <ArrowRight className="size-3.5" />}
          </button>
        </div>
      </div>
    </aside>
  );
}

/** Small, dismissible first-visit prompt. */
export function TourInvite({ onStart, onDismiss }: { onStart: () => void; onDismiss: () => void }) {
  return (
    <aside
      role="dialog"
      aria-label="Take the tour"
      className="fixed inset-x-3 bottom-3 z-[60] rounded-xl border border-sky-500/40 bg-zinc-950/95 p-4 shadow-2xl backdrop-blur-md sm:inset-x-auto sm:left-4 sm:bottom-4 sm:w-[340px]"
    >
      <p className="text-sm font-semibold text-zinc-100">New here?</p>
      <p className="mt-1 text-[12.5px] leading-relaxed text-zinc-400">
        A 60-second guided tour shows the live profiler, the extension, a GDPR export diff and the network lock. Nothing to
        install, and no data leaves your browser.
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={onStart}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-sky-500/20 px-3 py-1.5 text-xs font-medium text-sky-200 ring-1 ring-sky-500/40 hover:bg-sky-500/30"
        >
          <Compass className="size-3.5" /> Take the tour
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-md px-3 py-1.5 text-xs text-zinc-400 ring-1 ring-zinc-700 hover:bg-zinc-800 hover:text-zinc-200"
        >
          Explore on my own
        </button>
      </div>
    </aside>
  );
}
