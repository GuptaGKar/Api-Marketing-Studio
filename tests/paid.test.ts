import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { before, test } from 'node:test';
import { content, useTempStudio } from './helpers.ts';

/* The whole paid route, picture to clip to finished reel, against a simulated OpenRouter. Nothing is really bought. */

const dir = useTempStudio();
process.env.OPENROUTER_API_KEY = 'sk-or-v1-simulated-key-for-tests-only-000000000000000000000000';
const { loadDatabase } = await import('../server/store.ts');
const { plannedInr, refreshPlan, startProduction, whenIdle } = await import('../server/autopilot.ts');
const { normaliseContent } = await import('../server/kitScript.ts');
const { getCharacters } = await import('../server/characters.ts');
const { MEDIA_DIR } = await import('../server/reelRenderer.ts');
const { probeSeconds } = await import('../server/mediaModels.ts');
type Kit = Parameters<typeof plannedInr>[0];

const VIDEO = [
  {
    id: 'google/veo-3.1-lite', name: 'Veo 3.1 Lite', supported_resolutions: ['720p', '1080p'], supported_aspect_ratios: ['16:9', '9:16'], supported_durations: [8, 4, 6],
    supported_frame_images: ['first_frame', 'last_frame'], generate_audio: true, pricing_skus: { duration_seconds_with_audio: '0.08', duration_seconds_without_audio: '0.05', duration_seconds_without_audio_720p: '0.03' },
  },
  {
    id: 'x-ai/grok-imagine-video-1.5-lite', name: 'Grok Lite', supported_resolutions: ['480p', '720p'], supported_aspect_ratios: ['16:9', '9:16'], supported_durations: [1, 2, 3, 4, 5, 6],
    supported_frame_images: ['first_frame'], generate_audio: true, pricing_skus: { cents_per_image_input: '1', cents_per_video_output_second_480p: '2', cents_per_video_output_second_720p: '3' },
  },
];
const PARAMS = { aspect_ratio: { values: ['9:16'] }, resolution: { values: ['1K'] }, n: { max: 1 }, input_references: { max: 14 } };
const calls: Array<{ path: string; body: Record<string, unknown> }> = [];
let clip: Buffer;
let picture: string;
let breakDownload = false;

globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
  const url = new URL(String(input));
  const at = url.pathname.replace('/api/v1', '');
  const body = typeof init.body === 'string' ? JSON.parse(init.body) : {};
  if (init.method === 'POST') calls.push({ path: at, body });
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
  if (at === '/videos/models') return json({ data: VIDEO });
  if (at === '/images/models') return json({ data: [{ id: 'bytedance-seed/seedream-5-0-pro', name: 'Seedream', supported_parameters: PARAMS }] });
  if (at.endsWith('/endpoints')) return json({ endpoints: [{ supported_parameters: PARAMS, pricing: [{ billable: 'output_image', unit: 'image', cost_usd: 0.045 }] }] });
  if (at === '/images') return json({ data: [{ b64_json: picture, media_type: 'image/png' }], usage: { cost: 0.045 } });
  if (at === '/videos') return json({ id: `job-${calls.length}`, status: 'pending' });
  if (at.endsWith('/content')) return breakDownload ? new Response('no', { status: 503 }) : new Response(new Uint8Array(clip));
  if (at.startsWith('/videos/')) return json({ id: at.split('/')[2], status: 'completed', usage: { cost: 0.12 } });
  if (at === '/credits' || at === '/key' || at === '/auth/key') return json({ data: { total_credits: 100, total_usage: 1, limit_remaining: 99 } });
  return json({ data: [] });
}) as typeof fetch;

before(() => {
  const mp4 = path.join(dir, 'clip.mp4');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=360x640:r=24:d=4', '-pix_fmt', 'yuv420p', mp4]);
  clip = fs.readFileSync(mp4);
  const png = path.join(dir, 'pic.png');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=teal:s=540x960', '-frames:v', '1', png]);
  picture = fs.readFileSync(png).toString('base64');
});

function paidKit(id: string, style: Kit['visualStyle'], model: string): Kit {
  const db = loadDatabase();
  Object.assign(db.brandSettings, { maxCostPerSceneInr: 60, maxCostPerAdInr: 300, dailyBudgetInr: 2000, monthlyBudgetInr: 9000, maxDailyJobs: 90 });
  const cast = getCharacters(db).filter((c) => c.id === 'char-meera');
  const scene = { ...content().scenes[0], productId: undefined };
  fs.mkdirSync(path.join(MEDIA_DIR, id), { recursive: true });
  // Two recorded lines, so this test needs no voice model.
  const scenes = [0, 1].map((i) => {
    const file = path.join(id, `own-${i}.wav`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=300:duration=1.6', '-ar', '24000', '-ac', '1', path.join(MEDIA_DIR, file)]);
    return { ownVoice: { file, text: scene.spoken, seconds: 1.6 } };
  });
  const kit = {
    id, idea: 'The flour is finished, so Meera orders it', source: 'owner', language: 'Hinglish', formats: ['reel'], characterIds: ['char-meera'], productIds: [], visualMode: 'ai-video', visualStyle: style,
    status: 'SCRIPT_READY', progress: 0, message: '', prompts: [], readiness: [], cost: { lines: [], approvedInr: 0, spentInr: 0 }, issues: [], notes: [], priceSnapshot: {}, assets: { scenes },
    models: { script: { provider: 'local', model: '' }, voice: { provider: 'local', model: 'kokoro' }, image: { provider: 'openrouter', model: 'bytedance-seed/seedream-5-0-pro' }, video: { provider: 'openrouter', model } },
    targets: [], deliveries: [], aiDisclosure: true, feedback: [], createdAt: '', updatedAt: '',
    content: normaliseContent({ ...content(), scenes: [scene, { ...scene, spoken: 'ऐप से मंगा लेती हूँ' }], post: { headline: '', subheadline: '', body: '', cta: '' } } as never, [], cast),
  } as unknown as Kit;
  db.kits = [kit];
  return kit;
}

for (const [id, style, model, look, quality] of [
  ['kit-aaaa0001', '3d-animated', 'x-ai/grok-imagine-video-1.5-lite', /3D animated film/, '480p'],
  ['kit-aaaa0002', 'real-photo', 'google/veo-3.1-lite', /live-action footage/, '1080p'],
] as const) {
  test(`${style}: pictures and clips are bought once and become a finished reel`, async () => {
    calls.length = 0;
    const db = loadDatabase();
    const kit = paidKit(id, style, model);
    kit.models.video.quality = quality;
    await refreshPlan(db, kit);
    const price = plannedInr(kit);
    assert.ok(price > 0, 'the price is known before anything is bought');
    assert.deepEqual(kit.readiness.filter((r) => r.level === 'stop'), []);
    assert.throws(() => startProduction(db, kit, 0), /approve that amount/);
    assert.equal(calls.length, 0, 'nothing was sent before the yes');

    // The first download fails after the clip was paid for. It must be collected later, not bought again.
    breakDownload = true;
    startProduction(db, kit, price);
    await whenIdle();
    assert.equal(kit.status, 'NEEDS_ATTENTION');
    assert.match(kit.error!, /not bought twice/);
    breakDownload = false;
    startProduction(db, kit, plannedInr(kit));
    await whenIdle();
    assert.equal(kit.status, 'AWAITING_APPROVAL', kit.error);
    const clips = calls.filter((c) => c.path === '/videos');
    assert.equal(calls.filter((c) => c.path === '/images').length, 2);
    assert.equal(clips.length, 2, 'one order per scene in total');
    for (const c of clips) {
      assert.equal(c.body.model, model);
      assert.equal(c.body.aspect_ratio, '9:16');
      assert.equal(c.body.resolution, quality, 'the chosen quality is the one that is ordered');
      assert.match(String(c.body.prompt), look);
      assert.equal((c.body.frame_images as Array<{ frame_type: string }>)[0].frame_type, 'first_frame', 'each clip starts from its own picture');
    }
    assert.ok((await probeSeconds(path.join(MEDIA_DIR, kit.assets.reelFile!))) > 4);
    assert.ok(kit.cost.spentInr > 0);

    await refreshPlan(db, kit);
    assert.equal(plannedInr(kit), 0, 'making it again buys nothing');
  });
}
