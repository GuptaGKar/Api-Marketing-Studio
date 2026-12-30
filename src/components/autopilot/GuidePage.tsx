import React, { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../lib/api';
import type { PrimaryNavSection } from '../../types/studio';
import { TopicList, useHelp } from './Help';
import { Card, Choice, Note } from './ui';

type Go = (section: PrimaryNavSection) => void;
interface Guide { id: string; title: string; about: string; chapters: Array<{ at: number; title: string }> }

export function GuidePage({ onGoTo, onOpenTours }: { onGoTo: Go; onOpenTours: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [guides, setGuides] = useState<Guide[] | null>(null);
  const [id, setId] = useState('');
  const topics = useHelp();
  useEffect(() => {
    apiFetch<{ guides: Guide[] }>('/api/guides').then((r) => setGuides(r.guides), () => setGuides([]));
  }, []);
  const open = guides?.find((g) => g.id === id) || guides?.[0];
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  return (
    <div className="space-y-5">
      <Card title="Short videos" hint="One for every page and every setup problem. Each takes less than a minute.">
        <TopicList topics={topics} onGo={onGoTo} />
      </Card>
      <Card title="Longer tours" hint="Recorded before the new menu, so some buttons have moved. The work itself is the same.">
        {guides?.length === 0 && <Note tone="warn">The longer tours are not on this computer. The short videos above cover the same things.</Note>}
        {open && (
          <>
            {guides!.length > 1 && <div className="mb-4 flex flex-wrap gap-2">{guides!.map((g) => <Choice key={g.id} on={g === open} onClick={() => setId(g.id)}>{g.title}</Choice>)}</div>}
            <div className="grid gap-5 lg:grid-cols-[1fr_230px]">
              <video key={open.id} ref={video} src={`/api/guides/${open.id}/video`} controls playsInline preload="metadata" className="aspect-video w-full rounded-xl bg-black" />
              <ol className="max-h-[26rem] space-y-0.5 overflow-y-auto">
                {open.chapters.map((c) => (
                  <li key={c.at}>
                    <button type="button" onClick={() => { if (video.current) { video.current.currentTime = c.at; void video.current.play(); } }} className="flex w-full items-baseline gap-3 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:hover:bg-white/5">
                      <span className="w-9 shrink-0 tabular-nums text-slate-500 dark:text-slate-400">{clock(c.at)}</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{c.title}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          </>
        )}
      </Card>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Looking for the Poster Editor, My Creations or Publish pages? <button type="button" onClick={onOpenTours} className="font-semibold text-[#C2410C] underline underline-offset-2 dark:text-orange-300">Take a guided tour of them</button>
      </p>
    </div>
  );
}
