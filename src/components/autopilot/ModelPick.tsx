import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Bot, Check, ChevronDown, X } from 'lucide-react';
import type { CatalogModel } from '../../../server/modelCatalog.ts';
import type { ModelChoice, ModelStep, ModelTask, VisualStyle } from '../../../server/types.ts';
import { apiFetch } from '../../lib/api';
import type { PrimaryNavSection } from '../../types/studio';
import { Button, Note, Tag, errorText, inputClass, type Toast } from './ui';

/** Lets any small part of a page send the owner to another page, such as Connections for a key. */
export const GoTo = createContext<(page: PrimaryNavSection) => void>(() => undefined);

export type ModelRow = Omit<CatalogModel, 'video'> & { style?: { level: 'best' | 'capable' | 'unable'; why: string }; suggested?: { at: number; why: string } };
interface Answer { models: ModelRow[]; choice?: ModelChoice | null; own?: boolean }

const CHANGED = 'studio-models-changed';
const query = (step: ModelStep, task?: ModelTask, style?: VisualStyle) => `/api/models/${step}${style ? `?style=${style}` : task ? `?task=${task}` : ''}`;
const same = (m: ModelRow, c?: ModelChoice | null) => Boolean(c) && m.provider === c!.provider && (!c!.model || m.model === c!.model);

/** The models for one job, and the one in use. Every picker on the page follows a change made in another one. */
/** What each kind of work is called, so a list never mixes writers with painters. */
const KIND: Record<ModelStep, string> = { script: 'text models', image: 'picture models', video: 'video models', voice: 'voice models' };
const whyOf = (m: ModelRow) => m.suggested?.why || (m.style?.level === 'best' ? m.style.why : undefined);

export function useModel(step: ModelStep, task?: ModelTask, style?: VisualStyle) {
  const [data, setData] = useState<Answer | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      setData(await apiFetch<Answer>(query(step, task, style)));
      setError('');
    } catch (err) {
      setError(errorText(err));
    }
  }, [step, task, style]);
  useEffect(() => {
    setData(null);
    void load();
    const again = () => void load();
    window.addEventListener(CHANGED, again);
    return () => window.removeEventListener(CHANGED, again);
  }, [load]);
  return { models: data?.models || [], choice: data?.choice, own: Boolean(data?.own), current: data?.models.find((m) => same(m, data.choice)), loading: !data && !error, error };
}

const priceOf = (m: ModelRow) => (m.unitInr === 0 ? (m.provider === 'claude-subscription' ? 'In your plan' : 'Free') : m.price);

/**
 * "AI model: ..." with a list behind it. It sits next to the button it belongs to.
 * With task or style the choice is remembered for that job. With onPick it is only handed back, for example for one film.
 */
export function ModelPick({ label, step, task, style, value, onPick, onToast, disabled, auto, className = '' }: {
  label: string; step: ModelStep; task?: ModelTask; style?: VisualStyle; value?: ModelChoice; onPick?: (choice: ModelChoice) => unknown;
  onToast: Toast; disabled?: boolean;
  /** What happens while nothing is picked, such as "Chosen by the quality mode". */
  auto?: string; className?: string;
}) {
  const { models, choice, own, loading, error } = useModel(step, task, style);
  const [open, setOpen] = useState(false);
  const now = models.find((m) => same(m, value || choice));
  const save = async (body: Record<string, unknown>, name: string) => {
    setOpen(false);
    try {
      if (onPick) return void (await onPick(body as unknown as ModelChoice));
      await apiFetch(`/api/models/${step}`, { method: 'PUT', body: JSON.stringify({ ...body, task, style }) });
      window.dispatchEvent(new Event(CHANGED));
      onToast(`${label}: ${name}`);
    } catch (err) {
      onToast(errorText(err), 'error');
    }
  };
  const missing = !loading && !error && !now && !auto;
  return (
    <>
      <button type="button" disabled={disabled || loading} onClick={() => setOpen(true)} data-model-pick={task || style || step} aria-haspopup="dialog"
        className={`inline-flex min-h-11 min-w-0 max-w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-left transition-colors hover:border-[#EA580C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 ${className}`}>
        <Bot className="h-5 w-5 shrink-0 text-[#EA580C] dark:text-orange-300" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{label}</span>
          <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">
            {loading ? 'Loading...' : error ? 'The model list did not load' : now ? now.name : missing ? 'Pick a model' : auto}
            {now && <span className="font-normal text-slate-500 dark:text-slate-400"> {now.connected ? priceOf(now) : 'needs a key'}</span>}
          </span>
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
      </button>
      {open && <ModelDialog title={label} step={step} models={models} now={now} error={error} onClose={() => setOpen(false)}
        onPick={(m) => save({ provider: m.provider, model: m.model }, m.name)}
        reset={!onPick && task && own ? () => save({ clear: true }, auto || 'the default writer') : undefined} resetText={auto || 'Use the default writer'} />}
    </>
  );
}

const SHOWN = 40;

function ModelDialog({ title, step, models, now, error, onClose, onPick, reset, resetText }: {
  title: string; step: ModelStep; models: ModelRow[]; now?: ModelRow; error: string; onClose: () => void; onPick: (m: ModelRow) => void; reset?: () => void; resetText: string;
}) {
  const box = useRef<HTMLDialogElement>(null);
  const go = useContext(GoTo);
  const [search, setSearch] = useState('');
  useEffect(() => { box.current?.showModal(); }, []);
  const { suggested, rest } = useMemo(() => {
    const q = search.toLowerCase().trim();
    const usable = models.filter((m) => m.style?.level !== 'unable' && (!q || `${m.name} ${m.model}`.toLowerCase().includes(q)));
    // Styled lists already come in the recommended order. For the rest the studio's own order counts. A model whose key is there goes first.
    const place = (m: ModelRow, i: number) => (m.connected ? 0 : 1000) + (m.suggested ? m.suggested.at * 2 + (m.provider === 'vaaya' ? 1 : 0) : i / 1000);
    const best = usable.map((m, i) => ({ m, p: place(m, i) })).filter(({ m }) => whyOf(m)).sort((x, y) => x.p - y.p).map(({ m }) => m).slice(0, 12);
    const others = usable.filter((m) => !best.includes(m));
    return { suggested: best, rest: [...others.filter((m) => m === now), ...others.filter((m) => m !== now && m.connected), ...others.filter((m) => m !== now && !m.connected)] };
  }, [models, now, search]);
  const locked = models.filter((m) => !m.connected && m.provider !== 'local').length;
  const noKey = !models.some((m) => m.connected && (m.provider === 'openrouter' || m.provider === 'vaaya'));
  return (
    <dialog ref={box} aria-label={title} onClose={onClose} onClick={(e) => e.target === box.current && onClose()}
      className="m-auto max-h-[85dvh] w-[calc(100%-1.5rem)] max-w-xl rounded-3xl bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/50 dark:bg-[#17191F] dark:text-white">
      <div className="flex max-h-[85dvh] flex-col">
        <div className="flex items-center justify-between gap-3 px-5 pt-5">
          <h2 className="font-display text-lg font-bold tracking-tight">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:text-slate-300 dark:hover:bg-white/10"><X className="h-5 w-5" /></button>
        </div>
        <div className="space-y-3 px-5 pb-3 pt-3">
          <input aria-label="Search models" className={inputClass} placeholder={`Search ${models.length} ${KIND[step]}`} value={search} onChange={(e) => setSearch(e.target.value)} />
          {error && <Note tone="bad">{error}</Note>}
          {noKey && locked > 0 && (
            <Note tone="warn"><span className="flex flex-wrap items-center justify-between gap-2"><span>These models need one key: OpenRouter, or Vaaya to pay in rupees by UPI.</span><Button onClick={() => { onClose(); go('connections'); }}>Add a key</Button></span></Note>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto border-t border-slate-100 dark:border-white/10">
          {suggested.length > 0 && <><h3 className="px-5 pb-1 pt-4 text-sm font-bold text-[#C2410C] dark:text-orange-300">Suggested for this job</h3><ul>{suggested.map((m) => <Row key={m.provider + m.model} m={m} on={m === now} onPick={onPick} />)}</ul></>}
          {rest.length > 0 && <><h3 className="px-5 pb-1 pt-5 text-sm font-bold text-slate-600 dark:text-slate-300">{suggested.length ? 'All other' : 'All'} {KIND[step]}</h3><ul>{rest.slice(0, SHOWN).map((m) => <Row key={m.provider + m.model} m={m} on={m === now} onPick={onPick} />)}</ul></>}
          {!suggested.length && !rest.length && !error && <p className="px-5 py-6 text-sm text-slate-500">No model matches that search.</p>}
          {rest.length > SHOWN && <p className="px-5 py-4 text-sm text-slate-500 dark:text-slate-400">{rest.length - SHOWN} more. Type a name to find them.</p>}
        </div>
        {reset && <div className="border-t border-slate-100 px-5 py-3 dark:border-white/10"><Button className="w-full" onClick={reset}>{resetText}</Button></div>}
      </div>
    </dialog>
  );
}

function Row({ m, on, onPick }: { m: ModelRow; on: boolean; onPick: (m: ModelRow) => void }) {
  return (
    <li className="border-b border-slate-100 last:border-0 dark:border-white/10">
      <button type="button" aria-pressed={on} onClick={() => onPick(m)} className={`flex w-full items-start gap-3 px-5 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-orange-500 ${on ? 'bg-orange-50 dark:bg-orange-500/15' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold">{m.name}</span>{!m.connected && <Tag>Needs a key</Tag>}</span>
          <span className="mt-0.5 block text-sm text-slate-600 dark:text-slate-400">{[priceOf(m), whyOf(m) || m.style?.why || m.notes[0]].filter(Boolean).join('. ')}</span>
        </span>
        {on && <Check className="mt-0.5 h-5 w-5 shrink-0 text-[#EA580C]" />}
      </button>
    </li>
  );
}
