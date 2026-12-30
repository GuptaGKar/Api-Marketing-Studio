import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, X } from 'lucide-react';
import type { listHelp } from '../../../server/helpTopics.ts';
import { apiFetch } from '../../lib/api';
import type { PrimaryNavSection } from '../../types/studio';
import { Button, Note } from './ui';

export type Topic = ReturnType<typeof listHelp>[number];

let saved: Topic[] | null = null;
export function useHelp() {
  const [topics, setTopics] = useState<Topic[]>(saved || []);
  useEffect(() => {
    if (!saved) apiFetch<{ topics: Topic[] }>('/api/help').then((r) => setTopics((saved = r.topics)), () => undefined);
  }, []);
  return topics;
}

/** One thing explained: a short film, then the same in steps. */
export function TopicView({ topic, onGo, here }: { topic: Topic; onGo: (page: PrimaryNavSection) => void; here?: PrimaryNavSection }) {
  return (
    <div>
      {topic.film && <video src={`/api/help/${topic.id}/video`} controls playsInline preload="metadata" aria-label={topic.title} className="aspect-video w-full rounded-2xl bg-black" />}
      <ol className={`space-y-3 ${topic.film ? 'mt-4' : ''}`}>
        {topic.steps.map((s, i) => (
          <li key={s} className="flex gap-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-100 text-xs font-bold tabular-nums text-[#9A3412] dark:bg-orange-500/20 dark:text-orange-200">{i + 1}</span>
            <span className="min-w-0 break-words">{s}</span>
          </li>
        ))}
      </ol>
      {topic.go !== here && <Button className="mt-4" onClick={() => onGo(topic.go)}>Take me there<ArrowRight className="h-4 w-4" /></Button>}
    </div>
  );
}

/** Topics as a list that opens one at a time. */
export function TopicList({ topics, onGo, here, first, problems }: { topics: Topic[]; onGo: (page: PrimaryNavSection) => void; here?: PrimaryNavSection; first?: boolean; problems?: boolean }) {
  const [open, setOpen] = useState<string | null>(first ? topics[0]?.id ?? null : null);
  return (
    <ul className="divide-y divide-slate-100 dark:divide-white/10">
      {topics.map((t) => (
        <li key={t.id}>
          <button type="button" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? null : t.id)} className="flex w-full items-center gap-3 rounded-lg py-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500">
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-slate-900 dark:text-white">{(problems && t.problem) || t.title}</span>
              {problems && t.problem && <span className="block text-sm text-slate-600 dark:text-slate-400">{t.title}{t.film ? ', with a short video' : ''}</span>}
            </span>
            <ChevronDown className={`h-5 w-5 shrink-0 text-slate-500 transition-transform ${open === t.id ? 'rotate-180' : ''}`} />
          </button>
          {open === t.id && <div className="pb-5"><TopicView topic={t} onGo={onGo} here={here} /></div>}
        </li>
      ))}
    </ul>
  );
}

/** "How to use" for the page you are on, and only that page. */
export function HelpPanel({ page, title, onClose, onGo }: { page: PrimaryNavSection; title: string; onClose: () => void; onGo: (page: PrimaryNavSection) => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const topics = useHelp().filter((t) => t.pages.includes(page as Topic['pages'][number]));
  useEffect(() => {
    box.current?.showModal();
  }, []);
  const go = (to: PrimaryNavSection) => {
    onClose();
    onGo(to);
  };
  return (
    <dialog ref={box} aria-label={`How to use ${title}`} onClose={onClose} onClick={(e) => e.target === box.current && onClose()}
      className="m-0 ml-auto h-dvh max-h-none w-full max-w-[520px] bg-white text-slate-900 shadow-2xl backdrop:bg-slate-900/50 dark:bg-[#17191F] dark:text-white">
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-white/10">
          <h2 className="font-display text-lg font-bold tracking-tight">How to use {title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:text-slate-300 dark:hover:bg-white/10"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-2">
          {topics.length > 0 ? <TopicList key={page} topics={topics} here={page} first onGo={go} /> : <Note>Loading the help for this page...</Note>}
        </div>
        <div className="border-t border-slate-100 px-5 py-4 dark:border-white/10"><Button className="w-full" onClick={() => go('guide')}>Watch the full tour of the studio</Button></div>
      </div>
    </dialog>
  );
}
