import React, { useEffect, useState } from 'react';
import { CalendarDays, Copy, Download, Trash2 } from 'lucide-react';
import type { WeekPlan, WeekSlot } from '../../../server/types.ts';
import { apiFetch } from '../../lib/api';
import { copyText } from '../../lib/copyText';
import { STATUS } from './KitDetail';
import { TalkBox } from './Mic';
import { ModelPick } from './ModelPick';
import { Button, Card, Choice, Field, Note, Tag, errorText, inputClass, type Toast } from './ui';
import { isActive, type AutopilotState, type KitView } from './useAutopilot';

const dayName = (date: string) => new Date(`${date}T12:00:00+05:30`).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'short' });
const hourName = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? 'am' : 'pm'}`;
const HOURS = Array.from({ length: 17 }, (_, i) => i + 6);
/** What one film usually takes to draw. */
const MINUTES_EACH = 6;

/** One person's whole week: plan it, make it, then approve what is good. */
export function WeekCard({ state, isOwner, onChanged, onOpen, onToast, onGoToConnections }: {
  state: AutopilotState; isOwner: boolean; onChanged: () => Promise<void>; onOpen: (kitId: string) => void; onToast: Toast; onGoToConnections: () => void;
}) {
  const week = state.week;
  const [count, setCount] = useState(5);
  const [hour, setHour] = useState(19);
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState('');
  const [slots, setSlots] = useState<WeekSlot[]>(week?.slots || []);
  /** Nothing is ticked beforehand: each tick is the owner saying "I watched this one". */
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const saved = JSON.stringify(week?.slots || []);
  useEffect(() => setSlots(JSON.parse(saved) as WeekSlot[]), [saved]);

  const act = async (name: string, work: () => Promise<unknown>, done?: string) => {
    setBusy(name);
    try {
      await work();
      await onChanged();
      if (done) onToast(done);
    } catch (err) {
      onToast(errorText(err), 'error');
      await onChanged();
    } finally {
      setBusy('');
    }
  };
  const save = (next: WeekSlot[]) => {
    setSlots(next);
    return act('save', () => apiFetch('/api/week', { method: 'PUT', body: JSON.stringify({ slots: next }) }));
  };
  const change = (id: string, patch: Partial<WeekSlot>) => setSlots(slots.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  if (!week) {
    return (
      <Card title="My whole week" hint="Get a week of films, posts, stories and messages in one go. They are drawn on your computer, so they are free.">
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <span className="mb-2 block text-sm font-semibold text-slate-800 dark:text-slate-200">How many films?</span>
            <div className="flex flex-wrap gap-2">{[3, 5, 7].map((n) => <Choice key={n} on={count === n} onClick={() => setCount(n)}>{n} films</Choice>)}</div>
            <div className="mt-4 max-w-40"><Field label="Post at"><select className={inputClass} value={hour} onChange={(e) => setHour(Number(e.target.value))}>{HOURS.map((h) => <option key={h} value={h}>{hourName(h)}</option>)}</select></Field></div>
          </div>
          <Field label="Anything special this week?" hint="Optional. A festival, new stock, or something customers keep asking.">
            <span className="block"><TalkBox label="Anything special this week" rows={4} value={hint} onChange={setHint} onToast={onToast} placeholder="Type or speak. For example: new year week, fresh atta and oil stock, people are tired of the cold" /></span>
          </Field>
        </div>
        {state.cartoonProblem && <div className="mt-4"><Note tone="bad">{state.cartoonProblem}</Note></div>}
        <div className="mt-5 grid gap-2 lg:grid-cols-3">
          <ModelPick label="AI that plans the week" step="script" task="week" onToast={onToast} />
          <ModelPick label="AI that writes the scripts" step="script" task="script" onToast={onToast} />
          <ModelPick label="AI that speaks" step="voice" onToast={onToast} />
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-white/10">
          {busy === 'plan' && <span className="text-sm text-slate-500">Thinking of {count} different stories. This takes up to a minute.</span>}
          <Button kind="primary" className="px-6" disabled={!isOwner || Boolean(state.cartoonProblem)} busy={busy === 'plan'}
            onClick={() => act('plan', () => apiFetch<{ week: WeekPlan }>('/api/week/plan', { method: 'POST', body: JSON.stringify({ count, hour, hint }) }), 'Your week is planned. Read it, then make it.')}>
            <CalendarDays className="h-4 w-4" />Plan my week
          </Button>
        </div>
      </Card>
    );
  }

  const kitOf = (s: WeekSlot) => state.kits.find((k) => k.id === s.kitId);
  const unmade = slots.filter((s) => !kitOf(s));
  const ready = slots.filter((s) => kitOf(s)?.status === 'AWAITING_APPROVAL');
  const picked = ready.filter((s) => ticked.has(s.id));
  const connected = ready.some((s) => kitOf(s)!.options.some((o) => o.ready));
  const dirty = JSON.stringify(slots) !== saved;

  const approve = () => {
    const list = picked.map((s) => `${dayName(s.date)}, ${hourName(s.hour)}: ${kitOf(s)!.content?.title}`).join('\n');
    if (!window.confirm(`Schedule ${picked.length === 1 ? 'this film' : `these ${picked.length} films`} on every connected account?\n\n${list}`)) return;
    void act('approve', async () => {
      const { results } = await apiFetch<{ results: Array<{ ok: boolean; message: string }> }>('/api/week/approve', {
        method: 'POST', body: JSON.stringify({ picks: picked.map((s) => ({ slotId: s.id, expectedHash: kitOf(s)!.contentHash })) }),
      });
      const bad = results.filter((r) => !r.ok);
      if (bad.length) throw new Error(`${results.length - bad.length} scheduled, ${bad.length} not: ${[...new Set(bad.map((b) => b.message))].join(' ')}`);
    }, 'Your week is scheduled.');
  };

  return (
    <Card title="My whole week" hint={unmade.length ? 'Change any story, day or time. Then make them all.' : 'Watch each film and tick the ones you like. Then schedule them together.'}
      action={<Button kind="quiet" busy={busy === 'close'} onClick={() => window.confirm('Clear this plan and start a new week? Films that are already made stay under "Your pieces".') && act('close', () => apiFetch('/api/week', { method: 'DELETE' }))}>New week</Button>}>
      <ol className="divide-y divide-slate-100 dark:divide-white/10">
        {slots.map((s) => {
          const kit = kitOf(s);
          return (
            <li key={s.id} className="flex flex-wrap gap-4 py-4 first:pt-0 sm:flex-nowrap">
              <div className="w-full shrink-0 space-y-2 sm:w-44">
                <span className="block text-sm font-bold text-slate-900 dark:text-white">{dayName(s.date)}</span>
                <input type="date" aria-label="Day" className={inputClass} value={s.date} disabled={!isOwner || kit?.status === 'SCHEDULED' || kit?.status === 'PUBLISHED'} onChange={(e) => e.target.value && change(s.id, { date: e.target.value })} />
                <select aria-label="Time" className={inputClass} value={s.hour} disabled={!isOwner || kit?.status === 'SCHEDULED' || kit?.status === 'PUBLISHED'} onChange={(e) => change(s.id, { hour: Number(e.target.value) })}>{HOURS.map((h) => <option key={h} value={h}>{hourName(h)}</option>)}</select>
              </div>
              {kit ? <Made kit={kit} slot={s} on={ticked.has(s.id)} onToggle={() => { const next = new Set(ticked); if (!next.delete(s.id)) next.add(s.id); setTicked(next); }} onOpen={() => onOpen(kit.id)} onToast={onToast} /> : (
                <div className="min-w-0 flex-1 space-y-2">
                  <span className="block text-sm font-bold text-slate-900 dark:text-white">{s.title}</span>
                  <textarea aria-label={`Story of ${s.title}`} className={inputClass} rows={5} value={s.idea} onChange={(e) => change(s.id, { idea: e.target.value })} />
                  <div className="flex flex-wrap items-center gap-2">
                    <Choice on={s.look !== 'game'} onClick={() => change(s.id, { look: undefined })}>Cartoon</Choice>
                    <Choice on={s.look === 'game'} onClick={() => change(s.id, { look: 'game' })}>Video game look</Choice>
                    <span className="text-sm text-slate-500 dark:text-slate-400">{[...s.characterIds.map((id) => state.characters.find((c) => c.id === id)?.name)].filter(Boolean).join(', ')}</span>
                    <button type="button" aria-label={`Remove ${s.title}`} className="ml-auto rounded-lg p-2.5 text-slate-500 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-500/10" onClick={() => void save(slots.filter((x) => x.id !== s.id))}><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <div className="mt-4 flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-white/10">
        {dirty && <Button busy={busy === 'save'} onClick={() => void save(slots)}>Save changes</Button>}
        {unmade.length > 0 && (
          <>
            <span className="text-sm text-slate-600 dark:text-slate-300">About {unmade.length * MINUTES_EACH} minutes in total. Keep the studio open; you can do other work.</span>
            <Button kind="primary" disabled={!isOwner || dirty} busy={busy === 'make'} onClick={() => act('make', () => apiFetch('/api/week/make', { method: 'POST' }), 'Your films are being made, one after another.')}>Make {unmade.length === 1 ? 'the film' : `all ${unmade.length} films`} (free)</Button>
          </>
        )}
        {ready.length > 0 && !unmade.length && (connected
          ? <Button kind="primary" disabled={!isOwner || !picked.length || dirty} busy={busy === 'approve'} onClick={approve}>Approve and schedule{picked.length ? ` ${picked.length}` : ''}</Button>
          : (
            <>
              <span className="text-sm text-slate-600 dark:text-slate-300">Connect Instagram or Facebook to schedule them. Until then, download each film and copy its caption.</span>
              <Button onClick={onGoToConnections}>Open Connections</Button>
            </>
          ))}
      </div>
    </Card>
  );
}

function Made({ kit, slot, on, onToggle, onOpen, onToast }: { kit: KitView; slot: WeekSlot; on: boolean; onToggle: () => void; onOpen: () => void; onToast: Toast }) {
  const s = STATUS[kit.status];
  const file = (kind: string, more = '') => `/api/kits/${kit.id}/file/${kind}?v=${encodeURIComponent(kit.contentHash || kit.updatedAt)}${more}`;
  return (
    <div className="flex min-w-0 flex-1 gap-4">
      {kit.assets.reelFile && kit.contentHash
        ? <video src={file('reel')} poster={kit.assets.storyFile ? file('story') : undefined} controls playsInline preload="none" className="aspect-[9/16] h-52 shrink-0 rounded-xl bg-black" />
        : <div className="aspect-[9/16] h-52 shrink-0 rounded-xl bg-[#FFE8CC] dark:bg-white/10" />}
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-slate-900 dark:text-white">{kit.content?.title || slot.title}</span>
          <Tag tone={s.tone}>{s.text}</Tag>
        </div>
        <p className="line-clamp-3 text-sm text-slate-600 dark:text-slate-300">{isActive(kit) ? kit.message : kit.error || kit.content?.hook || slot.idea}</p>
        {isActive(kit) && <div className="h-2 max-w-md overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"><div className="h-full rounded-full bg-[#EA580C] transition-all duration-500" style={{ width: `${Math.max(4, kit.progress)}%` }} /></div>}
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={onOpen}>Open</Button>
          {kit.assets.reelFile && kit.contentHash && (
            <>
              <a href={file('reel', '&download=1')} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"><Download className="h-4 w-4" />Download</a>
              <Button kind="quiet" onClick={() => void copyText([kit.content!.caption, kit.content!.hashtags.join(' ')].join('\n\n')).then((ok) => onToast(ok ? 'Caption copied.' : 'This browser does not allow copying.', ok ? 'success' : 'error'))}><Copy className="h-4 w-4" />Copy caption</Button>
            </>
          )}
        </div>
        {kit.status === 'AWAITING_APPROVAL' && <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200"><input type="checkbox" className="h-4 w-4 accent-[#EA580C]" checked={on} onChange={onToggle} />I have watched it. Include it.</label>}
      </div>
    </div>
  );
}
