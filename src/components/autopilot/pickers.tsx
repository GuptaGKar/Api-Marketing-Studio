import React, { useContext, useMemo, useState } from 'react';
import { Lightbulb, Search, Sparkles, User, X } from 'lucide-react';
import type { Storyline } from '../../../server/ideas.ts';
import type { CharacterKind, ProductItem, VisualStyle } from '../../../server/types.ts';
import { apiFetch } from '../../lib/api';
import { TalkBox } from './Mic';
import { GoTo, ModelPick, useModel, type ModelRow } from './ModelPick';
import { Button, Note, errorText, inputClass, type Toast } from './ui';
import type { CharacterView } from './useAutopilot';

export const artUrl = (c: { id: string; artVersion: number; artType: string }) => `/api/characters/${c.id}/art?v=${c.artVersion}-${c.artType}`;

/** The shelves characters stand on. Each belongs to one way of making films. */
export const CHARACTER_KINDS: Array<{ id: CharacterKind; title: string; hint: string; style: VisualStyle; film: 'cartoon' | 'ai-3d' | 'ai-real' | 'simple' }> = [
  { id: 'cartoon', title: 'Cartoon', hint: 'Act in free 3D cartoons made on your computer', style: '3d-animated', film: 'cartoon' },
  { id: '3d', title: '3D animation', hint: 'Look like people in an animated film', style: '3d-animated', film: 'ai-3d' },
  { id: 'realistic', title: 'Realistic', hint: 'Look like real people in front of a camera', style: 'real-photo', film: 'ai-real' },
  { id: 'illustration', title: 'Illustration', hint: 'Flat, colourful drawings', style: 'flat-illustration', film: 'simple' },
];
export const kindOf = (c: { kind?: CharacterKind }): CharacterKind => c.kind || 'cartoon';

export function toggle<T>(list: T[], item: T, max = Infinity): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : list.length < max ? [...list, item] : list;
}

/** Realistic and 3D people are pictures, never drawings. Until there is one, the studio shows an empty frame. */
export const needsPicture = (c: Pick<CharacterView, 'kind' | 'artType'>) => (kindOf(c) === 'realistic' || kindOf(c) === '3d') && c.artType !== 'image';

export function Face({ c, className = '', alt = '' }: { c: CharacterView; className?: string; alt?: string }) {
  if (!needsPicture(c)) return <img src={artUrl(c)} alt={alt} loading="lazy" className={`bg-[#FFE8CC] object-cover object-top ${className}`} />;
  return <span role="img" aria-label={`${c.name}, no picture yet`} className={`flex items-center justify-center bg-slate-200 text-slate-400 dark:bg-white/10 dark:text-slate-500 ${className}`}><User className="h-1/2 max-h-20 w-1/2" strokeWidth={1.5} /></span>;
}

/** Buys one portrait. The owner has already seen the price, or sees it here. */
export async function makePortrait(c: CharacterView, style: VisualStyle, model: ModelRow, onToast: Toast, agreed = false): Promise<boolean> {
  if (!model.connected) {
    onToast(`${model.name} needs its key. Add it in Connections, or upload a photo.`, 'error');
    return false;
  }
  if (!agreed && !window.confirm(`Make one picture of ${c.name} with ${model.name}? Cost: ${model.price}.`)) return false;
  await apiFetch(`/api/characters/${c.id}/portrait`, { method: 'POST', body: JSON.stringify({ confirmed: true, style, model: { provider: model.provider, model: model.model } }) });
  return true;
}

/** Describes a new person. On the 3D and Realistic shelves the picture is made in the same go. */
export function AddCharacter({ shelf, onAdded, onToast }: { shelf: CharacterKind; onAdded: (c: CharacterView, text: string) => Promise<void>; onToast: Toast }) {
  const kind = CHARACTER_KINDS.find((k) => k.id === shelf)!;
  const pictured = shelf === '3d' || shelf === 'realistic';
  const [wish, setWish] = useState('');
  const [busy, setBusy] = useState('');
  const go = useContext(GoTo);
  const painter = useModel('image', undefined, kind.style);
  const ready = Boolean(painter.current?.connected);
  const create = async (withPicture: boolean) => {
    if (withPicture && !window.confirm(`Create this person, with one ${kind.title.toLowerCase()} picture by ${painter.current!.name}? Cost: ${painter.current!.price}.`)) return;
    setBusy('Thinking of the person...');
    try {
      const { character } = await apiFetch<{ character: CharacterView }>('/api/characters/invent', { method: 'POST', body: JSON.stringify({ description: wish, kind: shelf }) });
      setWish('');
      let text = `${character.name} joined the cast.`;
      if (withPicture) {
        setBusy(`Making the picture of ${character.name}. This can take a minute...`);
        // The person is kept even when the picture fails, so nothing has to be described twice.
        await makePortrait(character, kind.style, painter.current!, onToast, true).then(() => { text = `${character.name} is ready, with a picture.`; }, (err) => onToast(`${character.name} was created, but the picture failed: ${errorText(err)}`, 'error'));
      }
      await onAdded(character, text);
    } catch (err) {
      onToast(errorText(err), 'error');
    } finally {
      setBusy('');
    }
  };
  return (
    <div data-tour="add-character">
      <TalkBox label="Describe a character" rows={3} value={wish} onChange={setWish} onToast={onToast} placeholder={pictured ? 'Type or speak. Say how the person looks: age, face, hair, clothes. For example: a 25 year old woman with long wavy hair, a lavender shirt and small gold earrings' : 'Type or speak. For example: a college student who forgets to buy groceries every week'} />
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <ModelPick label="AI that thinks of the person" step="script" task="character" onToast={onToast} />
        {pictured && <ModelPick label={`AI that makes the ${kind.title.toLowerCase()} picture`} step="image" style={kind.style} onToast={onToast} />}
      </div>
      {pictured && !painter.loading && !ready && (
        <div className="mt-3"><Note tone="warn"><span className="block">{kind.title} people are made by a paid picture model, and none is connected yet. Add one key, from OpenRouter or from Vaaya, which takes UPI. Or create the person now and upload a photo.</span><Button className="mt-2" onClick={() => go('connections')}>Add the key</Button></Note></div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {pictured && ready && <Button kind="primary" busy={Boolean(busy)} disabled={wish.trim().length < 5} onClick={() => create(true)}><Sparkles className="h-4 w-4" />Create with picture ({painter.current!.price})</Button>}
        <Button kind={pictured ? 'secondary' : 'primary'} busy={Boolean(busy) && !(pictured && ready)} disabled={wish.trim().length < 5 || Boolean(busy)} onClick={() => create(false)}>{!pictured && <Sparkles className="h-4 w-4" />}{pictured ? 'Create without a picture' : 'Create'}</Button>
        {busy && <span className="text-sm text-slate-600 dark:text-slate-300" role="status">{busy}</span>}
      </div>
    </div>
  );
}

export function CharacterTile({ c, on, onClick, small }: { c: CharacterView; on?: boolean; onClick: () => void; small?: boolean }) {
  const bare = needsPicture(c);
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className="group block w-full rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">
      <span className={`relative block overflow-hidden rounded-2xl bg-[#FFE8CC] ring-offset-2 ring-offset-white transition-shadow dark:ring-offset-[#17191F] ${on ? 'ring-[3px] ring-[#EA580C]' : 'group-hover:ring-2 group-hover:ring-slate-300 dark:group-hover:ring-white/30'}`}>
        <Face c={c} className={`w-full ${small ? 'aspect-square' : 'aspect-[3/4]'}`} />
        {bare && <span className="absolute inset-x-0 bottom-0 bg-slate-900/75 px-2 py-1 text-center text-xs font-semibold text-white">No picture yet</span>}
      </span>
      <span className="mt-2 block truncate text-sm font-bold text-slate-900 dark:text-white">{c.name}</span>
      <span className="block truncate text-sm text-slate-500 dark:text-slate-400">{c.role}</span>
    </button>
  );
}

/** Up to four products from the catalogue. Their names and prices are the only ones a film may mention. */
export function ProductPicker({ products, chosen, onChange }: { products: ProductItem[]; chosen: string[]; onChange: (ids: string[]) => void }) {
  const [query, setQuery] = useState('');
  const found = useMemo(() => {
    const q = query.toLowerCase().trim();
    return products.filter((p) => p.active && p.inStock && p.stockQty > 0 && !chosen.includes(p.id) && (!q || `${p.name} ${p.nameHindi}`.toLowerCase().includes(q))).slice(0, 8);
  }, [products, query, chosen]);
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-200">Products <span className="font-normal text-slate-500 dark:text-slate-400">(optional, up to 4)</span></h3>
      {chosen.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2">
          {chosen.map((id) => {
            const p = products.find((x) => x.id === id);
            return <li key={id} className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 py-1 pl-3.5 pr-1.5 text-sm font-semibold text-[#9A3412] dark:bg-orange-500/20 dark:text-orange-200">{p?.name.trim()} ₹{p?.price}<button type="button" aria-label={`Remove ${p?.name}`} className="rounded-full p-1.5 hover:bg-orange-200 dark:hover:bg-white/10" onClick={() => onChange(chosen.filter((x) => x !== id))}><X className="h-3.5 w-3.5" /></button></li>;
          })}
        </ul>
      )}
      {chosen.length < 4 && (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
            <input aria-label="Search products" className={`${inputClass} !pl-10`} placeholder="Search your catalogue" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          {(query || !chosen.length) && (
            <ul className="mt-1.5 max-h-48 overflow-y-auto">
              {found.map((p) => <li key={p.id}><button type="button" className="flex w-full justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-white/5" onClick={() => { onChange([...chosen, p.id]); setQuery(''); }}><span className="truncate">{p.name}</span><span className="shrink-0 tabular-nums">₹{p.price}</span></button></li>)}
              {!found.length && <li className="px-3 py-2 text-sm text-slate-500">No product in stock matches that.</li>}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/** Four small stories to choose from, for days without an idea. */
export function StoryIdeas({ hint, cast, characters, products, onPick, onToast }: {
  hint: string; cast?: string[]; characters: CharacterView[]; products: ProductItem[]; onPick: (s: Storyline) => void; onToast: Toast;
}) {
  const [stories, setStories] = useState<Storyline[]>([]);
  const [thinking, setThinking] = useState(false);
  const suggest = async () => {
    setThinking(true);
    try {
      const res = await apiFetch<{ stories: Storyline[] }>('/api/stories', { method: 'POST', body: JSON.stringify({ hint, count: 4, characterIds: cast }) });
      setStories(res.stories);
    } catch (err) {
      onToast(errorText(err), 'error');
    } finally {
      setThinking(false);
    }
  };
  return (
    <>
      <Button busy={thinking} onClick={suggest} data-tour="suggest"><Lightbulb className="h-4 w-4" />{hint.trim() ? 'Suggest storylines from this' : 'Suggest storylines'}</Button>
      {thinking && <span className="text-sm text-slate-500 dark:text-slate-400">Thinking of stories for your shop. This takes up to a minute.</span>}
      {stories.length > 0 && (
        <ul className="grid w-full gap-3 md:grid-cols-2" data-tour="stories">
          {stories.map((s) => (
            <li key={s.title + s.idea}>
              <button type="button" onClick={() => { onPick(s); setStories([]); }} className="h-full w-full rounded-2xl border border-slate-200 p-4 text-left transition-colors hover:border-[#EA580C] hover:bg-orange-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:border-white/15 dark:hover:bg-orange-500/10">
                <span className="font-display block font-bold text-slate-900 dark:text-white">{s.title}</span>
                <span className="mt-1 block text-sm text-slate-600 dark:text-slate-300">{s.idea}</span>
                <span className="mt-2 block text-sm text-slate-500 dark:text-slate-400">{[...s.characterIds.map((id) => characters.find((c) => c.id === id)?.name), ...s.productIds.map((id) => products.find((p) => p.id === id)?.name.trim())].filter(Boolean).join(', ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
