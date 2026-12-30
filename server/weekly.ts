import { createKit } from './autopilot.ts';
import { cartoonProblem } from './cartoonReel.ts';
import { getCharacters } from './characters.ts';
import { suggestStories } from './ideas.ts';
import { appendAuditLog, loadDatabase, saveDatabase } from './store.ts';
import type { StudioDatabase, WeeklyAutopilotSettings } from './types.ts';

export function getWeekly(db: StudioDatabase): WeeklyAutopilotSettings {
  db.weeklyAutopilot ??= {
    enabled: false, days: [1, 3, 5], hour: 9, language: 'Hinglish', formats: ['reel', 'post', 'story', 'whatsapp'], characterIds: ['char-bhaiya', 'char-meera'], topics: [],
  };
  return db.weeklyAutopilot;
}

/** Date, weekday and hour in India, whatever the computer's own time zone is. */
export function indiaClock(at = new Date()): { date: string; day: number; hour: number } {
  const local = new Date(at.getTime() + 5.5 * 3_600_000);
  return { date: local.toISOString().slice(0, 10), day: local.getUTCDay(), hour: local.getUTCHours() };
}

let running = false;

/** Prepares a draft on the chosen days. It never publishes: every draft waits for the owner. */
export async function runWeeklyAutopilot(force = false): Promise<string | null> {
  const db = loadDatabase();
  const plan = getWeekly(db);
  const clock = indiaClock();
  const due = plan.enabled && plan.days.includes(clock.day) && clock.hour >= plan.hour && plan.lastRunDate !== clock.date;
  if (running || (!due && !force)) return null;
  running = true;
  try {
    // Marked first, so a failure is reported once instead of being repeated every minute.
    if (!force) plan.lastRunDate = clock.date;
    saveDatabase(db);
    const allowed = plan.characterIds.filter((id) => getCharacters(db).some((c) => c.id === id));
    const [story] = await suggestStories(db, { task: 'week', count: 1, hint: plan.topics.join('; '), characterIds: allowed });
    if (!story) throw new Error('No idea came back. Please try again.');
    const cast = story.characterIds.length ? story.characterIds : allowed;
    return createKit(
      db, {
        idea: story.idea, productIds: story.productIds, characterIds: cast, formats: plan.formats,
        // Weekly drafts never spend money, so they use the best kind that is drawn on this computer.
        visualMode: cast.length && !cartoonProblem() ? 'cartoon-3d' : 'animated', language: plan.language, source: 'weekly',
      }, { name: 'Weekly autopilot', role: 'system' }
    ).id;
  } catch (err) {
    appendAuditLog(db, { actor: 'Weekly autopilot', role: 'system', action: 'WEEKLY_FAILED', details: err instanceof Error ? err.message : 'Failed.' });
    saveDatabase(db);
    if (force) throw err;
    return null;
  } finally {
    running = false;
  }
}
