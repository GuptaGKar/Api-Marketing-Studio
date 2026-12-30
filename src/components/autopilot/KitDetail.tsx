import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Copy, Download, Share2, ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react';
import type { KitContent, KitScene, KitTarget, ModelStep, SceneStage } from '../../../server/types.ts';
import { apiFetch } from '../../lib/api';
import { copyText } from '../../lib/copyText';
import { Button, Card, Choice, Field, LinesField, Note, Tag, errorText, inputClass, rupees, type Toast } from './ui';
import { FramesStep, Retake } from './FramesStep';
import { TalkBox } from './Mic';
import { ModelPick } from './ModelPick';
import { Face } from './pickers';
import { FIRST_STEPS, LATER_STEPS, Stepper } from './Stepper';
import { VoiceLine, WholeVoice } from './VoiceLine';
import { isActive, type AutopilotState, type KitView } from './useAutopilot';
import { StyleModels, kindName, type SpendLimits } from './videoKinds';

export const STATUS: Record<KitView['status'], { text: string; tone: 'good' | 'warn' | 'bad' | 'info' }> = {
  WRITING: { text: 'Writing', tone: 'info' }, SCRIPT_READY: { text: 'Script ready', tone: 'warn' }, PRODUCING: { text: 'Making', tone: 'info' },
  AWAITING_APPROVAL: { text: 'Needs your approval', tone: 'warn' }, SCHEDULED: { text: 'Scheduled', tone: 'good' }, PUBLISHING: { text: 'Publishing', tone: 'info' },
  PUBLISHED: { text: 'Published', tone: 'good' }, PARTLY_PUBLISHED: { text: 'Partly published', tone: 'warn' }, NEEDS_ATTENTION: { text: 'Needs attention', tone: 'bad' },
  FAILED: { text: 'Failed', tone: 'bad' }, REJECTED: { text: 'Rejected', tone: 'info' },
};
const PLACE: Record<string, string> = {
  'instagram-reel': 'Instagram reel', 'facebook-reel': 'Facebook reel', 'instagram-feed': 'Instagram post', 'facebook-feed': 'Facebook post',
  'instagram-story': 'Instagram story', 'facebook-story': 'Facebook story', 'whatsapp-message': 'WhatsApp message',
};
const DELIVERY = { PENDING: 'Waiting', SENDING: 'Sending', PUBLISHED: 'Published', FAILED: 'Failed', UNKNOWN: 'Check the account', MANUAL: 'Share it yourself' };
const STEP_NAME: Record<ModelStep, string> = { script: 'Script', image: 'Pictures', video: 'Video', voice: 'Voice' };
const placeKey = (t: KitTarget) => `${t.platform}-${t.placement}`;

export const indiaTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** The date box has no time zone, so what is typed is always read as Indian time. */
const toUtc = (local: string) => new Date(`${local}:00+05:30`).toISOString();
const tomorrowEvening = () => `${new Date(Date.now() + 29.5 * 3_600_000).toISOString().slice(0, 10)}T19:00`;

/* Names for what the 3D cartoon can show. The ids come from the server's stage types. */
const PLACE_NAME: Record<SceneStage['place'], string> = { kitchen: 'Kitchen', lane: 'At the house door', shop: 'In the shop', courtyard: 'Courtyard', road: 'On the scooter', market: 'Crowded market' };
const MOOD_NAME: Record<SceneStage['mood'], string> = { joy: 'Very happy', happy: 'Happy', worry: 'Worried', shock: 'Shocked', angry: 'Angry', deadpan: 'Blank', sly: 'Cheeky' };
const PROP_NAME: Record<SceneStage['holds'], string> = { none: 'Nothing', phone: 'Phone', parchi: 'Shopping slip', bag: 'Bag', 'two bags': 'Two heavy bags', 'bag and stick': 'Bag and stick', 'atta sack': 'Sack of atta', cup: 'Cup of tea', thali: 'Thali', stick: 'Walking stick', belan: 'Belan', 'empty box': 'Empty box' };

/** What is on the screen: one step at a time, in the order a film is made. */
type Part = 'plan' | keyof typeof LATER_STEPS;
export type ProductionStep = 'frames' | 'voice' | 'film';
const STEP_COST: Record<ProductionStep, ModelStep[]> = { frames: ['image'], voice: ['voice'], film: ['script', 'image', 'video', 'voice'] };
const FINISHED = new Set<KitView['status']>(['AWAITING_APPROVAL', 'SCHEDULED', 'PUBLISHING', 'PUBLISHED', 'PARTLY_PUBLISHED', 'REJECTED']);

const DEMO_NAME: Record<NonNullable<SceneStage['demo']> | 'none', string> = { none: 'No', parchi: 'Slip: what is on it', 'list-open': 'Shopping list: open it', 'list-write': 'Shopping list: type or speak', 'list-found': 'Shopping list: photos and prices', 'list-add': 'Shopping list: to the basket', 'list-again': 'Shopping list: use it again' };

export function KitDetail({ kit, state, isOwner, limits, onBack, onChanged, onToast, onGoTo }: {
  kit: KitView; state: AutopilotState; isOwner: boolean; limits: SpendLimits; onBack: () => void; onChanged: () => Promise<void>; onToast: Toast;
  onGoTo: (page: 'models' | 'connections') => void;
}) {
  const [draft, setDraft] = useState<KitContent | undefined>(kit.content);
  const [prompts, setPrompts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [remember, setRemember] = useState(true);
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  const [when, setWhen] = useState<'now' | 'later'>('now');
  const [time, setTime] = useState(tomorrowEvening);
  const [ratingNote, setRatingNote] = useState('');

  const [part, setPart] = useState<Part>(kit.contentHash || FINISHED.has(kit.status) ? 'publish' : 'script');
  // Braces matter: newer browsers return something from scrollTo, and an effect must return nothing.
  useEffect(() => { window.scrollTo(0, 0); }, [part]);
  // When the film is finished, the next thing to do is to look at it and decide.
  const wasMaking = useRef(false);
  useEffect(() => {
    if (kit.status === 'PRODUCING') wasMaking.current = true;
    else if (wasMaking.current) {
      wasMaking.current = false;
      if (kit.status === 'AWAITING_APPROVAL') setPart('publish');
    }
  }, [kit.status]);
  // New results from the server replace the form, except while the owner is typing.
  const version = `${kit.id}-${kit.updatedAt}`;
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(kit.content) || Object.keys(prompts).length > 0, [draft, kit.content, prompts]);
  useEffect(() => {
    setDraft(kit.content);
    setPrompts({});
  }, [version]); // eslint-disable-line react-hooks/exhaustive-deps

  const working = isActive(kit);
  const file = (kind: string, download = false) => `/api/kits/${kit.id}/file/${kind}?v=${encodeURIComponent(kit.contentHash || kit.updatedAt)}${download ? '&download=1' : ''}`;

  const call = async (name: string, path: string, body?: unknown, method = 'POST', done?: string) => {
    setBusy(name);
    try {
      await apiFetch(`/api/kits/${kit.id}${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
      await onChanged();
      if (done) onToast(done);
      return true;
    } catch (err) {
      onToast(errorText(err), 'error');
      await onChanged();
      return false;
    } finally {
      setBusy('');
    }
  };

  const setScene = (i: number, patch: Partial<KitScene>) => draft && setDraft({ ...draft, scenes: draft.scenes.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const save = () => call('save', '', { content: draft, prompts }, 'PUT', 'Changes saved.');

  const make = async (step: ProductionStep = 'film') => {
    const cost = kit.stepInr[step];
    const unknown = kit.cost.lines.filter((l) => STEP_COST[step].includes(l.step) && l.inr === null).map((l) => l.label);
    // Without a published price the owner sets a ceiling instead of approving an estimate.
    const limit = unknown.length ? Math.ceil(cost) + 25 : cost;
    if (limit > 0) {
      const question = unknown.length
        ? `The provider does not publish a price in advance for: ${unknown.join(', ')}.\n\nAllow the studio to spend up to ${rupees(limit)}?`
        : `Spend about ${rupees(cost)} on this step?\n\nThe studio stops by itself if the real cost goes clearly above this.`;
      if (!window.confirm(question)) return;
    }
    await call('make', '/make', { approvedInr: limit, step });
  };
  /** Reasons a step cannot start. A missing voice does not stop the pictures, and the other way round. */
  const stops = (step: ProductionStep) => kit.readiness.filter((r) => r.level === 'stop' && (!r.step || STEP_COST[step].includes(r.step)) && !(r.area === 'budget' && priceOf(step) === 'free'));
  const priceOf = (step: ProductionStep) => {
    const lines = kit.cost.lines.filter((l) => STEP_COST[step].includes(l.step));
    return lines.every((l) => l.inr === 0) ? 'free' : `${lines.some((l) => l.inr === null) ? 'from' : 'about'} ${rupees(kit.stepInr[step])}`;
  };

  const ready = kit.options.filter((o) => o.ready);
  const published = new Set(kit.deliveries.filter((d) => d.status === 'PUBLISHED').map(placeKey));
  const selected = chosen ?? new Set(ready.map(placeKey).filter((k) => !published.has(k)));
  const canApprove = Boolean(kit.contentHash) && !kit.issues.length && !working && kit.status !== 'SCHEDULED';

  const approve = async () => {
    const targets = kit.options.filter((o) => selected.has(placeKey(o))).map(({ platform, placement }) => ({ platform, placement }));
    const places = targets.map((t) => PLACE[placeKey(t)]).join(', ');
    if (!window.confirm(when === 'now' ? `Publish now to: ${places}?` : `Schedule for ${indiaTime(toUtc(time))} to: ${places}?`)) return;
    await call('approve', '/approve', { expectedHash: kit.contentHash, targets, scheduledAtUtc: when === 'later' ? toUtc(time) : undefined }, 'POST', when === 'now' ? 'Approved. Publishing now.' : 'Approved and scheduled.');
  };

  const share = async (kind: 'reel' | 'story' | 'post', text: string) => {
    setBusy(`share-${kind}`);
    try {
      const blob = await (await fetch(file(kind), { credentials: 'include' })).blob();
      const shared = new File([blob], `balaji-${kind}.${kind === 'reel' ? 'mp4' : 'jpg'}`, { type: blob.type });
      if (navigator.canShare?.({ files: [shared] })) await navigator.share({ files: [shared], text });
      else {
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
        onToast('WhatsApp opened with the text. Download the file and attach it. On a phone, this button shares both together.');
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') onToast(errorText(err), 'error');
    } finally {
      setBusy('');
    }
  };

  const status = STATUS[kit.status];
  const name = (id: string | undefined) => state.characters.find((c) => c.id === id)?.name;
  const paidScenes = kit.visualMode === 'ai-images' || kit.visualMode === 'ai-video';
  const film = kit.visualMode === 'own-film';
  const reel = kit.formats.includes('reel');
  const drawn = kit.visualMode === 'cartoon-3d';
  const hasFrames = paidScenes || (drawn && reel);
  const wanted = reel ? kit.ready?.frames : kit.ready?.frames.slice(0, 1);
  const framesDone = Boolean(wanted?.length && wanted.every(Boolean));
  const voicesDone = Boolean(kit.ready?.voices.length && kit.ready.voices.every(Boolean));
  const made = Boolean(kit.contentHash);
  const parts: Part[] = film ? ['script', 'publish'] : ['script', ...(hasFrames ? ['frames' as const] : []), ...(reel ? ['voice' as const] : []), 'film', 'publish'];
  const done: Record<Part, boolean> = {
    plan: true, script: Boolean(kit.content) && !kit.issues.length && (made || part !== 'script'), frames: framesDone || made, voice: voicesDone || made, film: made, publish: kit.status === 'PUBLISHED',
  };
  const partName = (p: Part) => (p === 'plan' ? 'Plan' : p === 'script' && film ? 'Words' : p === 'film' && !reel ? 'Pictures' : LATER_STEPS[p]);
  const steps = [
    ...(film ? [] : FIRST_STEPS.map(([id, label]) => ({ id: id as string, label: id === 'plan' && !reel ? 'Look' : label, done: true, open: true }))),
    ...parts.map((p) => ({ id: p as string, label: partName(p), done: done[p], open: Boolean(kit.content) && (p !== 'publish' || made || kit.deliveries.length > 0) })),
  ];
  const [redoClip, setRedoClip] = useState<number | null>(null);
  const [planAt, setPlanAt] = useState<string>('plan');
  const go = (id: string) => {
    if (dirty && !window.confirm('Your changes on this page are not saved. Leave them?')) return;
    if (dirty) { setDraft(kit.content); setPrompts({}); }
    const first = FIRST_STEPS.some(([s]) => s === id);
    if (first) setPlanAt(id);
    setPart(first ? 'plan' : (id as Part));
  };
  const nextPart = parts[parts.indexOf(part) + 1];
  const next = (ready: boolean, hint?: string) => nextPart && (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {hint && <span className="text-sm text-slate-600 dark:text-slate-300">{hint}</span>}
      <Button kind={ready ? 'primary' : 'secondary'} disabled={dirty || !steps.find((s) => s.id === nextPart)?.open} onClick={() => go(nextPart)}>Next: {partName(nextPart).toLowerCase()}<ArrowRight className="h-4 w-4" /></Button>
    </div>
  );

  const pickModel = (step: ModelStep) => (choice: { provider: string; model: string; quality?: string }) => {
    const now = kit.models[step];
    if (now.provider !== choice.provider || now.model !== choice.model || (now.quality || '') !== (choice.quality || '')) void call('models', '/switch-models', { models: { [step]: choice } }, 'POST', 'Model changed. The price is updated.');
  };

  const promptBox = (list: KitView['prompts'], title: string) => list.length > 0 && (
    <details className="mt-3">
      <summary className="cursor-pointer text-sm font-semibold text-[#C2410C] dark:text-orange-300">{title}</summary>
                        <div className="mt-3 space-y-3">
        {list.map((p) => (
          <div key={p.key}>
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">{p.label}</span>
              <span className="text-xs text-slate-500">{kit.models[p.step].model || kit.models[p.step].provider}</span>
              {p.edited && <Tag tone="warn">Edited</Tag>}
              <button type="button" className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300" onClick={() => void copyText(prompts[p.key] ?? p.text).then((ok) => onToast(ok ? 'Prompt copied.' : 'This browser does not allow copying.', ok ? 'success' : 'error'))}><Copy className="h-3.5 w-3.5" />Copy</button>
              {p.edited && <button type="button" className="text-xs font-semibold text-slate-600 underline underline-offset-2 dark:text-slate-300" onClick={() => call('reset', '', { prompts: { [p.key]: '' } }, 'PUT', 'Back to the studio prompt.')}>Reset</button>}
            </div>
            <textarea aria-label={p.label} className={`${inputClass} font-mono !text-xs leading-relaxed`} rows={9} value={prompts[p.key] ?? p.text} onChange={(e) => setPrompts({ ...prompts, [p.key]: e.target.value })} />
          </div>
        ))}
      </div>
    </details>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button kind="quiet" onClick={onBack}><ArrowLeft className="h-4 w-4" />All pieces</Button>
        <h2 className="font-display order-last w-full min-w-0 text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:order-none sm:w-auto sm:flex-1 sm:truncate">{kit.content?.title || kit.idea}</h2>
        <Tag>{kindName(kit.visualMode, kit.visualStyle)}</Tag>
        <Tag tone={status.tone}>{status.text}</Tag>
      </div>
      <Stepper steps={steps} at={part === 'plan' ? planAt : part} onGo={go} />

      {working && (
        <Card>
          <p className="text-sm font-semibold text-slate-900 dark:text-white" role="status">{kit.message}</p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
            <div role="progressbar" aria-valuenow={kit.progress} aria-valuemin={0} aria-valuemax={100} className="h-full rounded-full bg-[#EA580C] transition-all duration-500" style={{ width: `${Math.max(4, kit.progress)}%` }} />
          </div>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">You can leave this page. The work continues in the background.</p>
        </Card>
      )}
      {kit.error && !working && <Note tone="bad">{kit.error}</Note>}
      {kit.status === 'FAILED' && !kit.content && <Button kind="primary" busy={busy === 'retry'} onClick={() => call('retry', '/retry')}>Try again</Button>}
      {kit.issues.length > 0 && (
        <Note tone="bad">
          <p className="font-semibold">Fix these before anything is made or published:</p>
          <ul className="mt-1 list-disc pl-5">{kit.issues.map((i) => <li key={i}>{i}</li>)}</ul>
          <p className="mt-1">If a claim is true, add it under My Business and save the script again.</p>
        </Note>
      )}

      {part === 'plan' && <Plan kit={kit} state={state} />}

      {part === 'publish' && kit.contentHash && !working && (
        <Card title="Result" action={
          <div className="flex items-center gap-1">
            <button type="button" aria-label="I like this" aria-pressed={kit.rating?.verdict === 'keep'} onClick={() => call('rate', '/rate', { verdict: 'keep', note: ratingNote }, 'POST', 'Saved. New scripts will follow this taste.')} className={`rounded-lg p-2.5 ${kit.rating?.verdict === 'keep' ? 'bg-emerald-50 text-emerald-700' : 'text-slate-400 hover:text-slate-700'}`}><ThumbsUp className="h-5 w-5" /></button>
            <button type="button" aria-label="I do not like this" aria-pressed={kit.rating?.verdict === 'avoid'} onClick={() => call('rate', '/rate', { verdict: 'avoid', note: ratingNote }, 'POST', 'Noted.')} className={`rounded-lg p-2.5 ${kit.rating?.verdict === 'avoid' ? 'bg-red-50 text-red-700' : 'text-slate-400 hover:text-slate-700'}`}><ThumbsDown className="h-5 w-5" /></button>
          </div>
        }>
          <div className="flex flex-wrap items-start gap-5">
            {kit.assets.reelFile && (
              <figure className="w-full max-w-64">
                <video key={file('reel')} src={file('reel')} controls playsInline preload="metadata" className="aspect-[9/16] w-full rounded-xl bg-black" />
                <Downloads label="Reel" href={file('reel', true)} onShare={() => share('reel', kit.content!.whatsappMessage)} busy={busy === 'share-reel'} />
              </figure>
            )}
            {kit.assets.postFile && (
              <figure className="w-full max-w-64">
                <img src={file('post')} alt="Post" className="w-full rounded-xl" />
                <Downloads label="Post" href={file('post', true)} onShare={() => share('post', kit.content!.whatsappMessage)} busy={busy === 'share-post'} />
              </figure>
            )}
            {kit.assets.storyFile && (
              <figure className="w-full max-w-48">
                <img src={file('story')} alt="Story" className="w-full rounded-xl" />
                <Downloads label="Story" href={file('story', true)} onShare={() => share('story', kit.content!.story.headline)} busy={busy === 'share-story'} />
              </figure>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2" data-tour="copy">
            <Button onClick={() => void copyText([kit.content!.caption, kit.content!.hashtags.join(' ')].join('\n\n')).then((ok) => (ok ? onToast('Caption copied. Paste it when you post.') : onToast('This browser does not allow copying. Select the caption below instead.', 'error')))}><Copy className="h-4 w-4" />Copy caption and hashtags</Button>
            <span className="text-sm text-slate-500 dark:text-slate-400">To post by hand, download the file above and paste this.</span>
          </div>
          {kit.notes.map((n) => <p key={n} className="mt-3 text-sm text-slate-500 dark:text-slate-400">{n}</p>)}
          <input aria-label="What did you like or dislike" className={`${inputClass} mt-4`} placeholder="What works or does not? Write it, then press thumbs up or down to teach the studio" value={ratingNote} onChange={(e) => setRatingNote(e.target.value)} />
        </Card>
      )}

      {part === 'publish' && canApprove && (
        <Card title="Approve and publish" hint="Nothing goes out without this step. Your approval covers exactly what you see above.">
          <div className="grid gap-2 sm:grid-cols-2">
            {kit.options.map((o) => {
              const k = placeKey(o);
              const done = published.has(k);
              return (
                <label key={k} className={`flex items-start gap-3 rounded-lg border p-3 ${o.ready && !done ? 'cursor-pointer border-slate-200 dark:border-white/15' : 'border-dashed border-slate-200 dark:border-white/10'}`}>
                  <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#EA580C]" disabled={!o.ready || done} checked={done || (o.ready && selected.has(k))} onChange={(e) => {
                    const next = new Set(selected);
                    if (e.target.checked) next.add(k);
                    else next.delete(k);
                    setChosen(next);
                  }} />
                  <span className="text-sm">
                    <span className="block font-semibold text-slate-900 dark:text-white">{PLACE[k]}</span>
                    <span className="block text-slate-500 dark:text-slate-400">{done ? 'Already published' : o.ready ? 'Ready' : o.reason}</span>
                  </span>
                </label>
              );
            })}
          </div>
          {!ready.length ? (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <p className="text-sm text-slate-600 dark:text-slate-300">Connect an account to post from here. Until then, download or share the files above.</p>
              <Button onClick={() => onGoTo('connections')}>Open Connections</Button>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Choice on={when === 'now'} onClick={() => setWhen('now')}>Publish now</Choice>
                <Choice on={when === 'later'} onClick={() => setWhen('later')}>Schedule</Choice>
                {when === 'later' && <input aria-label="Date and time in India" type="datetime-local" className={`${inputClass} !w-auto`} value={time} onChange={(e) => setTime(e.target.value)} />}
              </div>
              {when === 'later' && <p className="text-sm text-slate-500 dark:text-slate-400">Indian time. This computer and the studio must be running then.</p>}
              <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#EA580C]" checked={kit.aiDisclosure} onChange={(e) => call('disclosure', '', { aiDisclosure: e.target.checked }, 'PUT')} />
                <span>Tell Meta this was made with AI. Recommended whenever the pictures, video or voices are generated.</span>
              </label>
              {dirty && <Note tone="warn">You have unsaved changes below. Save them first.</Note>}
              <Button kind="primary" busy={busy === 'approve'} disabled={!isOwner || !selected.size || dirty} onClick={approve}>{when === 'now' ? 'Approve and publish' : 'Approve and schedule'}</Button>
              {!isOwner && <p className="text-sm text-slate-500">Only the owner can approve.</p>}
            </div>
          )}
        </Card>
      )}

      {part === 'publish' && (kit.deliveries.length > 0 || kit.status === 'SCHEDULED') && (
        <Card title={kit.status === 'SCHEDULED' && kit.scheduledAtUtc ? `Scheduled for ${indiaTime(kit.scheduledAtUtc)}` : 'Publishing'} action={kit.status === 'SCHEDULED' && isOwner ? <Button busy={busy === 'cancel'} onClick={() => call('cancel', '/cancel', {}, 'POST', 'Schedule cancelled.')}>Cancel</Button> : undefined}>
          <ul className="divide-y divide-slate-100 dark:divide-white/10">
            {kit.deliveries.map((d) => (
              <li key={placeKey(d)} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm">
                <span className="font-semibold text-slate-900 dark:text-white">{PLACE[placeKey(d)]}</span>
                <Tag tone={d.status === 'PUBLISHED' ? 'good' : d.status === 'FAILED' || d.status === 'UNKNOWN' ? 'bad' : 'info'}>{DELIVERY[d.status]}</Tag>
                {d.sentCount !== undefined && <span className="text-slate-500">{d.sentCount} sent{d.failedCount ? `, ${d.failedCount} failed` : ''}</span>}
                {d.permalink && <a href={d.permalink} target="_blank" rel="noreferrer" className="font-semibold text-[#C2410C] underline underline-offset-2 dark:text-orange-300">Open</a>}
                {d.error && <span className="w-full text-slate-500 dark:text-slate-400">{d.error}</span>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {draft && !working && part === 'script' && (
        <>
          <Card title="Ask for a change" hint={film ? 'Your script model rewrites the words. The film itself stays as it is.' : 'Your script model rewrites it and keeps what already works.'}>
            <TalkBox label="What should change" rows={2} onToast={onToast} value={note} onChange={setNote} placeholder={film ? 'For example: make the caption shorter and more playful' : 'Type or speak. For example: make Bhaiya funnier and mention that we deliver in Sarsawa'} />
            <div className="mt-3"><ModelPick label="AI that rewrites it" step="script" value={kit.models.script} onPick={pickModel('script')} disabled={Boolean(busy)} onToast={onToast} /></div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300"><input type="checkbox" className="h-4 w-4 accent-[#EA580C]" checked={remember} onChange={(e) => setRemember(e.target.checked)} />Remember this for every new piece</label>
              <Button busy={busy === 'rewrite'} disabled={!note.trim()} onClick={async () => (await call('rewrite', '/rewrite', { note, remember })) && setNote('')}>Rewrite</Button>
            </div>
          </Card>

          {!film && <Card title="Script" hint={`Written by ${kit.engine || 'your script model'}${kit.lengthSec ? ` for ${kit.lengthSec} seconds` : ''}. Edit any line.`} action={dirty ? <Button kind="primary" busy={busy === 'save'} onClick={save}>Save changes</Button> : undefined}>
            <ol className="space-y-5">
              {draft.scenes.map((s, i) => {
                const scenePrompts = kit.prompts.filter((p) => p.sceneIndex === i);
                return (
                  <li key={i} className="border-t border-slate-100 pt-4 first:border-0 first:pt-0 dark:border-white/10">
                    <div className="mb-2 flex flex-wrap items-center gap-3">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">Scene {i + 1}</p>
                      {kit.characterIds.length > 0 && (
                        <select aria-label={`Who speaks in scene ${i + 1}`} className={`${inputClass} !w-auto`} value={s.characterId || ''} onChange={(e) => setScene(i, { characterId: e.target.value || undefined })}>
                          {kit.characterIds.map((id) => <option key={id} value={id}>{name(id) || 'Deleted character'}</option>)}
                          <option value="">Voice only</option>
                        </select>
                      )}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Field label="Spoken line"><textarea className={inputClass} rows={2} value={s.spoken} onChange={(e) => setScene(i, { spoken: e.target.value })} /></Field>
                      <Field label="Subtitle"><textarea className={inputClass} rows={2} value={s.subtitle} onChange={(e) => setScene(i, { subtitle: e.target.value })} /></Field>
                      <Field label="Big words on screen"><input className={inputClass} value={s.onScreenText} onChange={(e) => setScene(i, { onScreenText: e.target.value })} /></Field>
                      <Field label="Small words on screen"><input className={inputClass} value={s.subText} onChange={(e) => setScene(i, { subText: e.target.value })} /></Field>
                    </div>
                    {s.stage && (
                      <div className="mt-3 flex flex-wrap items-end gap-3">
                        <Pick label="Place" value={s.stage.place} names={PLACE_NAME} onChange={(place) => setScene(i, { stage: { ...s.stage!, place } })} />
                        <Pick label="Face" value={s.stage.mood} names={MOOD_NAME} onChange={(mood) => setScene(i, { stage: { ...s.stage!, mood } })} />
                        <Pick label="In the hand" value={s.stage.holds} names={PROP_NAME} onChange={(holds) => setScene(i, { stage: { ...s.stage!, holds } })} />
                        <Pick label="Explain the app" value={s.stage.demo || 'none'} names={DEMO_NAME} onChange={(demo) => setScene(i, { stage: { ...s.stage!, demo: demo === 'none' ? undefined : demo } })} />
                        <label className="flex min-h-10 items-center gap-2 text-sm text-slate-700 dark:text-slate-300"><input type="checkbox" className="h-4 w-4 accent-[#EA580C]" checked={s.stage.app} onChange={(e) => setScene(i, { stage: { ...s.stage!, app: e.target.checked } })} />Show our real app next</label>
                      </div>
                    )}
                    {promptBox(scenePrompts, 'See the exact prompts for this scene')}
                  </li>
                );
              })}
            </ol>
            {promptBox(kit.prompts.filter((p) => p.sceneIndex < 0), 'See the exact prompt for the storyboard')}
          </Card>}

          {!film && <Card title="Words on the post and the story" action={dirty ? <Button kind="primary" busy={busy === 'save'} onClick={save}>Save changes</Button> : undefined}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Post headline"><input className={inputClass} value={draft.post.headline} onChange={(e) => setDraft({ ...draft, post: { ...draft.post, headline: e.target.value } })} /></Field>
              <Field label="Post line"><input className={inputClass} value={draft.post.subheadline} onChange={(e) => setDraft({ ...draft, post: { ...draft.post, subheadline: e.target.value } })} /></Field>
              <Field label="Post button"><input className={inputClass} value={draft.post.cta} onChange={(e) => setDraft({ ...draft, post: { ...draft.post, cta: e.target.value } })} /></Field>
              <Field label="Story headline"><input className={inputClass} value={draft.story.headline} onChange={(e) => setDraft({ ...draft, story: { ...draft.story, headline: e.target.value } })} /></Field>
              <Field label="Story line"><input className={inputClass} value={draft.story.body} onChange={(e) => setDraft({ ...draft, story: { ...draft.story, body: e.target.value } })} /></Field>
            </div>
          </Card>}
          {next(!kit.issues.length, dirty ? 'Save your changes first.' : undefined)}
        </>
      )}

      {draft && !working && part === 'frames' && (
        <>
          <FramesStep kit={kit} busy={busy} file={file} price={priceOf('frames')} stops={stops('frames')} blocked={dirty || kit.issues.length > 0} onMake={() => make('frames')} onCall={call} onModel={pickModel('image')} onGoTo={onGoTo} onToast={onToast} onScript={() => go('script')} />
          {next(framesDone, framesDone ? undefined : 'You can also skip this. The frames are then made together with the film.')}
        </>
      )}

      {draft && !working && part === 'voice' && (
        <>
          <Card title="Who speaks?" hint="Mix them as you like. A real voice almost always sounds better than an AI voice.">
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-2xl bg-slate-50 p-4 dark:bg-white/5">
                <h4 className="font-display font-bold text-slate-900 dark:text-white">AI voice</h4>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Each character speaks with the voice you chose for them.</p>
                <div className="mt-3"><ModelPick label="AI that speaks in this film" step="voice" value={kit.models.voice} onPick={pickModel('voice')} disabled={Boolean(busy)} onToast={onToast} /></div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button kind={voicesDone ? 'secondary' : 'primary'} busy={busy === 'make'} disabled={dirty || voicesDone || kit.issues.length > 0 || stops('voice').length > 0} onClick={() => make('voice')}>{voicesDone ? 'All lines are recorded' : `Record the lines (${priceOf('voice')})`}</Button>
                </div>
                {stops('voice').map((r) => <p key={r.message} className="mt-2 text-sm text-red-700 dark:text-red-300">{r.message}</p>)}
              </div>
              <WholeVoice lines={kit.content!.scenes.map((x) => x.spoken)} busy={busy === 'voiceover'} onToast={onToast} onSave={(dataUrl) => call('voiceover', '/voiceover', { dataUrl }, 'POST', 'Your recording is cut and placed on every line. Listen once.')} />
            </div>
          </Card>
          <Card title="Line by line">
            <ol className="divide-y divide-slate-100 dark:divide-white/10">
              {kit.content!.scenes.map((x, i) => (
                <li key={i} className="py-4 first:pt-0 last:pb-0">
                  <p className="text-sm text-slate-500 dark:text-slate-400">Scene {i + 1}, {name(x.characterId) || 'voice only'}</p>
                  <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">{x.spoken}</p>
                  <VoiceLine line={x.spoken} own={kit.assets.scenes[i]?.ownVoice} busy={busy === `voice-${i}`} onToast={onToast}
                    playUrl={kit.ready?.voices[i] || made ? file(`voice-${i}`) : undefined}
                    onSave={(dataUrl) => call(`voice-${i}`, `/voice/${i}`, { dataUrl }, 'POST', 'Your voice is saved for this line.')}
                    onRemove={() => call(`voice-${i}`, `/voice/${i}`, undefined, 'DELETE', 'The AI voice is used again.')} />
                </li>
              ))}
            </ol>
          </Card>
          {next(voicesDone, voicesDone ? undefined : 'Lines without a recording get the AI voice when the film is made.')}
        </>
      )}

      {draft && !working && part === 'film' && !film && (
        <>
            <Card title={reel ? 'Make the film' : 'Make the pictures'} hint={drawn && reel ? 'Your computer draws every frame, so this takes about five minutes. Keep it switched on.' : kit.visualMode === 'ai-video' ? 'The video model starts each clip from the frame you approved.' : undefined} action={
              <Button kind="primary" busy={busy === 'make'} disabled={dirty || kit.issues.length > 0 || stops('film').length > 0} onClick={() => make('film')}>
                {made ? 'Make it again' : 'Make it'} ({priceOf('film')})
              </Button>
            }>
              <Readiness kit={kit} />
              <Costs kit={kit} />
              <div className="mt-3 flex flex-wrap gap-2 empty:hidden">
                {kit.readiness.some((r) => r.level === 'stop' && /not connected/i.test(r.message)) && <Button onClick={() => onGoTo('connections')}>Add the key</Button>}
                {kit.readiness.some((r) => r.level === 'stop' && r.area === 'budget') && <Button onClick={() => onGoTo('models')}>Change my limits (now {rupees(limits.perPiece)} for one piece)</Button>}
              </div>
              {paidScenes ? (
                <details className="mt-4">
                  <summary className="cursor-pointer text-sm font-semibold text-[#C2410C] dark:text-orange-300">Choose other models for this piece</summary>
                  <div className={`mt-3 ${kit.visualMode === 'ai-video' ? 'grid gap-5 lg:grid-cols-2' : ''}`}>
                    {(kit.visualMode === 'ai-video' ? (['video', 'image'] as const) : (['image'] as const)).map((s) => (
                      <div key={s}>
                        <h4 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">{s === 'video' ? 'Video model' : 'Picture model'}</h4>
                        <StyleModels step={s} style={kit.visualStyle} value={kit.models[s]} disabled={Boolean(busy)} onChange={pickModel(s)} />
                      </div>
                    ))}
                  </div>
                </details>
              ) : <Button className="mt-3" busy={busy === 'models'} onClick={() => call('models', '/switch-models', {}, 'POST', 'Now using your current model choices.')}>Use my current model choices</Button>}
            </Card>
          {kit.visualMode === 'ai-video' && kit.assets.scenes.some((a) => a.clip) && (
            <Card title="Clips" hint="If one is not right, only that one is made and paid for again.">
              <ol className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {kit.assets.scenes.map((a, i) => a.clip && (
                  <li key={i}>
                    <video src={file(`clip-${i}`)} controls muted playsInline preload="metadata" className="aspect-[9/16] w-full rounded-2xl bg-black" />
                    <button type="button" onClick={() => setRedoClip(i)} className="mt-1.5 min-h-8 text-sm font-semibold text-[#C2410C] hover:underline dark:text-orange-300">Make clip {i + 1} again</button>
                  </li>
                ))}
              </ol>
              {redoClip !== null && <Retake key={redoClip} title={`What was wrong with clip ${redoClip + 1}?`} busy={busy === 'retake'} onToast={onToast} onCancel={() => setRedoClip(null)}
                onSend={async (text, keep) => (await call('retake', '/retake', { sceneIndex: redoClip, step: 'video', note: text, remember: keep }, 'POST', 'Prompt corrected. Press Make it to buy only this clip.')) && setRedoClip(null)} />}
            </Card>
          )}
          {next(made)}
        </>
      )}

      {draft && !working && part === 'publish' && (
        <>
          <Card title="Caption and message" action={dirty ? <Button kind="primary" busy={busy === 'save'} onClick={save}>Save changes</Button> : undefined}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Instagram and Facebook caption"><textarea className={inputClass} rows={7} value={draft.caption} onChange={(e) => setDraft({ ...draft, caption: e.target.value })} /></Field>
              <Field label="WhatsApp message"><textarea className={inputClass} rows={7} value={draft.whatsappMessage} onChange={(e) => setDraft({ ...draft, whatsappMessage: e.target.value })} /></Field>
              <LinesField label="Hashtags" value={draft.hashtags} onChange={(hashtags) => setDraft({ ...draft, hashtags })} />
            </div>
          </Card>
          {kit.contentHash && !film && (
            <details className="studio-card p-4 sm:p-5">
              <summary className="cursor-pointer text-sm font-semibold text-slate-800 dark:text-slate-200">Data check and cost: spent {rupees(kit.cost.spentInr)}</summary>
              <div className="mt-3"><Readiness kit={kit} /></div>
            </details>
          )}
        </>
      )}

      {!working && (
        <div className="flex justify-end">
          <Button kind="danger" onClick={() => window.confirm('Delete this piece and its files? Posts that are already published stay online.') && call('delete', '', undefined, 'DELETE').then((ok) => ok && onBack())}><Trash2 className="h-4 w-4" />Delete</Button>
        </div>
      )}
    </div>
  );
}

/** What was decided before the script was written. */
function Plan({ kit, state }: { kit: KitView; state: AutopilotState }) {
  const cast = kit.characterIds.map((id) => state.characters.find((c) => c.id === id)).filter((c) => c !== undefined);
  return (
    <Card title="The plan for this film" hint="This is what the script was written from. To change it, ask for a change in the script step, or start a new film.">
      {cast.length > 0 && (
        <ul className="mb-5 flex flex-wrap gap-4">
          {cast.map((c) => <li key={c.id} className="flex items-center gap-3"><Face c={c} className="h-14 w-14 rounded-xl" /><span><span className="block text-sm font-bold text-slate-900 dark:text-white">{c.name}</span><span className="block text-sm text-slate-500 dark:text-slate-400">{c.role}</span></span></li>)}
        </ul>
      )}
      <p className="max-w-3xl whitespace-pre-line leading-relaxed text-slate-800 dark:text-slate-200">{kit.idea}</p>
      <dl className="mt-5 grid gap-4 border-t border-slate-100 pt-4 text-sm dark:border-white/10 sm:grid-cols-3">
        {[['Length', kit.lengthSec ? `${kit.lengthSec} seconds` : 'Not fixed'], ['Look', kindName(kit.visualMode, kit.visualStyle)], ['Language', kit.language]].map(([k, v]) => (
          <div key={k}><dt className="text-slate-500 dark:text-slate-400">{k}</dt><dd className="font-semibold text-slate-900 dark:text-white">{v}</dd></div>
        ))}
      </dl>
    </Card>
  );
}

function Pick<T extends string>({ label, value, names, onChange }: { label: string; value: T; names: Record<T, string>; onChange: (v: T) => void }) {
  return (
    <Field label={label}>
      <select className={`${inputClass} !w-auto`} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {(Object.keys(names) as T[]).map((k) => <option key={k} value={k}>{names[k]}</option>)}
      </select>
    </Field>
  );
}

function Downloads({ label, href, onShare, busy }: { label: string; href: string; onShare: () => void; busy: boolean }) {
  return (
    <figcaption className="mt-2 flex items-center justify-between gap-1">
      <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">{label}</span>
      <span className="flex">
        <a href={href} aria-label={`Download ${label}`} title="Download" className="rounded-lg p-2.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"><Download className="h-4 w-4" /></a>
        <button type="button" disabled={busy} onClick={onShare} aria-label={`Share ${label} on WhatsApp`} title="Share on WhatsApp" className="rounded-lg p-2.5 text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-white/10"><Share2 className="h-4 w-4" /></button>
      </span>
    </figcaption>
  );
}

function Readiness({ kit }: { kit: KitView }) {
  const order = { stop: 0, improve: 1, good: 2 };
  const label = { stop: 'Must fix', improve: 'Could be better', good: 'Good' };
  return (
    <ul className="space-y-2">
      {[...kit.readiness].sort((a, b) => order[a.level] - order[b.level]).map((r) => (
        <li key={r.message} className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300">
          <span className="w-28 shrink-0"><Tag tone={r.level === 'stop' ? 'bad' : r.level === 'improve' ? 'warn' : 'good'}>{label[r.level]}</Tag></span>
          <span>{r.message}</span>
        </li>
      ))}
    </ul>
  );
}

function Costs({ kit }: { kit: KitView }) {
  if (!kit.cost.lines.length) return null;
  return (
    <table className="mt-4 w-full max-w-md text-sm text-slate-700 dark:text-slate-300">
      <tbody>
        {kit.cost.lines.map((l) => (
          <tr key={l.step} className="border-t border-slate-100 dark:border-white/10">
            <td className="py-1.5 pr-4 align-top font-semibold">{STEP_NAME[l.step]}</td><td className="py-1.5 pr-4">{l.label}</td>
            <td className="py-1.5 text-right tabular-nums">{l.inr === null ? 'Not published' : l.inr === 0 ? 'Free' : rupees(l.inr)}</td>
          </tr>
        ))}
        {kit.cost.spentInr > 0 && <tr className="border-t border-slate-100 dark:border-white/10"><td className="py-1.5" colSpan={2}>Already spent</td><td className="py-1.5 text-right tabular-nums">{rupees(kit.cost.spentInr)}</td></tr>}
      </tbody>
    </table>
  );
}
