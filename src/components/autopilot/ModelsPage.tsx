import React, { useEffect, useState } from 'react';
import type { BrandSettings, ModelChoice, ModelTask, VisualStyle } from '../../../server/types.ts';
import { apiFetch } from '../../lib/api';
import { ModelPick } from './ModelPick';
import { Button, Card, Choice, Field, Note, Tag, errorText, inputClass, type Toast } from './ui';
import { STYLE_NAME, StyleModels, choiceOf, type StyleRow } from './videoKinds';

/** Each kind of video has its own pair of models, because what is good at 3D is not always good at real faces. */
function KindOfVideoModels({ onToast }: { onToast: Toast }) {
  const [style, setStyle] = useState<VisualStyle>('3d-animated');
  const [now, setNow] = useState<Partial<Record<'image' | 'video', StyleRow>>>({});
  const pick = (step: 'image' | 'video') => async (choice: ModelChoice, row: StyleRow) => {
    // The first call only tells which model is in use. Later calls are the owner's choice.
    const first = !now[step];
    setNow((old) => ({ ...old, [step]: row }));
    if (first) return;
    try {
      await apiFetch(`/api/models/${step}`, { method: 'PUT', body: JSON.stringify({ ...choice, style }) });
      onToast(`${STYLE_NAME[style]}: ${row.name}${row.quality ? ` in ${row.quality}` : ''}`);
    } catch (err) {
      onToast(errorText(err), 'error');
    }
  };
  const value = (step: 'image' | 'video') => choiceOf(now[step]);
  return (
    <Card title="Video and pictures" hint="Choose the kind of video first. You then see only the models that can make it.">
      <div className="mb-4 flex flex-wrap gap-2" data-tour="style-tabs">
        {(Object.keys(STYLE_NAME) as VisualStyle[]).map((s) => <Choice key={s} on={style === s} onClick={() => { if (s !== style) { setNow({}); setStyle(s); } }}>{STYLE_NAME[s]}</Choice>)}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Video model</h3>
          <p className="mb-2 text-sm text-slate-500 dark:text-slate-400">Billed per second of video. Pick the quality under each model; the studio records the voice first and buys only the seconds it needs.</p>
          <StyleModels key={style} step="video" style={style} value={value('video')} onChange={pick('video')} />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Picture model</h3>
          <p className="mb-2 text-sm text-slate-500 dark:text-slate-400">Draws each scene. Prices, Hindi text and product photos are added by the studio, never by the model.</p>
          <StyleModels key={style} step="image" style={style} value={value('image')} onChange={pick('image')} />
        </div>
      </div>
    </Card>
  );
}

const LIMITS = [
  { key: 'maxCostPerSceneInr', label: 'One scene (₹)', fallback: 15 },
  { key: 'maxCostPerAdInr', label: 'One piece (₹)', fallback: 50 },
  { key: 'dailyBudgetInr', label: 'Per day (₹)', fallback: 250 },
  { key: 'monthlyBudgetInr', label: 'Per month (₹)', fallback: 500 },
  { key: 'maxDailyJobs', label: 'Requests per day', fallback: 40 },
] as const;

function SpendingLimits({ brand, onSaved, onToast }: { brand: BrandSettings; onSaved: () => Promise<void>; onToast: Toast }) {
  const [form, setForm] = useState(() => Object.fromEntries(LIMITS.map((l) => [l.key, String(brand[l.key] ?? l.fallback)])));
  const [busy, setBusy] = useState(false);
  const valid = LIMITS.every((l) => Number(form[l.key]) > 0);
  const save = async () => {
    setBusy(true);
    try {
      await apiFetch('/api/settings/brand', { method: 'PUT', body: JSON.stringify(Object.fromEntries(LIMITS.map((l) => [l.key, Number(form[l.key])]))) });
      await onSaved();
      onToast('Spending limits saved.');
    } catch (err) {
      onToast(errorText(err), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Spending limits" hint="Checked before the first paid request. A piece that would go over any of these is not started." action={<Button busy={busy} disabled={!valid} onClick={save}>Save limits</Button>}>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {LIMITS.map((l) => (
          <Field key={l.key} label={l.label}>
            <input type="number" min={1} inputMode="numeric" className={inputClass} value={form[l.key]} onChange={(e) => setForm({ ...form, [l.key]: e.target.value })} />
          </Field>
        ))}
      </div>
    </Card>
  );
}

const JOBS: Array<{ task: ModelTask; step: 'script' | 'image'; label: string; auto?: string }> = [
  { task: 'character', step: 'script', label: 'New characters' }, { task: 'story', step: 'script', label: 'Stories' },
  { task: 'script', step: 'script', label: 'Film scripts and captions' }, { task: 'advice', step: 'script', label: 'Model suggestions' },
  { task: 'week', step: 'script', label: 'Weekly plan' }, { task: 'film', step: 'script', label: 'Captions for your own videos' },
  { task: 'poster', step: 'script', label: 'Poster words' }, { task: 'poster-picture', step: 'image', label: 'Poster pictures', auto: 'Chosen by the quality mode' },
];

function Jobs({ onToast }: { onToast: Toast }) {
  const [plan, setPlan] = useState(false);
  useEffect(() => { apiFetch<{ claudePlan?: boolean }>('/api/models/script').then((r) => setPlan(Boolean(r.claudePlan)), () => undefined); }, []);
  const usePlan = async (on: boolean) => {
    setPlan(on);
    try {
      await apiFetch('/api/claude-plan', { method: 'PUT', body: JSON.stringify({ on }) });
      window.dispatchEvent(new Event('studio-models-changed'));
      onToast(on ? 'Your Claude plan is in the list of writers now.' : 'Your Claude plan is not used any more.');
    } catch (err) {
      setPlan(!on);
      onToast(errorText(err), 'error');
    }
  };
  return (
    <Card title="Every job and its AI" hint="The same buttons stand on each page, next to the work they do. Change a model here or there, it is the same choice.">
      <div className="grid gap-2 sm:grid-cols-2">{JOBS.map((j) => <ModelPick key={j.task} className="w-full" label={j.label} step={j.step} task={j.task} auto={j.auto} onToast={onToast} />)}</div>
      <div className="mt-5 grid gap-2 border-t border-slate-100 pt-5 dark:border-white/10 sm:grid-cols-2">
        <ModelPick className="w-full" label="Any other writing" step="script" onToast={onToast} />
        <ModelPick className="w-full" label="Voices" step="voice" onToast={onToast} />
      </div>
      <label className="mt-5 flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#EA580C]" checked={plan} onChange={(e) => void usePlan(e.target.checked)} />
        <span>Also offer my own Claude plan as a writer. While this is off, the studio never uses it.</span>
      </label>
    </Card>
  );
}

export function ModelsPage({ brand, onSaved, onToast, onGoToConnections }: {
  brand: BrandSettings; onSaved: () => Promise<void>; onToast: Toast; onGoToConnections: () => void;
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-300">
          Pick any model for each job. The studio keeps your data and builds the prompt that model needs, so you can switch at any time.
        </p>
        <Button onClick={onGoToConnections}>Add a key</Button>
      </div>
      <KindOfVideoModels onToast={onToast} />
      <Jobs onToast={onToast} />
      <SpendingLimits brand={brand} onSaved={onSaved} onToast={onToast} />
    </div>
  );
}
