import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { content, useTempStudio } from './helpers.ts';

/* The guided way: storyboard, voice and film as separate steps, against a simulated provider. */

const dir = useTempStudio();
process.env.OPENROUTER_API_KEY = 'sk-or-v1-simulated-key-for-tests-only-000000000000000000000000';
const { loadDatabase } = await import('../server/store.ts');
const { refreshPlan, retakeScene, startProduction, stepInr, whenIdle } = await import('../server/autopilot.ts');
const { getCharacters, normaliseCharacter } = await import('../server/characters.ts');
const { adviseModels } = await import('../server/advisor.ts');
const { getModelChoices } = await import('../server/modelCatalog.ts');
const { HELP_TOPICS, helpFilm } = await import('../server/helpTopics.ts');
const { expectedSeconds, lengthProblem, scenesFor, wordsPerLine } = await import('../server/filmLength.ts');
const { buildScriptRequest, normaliseContent } = await import('../server/kitScript.ts');
const { imageCostUsd } = await import('../server/openrouterProvider.ts');
const { chooseCuts, saveWholeVoice } = await import('../server/ownMedia.ts');
const { MEDIA_DIR } = await import('../server/reelRenderer.ts');
const { cutSheet, findPanels, sheetLayout, sheetSize } = await import('../server/storyboard.ts');
type Kit = Parameters<typeof refreshPlan>[1];

const COLOURS = ['red', 'green', 'blue', 'yellow', 'magenta', 'cyan'];
/** A sheet as a model might draw it: six coloured panels, white lines, and not quite on the ideal grid. */
function sheetPng(file: string): string {
  const boxes = COLOURS.map((c, i) => `drawbox=x=${[14, 418, 806][i % 3]}:y=${[12, 640][Math.floor(i / 3)]}:w=${[392, 376, 380][i % 3]}:h=${[614, 632][Math.floor(i / 3)]}:color=${c}:t=fill,drawbox=x=${[60, 470, 860][i % 3]}:y=${[200, 900][Math.floor(i / 3)]}:w=180:h=160:color=gray:t=fill`).join(',');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=white:s=1200x1284', '-vf', boxes, '-frames:v', '1', file]);
  return file;
}
const middle = (file: string) => [...execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-vf', 'crop=8:8:900:1500,scale=1:1,format=rgb24', '-f', 'rawvideo', '-'])];
const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 45);

const PARAMS = { aspect_ratio: { values: ['9:16', '4:5', '3:4'] }, resolution: { values: ['1K', '2K'] }, n: { max: 1 }, input_references: { max: 14 } };
const orders: Array<{ path: string; body: Record<string, unknown> }> = [];
const sheet = fs.readFileSync(sheetPng(path.join(dir, 'sheet.png'))).toString('base64');
globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
  const at = new URL(String(input)).pathname.replace('/api/v1', '');
  const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200 });
  if (init.method === 'POST') orders.push({ path: at, body: JSON.parse(String(init.body)) });
  if (at === '/images/models') return json({ data: [{ id: 'bytedance-seed/seedream-5-0-pro', name: 'Seedream', supported_parameters: PARAMS }] });
  if (at.endsWith('/endpoints')) return json({ endpoints: [{ supported_parameters: PARAMS, pricing: [{ billable: 'output_image', unit: 'image', cost_usd: 0.04 }, { billable: 'output_image', unit: 'image', cost_usd: 0.08, variant: 'high_resolution' }] }] });
  if (at === '/images') return json({ data: [{ b64_json: sheet, media_type: 'image/png' }], usage: { cost: 0.08 } });
  if (at === '/videos/models') return json({ data: [{ id: 'google/veo-3.1-lite', name: 'Veo', supported_resolutions: ['720p'], supported_aspect_ratios: ['9:16'], supported_durations: [4, 6], supported_frame_images: ['first_frame'], generate_audio: true, pricing_skus: { duration_seconds_without_audio: '0.03' } }] });
  return json({ data: [] });
}) as typeof fetch;

function sixScenes(): Kit {
  const db = loadDatabase();
  Object.assign(db.brandSettings, { maxCostPerSceneInr: 60, maxCostPerAdInr: 300, dailyBudgetInr: 2000, monthlyBudgetInr: 9000, maxDailyJobs: 90 });
  const cast = getCharacters(db).filter((c) => c.id === 'char-meera');
  const scene = { ...content().scenes[0], productId: undefined };
  const kit = {
    id: 'kit-bbbb0001', idea: 'The flour is finished, so Meera orders it', source: 'owner', language: 'Hinglish', formats: ['reel'], characterIds: ['char-meera'], productIds: [], visualMode: 'ai-video', visualStyle: 'real-photo',
    frames: 'sheet', lengthSec: 30, status: 'SCRIPT_READY', progress: 0, message: '', prompts: [], readiness: [], cost: { lines: [], approvedInr: 0, spentInr: 0 }, issues: [], notes: [], priceSnapshot: {}, assets: { scenes: [] },
    models: { script: { provider: 'claude-subscription', model: '' }, voice: { provider: 'local', model: 'kokoro' }, image: { provider: 'openrouter', model: 'bytedance-seed/seedream-5-0-pro' }, video: { provider: 'openrouter', model: 'google/veo-3.1-lite' } },
    targets: [], deliveries: [], aiDisclosure: true, feedback: [], createdAt: '', updatedAt: '',
    content: normaliseContent({ ...content(), scenes: COLOURS.map((c) => ({ ...scene, spoken: `यह ${c} वाला सीन है`, direction: { ...scene.direction, action: `She holds something ${c}` } })), post: { headline: '', subheadline: '', body: '', cta: '' } } as never, [], cast),
  } as unknown as Kit;
  db.kits = [kit];
  return kit;
}

test('the length decides how many scenes and words the writer gets', () => {
  assert.deepEqual([15, 20, 30, 60].map((s) => scenesFor(s, 'ai-video')), [3, 4, 6, 12]);
  const [least, most] = wordsPerLine(30, 'ai-video');
  assert.ok(least >= 5 && most <= 11 && least < most);
  const line = (n: number) => ({ spoken: 'क'.repeat(n) }) as never;
  assert.equal(lengthProblem({ scenes: Array(6).fill(line(46)) }, 30, 'ai-video'), '', 'six normal lines fill half a minute');
  assert.match(lengthProblem({ scenes: Array(6).fill(line(110)) }, 30, 'ai-video'), /must be 30/);
  assert.equal(lengthProblem({ scenes: [line(500)] }, undefined, 'ai-video'), '', 'no length asked, nothing to fix');
  assert.ok(expectedSeconds({ scenes: [line(26)] }, 'cartoon-3d') > expectedSeconds({ scenes: [line(26)] }, 'ai-video'));
  const kit = sixScenes();
  assert.match(buildScriptRequest(loadDatabase(), kit, [], []).prompt, /30 seconds long\. Write exactly 6 scenes/);
});

test('a sheet is cut along its real lines, even when the model did not draw an exact grid', async () => {
  const layout = sheetLayout(6);
  assert.deepEqual(layout, { cols: 3, rows: 2, aspect: '4:5' });
  assert.deepEqual([4, 9, 12].map((n) => sheetLayout(n).cols * sheetLayout(n).rows), [4, 9, 12]);
  assert.equal(sheetSize({ sizes: ['1K', '2K', '4K'] }, 6), '2K');
  assert.equal(sheetSize({ sizes: ['1K', '2K', '4K'] }, 9), '4K');
  const out = COLOURS.map((c) => path.join(dir, `${c}.jpg`));
  await cutSheet(path.join(dir, 'sheet.png'), layout, out);
  const want = [[255, 0, 0], [0, 128, 0], [0, 0, 255], [255, 255, 0], [255, 0, 255], [0, 255, 255]];
  out.forEach((f, i) => assert.ok(near(middle(f), want[i]), `${COLOURS[i]} is frame ${i + 1}`));
  const plain = findPanels(new Uint8Array(100 * 100).map((_, i) => (i * 37) % 251), 100, 100, 2, 2);
  assert.ok(Math.abs(plain[1].x - 0.504) < 0.001, 'without lines the even grid is used');
});

test('the storyboard is one order, and the other steps wait for the owner', async () => {
  const db = loadDatabase();
  const kit = sixScenes();
  await refreshPlan(db, kit);
  const price = stepInr(kit, 'frames');
  assert.ok(price > 6 && price < 9, `one bigger picture, not six: ₹${price}`);
  assert.ok(stepInr(kit, 'film') > price);
  assert.deepEqual(kit.ready?.frames, Array(6).fill(false));
  orders.length = 0;
  startProduction(db, kit, price, 'frames');
  await whenIdle();
  assert.equal(kit.status, 'SCRIPT_READY', kit.error);
  assert.equal(orders.length, 1, 'six frames, one picture bought, no clips');
  assert.equal(orders[0].body.resolution, '2K');
  assert.equal(orders[0].body.aspect_ratio, '4:5');
  assert.match(String(orders[0].body.prompt), /3 columns and 2 rows[\s\S]*Panel 6: [\s\S]*holds something cyan/);
  assert.deepEqual(kit.ready?.frames, Array(6).fill(true));
  assert.equal(stepInr(kit, 'frames'), 0, 'looking at it again costs nothing');

  // One frame can be redone without touching the other five.
  const others = kit.assets.scenes.map((s) => s.image);
  await retakeScene(db, kit, 2, 'image', 'she should smile', false);
  assert.deepEqual(kit.ready?.frames, [true, true, false, true, true, true]);
  startProduction(db, kit, stepInr(kit, 'frames'), 'frames');
  await whenIdle();
  assert.equal(orders.length, 2);
  assert.match(String(orders[1].body.prompt), /she should smile/);
  assert.deepEqual(kit.assets.scenes.map((s, i) => s.image === others[i]), [true, true, false, true, true, true]);
});

test('bigger pictures have their own price, and an unknown price is said to be unknown', () => {
  const info = (v: Array<{ variant?: string; unit?: string; costUsd: number }>, id = 'x/y') => ({ id, costUsdPerImage: 0.01, pricingVariants: v.map((p) => ({ billable: 'output_image', unit: 'image', ...p })) }) as never;
  assert.equal(imageCostUsd(info([{ variant: 'low_2k', costUsd: 0.03 }, { variant: 'high_2k', costUsd: 0.045 }]), '2K'), 0.045);
  assert.equal(imageCostUsd(info([{ costUsd: 0.045 }, { variant: 'high_resolution', costUsd: 0.09 }]), '2K'), 0.09);
  assert.equal(imageCostUsd(info([{ unit: 'token', costUsd: 0.00003 }], 'google/gemini-x'), '2K'), 0.00003 * 1700);
  assert.equal(imageCostUsd(info([{ unit: 'token', costUsd: 0.00003 }], 'openai/gpt-image'), '2K'), null);
});

test('one long recording is cut in its pauses and becomes the voice of every scene', async () => {
  assert.deepEqual(chooseCuts(12, [10, 10, 10], [{ at: 1.2, length: 0.2 }, { at: 3.6, length: 0.7 }, { at: 8.5, length: 0.6 }, { at: 11, length: 0.2 }]), [3.6, 8.5]);
  assert.deepEqual(chooseCuts(9, [1, 1, 1], []).map((c) => Math.round(c)), [3, 6], 'nobody paused: cut where the lines should end');
  const kit = sixScenes();
  const file = path.join(dir, 'whole.wav');
  // Six beeps of different length with half a second of silence between them.
  const lengths = [1.4, 1.8, 1.2, 1.6, 1.5, 1.3];
  const parts = lengths.flatMap((l, i) => [`sine=frequency=${300 + i * 60}:duration=${l},volume=0.6[t${i}]`, ...(i < 5 ? [`anullsrc=r=44100:cl=mono,atrim=duration=0.5[p${i}]`] : [])]);
  const order = lengths.map((_, i) => `[t${i}]${i < 5 ? `[p${i}]` : ''}`).join('');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-filter_complex', `${parts.join(';')};${order}concat=n=11:v=0:a=1[o]`, '-map', '[o]', file]);
  await saveWholeVoice(loadDatabase(), kit, `data:audio/wav;base64,${fs.readFileSync(file).toString('base64')}`);
  kit.assets.scenes.forEach((s, i) => assert.ok(Math.abs(s.ownVoice!.seconds - lengths[i]) < 0.35, `scene ${i + 1}: ${s.ownVoice!.seconds} instead of ${lengths[i]}`));
  assert.ok(kit.assets.scenes.every((s) => fs.existsSync(path.join(MEDIA_DIR, s.ownVoice!.file))));
  assert.deepEqual(kit.ready?.voices, Array(6).fill(true));
});

test('a character can stand on several shelves', () => {
  const meera = getCharacters(loadDatabase()).find((c) => c.id === 'char-meera')!;
  assert.equal(normaliseCharacter({}, meera).kind, 'cartoon');
  assert.equal(normaliseCharacter({ kind: 'realistic' }, meera).kind, 'realistic');
  assert.equal(normaliseCharacter({ kind: 'alien' as never }, meera).kind, 'cartoon');
});

test('a spending limit stops the paid film, but never a free step', async () => {
  const db = loadDatabase();
  const kit = sixScenes();
  Object.assign(db.brandSettings, { maxCostPerSceneInr: 1, maxCostPerAdInr: 5 });
  await refreshPlan(db, kit);
  assert.ok(kit.readiness.some((r) => r.level === 'stop' && r.area === 'budget'));
  assert.throws(() => startProduction(db, kit, 999, 'film'), /above your limit/);
  // The free voice is not installed in this test studio, so that is the only thing it may complain about.
  assert.throws(() => startProduction(db, kit, 0, 'voice'), (err: Error) => /Hindi voices/.test(err.message) && !/limit/.test(err.message));
});

test('suggestions are honest: "Lowest cost" is only said about the cheapest', async () => {
  const db = loadDatabase();
  db.modelChoices = { ...getModelChoices(db), script: { provider: 'openrouter', model: 'none/none' } };
  const advice = await adviseModels(db, { story: 'The flour is finished when guests arrive, so Meera orders it from the app.', style: 'real-photo', lengthSec: 20 });
  assert.ok(advice.length > 0, 'the studio still advises when the script model does not answer');
  const lowest = advice.find((a) => a.label === 'Lowest cost');
  if (lowest) assert.ok(advice.filter((a) => a !== lowest && a.mode === 'ai-video').every((a) => a.totalInr > lowest.totalInr));
  assert.equal(new Set(advice.map((a) => a.video?.model)).size, advice.length, 'no model twice');
});

test('every page of the studio has its own help', () => {
  const pages = ['autopilot', 'characters', 'create-ad', 'creations', 'publish', 'business', 'models', 'connections', 'settings'] as const;
  for (const page of pages) assert.ok(HELP_TOPICS.some((t) => t.pages.includes(page) && t.steps.length > 1), page);
  assert.equal(helpFilm('../../.env'), null);
});
