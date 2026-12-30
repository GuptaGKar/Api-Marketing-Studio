import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import { inputClass, type Toast } from './ui';

interface SpeechResult { isFinal: boolean; 0: { transcript: string } }
interface SpeechResultEvent { resultIndex: number; results: ArrayLike<SpeechResult> }
interface Recogniser {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: (e: SpeechResultEvent) => void; onend: () => void; onerror: (e: { error: string }) => void; start: () => void; stop: () => void;
}

const engine = () => {
  const w = window as unknown as { SpeechRecognition?: new () => Recogniser; webkitSpeechRecognition?: new () => Recogniser };
  return w.SpeechRecognition || w.webkitSpeechRecognition;
};
const TROUBLE: Record<string, string> = {
  'not-allowed': 'The microphone is blocked. Allow it for this page in your browser, then press the button again.',
  'audio-capture': 'No microphone was found.',
  'no-speech': 'Nothing was heard. Press the button and speak a little closer.',
  network: 'This browser cannot turn speech into text. Open the studio in Chrome, or use the microphone on your phone\'s keyboard.',
};

/** The browser's own dictation. It understands Hindi, Hinglish and English, and it is free. */
export function useDictation(onText: (t: string) => void, onToast: Toast) {
  const running = useRef<Recogniser | null>(null);
  const say = useRef(onText);
  say.current = onText;
  const [listening, setListening] = useState(false);
  useEffect(() => () => running.current?.stop(), []);
  const toggle = () => {
    if (running.current) return running.current.stop();
    const Engine = engine();
    if (!Engine) return onToast(TROUBLE.network, 'error');
    const r = new Engine();
    r.lang = 'hi-IN';
    // Phones repeat words in the long mode, so there one press is one sentence.
    r.continuous = !/android|iphone|ipad/i.test(navigator.userAgent);
    r.interimResults = false;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) say.current(e.results[i][0].transcript.trim());
    };
    r.onend = () => {
      running.current = null;
      setListening(false);
    };
    r.onerror = (e) => {
      if (e.error !== 'aborted') onToast(TROUBLE[e.error] || 'The microphone stopped. Please try again.', 'error');
    };
    r.start();
    running.current = r;
    setListening(true);
  };
  return { listening, toggle };
}

/** A text box you can type in or talk to. */
export function TalkBox({ value, onChange, onToast, label, placeholder, rows = 3, className = '', id, big }: {
  value: string; onChange: (v: string) => void; onToast: Toast; label: string; placeholder?: string; rows?: number; className?: string; id?: string; big?: boolean;
}) {
  const now = useRef(value);
  now.current = value;
  const mic = useDictation((t) => {
    now.current = `${now.current} ${t}`.trim();
    onChange(now.current);
  }, onToast);
  return (
    <div className={`relative ${className}`}>
      <textarea id={id} aria-label={label} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} placeholder={mic.listening ? 'Listening. Speak in Hindi, Hinglish or English...' : placeholder}
        style={{ minHeight: `${rows * 1.7 + 1.5}em` }}
        className={`${inputClass} field-sizing-content max-h-[60vh] pr-16 leading-relaxed ${big ? '!text-base' : ''} ${mic.listening ? '!border-red-500 ring-4 ring-red-500/10' : ''}`} />
      <button type="button" onClick={mic.toggle} title={mic.listening ? 'Stop' : 'Speak instead of typing'} aria-label={mic.listening ? 'Stop listening' : `Speak: ${label}`}
        className={`absolute right-2.5 top-2.5 flex h-10 w-10 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${mic.listening
          ? 'animate-pulse bg-red-600 text-white' : 'bg-orange-100 text-[#C2410C] hover:bg-orange-200 dark:bg-orange-500/20 dark:text-orange-300 dark:hover:bg-orange-500/30'}`}>
        {mic.listening ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-5 w-5" />}
      </button>
    </div>
  );
}
