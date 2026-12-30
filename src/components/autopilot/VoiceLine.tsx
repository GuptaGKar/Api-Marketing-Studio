import React, { useEffect, useRef, useState } from 'react';
import { Mic, Play, Square, Upload } from 'lucide-react';
import { Button, Tag, type Toast } from './ui';

const readAsDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new Error('That file could not be read.'));
  reader.readAsDataURL(blob);
});

/** Records from the microphone, up to a fixed number of seconds. */
function useRecorder(limit: number, onDone: (dataUrl: string) => Promise<unknown>, onToast: Toast) {
  const recorder = useRef<MediaRecorder | null>(null);
  const [since, setSince] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (since === null) return;
    const timer = setInterval(() => {
      const s = (Date.now() - since) / 1000;
      setSeconds(s);
      if (s >= limit) recorder.current?.stop();
    }, 200);
    return () => clearInterval(timer);
  }, [since, limit]);
  // Leaving the page throws away a half-finished recording instead of saving it.
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      if (recorder.current?.state === 'recording') recorder.current.stop();
    };
  }, []);

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return onToast('This browser cannot record here. Record on your phone and use Upload instead.', 'error');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
      const parts: Blob[] = [];
      const r = new MediaRecorder(stream);
      r.ondataavailable = (e) => parts.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (gone.current) return;
        setSince(null);
        setSeconds(0);
        await onDone(await readAsDataUrl(new Blob(parts, { type: r.mimeType || 'audio/webm' })));
      };
      recorder.current = r;
      r.start();
      setSince(Date.now());
    } catch {
      onToast('The microphone is not available. Allow it in the browser, or record on your phone and use Upload.', 'error');
    }
  };
  return { recording: since !== null, seconds: Math.floor(seconds), start, stop: () => recorder.current?.stop() };
}

function UploadSound({ busy, label, onFile, onToast }: { busy: boolean; label: string; onFile: (dataUrl: string) => Promise<unknown>; onToast: Toast }) {
  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) return onToast('Use a sound file under 15 MB.', 'error');
    await onFile(await readAsDataUrl(file));
  };
  return (
    <label className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 focus-within:ring-2 focus-within:ring-orange-500 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-white/10 ${busy ? 'pointer-events-none opacity-50' : ''}`}>
      <Upload className="h-4 w-4" />{label}
      <input type="file" accept="audio/*,.m4a,.mp3,.wav,.ogg,.opus,.aac" className="sr-only" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
    </label>
  );
}

/** Reads the whole script in one go. The studio finds the pauses and puts each line on its scene. */
export function WholeVoice({ lines, busy, onSave, onToast }: { lines: string[]; busy: boolean; onSave: (dataUrl: string) => Promise<unknown>; onToast: Toast }) {
  const rec = useRecorder(170, onSave, onToast);
  return (
    <div className="rounded-2xl bg-slate-50 p-4 dark:bg-white/5" data-tour="whole-voice">
      <h4 className="font-display font-bold text-slate-900 dark:text-white">Your own voice</h4>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Read all {lines.length} lines in one recording, with a short pause after each. The studio cuts it and puts every line on its scene.</p>
      {rec.recording && <ol className="mt-3 max-h-56 list-decimal space-y-1.5 overflow-y-auto pl-5 text-base font-semibold text-slate-900 dark:text-white">{lines.map((l, i) => <li key={i}>{l}</li>)}</ol>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {rec.recording
          ? <Button kind="primary" onClick={rec.stop}><Square className="h-4 w-4" />Stop ({rec.seconds}s)</Button>
          : <Button busy={busy} onClick={rec.start}><Mic className="h-4 w-4" />Record all lines</Button>}
        <UploadSound busy={busy} label="Upload a recording" onFile={onSave} onToast={onToast} />
      </div>
    </div>
  );
}

/** One spoken line: hear it, or replace the AI voice with a real person's. */
export function VoiceLine({ line, own, playUrl, busy, onSave, onRemove, onToast }: {
  line: string; own?: { text: string; seconds: number }; playUrl?: string; busy: boolean;
  onSave: (dataUrl: string) => Promise<unknown>; onRemove: () => void; onToast: Toast;
}) {
  const rec = useRecorder(29, onSave, onToast);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2" data-tour="voice-line">
      <Tag tone={own ? 'good' : 'info'}>{own ? 'Your recording' : 'AI voice'}</Tag>
      {playUrl && <Button onClick={() => void new Audio(playUrl).play().catch(() => onToast('This line has not been recorded yet.', 'error'))}><Play className="h-4 w-4" />Hear it</Button>}
      {rec.recording
        ? <Button kind="primary" onClick={rec.stop}><Square className="h-4 w-4" />Stop ({rec.seconds}s)</Button>
        : <Button busy={busy} onClick={rec.start}><Mic className="h-4 w-4" />{own ? 'Record again' : 'Record your own voice'}</Button>}
      <UploadSound busy={busy} label="Upload" onFile={onSave} onToast={onToast} />
      {own && <Button kind="quiet" busy={busy} onClick={onRemove}>Use the AI voice</Button>}
      {own && own.text !== line && <span className="w-full text-sm text-amber-800 dark:text-amber-200">You changed the line after recording it. Record it again so the voice and the words match.</span>}
    </div>
  );
}
