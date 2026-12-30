import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { content, product, useTempStudio } from './helpers.ts';

const dir = useTempStudio();
const { loadDatabase } = await import('../server/store.ts');
const { createKit, renderFingerprint } = await import('../server/autopilot.ts');
const { buildCartoonJob, guessStage, toActor } = await import('../server/cartoonReel.ts');
const { getCharacters } = await import('../server/characters.ts');
const { normaliseContent } = await import('../server/kitScript.ts');
const { choicesFor } = await import('../server/modelCatalog.ts');
const { acceptUpload, createFilmKit, readyFilms, removeOwnVoice, saveOwnVoice } = await import('../server/ownMedia.ts');
const { findCatalogueChanges } = await import('../server/delivery.ts');
const { neededSteps } = await import('../server/readiness.ts');
const { modelsForStyle, styleFit, suggestedModel } = await import('../server/styleGuide.ts');

type Model = Parameters<typeof styleFit>[2];
type Kit = ReturnType<typeof createKit>;
const video = (id: string, over: Record<string, unknown> = {}): Model => ({
  provider: 'openrouter', model: id, name: id, price: '', unitInr: 5, connected: true, fit: 'great', notes: [],
  video: { supportedAspectRatios: ['16:9', '9:16'], supportedFrameImages: ['first_frame'], supportedDurations: [5], supportedResolutions: ['720p'], ...over } as unknown as Model['video'],
});
const image = (id: string, maxReferences = 4): Model => ({ provider: 'openrouter', model: id, name: id, price: '', unitInr: 2, connected: true, fit: 'great', notes: [], maxReferences });
const owner = { name: 'Owner', role: 'owner' };

function kitWith(over: Partial<Kit> = {}): Kit {
  const db = loadDatabase();
  const kit = {
    id: 'kit-0000aaaa', idea: 'The flour is finished', source: 'owner', language: 'Hinglish', formats: ['reel'], characterIds: ['char-meera'], productIds: [],
    visualMode: 'cartoon-3d', visualStyle: '3d-animated', status: 'SCRIPT_READY', progress: 0, message: '', models: choicesFor(db, 'cartoon-3d', '3d-animated'), prompts: [], readiness: [],
    cost: { lines: [], approvedInr: 0, spentInr: 0 }, issues: [], notes: [], priceSnapshot: {}, assets: { scenes: [] }, targets: [], deliveries: [], aiDisclosure: true, feedback: [],
    createdAt: '', updatedAt: '', content: content() as unknown as Kit['content'], ...over,
  } as Kit;
  db.kits = [kit];
  return kit;
}

const tone = (file: string, seconds: number) => {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `sine=frequency=300:duration=${seconds}`, file]);
  return file;
};

test('a kind of video only offers models that can make it, the best ones first', () => {
  const db = loadDatabase();
  const all = [
    video('google/veo-3.1'), video('x-ai/grok-imagine-video-1.5'), video('bytedance/seedance-2.6'), video('someone/new-model'),
    video('topaz/video-upscale'), video('heygen/heygen-avatar-4'), video('tbc/wide-only', { supportedAspectRatios: ['16:9'] }), video('meta/no-start-picture', { supportedFrameImages: [] }),
  ];
  const price = () => 25;
  const ids = (style: 'real-photo' | '3d-animated') => modelsForStyle(db, 'video', style, all, price).map((m) => m.model);
  assert.deepEqual(ids('3d-animated').slice(0, 2), ['bytedance/seedance-2.6', 'x-ai/grok-imagine-video-1.5']);
  assert.equal(ids('real-photo')[0], 'google/veo-3.1');
  for (const style of ['real-photo', '3d-animated'] as const) {
    assert.equal(ids(style).length, 4, 'upscalers, avatars, wide-only and pictureless models are left out');
    for (const m of modelsForStyle(db, 'video', style, all, price)) assert.ok(m.style.why.length > 10 && m.reelInr === 125);
  }
});

test('every quality a model offers has its own price per second, and the chosen one is what is bought', async () => {
  const db = loadDatabase();
  const { estimateClipInr, videoQualities, videoQuality } = await import('../server/mediaModels.ts');
  const sold = (skus: Record<string, number>, resolutions: string[]) => video('x/y', { id: 'x/y', supportedResolutions: resolutions, supportedDurations: [4, 6, 8], supportedSizes: [], pricingSkus: skus });
  const veo = sold({ duration_seconds_without_audio: 0.2, duration_seconds_without_audio_4k: 0.4, duration_seconds_without_audio_720p: 0.1 }, ['4K', '720p', '1080p']);
  assert.deepEqual(videoQualities(db, veo), [{ quality: '720p', perSecondInr: 8.5 }, { quality: '1080p', perSecondInr: 17 }, { quality: '4K', perSecondInr: 34 }], 'smallest first');
  assert.equal(videoQuality(veo), '720p');
  assert.equal(videoQuality({ ...veo, quality: '4K' }), '4K');
  assert.equal(videoQuality({ ...veo, quality: '8K' }), '720p', 'a quality it does not offer is never ordered');
  assert.equal(estimateClipInr(db, { ...veo, quality: '4K' }, 6), 204);
  // A small fee for the starting picture is not hidden inside the price per second.
  const grok = sold({ cents_per_image_input: 1, cents_per_video_output_second_480p: 2, cents_per_video_output_second_720p: 3 }, ['480p', '720p']);
  assert.deepEqual(videoQualities(db, grok).map((q) => q.perSecondInr), [1.7, 2.55]);
  // Sold only with sound, or with a low and a high price: usable, at the price that can really be charged.
  assert.equal(videoQualities(db, sold({ duration_seconds_with_audio_720p: 0.07 }, ['720p']))[0].perSecondInr, 5.95);
  assert.equal(videoQualities(db, sold({ cents_per_second_output_low_720p: 10, cents_per_second_output_high_720p: 12 }, ['720p']))[0].perSecondInr, 10.2);
});

test('the model selected at first is a recommended one that fits the budget', () => {
  const db = loadDatabase();
  const prices: Record<string, number> = { 'google/veo-3.1': 80, 'google/veo-3.1-lite': 12, 'runway/gen-4.5': 9, 'cheap/unknown': 1 };
  const list = modelsForStyle(db, 'video', 'real-photo', Object.keys(prices).map((id) => video(id)), (_d, m) => prices[m.model]);
  assert.equal(suggestedModel(list, 70)?.model, 'google/veo-3.1-lite');
  assert.equal(suggestedModel(list, 20)?.model, 'runway/gen-4.5', 'the cheapest recommended one when nothing fits');
});

test('picture models that cannot look at the character are left out', () => {
  assert.equal(styleFit('image', 'real-photo', image('recraft/recraft-v4', 0)).level, 'unable');
  assert.equal(styleFit('image', 'real-photo', image('bytedance-seed/seedream-5-0-pro')).level, 'best');
  assert.equal(styleFit('image', '3d-animated', image('google/gemini-nano-banana-3')).level, 'best');
});

test('3D and realistic videos remember their own models', () => {
  const db = loadDatabase();
  db.modelsByStyle = { '3d-animated': { video: { provider: 'openrouter', model: 'a/3d' } }, 'real-photo': { video: { provider: 'openrouter', model: 'b/real' } } };
  assert.equal(choicesFor(db, 'ai-video', '3d-animated').video.model, 'a/3d');
  assert.equal(choicesFor(db, 'ai-video', 'real-photo').video.model, 'b/real');
  assert.notEqual(choicesFor(db, 'cartoon-3d', '3d-animated').video.model, 'a/3d');
});

test('the 3D cartoon needs no paid model, and needs a character', () => {
  const db = loadDatabase();
  assert.deepEqual(neededSteps(kitWith()), ['script', 'voice']);
  assert.throws(() => createKit(db, { idea: 'The flour is finished', visualMode: 'cartoon-3d', characterIds: [] }, owner), /at least one character/);
});

test('every cartoon scene gets a set, a face and a prop, even when the script leaves them out', () => {
  const cast = getCharacters(loadDatabase()).filter((c) => c.id === 'char-meera');
  const made = normaliseContent({ ...content(), scenes: [{ ...content().scenes[0], stage: { place: 'moon', mood: 'joy' } }] } as never, [], cast, 'cartoon-3d');
  assert.deepEqual(made.scenes[0].stage, { place: 'kitchen', mood: 'joy', holds: 'empty box', app: false });
  const ride = guessStage({ spoken: 'आ रहा हूँ', subtitle: 'Aa raha hoon', direction: { action: 'A young man rides a scooter with a bag', shot: 'wide', camera: 'locked', emotion: 'excited', delivery: '' } });
  assert.deepEqual([ride.place, ride.mood, ride.holds], ['road', 'joy', 'bag']);
  assert.equal(normaliseContent(content() as never, [], cast).scenes[0].stage, undefined, 'other kinds are left as they were');
});

test('a trip to the market keeps its corner, its heavy bags and the person who is seen', async () => {
  const all = getCharacters(loadDatabase());
  const cast = ['char-chintu', 'char-dadi'].map((id) => all.find((c) => c.id === id)!);
  const scene = { ...content().scenes[0], characterId: 'char-chintu', productId: undefined };
  const made = normaliseContent({
    ...content(), scenes: [
      { ...scene, stage: { place: 'market', mood: 'worry', holds: 'bag and stick', spot: 'busy', onScreen: 'char-dadi', walk: true } },
      { ...scene, spoken: 'भीड़ ही भीड़', subtitle: 'Bheed hi bheed', direction: { ...scene.direction, action: 'He waits in a long queue in the crowded bazaar' } },
    ],
  } as never, [], cast, 'cartoon-3d');
  assert.deepEqual(made.scenes[0].stage, { place: 'market', mood: 'worry', holds: 'bag and stick', app: false, spot: 'busy', onScreen: 'char-dadi', walk: true });
  assert.equal(made.scenes[1].stage!.place, 'market', 'understood from the words');
  const job = await buildCartoonJob({ id: 'kit-2', content: made, characters: cast, products: [], voices: [], photos: new Map(), areas: [], folder: path.join(dir, 'job2') }) as { scenes: Array<{ who: string; on: string | null; other: string | null }> };
  assert.deepEqual([job.scenes[0].who, job.scenes[0].on, job.scenes[0].other], ['c0', 'c1', null], 'Chintu speaks, Dadi is seen, and nobody else stands in the way');
});

test('the film job holds the cast, the voice timing and only catalogue prices', async () => {
  const cast = getCharacters(loadDatabase()).filter((c) => c.id === 'char-meera');
  const photo = path.join(dir, 'p.png');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=orange:s=300x300', '-frames:v', '1', photo]);
  const made = normaliseContent(content() as never, [product() as never], cast, 'cartoon-3d');
  const folder = path.join(dir, 'job');
  const job = await buildCartoonJob({
    id: 'kit-1', content: made, characters: cast, products: [product() as never], voices: [tone(path.join(dir, 'l.wav'), 1)], photos: new Map([['p1', photo]]), areas: ['Sorana', 'Sarsawa'], folder,
  }) as { cast: Record<string, { outfit: string }>; scenes: Array<{ who: string; product: { price: number; file: string } }>; voice: Array<{ dur: number; env: number[] }>; end: { areas: string } };
  assert.equal(job.scenes[0].who, 'c0');
  assert.equal(job.scenes[0].product.price, 475);
  assert.ok(fs.existsSync(path.join(folder, job.scenes[0].product.file)) && fs.existsSync(path.join(folder, 's0.wav')));
  assert.equal(job.voice[0].env.length, 30);
  assert.equal(job.end.areas, 'Sorana • Sarsawa');
  assert.equal((toActor({ ...cast[0], gender: 'male', look: { ...cast[0].look, cap: true } }) as { style: string }).style, 'cap');
});

test('your own recording replaces the AI voice for that line, and can be taken back', async () => {
  const db = loadDatabase();
  const kit = kitWith({ assets: { scenes: [{}] } });
  kit.assets.renderKey = renderFingerprint(kit);
  const sound = `data:audio/webm;codecs=opus;base64,${fs.readFileSync(tone(path.join(dir, 'own.wav'), 2)).toString('base64')}`;
  await saveOwnVoice(db, kit, 0, sound);
  assert.ok(Math.abs(kit.assets.scenes[0].ownVoice!.seconds - 2) < 0.3);
  assert.deepEqual(neededSteps(kit), ['script'], 'no voice model is needed when every line is recorded');
  assert.equal(kit.status, 'SCRIPT_READY', 'the video must be made again');
  await removeOwnVoice(db, kit, 0);
  assert.equal(kit.assets.scenes[0].ownVoice, undefined);
  assert.equal(kit.status, 'AWAITING_APPROVAL', 'back to the version that was already made');
  await assert.rejects(saveOwnVoice(db, kit, 0, 'data:text/plain;base64,aGk='), /record again/);
  await assert.rejects(saveOwnVoice(db, kit, 0, 'data:audio/wav;base64,aGVsbG8='), /could not be read/);
  await assert.rejects(saveOwnVoice(db, kit, 9, sound), /no spoken line/);
});

test('a finished film waits for approval, and a changed price stops it', () => {
  const db = loadDatabase();
  db.products = [product() as never];
  const film = readyFilms().find((f) => f.id === 'mehmaan');
  assert.ok(film, 'the finished films are listed');
  const kit = createFilmKit(db, { filmId: 'mehmaan' }, owner);
  assert.equal(kit.status, 'AWAITING_APPROVAL');
  assert.ok(kit.contentHash && kit.assets.reelFile);
  assert.deepEqual(findCatalogueChanges(db, kit), []);
  db.products[0].price = 480;
  assert.match(findCatalogueChanges(db, kit)[0], /now costs ₹480/);
});

test('an upload must be a real video of a sensible length', async () => {
  await assert.rejects(acceptUpload(Readable.from([Buffer.from('not a video')])), /could not be read as a video/);
  const file = path.join(dir, 'v.mp4');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=s=320x240:d=4', '-pix_fmt', 'yuv420p', file]);
  const { uploadId, seconds } = await acceptUpload(fs.createReadStream(file));
  assert.ok(Math.abs(seconds - 4) < 0.2);
  assert.throws(() => createFilmKit(loadDatabase(), { uploadId, about: 'short' }, owner), /what the video shows/);
  assert.throws(() => createFilmKit(loadDatabase(), { uploadId: '../../etc/passwd', about: 'A long enough description' }, owner), /upload your video again/);
});

test('a scene can explain the app, and only with walk-throughs the film engine knows', async () => {
  const { DEMOS } = await import('../server/cartoonReel.ts');
  const engine = fs.readFileSync(path.join(import.meta.dirname, '../films/auto/app-demo.js'), 'utf8');
  for (const id of DEMOS) assert.match(engine, new RegExp(`^  '?${id}'?: \\{ stay: `, 'm'), `${id} can be drawn`);
  for (const [, name] of engine.matchAll(/'(list-(?:home|empty|typed|speak|found|added))'/g)) assert.ok(fs.existsSync(path.join(import.meta.dirname, `../films/app-screens/${name}.png`)), `${name} is a real screenshot`);
  const cast = getCharacters(loadDatabase()).filter((c) => c.id === 'char-meera'), scene = content().scenes[0];
  const made = normaliseContent({ ...content(), scenes: [{ ...scene, stage: { demo: 'list-add' } }, { ...scene, stage: { demo: 'none' } }] } as never, [], cast, 'cartoon-3d');
  assert.deepEqual(made.scenes.map((s) => s.stage!.demo), ['list-add', undefined]);
});
