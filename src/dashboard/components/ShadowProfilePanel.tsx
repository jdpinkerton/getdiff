import { useState } from 'react';
import { Brain, ChevronDown, Fingerprint, LoaderCircle, Target, TriangleAlert, User } from 'lucide-react';
import type { InferredTag, ShadowProfile, TagCategory } from '@/shared/types';
import { ENGINE_INFO } from '@/ai/engine';
import type { Persona } from '@/simulation';
import { Chip, ConfidenceBar, Panel } from './ui';

const CAT_META: Record<TagCategory, { label: string; tone: 'green' | 'red' | 'amber' | 'sky' }> = {
  interest: { label: 'Interests', tone: 'green' },
  psychographic: { label: 'Psychographic', tone: 'red' },
  demographic: { label: 'Demographic', tone: 'sky' },
  commercial: { label: 'Commercial', tone: 'amber' },
};

function Field({ label, value }: { label: string; value: string }) {
  const unknown = !value || value.toLowerCase().startsWith('unknown') || value === 'Undetermined';
  return (
    <div className="rounded-md bg-zinc-950/60 px-2.5 py-1.5 ring-1 ring-zinc-800">
      <div className="font-mono text-[10px] uppercase tracking-wide text-zinc-500">{label}</div>
      <div className={`break-words text-sm ${unknown ? 'text-zinc-400' : 'text-zinc-100'}`}>{unknown ? 'Not enough evidence' : value}</div>
    </div>
  );
}

function TagGroup({ category, tags }: { category: TagCategory; tags: InferredTag[] }) {
  if (!tags.length) return null;
  const meta = CAT_META[category];
  return (
    <div>
      <h4 className="mb-1.5 font-mono text-[10px] uppercase tracking-wide text-zinc-500">{meta.label}</h4>
      <ul className="space-y-1.5">
        {tags.map((t) => (
          <li key={t.label} title={t.evidence.join(' · ')}>
            <div className="mb-0.5 flex items-baseline justify-between gap-2 text-xs">
              <span className="truncate text-zinc-200">{t.label}</span>
              <span className="font-mono text-zinc-500">{Math.round(t.confidence * 100)}%</span>
            </div>
            <ConfidenceBar value={t.confidence} tone={meta.tone} />
            <details className="mt-1 text-[11px] text-zinc-400">
              <summary className="cursor-pointer py-1 text-sky-300">Why this signal?{t.supportCount !== undefined ? ` ${t.supportCount} distinct items` : ''}</summary>
              <p className="break-words leading-relaxed">{t.evidence.length ? t.evidence.join(' · ') : 'No supporting snippets were supplied by the model.'}</p>
              <p className="mt-1 text-zinc-500">Content may reflect curiosity, criticism or a broad ad campaign. It does not establish a personal attribute.</p>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** `persona` is only passed in Simulation mode — real extension feeds have no ground truth. */
export function ShadowProfilePanel({ profile, busy, persona }: { profile?: ShadowProfile; busy: boolean; persona?: Persona }) {
  const [showTruth, setShowTruth] = useState(false);
  const cats: TagCategory[] = ['interest', 'psychographic', 'commercial', 'demographic'];

  return (
    <Panel
      title="Inferred Shadow Profile"
      icon={<Fingerprint className="size-3.5" />}
      right={
        <span className="flex items-center gap-2 font-mono text-[10px] text-zinc-500">
          {busy && <LoaderCircle className="size-3 animate-spin text-green-400" />}
          {profile ? `${ENGINE_INFO[profile.engine].label} · ${profile.latencyMs}ms · n=${profile.basedOnEventCount}` : 'no profile yet'}
        </span>
      }
      className="min-h-0"
    >
      <div className="scroll-thin min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <p className="text-xs leading-relaxed text-zinc-400">
          Estimates from observed content, not access to the platform’s private profile. Scores show signal strength, not the probability a claim is true.
        </p>
        <blockquote className="rounded-lg border-l-2 border-green-500/60 bg-green-500/5 p-3 font-mono text-[13px] leading-relaxed text-green-100/90">
          {profile?.summary ?? 'Insufficient telemetry. Waiting for feed events…'}
        </blockquote>

        <div>
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-zinc-300"><User className="size-3.5" /> Demographics</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Field label="Age" value={profile?.demographics.ageRange ?? ''} />
            <Field label="Gender" value={profile?.demographics.gender ?? ''} />
            <Field label="Location" value={profile?.demographics.location ?? ''} />
            <Field label="Life stage" value={profile?.demographics.lifeStage ?? ''} />
            <Field label="Income" value={profile?.demographics.incomeBracket ?? ''} />
            <Field label="Emotional state" value={profile?.psychographics.emotionalState ?? ''} />
          </div>
        </div>

        {profile && (profile.psychographics.vulnerabilities.length > 0 || profile.commercial.segments.length > 0) && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-zinc-300"><TriangleAlert className="size-3.5 text-red-400" /> Possible sensitive signals</h3>
              <div className="flex flex-wrap gap-1.5">
                {profile.psychographics.vulnerabilities.length
                  ? profile.psychographics.vulnerabilities.map((v) => <Chip key={v} tone="red">{v}</Chip>)
                  : <span className="text-xs text-zinc-600">none detected yet</span>}
              </div>
            </div>
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-zinc-300"><Target className="size-3.5 text-amber-400" /> Possible ad interests</h3>
              <div className="flex flex-wrap gap-1.5">
                {profile.commercial.segments.map((s) => <Chip key={s} tone="amber">{s.replace('In-Market: ', '')}</Chip>)}
              </div>
              {profile.commercial.advertiserCategories.length > 0 && (
                <p className="mt-1.5 text-[11px] text-zinc-500">Ads seen: {profile.commercial.advertiserCategories.join(', ')}</p>
              )}
            </div>
          </div>
        )}

        {profile && profile.tags.length > 0 && (
          <div>
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-zinc-300"><Brain className="size-3.5" /> Inferred tags</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              {cats.map((c) => <TagGroup key={c} category={c} tags={profile.tags.filter((t) => t.category === c)} />)}
            </div>
          </div>
        )}

        {persona && <div className="rounded-lg ring-1 ring-zinc-800">
          <button type="button" aria-expanded={showTruth} onClick={() => setShowTruth((s) => !s)} className="flex w-full items-center justify-between px-3 py-2 text-xs text-zinc-400 hover:text-zinc-200">
            <span>Ground truth for <span className="text-zinc-200">{persona.name.split(':')[0]}</span> (hidden from the AI)</span>
            <ChevronDown className={`size-4 transition ${showTruth ? 'rotate-180' : ''}`} />
          </button>
          {showTruth && (
            <ul className="space-y-1 border-t border-zinc-800 px-3 py-2 text-xs text-zinc-300">
              {persona.groundTruth.map((g) => <li key={g}>• {g}</li>)}
            </ul>
          )}
        </div>}
      </div>
    </Panel>
  );
}
