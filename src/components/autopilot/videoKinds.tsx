import React, { useEffect, useState } from 'react';
import type { ReelEstimate } from '../../../server/estimate.ts';
import type { StyledModel } from '../../../server/styleGuide.ts';
import type { KitFormat, ModelChoice, VisualMode, VisualStyle } from '../../../server/types.ts';
import { apiFetch } from '../../lib/api';
import { Button, Choice, Note, Tag, errorText, rupees, unitPrice } from './ui';

export interface VideoKind {
  id: 'cartoon' | 'ai-3d' | 'ai-real' | 'simple' | 'pictures';
  mode: VisualMode;
  style: VisualStyle;
  title: string;
  hint: string;
  paid: boolean;
}

export const KINDS: VideoKind[] = [
  { id: 'cartoon', mode: 'cartoon-3d', style: '3d-animated', title: '3D cartoon', paid: false, hint: 'Drawn by this studio on your computer. Your characters act, talk and use your real app.' },
  { id: 'ai-3d', mode: 'ai-video', style: '3d-animated', title: '3D animation video', paid: true, hint: 'A paid AI video model makes it look like an animated film.' },
  { id: 'ai-real', mode: 'ai-video', style: 'real-photo', title: 'Realistic video', paid: true, hint: 'A paid AI video model makes it look like it was filmed with a camera.' },
  { id: 'simple', mode: 'animated', style: 'flat-illustration', title: 'Simple animation', paid: false, hint: 'Characters talk on bright backgrounds.' },
  { id: 'pictures', mode: 'ai-images', style: 'real-photo', title: 'AI pictures', paid: true, hint: 'One picture per scene, with gentle movement.' },
];
export const STYLE_NAME: Record<VisualStyle, string> = { '3d-animated': '3D animation', 'real-photo': 'Realistic', 'flat-illustration': 'Illustration' };

export function kindName(mode: VisualMode, style: VisualStyle): string {
  if (mode === 'own-film') return 'Finished film';
  if (mode === 'ai-images') return `AI pictures, ${STYLE_NAME[style].toLowerCase()}`;
  return KINDS.find((k) => k.mode === mode && (mode !== 'ai-video' || k.style === style))?.title || (style === 'flat-illustration' ? 'Illustrated video' : '3D animation video');
}

export function KindPicker({ value, onChange }: { value: VideoKind; onChange: (k: VideoKind) => void }) {
  const card = (k: VideoKind, small: boolean) => {
    const on = value.id === k.id;
    return (
      <button key={k.id} type="button" data-kind={k.id} aria-pressed={on} onClick={() => onChange(k)}
        className={`rounded-2xl border-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${small ? 'px-3 py-2.5' : 'p-4'} ${on ? 'border-[#EA580C] bg-orange-50 dark:bg-orange-500/15' : 'border-slate-200 hover:border-slate-300 dark:border-white/15'}`}>
        <span className="flex flex-wrap items-center gap-2">
          <span className={`font-display font-bold text-slate-900 dark:text-white ${small ? 'text-sm' : 'text-base'}`}>{k.title}</span>
          <Tag tone={k.paid ? 'warn' : 'good'}>{k.paid ? 'Paid AI model' : 'Free'}</Tag>
        </span>
        <span className="mt-1 block text-sm text-slate-600 dark:text-slate-300">{k.hint}</span>
      </button>
    );
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-3">{KINDS.slice(0, 3).map((k) => card(k, false))}</div>
      <div className="grid gap-3 sm:grid-cols-2">{KINDS.slice(3).map((k) => card(k, true))}</div>
    </div>
  );
}

export type StyleRow = Omit<StyledModel, 'video' | 'voice'>;
const same = (a: ModelChoice | undefined, b: { provider: string; model: string }) => a?.provider === b.provider && a.model === b.model;
/** What is sent to the studio for a picked row, with its quality. */
export const choiceOf = (row: StyleRow | undefined): ModelChoice | undefined => row && { provider: row.provider, model: row.model, ...(row.quality ? { quality: row.quality } : {}) };
const perSecond = (row: StyleRow, quality = row.quality) => row.qualities.find((q) => q.quality === quality)?.perSecondInr ?? null;

/** Only the models that can make this kind of video or picture, the recommended ones first, each with its price and its qualities. */
export function StyleModels({ step, style, value, onChange, disabled }: {
  step: 'image' | 'video'; style: VisualStyle; value?: ModelChoice; onChange: (choice: ModelChoice, row: StyleRow) => void; disabled?: boolean;
}) {
  const [rows, setRows] = useState<StyleRow[]>([]);
  const [error, setError] = useState('');
  const [all, setAll] = useState(false);

  useEffect(() => {
    let alive = true;
    setRows([]);
    setAll(false);
    setError('');
    apiFetch<{ models: StyleRow[]; choice?: ModelChoice }>(`/api/models/${step}?style=${style}`)
      .then((res) => {
        if (!alive) return;
        const list = res.models.map((m) => (same(value, m) && value?.quality && m.qualities.some((q) => q.quality === value.quality) ? { ...m, quality: value.quality } : m));
        const start = list.find((m) => same(value, m)) || list.find((m) => same(res.choice, m));
        // What is selected comes first, so it is never hidden further down the list.
        setRows(start ? [start, ...list.filter((m) => m !== start)] : list);
        // Without a value the parent learns which model would be used. A saved choice is never changed by itself.
        if (start && !value) onChange(choiceOf(start)!, start);
      })
      .catch((err) => alive && setError(errorText(err)));
    return () => {
      alive = false;
    };
  }, [step, style]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (row: StyleRow, quality = row.quality) => {
    const next = { ...row, quality };
    setRows((old) => old.map((r) => (r === row ? next : r)));
    onChange(choiceOf(next)!, next);
  };

  if (error) return <Note tone="bad">{error}</Note>;
  if (!rows.length) return <p className="py-3 text-sm text-slate-500">Loading the models that can do this...</p>;
  const best = rows.filter((r) => r.style.level === 'best');
  const shown = all ? rows : rows.filter((r) => r.style.level === 'best' || same(value, r));
  const rest = rows.length - best.length;
  return (
    <div>
      <ul role="radiogroup" aria-label={step === 'video' ? 'Video model' : 'Picture model'} className="max-h-[28rem] space-y-1.5 overflow-y-auto pr-1">
        {shown.map((r) => {
          const on = same(value, r);
          const price = step === 'video' ? perSecond(r) : r.unitInr;
          return (
            <li key={r.provider + r.model} className={`rounded-xl border transition-colors ${on ? 'border-[#EA580C] bg-orange-50 dark:bg-orange-500/15' : 'border-slate-200 hover:border-slate-300 dark:border-white/15'}`}>
              <button type="button" role="radio" aria-checked={on} disabled={disabled} onClick={() => pick(r)}
                className={`flex w-full items-start gap-3 rounded-xl px-3 pt-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:opacity-60 ${r.qualities.length ? 'pb-1.5' : 'pb-2.5'}`}>
                <span aria-hidden className={`mt-1 h-3.5 w-3.5 shrink-0 rounded-full border-2 ${on ? 'border-[#EA580C] bg-[#EA580C] ring-2 ring-inset ring-white dark:ring-[#15171C]' : 'border-slate-300 dark:border-white/30'}`} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">{r.name}</span>
                    {r.style.level === 'best' && <Tag tone="good">Recommended</Tag>}
                  </span>
                  <span className="block text-sm text-slate-600 dark:text-slate-300">{r.style.why}</span>
                </span>
                <span className="shrink-0 text-right text-sm">
                  <span className="block font-semibold tabular-nums text-slate-900 dark:text-white">{price === null ? 'Not published' : unitPrice(price)}</span>
                  <span className="block text-slate-500 dark:text-slate-400">{step === 'video' ? 'per second' : 'per picture'}</span>
                </span>
              </button>
              {r.qualities.length > 0 && (
                <div className="flex flex-wrap gap-1.5 px-3 pb-2.5 pl-9" aria-label={`Quality of ${r.name}`}>
                  {r.qualities.map((q) => {
                    const chosen = r.quality === q.quality;
                    return (
                      <button key={q.quality} type="button" disabled={disabled} aria-pressed={on && chosen} onClick={() => pick(r, q.quality)}
                        className={`rounded-md border px-2 py-1 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:opacity-60 ${on && chosen
                          ? 'border-[#EA580C] bg-[#EA580C] text-white'
                          : `bg-white hover:border-slate-400 dark:bg-transparent ${chosen ? 'border-slate-400 text-slate-900 dark:border-white/50 dark:text-white' : 'border-slate-200 text-slate-600 dark:border-white/15 dark:text-slate-300'}`}`}>
                        {q.quality} <span className={on && chosen ? 'font-medium' : 'font-medium text-slate-500 dark:text-slate-400'}>{q.perSecondInr === null ? '' : `${unitPrice(q.perSecondInr)}/s`}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {rest > 0 && <button type="button" onClick={() => setAll(!all)} className="mt-2 text-sm font-semibold text-[#C2410C] underline underline-offset-2 dark:text-orange-300">{all ? 'Show only the recommended ones' : `Show ${rest} more that can do this`}</button>}
      {step === 'video' && <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Instagram and Facebook show reels in 1080p at most. 2K and 4K cost more, but look the same there.</p>}
    </div>
  );
}

export interface SpendLimits { perScene: number; perPiece: number }
export interface PickedModels { image?: StyleRow; video?: StyleRow }

/** The two model lists for a paid kind. What the reel costs is shown next to the Create button. */
export function KindModels({ kind, style, onStyle, picked, onPicked, onGoTo }: {
  kind: VideoKind; style: VisualStyle; onStyle: (s: VisualStyle) => void; picked: PickedModels; onPicked: (p: PickedModels) => void;
  onGoTo: (page: 'models' | 'connections') => void;
}) {
  const latest = React.useRef(picked);
  latest.current = picked;
  const pick = (step: 'image' | 'video') => (_: ModelChoice, row: StyleRow) => {
    latest.current = { ...latest.current, [step]: row };
    onPicked(latest.current);
  };
  const steps = kind.mode === 'ai-video' ? (['video', 'image'] as const) : (['image'] as const);
  const chosen = steps.map((s) => picked[s]).filter((r): r is StyleRow => Boolean(r));
  return (
    <div className="space-y-4" data-tour="kind-models">
      {kind.mode === 'ai-images' && (
        <div className="flex flex-wrap gap-2">{(Object.keys(STYLE_NAME) as VisualStyle[]).map((s) => <Choice key={s} on={style === s} onClick={() => onStyle(s)}>{STYLE_NAME[s]}</Choice>)}</div>
      )}
      <div className={kind.mode === 'ai-video' ? 'grid gap-5 lg:grid-cols-2' : ''}>
        {steps.map((s) => (
          <div key={s}>
            <h4 className="mb-1 text-sm font-semibold text-slate-800 dark:text-slate-200">{s === 'video' ? 'Video model and quality' : 'Picture model'}</h4>
            <p className="mb-2 text-sm text-slate-500 dark:text-slate-400">{s === 'video' ? `Models that can make ${style === 'real-photo' ? 'realistic' : '3D animation'} reels.` : 'Draws the first picture of each scene. The video starts from it.'}</p>
            <StyleModels step={s} style={style} value={choiceOf(picked[s])} onChange={pick(s)} />
          </div>
        ))}
      </div>
      {chosen.some((r) => !r.connected) && (
        <Note tone="warn">
          <span className="flex flex-wrap items-center justify-between gap-3">
            <span>These models need a key first: OpenRouter, or Vaaya for the models marked with that name.</span>
            <Button onClick={() => onGoTo('connections')}>Add the key</Button>
          </span>
        </Note>
      )}
    </div>
  );
}

/** What this reel will cost, step by step. It follows every choice on the page. */
export function ReelCost({ kind, style, formats, models, lengthSec, sheet, onGoTo }: {
  kind: VideoKind; style: VisualStyle; formats: KitFormat[]; models: { image?: ModelChoice; video?: ModelChoice }; lengthSec?: number;
  /** All frames are drawn in one picture. */
  sheet?: boolean; onGoTo: (page: 'models' | 'connections') => void;
}) {
  const [cost, setCost] = useState<ReelEstimate | null>(null);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);
  useEffect(() => {
    const again = () => setRound((n) => n + 1);
    window.addEventListener('studio-models-changed', again);
    return () => window.removeEventListener('studio-models-changed', again);
  }, []);
  const waiting = kind.paid && (!models.image || (kind.mode === 'ai-video' && !models.video));
  const ask = JSON.stringify({
    visualMode: kind.mode, visualStyle: style, formats, lengthSec, ...(sheet ? { frames: 'sheet' } : {}),
    models: kind.paid ? { image: models.image, ...(kind.mode === 'ai-video' ? { video: models.video } : {}) } : undefined,
  });
  useEffect(() => {
    if (waiting) {
      setCost(null);
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      apiFetch<ReelEstimate>('/api/estimate', { method: 'POST', body: ask })
        .then((r) => alive && (setCost(r), setError('')), (err) => alive && (setCost(null), setError(errorText(err))));
    }, 150);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [ask, waiting, round]);

  const reel = formats.includes('reel');
  const total = !cost ? '...' : cost.totalInr === 0 && !cost.open ? 'Free' : `${cost.open ? 'from' : 'about'} ${rupees(cost.totalInr)}`;
  return (
    <section aria-label="Cost" data-tour="cost" className="rounded-2xl bg-slate-50 p-4 dark:bg-white/5 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Cost of this {reel ? 'reel' : 'piece'}</h3>
        <span className="font-display text-xl font-bold tabular-nums text-slate-900 dark:text-white" role="status">{total}</span>
      </div>
      {error && <p className="mt-1 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {cost && (
        <ul className="mt-2 space-y-1 text-sm text-slate-600 dark:text-slate-300">
          {cost.lines.map((l) => (
            <li key={l.label} className="flex justify-between gap-4">
              <span><span className="font-semibold text-slate-800 dark:text-slate-200">{l.label}</span> {l.detail}</span>
              <span className="shrink-0 tabular-nums">{l.inr === null ? 'Not published' : l.inr === 0 ? 'Free' : rupees(l.inr)}</span>
            </li>
          ))}
        </ul>
      )}
      {cost && kind.paid && <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{lengthSec ? `For ${lengthSec} seconds in about ${cost.scenes} scenes.` : 'For a normal reel of five scenes.'} You see the exact price after the script is written, and nothing is bought before you agree.</p>}
      {cost && cost.over.length > 0 && (
        <div className="mt-3">
          <Note tone="warn">
            <span className="flex flex-wrap items-center justify-between gap-3">
              <span>This is above your spending limit of {cost.over.join(' and ')}, so it would be stopped before anything is bought.</span>
              <Button onClick={() => onGoTo('models')}>Change my limits</Button>
            </span>
          </Note>
        </div>
      )}
    </section>
  );
}
