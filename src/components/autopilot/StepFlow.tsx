import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, PenLine, Plus, Sparkles, Undo2, Wand2 } from 'lucide-react';
import type { ModelAdvice } from '../../../server/advisor.ts';
import type { CartoonLook, CharacterKind, KitFormat, LanguageOption, ModelChoice, ProductItem } from '../../../server/types.ts';
import { apiFetch } from '../../lib/api';
import { TalkBox } from './Mic';
import { ModelPick, useModel } from './ModelPick';
import { AddCharacter, CHARACTER_KINDS, CharacterTile, ProductPicker, StoryIdeas, kindOf, makePortrait, needsPicture, toggle } from './pickers';
import { FIRST_STEPS, LATER_STEPS, Stepper } from './Stepper';
import { Button, Card, Choice, Note, Tag, errorText, inputClass, rupees, type Toast } from './ui';
import type { AutopilotState, CharacterView, KitView } from './useAutopilot';
import { KINDS, KindPicker, ReelCost, StyleModels, type VideoKind } from './videoKinds';

type Step = (typeof FIRST_STEPS)[number][0];
interface Draft {
  shelf: CharacterKind; cast: string[]; story: string; products: string[]; language: LanguageOption; lengthSec: number; wish: string;
  kind: VideoKind['id']; look?: CartoonLook; models: { image?: ModelChoice; video?: ModelChoice }; extras: KitFormat[];
}

const SAVED = 'balaji_film_draft';
const LENGTHS = [15, 20, 30, 45, 60];
const EXTRAS: Array<[KitFormat, string]> = [['post', 'Post'], ['story', 'Story'], ['whatsapp', 'WhatsApp message']];
const ADVICE_TONE = { 'Best match': 'good', 'Best value': 'info', 'Lowest cost': 'info', Free: 'good' } as const;

function firstDraft(state: AutopilotState): Draft {
  const fresh: Draft = {
    shelf: 'cartoon', cast: [], story: '', products: [], language: state.brain.language, lengthSec: 30, wish: '',
    kind: state.cartoonProblem ? 'simple' : 'cartoon', models: {}, extras: ['post', 'story', 'whatsapp'],
  };
  try {
    const old = { ...fresh, ...JSON.parse(localStorage.getItem(SAVED) || '{}') } as Draft;
    return { ...old, cast: old.cast.filter((id) => state.characters.some((c) => c.id === id)) };
  } catch {
    return fresh;
  }
}

/** The first three steps of a film: who is in it, what happens, and how long and in which look. Then the script is written. */
export function StepFlow({ state, products, onCreated, onRefresh, onToast, onGoTo }: {
  state: AutopilotState; products: ProductItem[]; onCreated: (id: string) => Promise<void>; onRefresh: () => Promise<void>; onToast: Toast; onGoTo: (page: 'models' | 'connections') => void;
}) {
  const [d, setD] = useState(() => firstDraft(state));
  const [step, setStep] = useState<Step>('characters');
  const [busy, setBusy] = useState('');
  const top = useRef<HTMLDivElement>(null);
  const patch: Patch = (p) => setD((old) => ({ ...old, ...(typeof p === 'function' ? p(old) : p) }));
  // A half-planned film survives a closed tab or a phone call.
  useEffect(() => {
    try {
      localStorage.setItem(SAVED, JSON.stringify(d));
    } catch { /* private window */ }
  }, [d]);

  const run = async (name: string, work: () => Promise<unknown>) => {
    setBusy(name);
    try {
      await work();
    } catch (err) {
      onToast(errorText(err), 'error');
    } finally {
      setBusy('');
    }
  };
  const go = (id: string) => {
    if (FIRST_STEPS.some(([s]) => s === id)) {
      setStep(id as Step);
      top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };
  const kind = KINDS.find((k) => k.id === d.kind) || KINDS[0];
  const castReady = d.cast.length > 0;
  const storyReady = d.story.trim().length >= 10;
  const order = FIRST_STEPS.map(([s]) => s);
  const steps = [
    { id: 'characters', label: 'Characters', done: castReady && order.indexOf(step) > 0, open: true },
    { id: 'story', label: 'Story', done: storyReady && order.indexOf(step) > 1, open: castReady },
    { id: 'plan', label: 'Length and look', done: false, open: castReady && storyReady },
    ...Object.entries(LATER_STEPS).map(([id, label]) => ({ id, label, done: false, open: false })),
  ];

  const create = () => run('create', async () => {
    const { kit } = await apiFetch<{ kit: KitView }>('/api/kits', {
      method: 'POST',
      body: JSON.stringify({
        idea: d.wish.trim() ? `${d.story.trim()}\n\nHow it should look and feel: ${d.wish.trim()}` : d.story.trim(),
        language: d.language, formats: ['reel', ...d.extras], characterIds: d.cast, productIds: d.products, visualMode: kind.mode, visualStyle: kind.style,
        look: kind.id === 'cartoon' ? d.look : undefined, lengthSec: d.lengthSec, frames: 'sheet', autoProduce: false,
        models: kind.paid ? d.models : undefined,
      }),
    });
    // The people and the style stay for the next film, the story does not.
    patch({ story: '', products: [], wish: '' });
    await onCreated(kit.id);
  });

  return (
    <div ref={top} className="scroll-mt-20 space-y-5">
      <Stepper steps={steps} at={step} onGo={go} />
      {step === 'characters' && <CastStep state={state} d={d} patch={patch} busy={busy} run={run} onRefresh={onRefresh} onToast={onToast} onNext={() => go('story')} />}
      {step === 'story' && <StoryStep state={state} products={products} d={d} patch={patch} busy={busy} run={run} onToast={onToast} onBack={() => go('characters')} onNext={() => go('plan')} ready={storyReady} />}
      {step === 'plan' && <PlanStep state={state} d={d} kind={kind} patch={patch} busy={busy} run={run} onToast={onToast} onGoTo={onGoTo} onBack={() => go('story')} onCreate={create} />}
    </div>
  );
}

type Patch = (p: Partial<Draft> | ((old: Draft) => Partial<Draft>)) => void;
type Run = (name: string, work: () => Promise<unknown>) => Promise<void>;
interface StepProps { state: AutopilotState; d: Draft; patch: Patch; busy: string; run: Run; onToast: Toast }

function CastStep({ state, d, patch, busy, run, onRefresh, onToast, onNext }: StepProps & { onRefresh: () => Promise<void>; onNext: () => void }) {
  const shelf = CHARACTER_KINDS.find((k) => k.id === d.shelf)!;
  const here = state.characters.filter((c) => kindOf(c) === d.shelf);
  const names = new Set(here.map((c) => c.name));
  const elsewhere = state.characters.filter((c) => kindOf(c) !== d.shelf && !names.has(c.name)).filter((c, i, all) => all.findIndex((x) => x.name === c.name) === i);
  const chosen = here.filter((c) => d.cast.includes(c.id));
  const bare = chosen.filter(needsPicture);
  const painter = useModel('image', undefined, shelf.style);

  const openShelf = (id: CharacterKind) => {
    const film = CHARACTER_KINDS.find((k) => k.id === id)!.film;
    patch({ shelf: id, cast: [], kind: film === 'cartoon' && state.cartoonProblem ? 'simple' : film, models: {} });
  };
  const added = async (c: CharacterView, text: string) => {
    await onRefresh();
    patch((old) => ({ cast: toggle(old.cast.filter((x) => x !== c.id), c.id, 3) }));
    onToast(text);
  };
  const bring = (c: CharacterView) => run(`copy-${c.id}`, async () => {
    const { character } = await apiFetch<{ character: CharacterView }>(`/api/characters/${c.id}/copy`, { method: 'POST', body: JSON.stringify({ kind: d.shelf }) });
    await added(character, `${character.name} is now here too, with the same nature and voice.`);
  });

  return (
    <Card title="Who is in the film?" hint="Choose the kind of character, then pick up to three. The film is made in the same style.">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-tour="shelves">
        {CHARACTER_KINDS.map((k) => {
          const on = k.id === d.shelf;
          const count = state.characters.filter((c) => kindOf(c) === k.id).length;
          return (
            <button key={k.id} type="button" aria-pressed={on} data-shelf={k.id} onClick={() => !on && openShelf(k.id)}
              className={`rounded-2xl border-2 p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${on ? 'border-[#EA580C] bg-orange-50 dark:bg-orange-500/15' : 'border-slate-200 hover:border-slate-300 dark:border-white/15'}`}>
              <span className="flex items-baseline justify-between gap-2"><span className="font-display font-bold text-slate-900 dark:text-white">{k.title}</span><span className="text-sm tabular-nums text-slate-500 dark:text-slate-400">{count}</span></span>
              <span className="mt-0.5 block text-sm text-slate-600 dark:text-slate-300">{k.hint}</span>
            </button>
          );
        })}
      </div>

      {here.length > 0 && (
        <ul className="mt-6 grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-6" data-tour="cast">
          {here.map((c) => <li key={c.id}><CharacterTile c={c} small on={d.cast.includes(c.id)} onClick={() => patch({ cast: toggle(d.cast, c.id, 3) })} /></li>)}
        </ul>
      )}
      {!here.length && <p className="mt-6 text-sm text-slate-600 dark:text-slate-300">Nobody is on this shelf yet. Bring one of your people over, or describe someone new.</p>}

      {bare.length > 0 && (
        <div className="mt-4">
          <Note tone="warn">
            <span className="block">{bare.map((c) => c.name).join(' and ')} {bare.length === 1 ? 'has' : 'have'} no picture yet, so the face could change from film to film. Make one picture each. It is paid once and used in every film.</span>
            <span className="mt-2 flex flex-wrap items-center gap-2">
              <ModelPick label={`AI for the ${shelf.title.toLowerCase()} picture`} step="image" style={shelf.style} onToast={onToast} />
              {bare.map((c) => <Button key={c.id} busy={busy === `portrait-${c.id}`} disabled={!painter.current} onClick={() => run(`portrait-${c.id}`, async () => { if (await makePortrait(c, shelf.style, painter.current!, onToast)) await onRefresh(); })}>Make the picture of {c.name}</Button>)}
            </span>
          </Note>
        </div>
      )}

      {elsewhere.length > 0 && (
        <div className="mt-6">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Bring someone you already have</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {elsewhere.map((c) => <Button key={c.id} busy={busy === `copy-${c.id}`} onClick={() => bring(c)}><Plus className="h-4 w-4" />{c.name}</Button>)}
          </div>
        </div>
      )}

      <div className="mt-6">
        <h3 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">Or describe someone new</h3>
        <AddCharacter key={d.shelf} shelf={d.shelf} onAdded={added} onToast={onToast} />
      </div>

      <Footer>
        <span className="text-sm text-slate-600 dark:text-slate-300">{chosen.length ? chosen.map((c) => c.name).join(', ') : 'Pick at least one person.'}</span>
        <Button kind="primary" disabled={!chosen.length} onClick={onNext}>Next: the story<ArrowRight className="h-4 w-4" /></Button>
      </Footer>
    </Card>
  );
}

function StoryStep({ state, products, d, patch, busy, run, onToast, onBack, onNext, ready }: StepProps & { products: ProductItem[]; onBack: () => void; onNext: () => void; ready: boolean }) {
  const [before, setBefore] = useState('');
  const write = () => run('write', async () => {
    const was = d.story;
    const res = await apiFetch<{ title: string; story: string }>('/api/story', { method: 'POST', body: JSON.stringify({ idea: was, characterIds: d.cast, productIds: d.products, lengthSec: d.lengthSec }) });
    setBefore(was);
    patch({ story: res.story });
  });
  return (
    <Card title="What happens?" hint="Say it the way you would tell a friend. A few words are enough, and the studio can turn them into a full story.">
      <TalkBox big id="idea" label="Your story or idea" rows={8} value={d.story} onChange={(story) => patch({ story })} onToast={onToast}
        placeholder="Type, or press the microphone and speak. For example: guests arrive suddenly, the flour is finished, and Meera Didi orders it from our app" />
      <div className="mt-3"><ModelPick label="AI that writes the story" step="script" task="story" onToast={onToast} /></div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button busy={busy === 'write'} disabled={d.story.trim().length < 5} onClick={write} data-tour="write-story"><PenLine className="h-4 w-4" />Write my story from this</Button>
        <StoryIdeas hint={d.story} cast={d.cast} characters={state.characters} products={products} onToast={onToast} onPick={(s) => { setBefore(d.story); patch({ story: s.idea, products: s.productIds }); }} />
        {before && before !== d.story && <Button kind="quiet" onClick={() => { patch({ story: before }); setBefore(''); }}><Undo2 className="h-4 w-4" />Back to what I wrote</Button>}
      </div>
      {busy === 'write' && <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Writing your story. This takes up to a minute.</p>}

      <div className="mt-7 grid gap-6 lg:grid-cols-2">
        <ProductPicker products={products} chosen={d.products} onChange={(ids) => patch({ products: ids })} />
        <div>
          <h3 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">Language</h3>
          <div className="flex flex-wrap gap-2">{(['Hinglish', 'Hindi', 'English'] as const).map((l) => <Choice key={l} on={d.language === l} onClick={() => patch({ language: l })}>{l}</Choice>)}</div>
        </div>
      </div>
      <Footer>
        <Button kind="quiet" onClick={onBack}><ArrowLeft className="h-4 w-4" />Characters</Button>
        <Button kind="primary" disabled={!ready || Boolean(busy)} onClick={onNext}>Next: length and look<ArrowRight className="h-4 w-4" /></Button>
      </Footer>
    </Card>
  );
}

function PlanStep({ state, d, kind, patch, busy, run, onToast, onGoTo, onBack, onCreate }: StepProps & {
  kind: VideoKind; onGoTo: (page: 'models' | 'connections') => void; onBack: () => void; onCreate: () => void;
}) {
  const [advice, setAdvice] = useState<ModelAdvice[]>([]);
  const [picks, setPicks] = useState(0);
  const [own, setOwn] = useState(LENGTHS.includes(d.lengthSec) ? '' : String(d.lengthSec));
  const formats = useMemo<KitFormat[]>(() => ['reel', ...d.extras], [d.extras]);
  const ask = () => run('advise', async () => {
    const res = await apiFetch<{ advice: ModelAdvice[] }>('/api/advise', { method: 'POST', body: JSON.stringify({ story: d.story, wish: d.wish, lengthSec: d.lengthSec, characters: d.cast.length, style: d.shelf === 'realistic' ? 'real-photo' : d.shelf === '3d' ? '3d-animated' : undefined }) });
    setAdvice(res.advice);
    if (!res.advice.length) onToast('No suggestion came back. Choose a kind of video below.', 'error');
  });
  const use = (a: ModelAdvice) => {
    patch({ kind: a.mode === 'cartoon-3d' ? 'cartoon' : a.style === 'real-photo' ? 'ai-real' : 'ai-3d', models: { image: a.image, video: a.video } });
    setPicks((n) => n + 1);
  };
  const using = (a: ModelAdvice) => (a.mode === 'cartoon-3d' ? kind.id === 'cartoon' : kind.mode === 'ai-video' && a.video?.model === d.models.video?.model && a.video?.quality === d.models.video?.quality && a.image?.model === d.models.image?.model);
  const waiting = kind.paid && (!d.models.image || (kind.mode === 'ai-video' && !d.models.video));

  return (
    <>
      <Card title="How long should it be?" hint="The script is written for this length, and paid models are asked for only these seconds.">
        <div className="flex flex-wrap items-center gap-2" data-tour="length">
          {LENGTHS.map((s) => <Choice key={s} on={d.lengthSec === s && !own} onClick={() => { setOwn(''); patch({ lengthSec: s }); }}>{s} seconds</Choice>)}
          <label className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 text-sm font-semibold ${own ? 'border-[#EA580C] bg-orange-50 text-[#9A3412] dark:bg-orange-500/15 dark:text-orange-300' : 'border-slate-200 text-slate-700 dark:border-white/15 dark:text-slate-300'}`}>
            Other
            <input type="number" inputMode="numeric" min={10} max={60} aria-label="Length in seconds, 10 to 60" placeholder="25" className="w-12 bg-transparent py-2 text-center tabular-nums placeholder:text-slate-400 focus:outline-none" value={own}
              onChange={(e) => { setOwn(e.target.value); const n = Number(e.target.value); if (n >= 10 && n <= 60) patch({ lengthSec: Math.round(n) }); }} />
          </label>
        </div>
        {own && !(Number(own) >= 10 && Number(own) <= 60) && <p className="mt-2 text-sm text-red-700 dark:text-red-300">Choose between 10 and 60 seconds.</p>}
      </Card>

      <Card title="How should it look?" hint="Describe the feeling you want. The studio then reads your story, compares every model that can make it, and suggests the best ones.">
        <TalkBox label="How it should look and feel" rows={2} value={d.wish} onChange={(wish) => patch({ wish })} onToast={onToast} placeholder="Optional. For example: like a real family film, warm evening light, a little funny" />
        <div className="mt-3"><ModelPick label="AI that compares the models" step="script" task="advice" onToast={onToast} /></div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button kind={advice.length ? 'secondary' : 'primary'} busy={busy === 'advise'} onClick={ask} data-tour="advise"><Wand2 className="h-4 w-4" />Suggest the best models</Button>
          {busy === 'advise' && <span className="text-sm text-slate-500 dark:text-slate-400">Reading your story and comparing the models. This takes up to a minute.</span>}
        </div>
        {advice.length > 0 && (
          <ul className="mt-4 grid gap-3 md:grid-cols-2" data-tour="advice">
            {advice.map((a) => {
              const on = using(a);
              return (
                <li key={a.label}>
                  <button type="button" aria-pressed={on} onClick={() => use(a)} className={`flex h-full w-full flex-col rounded-2xl border-2 p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${on ? 'border-[#EA580C] bg-orange-50 dark:bg-orange-500/15' : 'border-slate-200 hover:border-slate-300 dark:border-white/15'}`}>
                    <span className="flex w-full items-start justify-between gap-3">
                      <Tag tone={ADVICE_TONE[a.label]}>{a.label}</Tag>
                      <span className="font-display text-lg font-bold leading-none tabular-nums text-slate-900 dark:text-white">{a.totalInr === 0 ? '₹0' : `${a.open ? 'from ' : ''}${rupees(a.totalInr)}`}</span>
                    </span>
                    <span className="mt-2.5 block font-bold text-slate-900 dark:text-white">{a.title}</span>
                    <span className="mt-1 block text-sm text-slate-600 dark:text-slate-300">{a.why}</span>
                    {(!a.connected || a.overLimit) && <span className="mt-2 block text-sm text-amber-800 dark:text-amber-200">{[!a.connected && 'Needs a key', a.overLimit && 'above your spending limit'].filter(Boolean).join(', ')}.</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <h3 className="mb-2 mt-7 text-sm font-semibold text-slate-800 dark:text-slate-200">{advice.length ? 'Or choose yourself' : 'Kind of video'}</h3>
        <KindPicker value={kind} onChange={(k) => patch({ kind: k.id, models: {} })} />
        {kind.id === 'cartoon' && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Choice on={!d.look} onClick={() => patch({ look: undefined })}>Normal cartoon</Choice>
            <Choice on={d.look === 'game'} onClick={() => patch({ look: 'game' })}>Video game look</Choice>
          </div>
        )}
        {kind.id === 'cartoon' && state.cartoonProblem && <div className="mt-3"><Note tone="bad">{state.cartoonProblem}</Note></div>}
        {kind.paid && (
          <details className="mt-4" open={!advice.length} key={advice.length ? 'advised' : 'plain'}>
            <summary className="cursor-pointer text-sm font-semibold text-[#C2410C] dark:text-orange-300">All models that can make this</summary>
            <div className={`mt-3 ${kind.mode === 'ai-video' ? 'grid gap-5 lg:grid-cols-2' : ''}`}>
              {(kind.mode === 'ai-video' ? (['video', 'image'] as const) : (['image'] as const)).map((s) => (
                <div key={s}>
                  <h4 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">{s === 'video' ? 'Video model and quality' : 'Picture model'}</h4>
                  <StyleModels key={`${kind.id}-${picks}`} step={s} style={kind.style} value={d.models[s]} onChange={(choice) => patch((old) => ({ models: { ...old.models, [s]: choice } }))} />
                </div>
              ))}
            </div>
          </details>
        )}
      </Card>

      <Card title="Make with it" hint="A picture post, a story and a message from the same idea.">
        <div className="flex flex-wrap gap-2">{EXTRAS.map(([id, label]) => <Choice key={id} on={d.extras.includes(id)} onClick={() => patch({ extras: toggle(d.extras, id) })}>{label}</Choice>)}</div>
        <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-800 dark:text-slate-200">Who writes and speaks</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          <ModelPick label="AI that writes the script" step="script" task="script" onToast={onToast} />
          <ModelPick label="AI that speaks" step="voice" onToast={onToast} />
        </div>
        <div className="mt-5"><ReelCost kind={kind} style={kind.style} formats={formats} models={d.models} lengthSec={d.lengthSec} sheet onGoTo={onGoTo} /></div>
        <Footer>
          <Button kind="quiet" onClick={onBack}><ArrowLeft className="h-4 w-4" />Story</Button>
          <Button kind="primary" busy={busy === 'create'} disabled={waiting || (kind.id === 'cartoon' && Boolean(state.cartoonProblem))} onClick={onCreate}><Sparkles className="h-4 w-4" />Write the script</Button>
        </Footer>
      </Card>
    </>
  );
}

const Footer = ({ children }: { children: React.ReactNode }) => <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5 dark:border-white/10">{children}</div>;
