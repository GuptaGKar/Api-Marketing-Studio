import crypto from 'node:crypto';
import { KitError, createKit, findKit, getKits } from './autopilot.ts';
import { cartoonProblem } from './cartoonReel.ts';
import { getCharacters } from './characters.ts';
import { approveKit, listTargets } from './delivery.ts';
import { suggestStories } from './ideas.ts';
import { appendAuditLog, saveDatabase } from './store.ts';
import type { StudioDatabase, WeekPlan, WeekSlot } from './types.ts';

/*
 * A whole week of marketing for one person: plan it, make it, approve it. Everything here is drawn on this
 * computer, so it costs nothing, and nothing is published without the owner's yes for each piece.
 */

const DAY = 86_400_000;
const IST = 5.5 * 3_600_000;
export const WEEK_SIZES = [3, 5, 7];

/** The day in India, as 2026-12-26. */
const indiaDay = (ms: number) => new Date(ms + IST).toISOString().slice(0, 10);

/** Spreads the films over the next seven days, starting tomorrow, so the page is never silent for long. */
export function weekDates(count: number, now = Date.now()): string[] {
  return Array.from({ length: count }, (_, i) => indiaDay(now + DAY * (1 + Math.floor((i * 7) / count))));
}

/** The moment a slot is due. Dates and hours are always Indian time. */
export const slotTime = (slot: Pick<WeekSlot, 'date' | 'hour'>) => new Date(`${slot.date}T${String(slot.hour).padStart(2, '0')}:00:00+05:30`);

export async function planWeek(db: StudioDatabase, wish: { count?: number; hour?: number; hint?: string }): Promise<WeekPlan> {
  const problem = cartoonProblem();
  if (problem) throw new KitError(problem);
  const count = WEEK_SIZES.includes(Number(wish.count)) ? Number(wish.count) : 5;
  const hour = Math.min(22, Math.max(6, Math.round(Number(wish.hour) || 19)));
  const stories = await suggestStories(db, { task: 'week', count, hint: String(wish.hint || '') });
  if (!stories.length) throw new KitError('No story came back. Please try again.');
  const dates = weekDates(stories.length);
  const everyone = getCharacters(db).map((c) => c.id);
  db.weekPlan = {
    createdAt: new Date().toISOString(),
    slots: stories.map((s, i): WeekSlot => ({
      id: `slot-${crypto.randomUUID().slice(0, 8)}`, date: dates[i], hour, title: s.title, idea: s.idea, productIds: s.productIds,
      characterIds: s.characterIds.length ? s.characterIds : everyone.slice(0, 2),
      // Now and then something different, so people do not scroll past.
      ...(i % 3 === 2 ? { look: 'game' as const } : {}),
    })),
  };
  saveDatabase(db);
  return db.weekPlan;
}

function plan(db: StudioDatabase): WeekPlan {
  if (!db.weekPlan) throw new KitError('Plan the week first.', 404);
  return db.weekPlan;
}

/** Saves the owner's changes. A film that is being made or is finished keeps its story; only its time can move. */
export function editWeek(db: StudioDatabase, slots: unknown): void {
  const week = plan(db);
  const wanted = (Array.isArray(slots) ? slots : []) as Array<Partial<WeekSlot>>;
  week.slots = wanted.flatMap((w) => {
    const old = week.slots.find((s) => s.id === w.id);
    if (!old) return [];
    const next: WeekSlot = { ...old };
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(w.date)) && !Number.isNaN(Date.parse(String(w.date)))) next.date = w.date!;
    if (Number.isInteger(w.hour) && w.hour! >= 0 && w.hour! <= 23) next.hour = w.hour!;
    if (!old.kitId) {
      if (typeof w.idea === 'string' && w.idea.trim().length >= 5) next.idea = w.idea.trim().slice(0, 1200);
      if (w.look === 'game') next.look = 'game';
      else delete next.look;
    }
    return [next];
  });
  saveDatabase(db);
}

/** Starts every film that has not been started. They are written together and drawn one after another. */
export function makeWeek(db: StudioDatabase, actor: { name: string; role: string }): number {
  let started = 0;
  for (const slot of plan(db).slots) {
    if (slot.kitId && getKits(db).some((k) => k.id === slot.kitId)) continue;
    slot.kitId = createKit(db, {
      idea: slot.idea, characterIds: slot.characterIds, productIds: slot.productIds, visualMode: 'cartoon-3d', visualStyle: '3d-animated', look: slot.look, source: 'weekly',
    }, actor).id;
    started++;
  }
  saveDatabase(db);
  return started;
}

export interface WeekApproval { slotId: string; expectedHash: string }

/** Approves the pieces the owner ticked, each for its own time and every connected place. One problem does not hold back the others. */
export function approveWeek(db: StudioDatabase, picks: WeekApproval[], actor: { name: string; role: string }): Array<{ slotId: string; ok: boolean; message: string }> {
  const week = plan(db);
  return picks.map(({ slotId, expectedHash }) => {
    try {
      const slot = week.slots.find((s) => s.id === slotId);
      if (!slot?.kitId) throw new KitError('This film has not been made yet.');
      const kit = findKit(db, slot.kitId);
      const targets = listTargets(db, kit).filter((t) => t.ready);
      if (!targets.length) throw new KitError('Connect Instagram or Facebook first.');
      approveKit(db, kit, { expectedHash: String(expectedHash || ''), targets, scheduledAtUtc: slotTime(slot).toISOString() }, actor);
      return { slotId, ok: true, message: 'Scheduled.' };
    } catch (err) {
      return { slotId, ok: false, message: err instanceof Error ? err.message : 'Something went wrong.' };
    }
  });
}

/** Clears the plan only. The films stay under "Your pieces". */
export function closeWeek(db: StudioDatabase, actor: { name: string; role: string }): void {
  delete db.weekPlan;
  appendAuditLog(db, { actor: actor.name, role: actor.role, action: 'WEEK_CLOSED', details: 'Cleared the week plan.' });
  saveDatabase(db);
}
