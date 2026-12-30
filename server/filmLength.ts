import { guessSeconds } from './promptForge.ts';
import type { KitContent, VisualMode } from './types.ts';

/* How long the owner wants the film, turned into what a writer needs: how many scenes, and how many words in each. */

export const LENGTHS = [15, 20, 30, 45, 60];
export const MIN_SECONDS = 10;
export const MAX_SECONDS = 60;

/** Any whole number of seconds is welcome; the usual lengths are only suggestions. */
export function cleanLength(value: unknown): number | undefined {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, n)) : undefined;
}

/** Seconds the film spends without anybody speaking: the closing card, and the app screen in cartoons. */
export const silentSeconds = (mode: VisualMode) => (mode === 'cartoon-3d' ? 4.9 : 3);

export function scenesFor(seconds: number, mode: VisualMode): number {
  // Fewer than three scenes cannot hold a problem, a turn and an ending.
  return Math.min(12, Math.max(seconds < 14 ? 2 : 3, Math.round((seconds - silentSeconds(mode)) / 4.6)));
}

/** Words per spoken line. People say about 2.4 words a second, with a short breath between scenes. */
export function wordsPerLine(seconds: number, mode: VisualMode): [number, number] {
  const each = (seconds - silentSeconds(mode)) / scenesFor(seconds, mode) - 0.9;
  return [Math.max(3, Math.floor(each * 2)), Math.max(5, Math.ceil(each * 2.6))];
}

export const expectedSeconds = (content: Pick<KitContent, 'scenes'>, mode: VisualMode) =>
  Number((content.scenes.reduce((n, s) => n + guessSeconds(s.spoken), 0) + silentSeconds(mode)).toFixed(1));

/** What to tell the writer when the script would run clearly too long or too short. Empty when it fits. */
export function lengthProblem(content: Pick<KitContent, 'scenes'>, seconds: number | undefined, mode: VisualMode): string {
  if (!seconds) return '';
  const now = expectedSeconds(content, mode);
  if (Math.abs(now - seconds) <= Math.max(3, seconds * 0.15)) return '';
  const [least, most] = wordsPerLine(seconds, mode);
  return `The film would run about ${Math.round(now)} seconds, but it must be ${seconds}. Use exactly ${scenesFor(seconds, mode)} scenes with ${least} to ${most} spoken words each.`;
}
