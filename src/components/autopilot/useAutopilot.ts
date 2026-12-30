import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../lib/api';
import type {
  BrandBrain, KitDelivery, KitTarget, MarketingKit, ModelChoices, PromptLesson, StudioCharacter, WeekPlan, WeeklyAutopilotSettings,
} from '../../../server/types.ts';

export interface KitView extends Omit<MarketingKit, 'assets'> {
  assets: Omit<MarketingKit['assets'], 'scenes'> & { scenes: Array<{ image?: string; clip?: string; preview?: string; solo?: boolean; waiting: boolean; ownVoice?: { text: string; seconds: number } }> };
  plannedInr: number;
  /** What one step on its own costs. */
  stepInr: { frames: number; voice: number; film: number };
  score: number;
  options: Array<KitTarget & { ready: boolean; reason?: string }>;
}

export type CharacterView = StudioCharacter & { description: string };

export interface AutopilotState {
  kits: KitView[];
  brain: BrandBrain;
  sampleContacts: string[];
  characters: CharacterView[];
  choices: ModelChoices;
  lessons: PromptLesson[];
  weekly: WeeklyAutopilotSettings;
  week: WeekPlan | null;
  localVoices: Array<{ id: string; label: string }>;
  localVoiceReady: boolean;
  /** Why the 3D cartoon cannot be drawn on this computer, or null when it can. */
  cartoonProblem: string | null;
  films: Array<{ id: string; title: string; about: string }>;
  looks: { hairStyles: string[]; outfitStyles: string[] };
}

export type { KitDelivery };

const ACTIVE = new Set(['WRITING', 'PRODUCING', 'PUBLISHING']);
export const isActive = (kit: KitView) => ACTIVE.has(kit.status);

/** Loads everything Autopilot needs and keeps it fresh while something is running. */
export function useAutopilot() {
  const [data, setData] = useState<AutopilotState | null>(null);
  const [error, setError] = useState('');
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const next = await apiFetch<AutopilotState>('/api/autopilot');
      if (alive.current) {
        setData(next);
        setError('');
      }
    } catch (err) {
      if (alive.current) setError(err instanceof Error ? err.message : 'Could not load.');
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void refresh();
    return () => {
      alive.current = false;
    };
  }, [refresh]);

  const working = Boolean(data?.kits.some(isActive));
  const waiting = Boolean(data?.kits.some((k) => k.status === 'SCHEDULED'));
  useEffect(() => {
    if (!working && !waiting) return;
    const timer = setInterval(() => void refresh(), working ? 2000 : 15_000);
    return () => clearInterval(timer);
  }, [working, waiting, refresh]);

  return { data, error, refresh };
}
