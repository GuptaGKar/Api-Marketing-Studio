import React, { useEffect, useRef } from 'react';
import { Check } from 'lucide-react';

export interface FlowStep { id: string; label: string; done: boolean; open: boolean }

/** Where you are between the first idea and the published film. */
export function Stepper({ steps, at, onGo }: { steps: FlowStep[]; at: string; onGo: (id: string) => void }) {
  const row = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const now = row.current?.querySelector<HTMLElement>('[aria-current]')?.closest('li');
    if (now && row.current) row.current.scrollTo({ left: now.offsetLeft - (row.current.clientWidth - now.clientWidth) / 2, behavior: 'smooth' });
  }, [at]);
  return (
    <nav aria-label="Steps of this film" data-tour="stepper" className="studio-card px-2 py-3 sm:px-4">
      <ol ref={row} className="no-scrollbar relative flex overflow-x-auto">
        {steps.map((s, i) => {
          const now = s.id === at;
          return (
            <li key={s.id} className="relative min-w-[88px] flex-1">
              {i > 0 && <span aria-hidden className={`absolute left-[calc(-50%+22px)] top-[15px] h-0.5 w-[calc(100%-44px)] ${steps[i - 1].done ? 'bg-[#EA580C]' : 'bg-slate-200 dark:bg-white/15'}`} />}
              <button type="button" aria-current={now ? 'step' : undefined} disabled={!s.open} onClick={() => onGo(s.id)}
                className="relative flex w-full flex-col items-center gap-1.5 rounded-xl pb-1 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-default">
                <span className={`flex h-8 w-8 items-center justify-center rounded-full border-2 text-sm font-bold tabular-nums ${now
                  ? 'border-[#EA580C] bg-[#EA580C] text-white ring-4 ring-orange-500/20'
                  : s.done ? 'border-[#EA580C] bg-white text-[#C2410C] dark:bg-[#17191F] dark:text-orange-300' : 'border-slate-200 bg-white text-slate-500 dark:border-white/20 dark:bg-[#17191F] dark:text-slate-400'}`}>
                  {s.done && !now ? <Check className="h-4 w-4" strokeWidth={3} /> : i + 1}
                </span>
                <span className={`whitespace-nowrap px-1 text-xs font-semibold ${now ? 'text-slate-900 dark:text-white' : s.open ? 'text-slate-600 dark:text-slate-300' : 'text-slate-500 dark:text-slate-400'}`}>{s.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export const FIRST_STEPS = [['characters', 'Characters'], ['story', 'Story'], ['plan', 'Length and look']] as const;
export const LATER_STEPS = { script: 'Script', frames: 'Frames', voice: 'Voice', film: 'Video', publish: 'Publish' } as const;
