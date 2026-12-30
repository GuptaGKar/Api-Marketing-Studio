import React, { useEffect, useState } from 'react';
import { Play, Plus, Trash2 } from 'lucide-react';
import type { CharacterKind } from '../../../server/types.ts';
import { apiFetch } from '../../lib/api';
import { TalkBox } from './Mic';
import { ModelPick, useModel } from './ModelPick';
import { AddCharacter, CHARACTER_KINDS, CharacterTile, Face, kindOf, makePortrait, needsPicture } from './pickers';
import { Button, Card, Choice, Field, Note, errorText, inputClass, type Toast } from './ui';
import { useAutopilot, type AutopilotState, type CharacterView } from './useAutopilot';

const HAIR: Record<string, string> = { short: 'Short', bun: 'Bun', long: 'Long', bald: 'Bald', curly: 'Curly', turban: 'Turban', dupatta: 'Dupatta' };
const OUTFIT: Record<string, string> = { shirt: 'Shirt', kurta: 'Kurta', saree: 'Saree', apron: 'Shop apron', tshirt: 'T-shirt', delivery: 'Delivery uniform' };
const EXTRAS = [['glasses', 'Glasses'], ['moustache', 'Moustache'], ['bindi', 'Bindi'], ['cap', 'Cap']] as const;

function Editor({ character, state, onClose, onChanged, onToast }: {
  character: CharacterView; state: AutopilotState; onClose: () => void; onChanged: () => Promise<void>; onToast: Toast;
}) {
  const [c, setC] = useState(character);
  const { current: voiceModel } = useModel('voice');
  const [busy, setBusy] = useState('');
  const kind = CHARACTER_KINDS.find((k) => k.id === kindOf(c))!;
  const pictured = kind.id === 'realistic' || kind.id === '3d';
  const painter = useModel('image', undefined, kind.style);

  useEffect(() => setC(character), [character]);
  const run = async (name: string, work: () => Promise<unknown>, done?: string) => {
    setBusy(name);
    try {
      await work();
      if (done) onToast(done);
    } catch (err) {
      onToast(errorText(err), 'error');
    } finally {
      setBusy('');
    }
  };
  const save = () => run('save', async () => {
    await apiFetch(`/api/characters/${c.id}`, { method: 'PUT', body: JSON.stringify(c) });
    await onChanged();
  }, `${c.name} saved.`);
  const look = (patch: Partial<CharacterView['look']>) => setC({ ...c, look: { ...c.look, ...patch } });
  const colour = (key: 'skin' | 'hair' | 'outfit' | 'accent', label: string) => (
    <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
      <input type="color" value={c.look[key]} onChange={(e) => look({ [key]: e.target.value })} className="h-9 w-11 cursor-pointer rounded border border-slate-200 bg-transparent dark:border-white/15" />{label}
    </label>
  );

  const hear = () => run('voice', async () => {
    const paid = voiceModel?.unitInr !== 0;
    if (paid && !window.confirm(`Test one short line with ${voiceModel?.name}? It costs a few paise.`)) return;
    const { audio } = await apiFetch<{ audio: string }>(`/api/characters/${c.id}/voice-test`, { method: 'POST', body: JSON.stringify({ character: c }) });
    await new Audio(audio).play();
  });
  const upload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => run('image', async () => {
      await apiFetch(`/api/characters/${c.id}/image`, { method: 'POST', body: JSON.stringify({ dataUrl: reader.result }) });
      await onChanged();
    }, 'Picture saved.');
    reader.readAsDataURL(file);
  };
  const portrait = () => run('portrait', async () => {
    if (!painter.current) throw new Error('Pick a picture model first.');
    await apiFetch(`/api/characters/${c.id}`, { method: 'PUT', body: JSON.stringify(c) });
    if (await makePortrait(c, kind.style, painter.current, onToast)) {
      await onChanged();
      onToast('The picture is ready. It is used in every AI scene.');
    }
  });

  const voices = voiceModel?.voice?.voices || [];
  return (
    <Card title={c.name} hint={c.description} action={<Button kind="quiet" onClick={onClose}>Close</Button>}>
      <div className="grid gap-6 md:grid-cols-[220px_1fr]">
        <div>
          <Face c={character} alt={character.name} className={`w-full rounded-xl ${character.artType === 'image' ? '' : 'aspect-[3/4]'}`} />
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{needsPicture(character) ? 'No picture yet. Make one with AI, or upload a photo.' : character.artType === 'image' ? 'This picture is used in every AI scene.' : 'The drawing updates after you save.'}</p>
          <div className="mt-3 space-y-2">
            <ModelPick className="w-full" label={`AI for the ${kind.title.toLowerCase()} picture`} step="image" style={kind.style} onToast={onToast} />
            <Button className="w-full" kind={needsPicture(c) ? 'primary' : 'secondary'} busy={busy === 'portrait'} disabled={!painter.current} onClick={portrait}>{character.artType === 'image' ? 'Make a new picture' : 'Make the picture'}</Button>
            <label className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-white/20 dark:text-slate-100 dark:hover:bg-white/10">
              Upload a picture
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} />
            </label>
            {c.artType === 'image' && !pictured && <Button className="w-full" onClick={() => run('image', async () => {
              await apiFetch(`/api/characters/${c.id}`, { method: 'PUT', body: JSON.stringify({ ...c, artType: 'illustrated' }) });
              await onChanged();
            })}>Use the drawing instead</Button>}
          </div>
        </div>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name"><input className={inputClass} value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} /></Field>
            <Field label="Role"><input className={inputClass} value={c.role} onChange={(e) => setC({ ...c, role: e.target.value })} /></Field>
          </div>
          <Field label="Kind" hint="The shelf this character stands on, and the films it is offered for.">
            <select className={inputClass} value={kindOf(c)} onChange={(e) => setC({ ...c, kind: e.target.value as CharacterKind })}>{CHARACTER_KINDS.map((k) => <option key={k.id} value={k.id}>{k.title}</option>)}</select>
          </Field>
          <Field label="Personality" hint="Two sentences on how they think and talk. This shapes every line they say.">
            <span className="block"><TalkBox label="Personality" rows={3} value={c.personality} onChange={(personality) => setC((old) => ({ ...old, personality }))} onToast={onToast} /></span>
          </Field>
          {(pictured || c.appearance) && (
            <Field label="How they look in pictures" hint="For the picture model, best in English: face, hair, clothes, jewellery. Change it, then make a new picture.">
              <span className="block"><TalkBox label="How they look in pictures" rows={4} value={c.appearance ?? ''} onChange={(appearance) => setC((old) => ({ ...old, appearance }))} onToast={onToast} placeholder={c.description} /></span>
            </Field>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Gender"><select className={inputClass} value={c.gender} onChange={(e) => setC({ ...c, gender: e.target.value as 'female' | 'male' })}><option value="female">Female</option><option value="male">Male</option></select></Field>
            <Field label="Age"><select className={inputClass} value={c.ageGroup} onChange={(e) => setC({ ...c, ageGroup: e.target.value as CharacterView['ageGroup'] })}><option value="child">Child</option><option value="young">Young adult</option><option value="adult">Adult</option><option value="senior">Senior</option></select></Field>
            {!pictured && <><Field label="Hair"><select className={inputClass} value={c.look.hairStyle} onChange={(e) => look({ hairStyle: e.target.value as CharacterView['look']['hairStyle'] })}>{state.looks.hairStyles.map((h) => <option key={h} value={h}>{HAIR[h] || h}</option>)}</select></Field>
            <Field label="Clothes"><select className={inputClass} value={c.look.outfitStyle} onChange={(e) => look({ outfitStyle: e.target.value as CharacterView['look']['outfitStyle'] })}>{state.looks.outfitStyles.map((o) => <option key={o} value={o}>{OUTFIT[o] || o}</option>)}</select></Field></>}
          </div>
          {!pictured && <><div className="flex flex-wrap gap-4">{colour('skin', 'Skin')}{colour('hair', 'Hair')}{colour('outfit', 'Clothes')}{colour('accent', 'Second colour')}</div>
          <div className="flex flex-wrap gap-2">{EXTRAS.map(([key, label]) => <Choice key={key} on={Boolean(c.look[key])} onClick={() => look({ [key]: !c.look[key] })}>{label}</Choice>)}</div></>}

          <ModelPick label="AI that speaks" step="voice" onToast={onToast} />
          <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto]">
            {voiceModel && voiceModel.provider !== 'local' ? (
              <Field label={`Voice with ${voiceModel.name}`} hint={voices.length ? undefined : 'This model has no list of voices. It uses its default voice.'}>
                <select className={inputClass} disabled={!voices.length} value={c.modelVoices?.[voiceModel.model] || ''} onChange={(e) => setC({ ...c, modelVoices: { ...c.modelVoices, [voiceModel.model]: e.target.value } })}>
                  <option value="">Pick for me</option>
                  {voices.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </Field>
            ) : (
              <Field label="Voice">
                <select className={inputClass} value={c.voiceId} onChange={(e) => setC({ ...c, voiceId: e.target.value })}>{state.localVoices.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</select>
              </Field>
            )}
            <Button busy={busy === 'voice'} onClick={hear}><Play className="h-4 w-4" />Hear it</Button>
          </div>
          <div className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-4 dark:border-white/10">
            <Button kind="danger" onClick={() => window.confirm(`Delete ${c.name}? Finished videos stay as they are.`) && run('delete', async () => {
              await apiFetch(`/api/characters/${c.id}`, { method: 'DELETE' });
              onClose();
              await onChanged();
            })}><Trash2 className="h-4 w-4" />Delete</Button>
            <Button kind="primary" busy={busy === 'save'} onClick={save}>Save character</Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

export function CharactersPage({ onToast }: { onToast: Toast }) {
  const { data, error, refresh } = useAutopilot();
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [shelf, setShelf] = useState<CharacterKind>('cartoon');
  if (error) return <Note tone="bad">{error}</Note>;
  if (!data) return <p className="text-sm text-slate-500">Loading your characters...</p>;
  const open = data.characters.find((c) => c.id === openId);

  const here = data.characters.filter((c) => kindOf(c) === shelf);
  const kind = CHARACTER_KINDS.find((k) => k.id === shelf)!;
  const copies = open ? CHARACTER_KINDS.filter((k) => k.id !== kindOf(open) && !data.characters.some((c) => c.name === open.name && kindOf(c) === k.id)) : [];

  const act = async (name: string, work: () => Promise<CharacterView>, done: (c: CharacterView) => string) => {
    setBusy(name);
    try {
      const character = await work();
      await refresh();
      setShelf(kindOf(character));
      setOpenId(character.id);
      onToast(done(character));
    } catch (err) {
      onToast(errorText(err), 'error');
    } finally {
      setBusy('');
    }
  };
  const copy = (to: CharacterKind) => act(`copy-${to}`, async () => (await apiFetch<{ character: CharacterView }>(`/api/characters/${open!.id}/copy`, { method: 'POST', body: JSON.stringify({ kind: to }) })).character, (c) => `${c.name} now stands on this shelf too.`);

  return (
    <div className="space-y-5">
      <div role="group" aria-label="Kind of character" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" data-tour="shelves">
        {CHARACTER_KINDS.map((k) => {
          const on = k.id === shelf;
          return (
            <button key={k.id} type="button" aria-pressed={on} data-shelf={k.id} onClick={() => { setShelf(k.id); setOpenId(null); }}
              className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-5 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${on ? 'bg-[#EA580C] text-white' : 'studio-card !rounded-full text-slate-700 hover:!border-slate-300 dark:text-slate-200'}`}>
              {k.title}<span className={`tabular-nums ${on ? 'text-orange-100' : 'text-slate-500 dark:text-slate-400'}`}>{data.characters.filter((c) => kindOf(c) === k.id).length}</span>
            </button>
          );
        })}
      </div>

      {open && (
        <>
          <Editor key={open.id} character={open} state={data} onClose={() => setOpenId(null)} onChanged={refresh} onToast={onToast} />
          {copies.length > 0 && (
            <Card title={`${open.name} in another style`} hint="The same person, with the same nature and voice, for a different kind of film.">
              <div className="flex flex-wrap gap-2">{copies.map((k) => <Button key={k.id} busy={busy === `copy-${k.id}`} onClick={() => copy(k.id)}><Plus className="h-4 w-4" />{k.title}</Button>)}</div>
            </Card>
          )}
        </>
      )}

      <Card title={`${kind.title} characters`} hint={`${kind.hint}.`}>
        {here.length > 0 ? (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {here.map((c) => <li key={c.id}><CharacterTile c={c} on={c.id === openId} onClick={() => { setOpenId(c.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }} /></li>)}
          </ul>
        ) : (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 px-4 py-8 text-center dark:border-white/15">
            <p className="text-sm text-slate-600 dark:text-slate-300">Nobody stands here yet. Describe someone below, or open one of your cartoon people and make a {kind.title.toLowerCase()} version.</p>
          </div>
        )}
      </Card>

      <Card title="Add a character" hint={shelf === 'realistic' || shelf === '3d' ? `Describe the person, and the AI makes a ${kind.title.toLowerCase()} picture. That face is then used in every film.` : `Describe someone in your own words. The AI fills in the name, nature, look and voice. The new character goes on the ${kind.title} shelf.`}>
        <AddCharacter key={shelf} shelf={shelf} onToast={onToast} onAdded={async (c, text) => {
          await refresh();
          setOpenId(c.id);
          onToast(text);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }} />
      </Card>
    </div>
  );
}
