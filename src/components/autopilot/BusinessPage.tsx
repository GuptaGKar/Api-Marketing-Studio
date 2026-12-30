import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { BrandBrain, BrandSettings, ModelStep } from '../../../server/types.ts';
import { apiFetch } from '../../lib/api';
import { Button, Card, Field, LinesField, Note, Tag, errorText, inputClass, type Toast } from './ui';
import { useAutopilot } from './useAutopilot';

const STEP_LABEL: Record<ModelStep, string> = { script: 'Scripts', image: 'Pictures', video: 'Video', voice: 'Voice' };

export function BusinessPage({ brand, onSaved, onToast }: { brand: BrandSettings; onSaved: () => Promise<void>; onToast: Toast }) {
  const { data, error, refresh } = useAutopilot();
  const [form, setForm] = useState<BrandBrain | null>(null);
  const [contacts, setContacts] = useState({
    storeName: brand.storeName, whatsappNumber: brand.whatsappNumber, storeAddress: brand.storeAddress,
    customerOrderingUrl: brand.customerOrderingUrl, androidAppUrl: brand.androidAppUrl, areas: brand.serviceableAreas,
  });
  const [saving, setSaving] = useState(false);
  const [lesson, setLesson] = useState<{ step: ModelStep; verdict: 'keep' | 'avoid'; text: string }>({ step: 'script', verdict: 'keep', text: '' });

  useEffect(() => {
    if (data && !form) setForm(data.brain);
  }, [data, form]);

  if (error) return <Note tone="bad">{error}</Note>;
  if (!form || !data) return <p className="text-sm text-slate-500">Loading your business details...</p>;

  const set = <K extends keyof BrandBrain>(key: K, value: BrandBrain[K]) => setForm({ ...form, [key]: value });
  const contact = (key: 'storeName' | 'whatsappNumber' | 'storeAddress' | 'customerOrderingUrl' | 'androidAppUrl') => ({
    className: inputClass, value: contacts[key], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setContacts({ ...contacts, [key]: e.target.value }),
  });

  const save = async () => {
    setSaving(true);
    try {
      const res = await apiFetch<{ brain: BrandBrain }>('/api/brain', { method: 'PUT', body: JSON.stringify({ brain: form, contacts }) });
      setForm(res.brain);
      await Promise.all([refresh(), onSaved()]);
      onToast('Saved. Every new script and prompt will use this.');
    } catch (err) {
      onToast(errorText(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const addLesson = async () => {
    try {
      await apiFetch('/api/lessons', { method: 'POST', body: JSON.stringify(lesson) });
      setLesson({ ...lesson, text: '' });
      await refresh();
    } catch (err) {
      onToast(errorText(err), 'error');
    }
  };

  const removeLesson = async (id: string) => {
    try {
      await apiFetch(`/api/lessons/${id}`, { method: 'DELETE' });
      await refresh();
    } catch (err) {
      onToast(errorText(err), 'error');
    }
  };

  return (
    <div className="space-y-5 pb-20">
      {!data.brain.updatedAt && (
        <Note tone="warn">These facts were filled in from your old settings. Read them once, correct anything wrong and press Save. Every model you use will rely on them.</Note>
      )}

      <Card title="Contact details" hint="Printed on videos, posts and stories.">
        {data.sampleContacts.length > 0 && (
          <div className="mb-4">
            <Note tone="warn">Your {data.sampleContacts.join(', ')} still show sample values from the template. They are kept out of everything you publish until you replace them or confirm them below.</Note>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Shop name"><input {...contact('storeName')} /></Field>
          <Field label="WhatsApp number"><input {...contact('whatsappNumber')} inputMode="tel" /></Field>
          <Field label="Address"><input {...contact('storeAddress')} /></Field>
          <Field label="App link (Play Store)"><input {...contact('androidAppUrl')} inputMode="url" /></Field>
          <Field label="Ordering website" hint="Leave empty if you only use the app."><input {...contact('customerOrderingUrl')} inputMode="url" /></Field>
          <LinesField label="Areas you deliver to" hint="One per line." value={contacts.areas} onChange={(areas) => setContacts({ ...contacts, areas })} />
        </div>
        <label className="mt-4 flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#EA580C]" checked={form.contactsConfirmed} onChange={(e) => set('contactsConfirmed', e.target.checked)} />
          <span>I have checked these details. They are correct and may be printed.</span>
        </label>
      </Card>

      <Card title="About the business" hint="Write as you would explain it to a new employee.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="What the business is"><textarea className={inputClass} rows={4} value={form.about} onChange={(e) => set('about', e.target.value)} /></Field>
          <Field label="Who you want to reach"><textarea className={inputClass} rows={4} value={form.audience} onChange={(e) => set('audience', e.target.value)} /></Field>
          <Field label="How you want to sound"><textarea className={inputClass} rows={3} value={form.tone} onChange={(e) => set('tone', e.target.value)} /></Field>
          <Field label="Usual language">
            <select className={inputClass} value={form.language} onChange={(e) => set('language', e.target.value as BrandBrain['language'])}>
              <option>Hinglish</option><option>Hindi</option><option>English</option>
            </select>
          </Field>
        </div>
      </Card>

      <Card title="Facts and offers" hint="Models may only claim what is written here, plus the prices in your catalogue. One item per line.">
        <div className="grid gap-4 sm:grid-cols-2">
          <LinesField label="Why people buy from you" value={form.sellingPoints} onChange={(v) => set('sellingPoints', v)} rows={4} />
          <LinesField label="What the app can do" value={form.appFeatures} onChange={(v) => set('appFeatures', v)} rows={4} />
          <LinesField label="Current offers" hint="Remove an offer here when it ends." value={form.offers} onChange={(v) => set('offers', v)} />
          <LinesField label="Your hashtags" value={form.hashtags} onChange={(v) => set('hashtags', v)} />
          <LinesField label="Always" value={form.always} onChange={(v) => set('always', v)} />
          <LinesField label="Never" value={form.never} onChange={(v) => set('never', v)} />
        </div>
      </Card>

      <Card title="What the studio has learned" hint="Added when you ask for a change and tick Remember. Each one goes into every later prompt for that step.">
        <ul className="divide-y divide-slate-100 dark:divide-white/10">
          {data.lessons.map((l) => (
            <li key={l.id} className="flex items-start gap-3 py-2.5">
              <div className="flex shrink-0 gap-1.5 pt-0.5"><Tag>{STEP_LABEL[l.step]}</Tag><Tag tone={l.verdict === 'keep' ? 'good' : 'warn'}>{l.verdict === 'keep' ? 'Do' : 'Avoid'}</Tag></div>
              <p className="min-w-0 flex-1 text-sm text-slate-800 dark:text-slate-200">{l.text}{l.model && <span className="text-slate-500"> (only {l.model})</span>}</p>
              <button type="button" onClick={() => removeLesson(l.id)} aria-label="Forget this" className="rounded p-1.5 text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
          {!data.lessons.length && <li className="py-2 text-sm text-slate-500 dark:text-slate-400">Nothing yet. You can also teach it something now:</li>}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          <select aria-label="Step" className={`${inputClass} !w-auto`} value={lesson.step} onChange={(e) => setLesson({ ...lesson, step: e.target.value as ModelStep })}>
            {(Object.keys(STEP_LABEL) as ModelStep[]).map((s) => <option key={s} value={s}>{STEP_LABEL[s]}</option>)}
          </select>
          <select aria-label="Do or avoid" className={`${inputClass} !w-auto`} value={lesson.verdict} onChange={(e) => setLesson({ ...lesson, verdict: e.target.value as 'keep' | 'avoid' })}>
            <option value="keep">Do</option><option value="avoid">Avoid</option>
          </select>
          <input aria-label="Lesson" className={`${inputClass} min-w-52 flex-1`} placeholder="For example: end with a small joke" value={lesson.text} onChange={(e) => setLesson({ ...lesson, text: e.target.value })} />
          <Button onClick={addLesson} disabled={!lesson.text.trim()}>Teach</Button>
        </div>
      </Card>

      <div className="sticky bottom-20 z-10 flex justify-end lg:bottom-4">
        <Button kind="primary" busy={saving} onClick={save} className="shadow-lg">Save my business</Button>
      </div>
    </div>
  );
}
