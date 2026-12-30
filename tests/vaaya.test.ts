import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { useTempStudio } from './helpers.ts';

/* The rupee provider against a simulated Vaaya, built from its public documentation. Nothing is bought. */

const dir = useTempStudio();
process.env.VAAYA_API_KEY = 'simulated-key-for-tests-only';
delete process.env.OPENROUTER_API_KEY;
const { loadDatabase } = await import('../server/store.ts');
const { choiceForTask, listModels, offered, speechInr, suggestedFor, writerFor } = await import('../server/modelCatalog.ts');
const { writeJson } = await import('../server/textEngine.ts');
const { estimateClipInr, makeSceneClip, makeSceneImage, speakLines, videoQualities } = await import('../server/mediaModels.ts');
const { modelsForStyle } = await import('../server/styleGuide.ts');
const { usesSheet } = await import('../server/promptForge.ts');

const png = path.join(dir, 'p.png');
const mp4 = path.join(dir, 'c.mp4');
const wav = path.join(dir, 'v.wav');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=red:s=720x1280', '-frames:v', '1', png]);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=blue:s=72x128:d=1', mp4]);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=d=1', wav]);

const orders: Array<{ path: string; body: Record<string, unknown> }> = [];
let clip: Record<string, unknown> = {};
let download = 200;
globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
  const url = new URL(String(input));
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
  if (url.hostname === 'files.test') return new Response(download === 200 ? fs.readFileSync(url.pathname === '/c.mp4' ? mp4 : png) : null, { status: download, headers: { 'content-type': url.pathname === '/c.mp4' ? 'video/mp4' : 'image/png' } });
  const at = url.pathname.replace('/api/llm/v1', '').replace('/api/v1', '');
  if (init.method === 'POST') {
    orders.push({ path: at, body: JSON.parse(String(init.body)) });
    if (at === '/chat/completions') return json({ choices: [{ message: { content: 'Sure!\n```json\n{"title":"Chai","story":"Doodh khatam."}\n```' } }], usage: { prompt_tokens: 1000, completion_tokens: 1000 } });
    if (at === '/images/generations') return json({ data: [{ url: 'https://files.test/p.png' }] });
    if (at === '/videos') return json({ id: 'vid_1', status: 'queued' });
    if (at === '/audio/speech') return new Response(fs.readFileSync(wav));
  }
  if (at === '/videos/vid_1') return json(clip);
  if (at === '/audio/speech') return json({ data: [{ id: 'sarvam/bulbul-v3', name: 'Sarvam Bulbul v3', price_usd: 0.04, charged_per_started_characters: 250, languages: ['hi-IN', 'en-IN'], voices: ['priya', 'rohan'], format: 'wav' }, { id: 'x/english', name: 'English only', price_usd: 0.03, languages: ['en'], voices: [] }] });
  if (url.hostname === 'vaaya.ai' && at === '/models') return json({ data: [{ id: 'google/gemini-helium', pricing: { prompt: '0.0000015', completion: '0.0000075' } }] });
  if (at === '/models' && !url.search) return json({ data: [{ id: 'google/gemini-helium', name: 'Gemini Helium', supported_parameters: ['structured_outputs'], pricing: { prompt: '0.0000015', completion: '0.0000075' } }, { id: 'only/openrouter', name: 'Only', supported_parameters: ['structured_outputs'], pricing: { prompt: '0', completion: '0' } }] });
  return json({ data: [] });
}) as typeof fetch;

const db = loadDatabase();
Object.assign(db.brandSettings, { maxCostPerSceneInr: 90, maxCostPerAdInr: 300, dailyBudgetInr: 2000, monthlyBudgetInr: 9000, maxDailyJobs: 90 });
const pick = async (step: Parameters<typeof listModels>[1], id: string) => (await listModels(db, step)).find((m) => m.provider === 'vaaya' && m.model === id)!;

test('without an OpenRouter key the first writer is the same model at Vaaya, and never the Claude plan', async () => {
  assert.deepEqual(choiceForTask(db, 'story'), { provider: 'vaaya', model: 'google/gemini-helium' });
  db.modelsByTask = { story: { provider: 'claude-subscription', model: '' } };
  assert.equal(choiceForTask(db, 'story').provider, 'vaaya');
  assert.equal(writerFor(db, { provider: 'claude-subscription', model: '' }).provider, 'vaaya', 'also in films made before');
  const list = (await listModels(db, 'script')).filter(offered);
  assert.ok(!list.some((m) => ['claude-subscription', 'claude-api', 'gemini'].includes(m.provider)), 'direct connections without a key are not offered');
  assert.ok(list.some((m) => m.model === 'only/openrouter' && m.provider === 'openrouter') && !list.some((m) => m.model === 'only/openrouter' && m.provider === 'vaaya'));
  db.modelsByTask = {};
});

test('each step only suggests its own kind of model', async () => {
  const writers = (await listModels(db, 'script')).filter((m) => suggestedFor(m, 'script'));
  assert.ok(writers.length && writers.every((m) => !m.video && !m.voice && !m.maxReferences));
  const voices = (await listModels(db, 'voice')).filter((m) => suggestedFor(m, 'voice'));
  assert.deepEqual(voices.map((m) => m.model), ['kokoro', 'sarvam/bulbul-v3']);
  const clips = modelsForStyle(db, 'video', 'real-photo', await listModels(db, 'video'), estimateClipInr, videoQualities);
  assert.equal(clips[0].model, 'google/veo-3.1-lite');
  assert.match(clips.find((m) => m.model === 'bytedance/seedance-2.0')!.style.why, /refuses photos of real faces/);
});

test('words: the answer is found even inside chatter, and costs what the tokens cost', async () => {
  const { data, costInr } = await writeJson<{ title: string }>(db, { provider: 'vaaya', model: 'google/gemini-helium' }, { system: 's', prompt: 'p', schema: { type: 'object' } });
  assert.equal(data.title, 'Chai');
  assert.ok(Math.abs(costInr - 0.9) < 1e-9);
});

test('pictures: tall, with the reference, and with a price cap', async () => {
  orders.length = 0;
  const out = path.join(dir, 'out.jpg');
  const cost = await makeSceneImage(db, await pick('image', 'bytedance/seedream-5.0-pro'), 'a person', [png], out, 'kit-x');
  assert.equal(cost, 5);
  assert.ok(fs.existsSync(out));
  const { body } = orders[0];
  assert.equal(body.aspect_ratio, '9:16');
  assert.equal(body.max_cost_cents, 7);
  assert.match((body.image_urls as string[])[0], /^data:image\/png;base64,/);
  assert.equal(usesSheet({ visualMode: 'ai-video', frames: 'sheet', formats: ['reel'], models: { image: { provider: 'vaaya', model: 'x' } } }), false);
});

test('a clip starts from its picture, and a paid one is never ordered twice', async () => {
  orders.length = 0;
  const model = await pick('video', 'google/veo-3.1-lite');
  assert.equal(estimateClipInr(db, model, 6), 30);
  assert.deepEqual(videoQualities(db, model), [{ quality: '720p', perSecondInr: 5 }]);
  const assets: Parameters<typeof makeSceneClip>[6] = {};
  const make = () => makeSceneClip(db, model, 'she smiles', png, 6, path.join(dir, 'clip.mp4'), assets, 'key-1', 'kit-x', () => undefined);
  clip = { status: 'completed', url: 'https://files.test/c.mp4' };
  download = 500;
  await assert.rejects(make, /not bought twice/);
  download = 200;
  assert.equal(await make(), 30);
  assert.equal(orders.filter((o) => o.path === '/videos').length, 1);
  assert.match(String(orders[0].body.image_url), /^data:image\/png/);
  assert.equal(orders[0].body.max_cost_cents, 33);
  assert.equal(assets.clipJob, undefined);
  clip = { status: 'failed', error: { message: 'real face' } };
  await assert.rejects(make, /does not charge for it: real face/);
  assert.equal(assets.clipJob, undefined, 'a refused clip can be ordered again');
});

test('voices are priced by the block, not by the letter', async () => {
  orders.length = 0;
  const model = await pick('voice', 'sarvam/bulbul-v3');
  assert.equal(speechInr(model, [55, 40]), 4, 'two short lines, two rupees each');
  assert.equal(speechInr(model, [600]), 3);
  const cost = await speakLines(db, model, [{ text: 'नमस्ते जी', out: path.join(dir, 'l.wav') }], false);
  assert.equal(cost, 2);
  assert.equal(orders[0].body.language, 'hi-IN');
  assert.equal(orders[0].body.voice, 'priya');
});
