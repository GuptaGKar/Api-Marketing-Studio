import React, { useState } from 'react';
import { Images, RefreshCw } from 'lucide-react';
import type { ModelChoice, ReadinessItem } from '../../../server/types.ts';
import { TalkBox } from './Mic';
import { Button, Card, Field, Note, type Toast } from './ui';
import type { KitView } from './useAutopilot';
import { StyleModels } from './videoKinds';

type Call = (name: string, path: string, body?: unknown, method?: string, done?: string) => Promise<boolean>;

/** Says what was wrong with a frame or a clip. The words go into the prompt of the next take. */
export function Retake({ title, busy, onCancel, onToast, onSend }: { title: string; busy: boolean; onCancel: () => void; onToast: Toast; onSend: (note: string, remember: boolean) => void }) {
  const [note, setNote] = useState('');
  const [remember, setRemember] = useState(true);
  return (
    <div className="mt-5 space-y-3 rounded-2xl bg-slate-50 p-4 dark:bg-white/5">
      <Field label={title} hint="This is added to the prompt, so the next take is better."><span className="block"><TalkBox label="What was wrong" rows={2} value={note} onChange={setNote} onToast={onToast} placeholder="Type or speak. For example: the room looks too rich for our town" /></span></Field>
      <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300"><input type="checkbox" className="h-4 w-4 accent-[#EA580C]" checked={remember} onChange={(e) => setRemember(e.target.checked)} />Avoid this in future films too</label>
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" busy={busy} disabled={!note.trim()} onClick={() => onSend(note, remember)}>Correct the prompt</Button>
        <Button kind="quiet" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

/** Every scene as a still picture, before any expensive video is made from it. */
export function FramesStep({ kit, busy, file, price, stops, blocked, onMake, onCall, onModel, onGoTo, onToast, onScript }: {
  kit: KitView; busy: string; file: (kind: string) => string; price: string; stops: ReadinessItem[]; blocked: boolean;
  onMake: () => void; onCall: Call; onModel: (choice: ModelChoice) => void; onGoTo: (page: 'models' | 'connections') => void; onToast: Toast; onScript: () => void;
}) {
  const [redo, setRedo] = useState<number | null>(null);
  const drawn = kit.visualMode === 'cartoon-3d';
  const sheet = kit.frames === 'sheet';
  const reel = kit.formats.includes('reel');
  const scenes = reel ? kit.content!.scenes : kit.content!.scenes.slice(0, 1);
  const have = scenes.map((_, i) => (drawn ? Boolean(kit.assets.scenes[i]?.preview) : Boolean(kit.assets.scenes[i]?.image)));
  const fresh = scenes.map((_, i) => Boolean(kit.ready?.frames[i]));
  const done = fresh.every(Boolean);
  const missing = fresh.filter((x) => !x).length;
  const some = have.some(Boolean);

  return (
    <Card title="Storyboard" hint={drawn
      ? 'A quick look at every scene, exactly as the cartoon will show it.'
      : sheet ? `All ${scenes.length} frames are drawn together in one picture. Faces, clothes and places stay the same, and you pay for one picture instead of ${scenes.length}.`
        : 'One picture for every scene. The video starts from it.'}
      action={(!done || drawn) && <Button kind={done ? 'secondary' : 'primary'} busy={busy === 'make'} disabled={blocked || stops.length > 0 || (done && drawn)} onClick={onMake}><Images className="h-4 w-4" />{done ? 'Up to date' : `${some ? `Draw ${missing === scenes.length ? 'them again' : `the ${missing} changed`}` : 'Draw the frames'} (${price})`}</Button>}>
      {stops.length > 0 && (
        <div className="mb-4"><Note tone="bad">
          {stops.map((r) => <p key={r.message}>{r.message}</p>)}
          <span className="mt-2 flex flex-wrap gap-2">
            {stops.some((r) => /not connected/i.test(r.message)) && <Button onClick={() => onGoTo('connections')}>Add the key</Button>}
            {stops.some((r) => r.area === 'budget') && <Button onClick={() => onGoTo('models')}>Change my limits</Button>}
          </span>
        </Note></div>
      )}
      {some ? (
        <ol className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4" data-tour="frames">
          {scenes.map((s, i) => (
            <li key={i}>
              <div className="relative overflow-hidden rounded-2xl bg-slate-100 dark:bg-white/10">
                {have[i] ? <img src={file(`${drawn ? 'preview' : 'scene'}-${i}`)} alt={`Frame ${i + 1}: ${s.onScreenText}`} className={`aspect-[9/16] w-full object-cover ${fresh[i] ? '' : 'opacity-40'}`} /> : <span className="block aspect-[9/16]" />}
                {!fresh[i] && <span className="absolute inset-x-0 bottom-0 bg-slate-900/80 px-2 py-1.5 text-center text-xs font-semibold text-white">{have[i] ? 'Changed, draw it again' : 'Not drawn yet'}</span>}
              </div>
              <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">{i + 1}. {s.onScreenText}</p>
              {!drawn && have[i] && <button type="button" onClick={() => setRedo(i)} className="mt-0.5 inline-flex min-h-8 items-center gap-1.5 text-sm font-semibold text-[#C2410C] hover:underline dark:text-orange-300"><RefreshCw className="h-3.5 w-3.5" />Draw this one again</button>}
            </li>
          ))}
        </ol>
      ) : (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 px-4 py-10 text-center text-sm text-slate-600 dark:border-white/15 dark:text-slate-300">
          {drawn ? 'Takes a few seconds. You see every place, face and word before the long drawing starts.' : 'Look at the frames first. Changing a picture costs very little, changing a video costs much more.'}
        </div>
      )}

      {redo !== null && <Retake key={redo} title={redo < 0 ? 'What should change in all frames?' : `What was wrong with frame ${redo + 1}?`} busy={busy === 'retake'} onToast={onToast} onCancel={() => setRedo(null)}
        onSend={async (note, remember) => (await onCall('retake', '/retake', { sceneIndex: redo, step: 'image', note, remember }, 'POST', 'Prompt corrected. Now press Draw.')) && setRedo(null)} />}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {drawn && <Button kind="quiet" onClick={onScript}>Change a place or a face in the script</Button>}
        {!drawn && sheet && some && <Button onClick={() => setRedo(-1)}><RefreshCw className="h-4 w-4" />Draw all frames again</Button>}
        {!drawn && kit.assets.sheet && <a href={file('sheet')} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center rounded-xl px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10">See the whole sheet</a>}
      </div>
      {!drawn && (
        <details className="mt-4 border-t border-slate-100 pt-4 dark:border-white/10">
          <summary className="cursor-pointer text-sm font-semibold text-[#C2410C] dark:text-orange-300">Choose another picture model</summary>
          <div className="mt-3"><StyleModels step="image" style={kit.visualStyle} value={kit.models.image} disabled={Boolean(busy)} onChange={onModel} /></div>
        </details>
      )}
    </Card>
  );
}
