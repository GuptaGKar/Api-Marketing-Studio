import React, { useState } from 'react';
import { Upload } from 'lucide-react';
import { ApiError, getStoredToken } from '../../lib/api';
import { apiFetch } from '../../lib/api';
import { TalkBox } from './Mic';
import { ModelPick } from './ModelPick';
import { Button, Card, Field, errorText, type Toast } from './ui';
import type { AutopilotState, KitView } from './useAutopilot';

/** Films that are already finished: the studio's own, or a video from the owner's phone. They only need words and an approval. */
export function FilmsCard({ films, onCreated, onToast }: { films: AutopilotState['films']; onCreated: (id: string) => Promise<void>; onToast: Toast }) {
  const [busy, setBusy] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [about, setAbout] = useState('');

  const prepare = async (name: string, body: () => Promise<unknown>) => {
    setBusy(name);
    try {
      const { kit } = await apiFetch<{ kit: KitView }>('/api/films', { method: 'POST', body: JSON.stringify(await body()) });
      setFile(null);
      setAbout('');
      await onCreated(kit.id);
    } catch (err) {
      onToast(errorText(err), 'error');
    } finally {
      setBusy('');
    }
  };
  const send = async () => {
    const token = getStoredToken();
    const res = await fetch('/api/films/upload', {
      method: 'POST', credentials: 'include', body: file,
      headers: { 'Content-Type': file!.type.startsWith('video/') ? file!.type : 'application/octet-stream', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    const data = (await res.json().catch(() => ({}))) as { uploadId?: string; error?: string };
    if (!res.ok) throw new ApiError(data.error || 'The video could not be uploaded.', res.status);
    return { uploadId: data.uploadId, about };
  };

  return (
    <Card title="Finished films" hint="Post a film that is already made, or a video from your phone. You get the caption and the same approval step.">
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <ul className="grid grid-cols-3 gap-3">
          {films.map((f) => (
            <li key={f.id}>
              <video src={`/api/films/${f.id}/video#t=1.5`} controls playsInline preload="metadata" aria-label={f.title} className="aspect-[9/16] w-full rounded-xl bg-black object-cover" />
              <span className="mt-1.5 block truncate text-sm font-semibold text-slate-900 dark:text-white">{f.title}</span>
              <Button className="mt-1 w-full" busy={busy === f.id} onClick={() => prepare(f.id, async () => ({ filmId: f.id }))}>Use this</Button>
            </li>
          ))}
        </ul>
        <div className="space-y-3">
          <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 p-4 text-center text-sm font-semibold text-slate-700 focus-within:ring-2 focus-within:ring-orange-500 hover:border-[#EA580C] dark:border-white/20 dark:text-slate-200">
            <Upload className="h-5 w-5" />
            <span className="max-w-full truncate">{file ? file.name : 'Choose your own video'}</span>
            <span className="font-normal text-slate-500 dark:text-slate-400">Up to 3 minutes</span>
            <input type="file" accept="video/*" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </label>
          <Field label="What does it show?"><span className="block"><TalkBox label="What does it show" rows={3} value={about} onChange={setAbout} onToast={onToast} placeholder="Type or speak. For example: new winter stock arriving in our shop this morning" /></span></Field>
          <ModelPick className="w-full" label="AI that writes the caption" step="script" task="film" onToast={onToast} />
          <Button kind="primary" className="w-full" disabled={!file || about.trim().length < 10} busy={busy === 'upload'} onClick={() => prepare('upload', send)}>Prepare my video</Button>
        </div>
      </div>
    </Card>
  );
}
