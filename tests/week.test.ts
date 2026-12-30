import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, test } from 'node:test';
import { content, useTempStudio } from './helpers.ts';
import { planGame, readable } from '../films/auto/game-rules.js';

const dir = useTempStudio();
const { loadDatabase } = await import('../server/store.ts');
const { fingerprint } = await import('../server/autopilot.ts');
const { buildScriptRequest } = await import('../server/kitScript.ts');
const { updateSecrets } = await import('../server/secrets.ts');
const { approveWeek, closeWeek, editWeek, slotTime, weekDates } = await import('../server/week.ts');
type Kit = Parameters<typeof fingerprint>[0];

const owner = { name: 'Owner', role: 'owner' };
const later = weekDates(1)[0];

function film(id: string): Kit {
  fs.mkdirSync(path.join(dir, '.studio-data/media', id), { recursive: true });
  fs.writeFileSync(path.join(dir, '.studio-data/media', id, 'reel.mp4'), `film ${id}`);
  const kit = {
    id, idea: 'x', source: 'weekly', language: 'Hinglish', formats: ['reel'], characterIds: [], productIds: [], visualMode: 'cartoon-3d', visualStyle: '3d-animated', status: 'AWAITING_APPROVAL', progress: 100,
    message: '', models: { script: { provider: 'local', model: '' } }, prompts: [], readiness: [], cost: { lines: [], approvedInr: 0, spentInr: 0 }, content: content({ title: id }), issues: [], notes: [], priceSnapshot: {},
    assets: { scenes: [], reelFile: `${id}/reel.mp4` }, targets: [], deliveries: [], aiDisclosure: true, feedback: [], createdAt: '', updatedAt: '',
  } as unknown as Kit;
  kit.contentHash = fingerprint(kit);
  return kit;
}

beforeEach(() => {
  const db = loadDatabase();
  db.kits = [film('kit-0000000a'), film('kit-0000000b')];
  db.weekPlan = {
    createdAt: '', slots: [
      { id: 'a', date: later, hour: 19, title: 'A', idea: 'First story', characterIds: [], productIds: [], kitId: 'kit-0000000a' },
      { id: 'b', date: later, hour: 9, title: 'B', idea: 'Second story', characterIds: [], productIds: [], kitId: 'kit-0000000b' },
      { id: 'c', date: later, hour: 9, title: 'C', idea: 'Third story', characterIds: [], productIds: [] },
    ],
  };
  updateSecrets({ meta: { selectedPageId: 'p', pages: [{ id: 'p', name: 'Shop', accessToken: 'tok', instagramAccountId: 'ig' }] } });
});

test('the films are spread over the next seven days, in Indian time', () => {
  const now = Date.parse('2026-12-26T20:00:00Z'); // already the 27th in India
  assert.deepEqual(weekDates(3, now), ['2026-12-28', '2026-12-30', '2027-01-01']);
  assert.equal(new Set(weekDates(7, now)).size, 7);
  assert.equal(slotTime({ date: '2026-12-28', hour: 19 }).toISOString(), '2026-12-28T13:30:00.000Z');
});

test('a finished film keeps its story, and only real days are accepted', () => {
  const db = loadDatabase();
  const [a, , c] = db.weekPlan!.slots;
  editWeek(db, [{ ...a, idea: 'Something else', hour: 20 }, { ...c, idea: 'A better story', look: 'game', date: 'tomorrow' }, { id: 'stranger', idea: 'Not in the plan' }]);
  const [first, second, ...rest] = db.weekPlan!.slots;
  assert.deepEqual([first.idea, first.hour], ['First story', 20]);
  assert.deepEqual([second.idea, second.look, second.date], ['A better story', 'game', later]);
  assert.equal(rest.length, 0, 'removed and unknown films are gone');
});

test('approving the week schedules only the exact versions that were ticked', () => {
  const db = loadDatabase();
  const [a, b] = db.kits!;
  const results = approveWeek(db, [{ slotId: 'a', expectedHash: a.contentHash! }, { slotId: 'b', expectedHash: 'an older version' }, { slotId: 'c', expectedHash: '' }], owner);
  assert.deepEqual(results.map((r) => r.ok), [true, false, false]);
  assert.equal(a.status, 'SCHEDULED');
  assert.equal(a.scheduledAtUtc, slotTime({ date: later, hour: 19 }).toISOString());
  assert.equal(b.status, 'AWAITING_APPROVAL', 'a changed film is not posted');
  assert.match(results[2].message, /not been made/);
});

test('without a connected account nothing is scheduled, and clearing the plan keeps the films', () => {
  const db = loadDatabase();
  updateSecrets({ meta: undefined });
  assert.match(approveWeek(db, [{ slotId: 'a', expectedHash: db.kits![0].contentHash! }], owner)[0].message, /Connect Instagram/);
  assert.equal(db.kits![0].status, 'AWAITING_APPROVAL');
  closeWeek(db, owner);
  assert.equal(db.weekPlan, undefined);
  assert.equal(db.kits!.length, 2);
});

test('the game takes hearts for problems and gives them back after the app', () => {
  const scene = (mood: string, title = 'x', app = false) => ({ mood, title, app });
  const plan = planGame([scene('shock', 'Bazaar'), scene('angry', 'Jam'), scene('worry', 'Line'), scene('worry', 'Atta'), scene('deadpan', 'Game over'), scene('sly', 'Balaji app', true), scene('joy', 'Home delivery'), scene('joy', 'Jeet')]);
  assert.deepEqual(plan.map((p: { kicker: string }) => p.kicker), ['NEW GAME', 'LEVEL 1', 'LEVEL 2', 'BOSS LEVEL', 'CONTINUE?', 'CHEAT CODE', 'POWER UP', 'YOU WIN']);
  assert.deepEqual(plan.map((p: { to: number }) => p.to), [5, 4, 2, 1, 0, 0, 5, 5]);
  for (const p of planGame([scene('worry'), scene('worry'), scene('worry'), scene('worry'), scene('worry'), scene('worry')])) assert.ok(p.to >= 1, 'only "Game over" ends the game');
  assert.equal(planGame([scene('worry'), scene('joy', 'Cheat Code', true), scene('joy', 'Power Up'), scene('joy')])[1].kicker, 'SECRET FOUND', 'the small line does not repeat the title');
  assert.equal(readable('“Suniye ji…”'), true);
  assert.equal(readable('तेल'), false, 'Hindi titles keep the normal letters');
});

test('the writer gets the game rules only for the game look', () => {
  const db = loadDatabase();
  const kit = db.kits![0];
  assert.doesNotMatch(buildScriptRequest(db, kit, [], []).prompt, /video game/);
  assert.match(buildScriptRequest(db, { ...kit, look: 'game' }, [], []).prompt, /played as a video game[\s\S]*Game over/);
});
