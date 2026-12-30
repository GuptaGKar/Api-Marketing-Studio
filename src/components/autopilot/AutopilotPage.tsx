import React, { useState } from 'react';
import { CalendarDays, ListChecks, Sparkles, Zap } from 'lucide-react';
import type { CartoonLook, KitFormat, LanguageOption, ProductItem, VisualStyle, WeeklyAutopilotSettings } from '../../../server/types.ts';
import { apiFetch } from '../../lib/api';
import { FilmsCard } from './FilmsCard';
import { KitDetail, STATUS, indiaTime } from './KitDetail';
import { TalkBox } from './Mic';
import { ModelPick } from './ModelPick';
import { Face, needsPicture, ProductPicker, StoryIdeas, toggle } from './pickers';
import { StepFlow } from './StepFlow';
import { Button, Card, Choice, Field, LinesField, Note, Tag, errorText, inputClass, type Toast } from './ui';
import { WeekCard } from './WeekCard';
import { isActive, useAutopilot, type AutopilotState, type KitView } from './useAutopilot';
import { KINDS, KindModels, KindPicker, ReelCost, choiceOf, kindName, type PickedModels, type SpendLimits, type VideoKind } from './videoKinds';

const FORMATS: Array<{ id: KitFormat; label: string }> = [
  { id: 'reel', label: 'Reel' }, { id: 'post', label: 'Post' }, { id: 'story', label: 'Story' }, { id: 'whatsapp', label: 'WhatsApp message' },
];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function Composer({ state, products, onCreated, onToast, onGoTo }: {
  state: AutopilotState; products: ProductItem[]; onCreated: (id: string) => Promise<void>; onToast: Toast; onGoTo: (page: 'models' | 'connections') => void;
}) {
  const [idea, setIdea] = useState('');
  const [language, setLanguage] = useState<LanguageOption>(state.brain.language);
  const [formats, setFormats] = useState<KitFormat[]>(['reel', 'post', 'story', 'whatsapp']);
  const [cast, setCast] = useState<string[]>(state.characters.slice(0, 2).map((c) => c.id));
  const [chosen, setChosen] = useState<string[]>([]);
  const [kind, setKind] = useState<VideoKind>(state.cartoonProblem ? KINDS.find((k) => k.id === 'simple')! : KINDS[0]);
  const [style, setStyle] = useState<VisualStyle>(kind.style);
  const [picked, setPickedModels] = useState<PickedModels>({});
  const [look, setLook] = useState<CartoonLook | undefined>();
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    try {
      const { kit } = await apiFetch<{ kit: KitView }>('/api/kits', {
        method: 'POST',
        body: JSON.stringify({
          idea, language, formats, characterIds: cast, productIds: chosen, visualMode: kind.mode, visualStyle: style, look: kind.id === 'cartoon' ? look : undefined, autoProduce: !review,
          models: kind.paid ? { image: choiceOf(picked.image), ...(kind.mode === 'ai-video' ? { video: choiceOf(picked.video) } : {}) } : undefined,
        }),
      });
      setIdea('');
      setChosen([]);
      await onCreated(kit.id);
    } catch (err) {
      onToast(errorText(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <label htmlFor="idea" className="font-display block text-lg font-bold text-slate-900 dark:text-white">What do you want to tell people?</label>
      <TalkBox big id="idea" label="Your idea" className="mt-3" rows={4} value={idea} onChange={setIdea} onToast={onToast}
        placeholder="Describe it the way you would to a friend. For example: guests arrive suddenly, the flour is finished, and Meera Didi orders it from our app" />
      <div className="mt-3"><ModelPick label="AI that suggests stories" step="script" task="story" onToast={onToast} /></div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <StoryIdeas hint={idea} characters={state.characters} products={products} onToast={onToast} onPick={(s) => {
          setIdea(s.idea);
          if (s.characterIds.length) setCast(s.characterIds);
          setChosen(s.productIds);
        }} />
      </div>

      <div className="mt-6">
        <h3 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">What kind of video?</h3>
        <KindPicker value={kind} onChange={(k) => { setKind(k); setStyle(k.style); setPickedModels({}); }} />
        {kind.id === 'cartoon' && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Choice on={!look} onClick={() => setLook(undefined)}>Normal cartoon</Choice>
            <Choice on={look === 'game'} onClick={() => setLook('game')}>Video game look</Choice>
            {look === 'game' && <span className="text-sm text-slate-600 dark:text-slate-300">The problem costs hearts, your app is the cheat code, and home delivery is the power-up.</span>}
          </div>
        )}
        {kind.id === 'cartoon' && state.cartoonProblem && <div className="mt-3"><Note tone="bad">{state.cartoonProblem}</Note></div>}
        {kind.paid && <div className="mt-4"><KindModels key={kind.id} kind={kind} style={style} onStyle={(s) => { setStyle(s); setPickedModels({}); }} picked={picked} onPicked={setPickedModels} onGoTo={onGoTo} /></div>}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">Characters <span className="font-normal text-slate-500">(up to 3)</span></h3>
          <div className="flex flex-wrap gap-2">
            {state.characters.map((c) => {
              const on = cast.includes(c.id);
              return (
                <button key={c.id} type="button" aria-pressed={on} onClick={() => setCast(toggle(cast, c.id, 3))}
                  className={`w-20 rounded-xl border-2 p-1 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${on ? 'border-[#EA580C]' : 'border-transparent opacity-60 hover:opacity-100'}`}>
                  <Face c={c} className="aspect-square w-full rounded-lg" />
                  <span className="mt-1 block truncate text-xs font-semibold text-slate-800 dark:text-slate-200">{c.name}</span>
                </button>
              );
            })}
          </div>
        </div>
        <ProductPicker products={products} chosen={chosen} onChange={setChosen} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">Make</h3>
          <div className="flex flex-wrap gap-2">{FORMATS.map((f) => <Choice key={f.id} on={formats.includes(f.id)} onClick={() => setFormats(toggle(formats, f.id))}>{f.label}</Choice>)}</div>
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">Language</h3>
          <div className="flex flex-wrap gap-2">{(['Hinglish', 'Hindi', 'English'] as const).map((l) => <Choice key={l} on={language === l} onClick={() => setLanguage(l)}>{l}</Choice>)}</div>
        </div>
      </div>

      <div className="mt-6">
        <h3 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">Who writes and speaks</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          <ModelPick label="AI that writes the script" step="script" task="script" onToast={onToast} />
          <ModelPick label="AI that speaks" step="voice" onToast={onToast} />
        </div>
      </div>

      <div className="mt-6"><ReelCost kind={kind} style={style} formats={formats} models={{ image: choiceOf(picked.image), video: choiceOf(picked.video) }} onGoTo={onGoTo} /></div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-white/10">
        {!kind.paid ? (
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300"><input type="checkbox" className="h-4 w-4 accent-[#EA580C]" checked={review} onChange={(e) => setReview(e.target.checked)} />Let me read the script before it is made</label>
        ) : (
          <p className="text-sm text-slate-600 dark:text-slate-300">You see the script, every prompt and the price before anything is bought.</p>
        )}
        <Button kind="primary" busy={busy} disabled={idea.trim().length < 5 || !formats.length || (kind.id === 'cartoon' && (!cast.length || Boolean(state.cartoonProblem))) || (kind.paid && (!picked.image || (kind.mode === 'ai-video' && !picked.video)))} onClick={create} className="px-6"><Sparkles className="h-4 w-4" />Create</Button>
      </div>
    </Card>
  );
}

function Weekly({ state, isOwner, onChanged, onOpen, onToast }: { state: AutopilotState; isOwner: boolean; onChanged: () => Promise<void>; onOpen: (id: string) => void; onToast: Toast }) {
  const [plan, setPlan] = useState<WeeklyAutopilotSettings>(state.weekly);
  const [busy, setBusy] = useState('');
  const save = async (next: WeeklyAutopilotSettings) => {
    setPlan(next);
    setBusy('save');
    try {
      const res = await apiFetch<{ weekly: WeeklyAutopilotSettings }>('/api/weekly', { method: 'PUT', body: JSON.stringify(next) });
      setPlan(res.weekly);
      await onChanged();
      onToast(res.weekly.enabled ? 'Weekly drafts are on.' : 'Saved.');
    } catch (err) {
      onToast(errorText(err), 'error');
    } finally {
      setBusy('');
    }
  };
  const runNow = async () => {
    setBusy('run');
    try {
      const { kitId } = await apiFetch<{ kitId: string | null }>('/api/weekly/run', { method: 'POST' });
      await onChanged();
      if (kitId) onOpen(kitId);
    } catch (err) {
      onToast(errorText(err), 'error');
    } finally {
      setBusy('');
    }
  };
  return (
    <Card title="Weekly drafts" hint="On the days you pick, the studio thinks of an idea and makes the whole set by itself. It then waits for your approval. It never publishes on its own."
      action={<Button kind={plan.enabled ? 'secondary' : 'primary'} disabled={!isOwner} busy={busy === 'save'} onClick={() => save({ ...plan, enabled: !plan.enabled })}>{plan.enabled ? 'Turn off' : 'Turn on'}</Button>}>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <span className="mb-2 block text-sm font-semibold text-slate-800 dark:text-slate-200">Days</span>
          <div className="flex flex-wrap gap-1.5">{DAYS.map((d, i) => <Choice key={d} on={plan.days.includes(i)} disabled={!isOwner} onClick={() => setPlan({ ...plan, days: toggle(plan.days, i) })}>{d}</Choice>)}</div>
          <div className="mt-3 max-w-40"><Field label="Ready from"><select className={inputClass} value={plan.hour} onChange={(e) => setPlan({ ...plan, hour: Number(e.target.value) })}>{Array.from({ length: 18 }, (_, i) => i + 5).map((h) => <option key={h} value={h}>{((h + 11) % 12) + 1} {h < 12 ? 'am' : 'pm'}</option>)}</select></Field></div>
        </div>
        <LinesField label="Themes you like" hint="One per line. Leave empty for everyday kitchen moments." rows={4} value={plan.topics} onChange={(topics) => setPlan({ ...plan, topics })} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button disabled={!isOwner} busy={busy === 'save'} onClick={() => save(plan)}>Save</Button>
        <Button disabled={!isOwner} busy={busy === 'run'} onClick={runNow}>Suggest one now</Button>
      </div>
    </Card>
  );
}

const WAYS = [
  { id: 'steps' as const, title: 'Step by step', hint: 'You decide at every step', icon: ListChecks },
  { id: 'one' as const, title: 'Quick film', hint: 'One idea, and the studio does the rest', icon: Zap },
  { id: 'week' as const, title: 'My whole week', hint: 'Three to seven films at once', icon: CalendarDays },
];

/** Greets with the shop's own people, and with the one thing that is waiting for the owner. */
function Welcome({ data, onOpen }: { data: AutopilotState; onOpen: (id: string) => void }) {
  const waiting = data.kits.filter((k) => k.status === 'AWAITING_APPROVAL');
  const next = data.kits.filter((k) => k.status === 'SCHEDULED' && k.scheduledAtUtc).sort((a, b) => a.scheduledAtUtc!.localeCompare(b.scheduledAtUtc!))[0];
  const making = data.kits.find(isActive);
  return (
    <section className="relative overflow-hidden rounded-3xl bg-[#7C2D12] text-white">
      <div className="relative z-10 px-5 py-6 sm:px-8 sm:py-8 lg:max-w-[62%]">
        <h2 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">Namaste! What shall we tell people today?</h2>
        <p className="mt-2 text-orange-100">
          {making ? `Now working on "${making.content?.title || making.idea.slice(0, 50)}".` : waiting.length ? `${waiting.length === 1 ? 'One piece is' : `${waiting.length} pieces are`} waiting for your yes.` : next ? `Next post: ${indiaTime(next.scheduledAtUtc!)}.` : 'Start with a character, a story, or just a few spoken words.'}
        </p>
        {(making || waiting[0]) && <button type="button" onClick={() => onOpen((making || waiting[0]).id)} className="mt-4 min-h-10 rounded-xl bg-white px-4 py-2 text-sm font-bold text-[#7C2D12] hover:bg-orange-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#7C2D12]">{making ? 'See how far it is' : `Watch "${waiting[0].content?.title || 'the first one'}"`}</button>}
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 hidden w-[36%] items-end justify-end lg:flex">
        {data.characters.filter((c) => !needsPicture(c)).slice(0, 3).map((c, i) => <span key={c.id} className="-ml-10 w-36" style={{ height: `${[78, 94, 84][i]}%` }}><Face c={c} className="h-full w-full rounded-t-3xl border-4 border-b-0 border-[#7C2D12]" /></span>)}
        <span className="w-6" />
      </div>
    </section>
  );
}

export function AutopilotPage({ products, limits, isOwner, onChanged, onToast, onGoTo }: {
  products: ProductItem[]; limits: SpendLimits; isOwner: boolean; onChanged: () => Promise<void>; onToast: Toast; onGoTo: (page: 'models' | 'connections' | 'business') => void;
}) {
  const { data, error, refresh } = useAutopilot();
  const [openId, setOpenId] = useState<string | null>(null);
  const [view, setView] = useState<'steps' | 'one' | 'week' | null>(null);
  if (error && !data) return <Note tone="bad">{error}</Note>;
  if (!data) return <p className="text-sm text-slate-500">Loading...</p>;
  const reload = async () => {
    await Promise.all([refresh(), onChanged()]);
  };
  const created = async (id: string) => {
    await reload();
    setOpenId(id);
  };
  const shown = view || (data.week ? 'week' : 'steps');
  const open = data.kits.find((k) => k.id === openId);
  if (open) return <KitDetail key={open.id} kit={open} state={data} isOwner={isOwner} onBack={() => setOpenId(null)} onChanged={reload} onToast={onToast} limits={limits} onGoTo={onGoTo} />;

  return (
    <div className="space-y-5">
      {!data.brain.updatedAt && (
        <Note tone="warn">
          <span className="flex flex-wrap items-center justify-between gap-3">
            <span>Check your business facts once. Every script and prompt is built from them.</span>
            <Button onClick={() => onGoTo('business')}>Check them</Button>
          </span>
        </Note>
      )}
      <Welcome data={data} onOpen={setOpenId} />
      <div className="grid gap-3 sm:grid-cols-3" data-tour="scope" role="group" aria-label="How do you want to work?">
        {WAYS.map((w) => {
          const on = shown === w.id;
          return (
            <button key={w.id} type="button" aria-pressed={on} onClick={() => setView(w.id)} className={`studio-card flex items-center gap-3.5 p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${on ? '!border-[#EA580C] !bg-orange-50 dark:!bg-orange-500/15' : 'hover:!border-slate-300 dark:hover:!border-white/25'}`}>
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${on ? 'bg-[#EA580C] text-white' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'}`}><w.icon className="h-5 w-5" /></span>
              <span className="min-w-0"><span className="font-display block font-bold text-slate-900 dark:text-white">{w.title}</span><span className="block text-sm text-slate-600 dark:text-slate-300">{w.hint}</span></span>
            </button>
          );
        })}
      </div>
      {shown === 'week' ? <WeekCard state={data} isOwner={isOwner} onChanged={reload} onOpen={setOpenId} onToast={onToast} onGoToConnections={() => onGoTo('connections')} />
        : shown === 'one' ? <Composer state={data} products={products} onToast={onToast} onGoTo={onGoTo} onCreated={created} />
          : <StepFlow state={data} products={products} onToast={onToast} onGoTo={onGoTo} onCreated={created} onRefresh={reload} />}
      {data.kits.length > 0 && (
        <Card title="Your pieces">
          <ul className="divide-y divide-slate-100 dark:divide-white/10">
            {data.kits.map((k) => {
              const s = STATUS[k.status];
              return (
                <li key={k.id}>
                  <button type="button" onClick={() => setOpenId(k.id)} className="flex w-full items-center gap-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-white/5">
                    {k.assets.postFile || k.assets.storyFile
                      ? <img src={`/api/kits/${k.id}/file/${k.assets.postFile ? 'post' : 'story'}?v=${k.contentHash || k.updatedAt}`} alt="" loading="lazy" className="h-16 w-14 shrink-0 rounded-lg object-cover object-top" />
                      : <span className="h-16 w-14 shrink-0 rounded-lg bg-[#FFE8CC] dark:bg-white/10" />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">{k.content?.title || k.idea}</span>
                      <span className="block truncate text-xs font-semibold text-slate-500 dark:text-slate-400">{kindName(k.visualMode, k.visualStyle)}</span>
                      <span className="block truncate text-sm text-slate-500 dark:text-slate-400">
                        {isActive(k) ? k.message : k.status === 'SCHEDULED' && k.scheduledAtUtc ? indiaTime(k.scheduledAtUtc) : k.content?.hook || k.error || k.idea}
                      </span>
                    </span>
                    <Tag tone={s.tone}>{s.text}</Tag>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <FilmsCard films={data.films} onToast={onToast} onCreated={created} />
      <Weekly state={data} isOwner={isOwner} onChanged={reload} onOpen={setOpenId} onToast={onToast} />
    </div>
  );
}
