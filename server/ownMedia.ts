import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { KitError, fingerprint, getKits, invalidateApproval, isBusy, refreshPlan, renderFingerprint, runInBackground, touch } from './autopilot.ts';
import { describeBrand } from './brandBrain.ts';
import { findProblems, normaliseContent } from './kitScript.ts';
import { probeSeconds } from './mediaModels.ts';
import { choiceForTask, getModelChoices } from './modelCatalog.ts';
import { CAPTION_PLAYBOOK, HONESTY_RULES, LANGUAGE_RULES } from './playbook.ts';
import { MEDIA_DIR } from './reelRenderer.ts';
import { appendAuditLog, loadDatabase, saveDatabase } from './store.ts';
import { writeJson } from './textEngine.ts';
import type { KitContent, LanguageOption, MarketingKit, StudioDatabase } from './types.ts';
import { polishVoice } from './voiceLocal.ts';

/* What the owner brings: a recording of their own voice, or a video that is already finished. */

const execFileAsync = promisify(execFile);
const rel = (kit: MarketingKit, name: string) => path.join(kit.id, name);
const abs = (name: string) => path.join(MEDIA_DIR, name);

/* ---- Own voice ---- */

const MAX_LINE_SECONDS = 30;

/** Cleans one recorded line and uses it instead of the AI voice for that scene. */
export async function saveOwnVoice(db: StudioDatabase, kit: MarketingKit, scene: number, dataUrl: string): Promise<void> {
  if (isBusy(kit)) throw new KitError('Wait until the current step is finished.', 409);
  const line = kit.content?.scenes[scene];
  if (!line || !kit.formats.includes('reel')) throw new KitError('That scene has no spoken line.', 404);
  const match = /^data:(?:audio|video)\/[\w.+-]+(?:;[^,]*)?;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw new KitError('Please record again, or choose a sound file such as MP3, M4A or WAV.');
  const sound = Buffer.from(match[1], 'base64');
  const name = rel(kit, `own-${scene}-${crypto.createHash('sha256').update(sound).digest('hex').slice(0, 10)}.wav`);
  fs.mkdirSync(path.dirname(abs(name)), { recursive: true });
  const raw = `${abs(name)}.raw`;
  const clean = `${abs(name)}.clean.wav`;
  fs.writeFileSync(raw, sound);
  try {
    // A phone recording has room noise and low rumble. Both are lowered before the loudness is evened out.
    await execFileAsync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-vn', '-t', String(MAX_LINE_SECONDS + 1), '-af', 'highpass=f=80,afftdn=nr=10', '-ar', '24000', '-ac', '1', clean])
      .catch(() => { throw new KitError('That file could not be read as sound.'); });
    await polishVoice(clean, abs(name));
  } finally {
    fs.rmSync(raw, { force: true });
    fs.rmSync(clean, { force: true });
  }
  const seconds = await probeSeconds(abs(name)).catch(() => 0);
  if (!(seconds >= 0.4) || seconds > MAX_LINE_SECONDS) {
    fs.rmSync(abs(name), { force: true });
    throw new KitError(seconds > MAX_LINE_SECONDS ? `Keep each line under ${MAX_LINE_SECONDS} seconds.` : 'Nothing could be heard in that recording. Check the microphone and try again.');
  }
  while (kit.assets.scenes.length <= scene) kit.assets.scenes.push({});
  const before = kit.assets.scenes[scene].ownVoice;
  if (before && before.file !== name) fs.rmSync(abs(before.file), { force: true });
  kit.assets.scenes[scene].ownVoice = { file: name, text: line.spoken, seconds };
  await refreshPlan(db, kit);
  invalidateApproval(kit);
}

export interface Pause { at: number; length: number }

/**
 * Decides where one long recording is cut into scenes. Each cut is placed in a real pause, as close as possible
 * to where the written lines say it should be. Where the speaker did not pause, the expected moment is used.
 */
export function chooseCuts(total: number, weights: number[], pauses: Pause[]): number[] {
  const n = weights.length;
  if (n < 2) return [];
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  const ideal: number[] = [];
  weights.slice(0, -1).reduce((at, w) => {
    ideal.push(((at + w) / sum) * total);
    return at + w;
  }, 0);
  // Every expected moment is also a possible cut, but a costly one, so real pauses win when there are enough.
  const spots = [...pauses.map((p) => ({ at: p.at, cost: -Math.min(1.2, p.length) })), ...ideal.map((at) => ({ at, cost: 1.5 }))]
    .filter((p) => p.at > 0.2 && p.at < total - 0.2).sort((a, b) => a.at - b.at);
  const scale = total / n;
  const best = ideal.map(() => spots.map(() => ({ cost: Infinity, from: -1 })));
  ideal.forEach((want, k) => spots.forEach((s, j) => {
    const here = s.cost + ((s.at - want) / scale) ** 2 * 3;
    if (k === 0) {
      best[k][j] = { cost: here, from: -1 };
      return;
    }
    for (let i = 0; i < j; i++) {
      const cost = best[k - 1][i].cost + here;
      if (s.at - spots[i].at >= 0.4 && cost < best[k][j].cost) best[k][j] = { cost, from: i };
    }
  }));
  let j = best[n - 2].reduce((m, b, i) => (b.cost < best[n - 2][m].cost ? i : m), 0);
  if (!Number.isFinite(best[n - 2][j]?.cost ?? Infinity)) return ideal;
  const cuts: number[] = [];
  for (let k = n - 2; k >= 0; k--) {
    cuts.unshift(spots[j].at);
    j = best[k][j].from;
  }
  return cuts;
}

/** One recording of the whole film, spoken in order, becomes the owner's voice for every scene. */
export async function saveWholeVoice(db: StudioDatabase, kit: MarketingKit, dataUrl: string): Promise<void> {
  if (isBusy(kit)) throw new KitError('Wait until the current step is finished.', 409);
  const scenes = kit.content?.scenes || [];
  if (!scenes.length || !kit.formats.includes('reel')) throw new KitError('Write the script first.');
  const match = /^data:(?:audio|video)\/[\w.+-]+(?:;[^,]*)?;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw new KitError('Please record again, or choose a sound file such as MP3, M4A or WAV.');
  const folder = abs(kit.id);
  fs.mkdirSync(folder, { recursive: true });
  const raw = path.join(folder, 'whole.raw');
  const clean = path.join(folder, 'whole.wav');
  fs.writeFileSync(raw, Buffer.from(match[1], 'base64'));
  try {
    await execFileAsync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-vn', '-t', '180', '-af', 'highpass=f=80,afftdn=nr=10,silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-16:TP=-1.5', '-ar', '24000', '-ac', '1', clean])
      .catch(() => { throw new KitError('That file could not be read as sound.'); });
    const total = await probeSeconds(clean).catch(() => 0);
    if (!(total >= scenes.length * 0.6)) throw new KitError(`That recording is too short for ${scenes.length} scenes. Read every line, one after another.`);
    const { stderr } = await execFileAsync('ffmpeg', ['-hide_banner', '-i', clean, '-af', 'silencedetect=n=-34dB:d=0.18', '-f', 'null', '-']);
    const starts = [...stderr.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]));
    const ends = [...stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
    const pauses = starts.flatMap((s, i) => (ends[i] ? [{ at: (s + ends[i]) / 2, length: ends[i] - s }] : []));
    const cuts = [0, ...chooseCuts(total, scenes.map((s) => s.spoken.length + 4), pauses), total];
    const tag = crypto.createHash('sha256').update(fs.readFileSync(clean)).digest('hex').slice(0, 10);
    while (kit.assets.scenes.length < scenes.length) kit.assets.scenes.push({});
    for (let i = 0; i < scenes.length; i++) {
      const name = rel(kit, `own-${i}-${tag}.wav`);
      const part = `${abs(name)}.part.wav`;
      await execFileAsync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(cuts[i]), '-to', String(cuts[i + 1]), '-i', clean, '-ar', '24000', '-ac', '1', part]);
      await polishVoice(part, abs(name));
      fs.rmSync(part, { force: true });
      const before = kit.assets.scenes[i].ownVoice;
      if (before && before.file !== name) fs.rmSync(abs(before.file), { force: true });
      const seconds = await probeSeconds(abs(name)).catch(() => 0);
      if (!(seconds >= 0.3)) throw new KitError(`The line of scene ${i + 1} could not be found. Leave a short pause between the lines, or record it on its own.`);
      kit.assets.scenes[i].ownVoice = { file: name, text: scenes[i].spoken, seconds };
    }
  } finally {
    fs.rmSync(raw, { force: true });
    fs.rmSync(clean, { force: true });
  }
  await refreshPlan(db, kit);
  invalidateApproval(kit);
}

export async function removeOwnVoice(db: StudioDatabase, kit: MarketingKit, scene: number): Promise<void> {
  if (isBusy(kit)) throw new KitError('Wait until the current step is finished.', 409);
  const own = kit.assets.scenes[scene]?.ownVoice;
  if (!own) return;
  fs.rmSync(abs(own.file), { force: true });
  delete kit.assets.scenes[scene].ownVoice;
  await refreshPlan(db, kit);
  invalidateApproval(kit);
}

/* ---- Finished films ---- */

const SAMPLES = path.resolve(import.meta.dirname, '../samples');

interface ReadyFilm {
  id: string;
  title: string;
  about: string;
  file: string;
  caption: string;
  hashtags: string[];
  whatsappMessage: string;
  /** Prices that are spoken or shown in the film. They are checked against the catalogue before it is posted. */
  prices: Array<{ name: string; unit: string; price: number }>;
}

export function readyFilms(): ReadyFilm[] {
  const list = path.join(SAMPLES, 'films.json');
  if (!fs.existsSync(list)) return [];
  return (JSON.parse(fs.readFileSync(list, 'utf-8')) as ReadyFilm[]).filter((f) => fs.existsSync(path.join(SAMPLES, f.file)));
}

export const readyFilmFile = (id: string) => {
  const film = readyFilms().find((f) => f.id === id);
  return film ? path.join(SAMPLES, film.file) : undefined;
};

const UPLOADS = path.join(MEDIA_DIR, 'uploads');
const MAX_UPLOAD = 600 * 1024 * 1024;
const uploadFile = (id: string) => (/^[0-9a-f-]{36}$/.test(id) ? path.join(UPLOADS, id) : '');

/** Keeps an uploaded video until a piece is made from it. Files nobody used are cleared after a day. */
export async function acceptUpload(body: Readable): Promise<{ uploadId: string; seconds: number }> {
  fs.mkdirSync(UPLOADS, { recursive: true });
  for (const f of fs.readdirSync(UPLOADS)) {
    const old = path.join(UPLOADS, f);
    if (Date.now() - fs.statSync(old).mtimeMs > 24 * 3_600_000) fs.rmSync(old, { force: true });
  }
  const uploadId = crypto.randomUUID();
  const file = uploadFile(uploadId);
  let size = 0;
  const limit = new Transform({
    transform(chunk, _enc, done) {
      size += chunk.length;
      done(size > MAX_UPLOAD ? new KitError('That video is larger than 600 MB.') : null, chunk);
    },
  });
  try {
    await pipeline(body, limit, fs.createWriteStream(file));
    const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width', '-of', 'csv=p=0', file])
      .catch(() => ({ stdout: '' }));
    if (!parseInt(stdout, 10)) throw new KitError('That file could not be read as a video.');
    const seconds = await probeSeconds(file);
    if (!(seconds >= 3 && seconds <= 180)) throw new KitError('Use a video between 3 seconds and 3 minutes long.');
    return { uploadId, seconds };
  } catch (err) {
    fs.rmSync(file, { force: true });
    throw err;
  }
}

/** Makes any video fit a phone screen. Wide videos sit on a soft, blurred copy of themselves instead of black bars. */
async function toReel(source: string, out: string): Promise<void> {
  const hasSound = (await execFileAsync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', source])).stdout.includes('audio');
  const part = `${out}.part.mp4`;
  await execFileAsync('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', source, ...(hasSound ? [] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']),
    '-filter_complex',
    '[0:v]split[a][b];[a]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,gblur=12,scale=1080:1920,eq=brightness=-0.12[bg];[b]scale=1080:1920:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,fps=30,format=yuv420p[v]',
    '-map', '[v]', '-map', hasSound ? '0:a:0' : '1:a', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', ...(hasSound ? ['-af', 'loudnorm=I=-14:TP=-1.2:LRA=11'] : ['-shortest']),
    '-ar', '48000', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', part,
  ], { timeout: 20 * 60_000 });
  fs.renameSync(part, out);
}

async function writeFilmWords(db: StudioDatabase, kit: MarketingKit, note = ''): Promise<void> {
  const text = (description: string) => ({ type: 'string', description });
  const props = {
    title: text('Short internal name'), caption: text('Instagram and Facebook caption without hashtags'),
    hashtags: { type: 'array', items: text('One hashtag starting with #') }, whatsappMessage: text('A friendly WhatsApp message of 25 to 50 words'),
  };
  const products = db.products.filter((p) => kit.productIds.includes(p.id));
  const { data, model, costInr } = await writeJson<Partial<KitContent>>(db, kit.models.script, {
    system: `You write the words that go with a small local shop's videos.\n\n${describeBrand(db)}\n\n${CAPTION_PLAYBOOK}\n\n${HONESTY_RULES}\n\n# Language\n${LANGUAGE_RULES[kit.language]}`,
    prompt: `A finished video is ready to be posted. You cannot see it. The owner says it shows this:\n${kit.idea}\n\nWrite the caption, hashtags and WhatsApp message for it. Do not describe anything the owner did not mention.${note ? `\n\nThe owner read the words below and asks for this change: "${note}"\n${JSON.stringify({ caption: kit.content?.caption, whatsappMessage: kit.content?.whatsappMessage })}` : ''}`,
    schema: { type: 'object', properties: props, required: Object.keys(props), additionalProperties: false },
  });
  kit.content = normaliseContent({ ...kit.content, ...data }, products, [], 'own-film');
  kit.engine = model;
  kit.cost.spentInr = Number((kit.cost.spentInr + costInr).toFixed(2));
  kit.issues = findProblems(db, kit, kit.content, products);
}

async function prepareFilm(kit: MarketingKit, note = ''): Promise<void> {
  const reel = rel(kit, 'reel.mp4');
  if (!fs.existsSync(abs(reel))) {
    touch(kit, { progress: 15, message: 'Fitting your video to a phone screen...' });
    await toReel(abs(rel(kit, 'source')), abs(reel));
    fs.rmSync(abs(rel(kit, 'source')), { force: true });
  }
  Object.assign(kit.assets, { reelFile: reel, reelDurationSec: await probeSeconds(abs(reel)) });
  touch(kit, { progress: 70, message: 'Writing the words that go with it...' });
  await writeFilmWords(loadDatabase(), kit, note);
  kit.assets.renderKey = renderFingerprint(kit);
  invalidateApproval(kit);
}

export interface NewFilm {
  /** One of the studio's finished films, or a video uploaded just before. */
  filmId?: string;
  uploadId?: string;
  about?: string;
  language?: LanguageOption;
}

/** A finished video becomes a piece like any other: it gets its words, waits for approval and can be scheduled. */
export function createFilmKit(db: StudioDatabase, input: NewFilm, actor: { name: string; role: string }): MarketingKit {
  const ready = readyFilms().find((f) => f.id === input.filmId);
  const upload = input.uploadId ? uploadFile(input.uploadId) : '';
  if (!ready && !(upload && fs.existsSync(upload))) throw new KitError('Choose a film, or upload your video again.', 404);
  const about = String(ready?.about || input.about || '').trim().slice(0, 2000);
  if (about.length < 10) throw new KitError('Say in a sentence what the video shows, so the caption fits it.');
  const at = new Date().toISOString();
  const plain = (t: string) => t.toLowerCase().replace(/\s+/g, '');
  const found = (ready?.prices || []).map((p) => ({ ...p, product: db.products.find((x) => plain(x.name) === plain(p.name) && plain(x.unit) === plain(p.unit)) }));
  const kit: MarketingKit = {
    id: `kit-${crypto.randomUUID().slice(0, 8)}`, idea: about, source: 'film',
    language: (['Hindi', 'Hinglish', 'English'] as const).find((l) => l === input.language) || 'Hinglish',
    formats: ['reel'], characterIds: [], productIds: found.flatMap((f) => f.product?.id || []), visualMode: 'own-film', visualStyle: '3d-animated',
    status: 'WRITING', progress: 5, message: 'Preparing your video...', models: structuredClone({ ...getModelChoices(db), script: choiceForTask(db, 'film') }), prompts: [], readiness: [],
    cost: { lines: [], approvedInr: 0, spentInr: 0 }, issues: [], notes: [],
    // The price shown in the film, not today's: a price change must stop the post.
    priceSnapshot: Object.fromEntries(found.flatMap((f) => (f.product ? [[f.product.id, f.price]] : []))),
    assets: { scenes: [] }, targets: [], deliveries: [], aiDisclosure: Boolean(ready), feedback: [], createdAt: at, updatedAt: at,
  };
  fs.mkdirSync(abs(kit.id), { recursive: true });
  getKits(db).unshift(kit);
  appendAuditLog(db, { actor: actor.name, role: actor.role, action: 'KIT_CREATED', details: ready ? `Prepared the film "${ready.title}".` : 'Prepared an uploaded video.' });
  if (ready) {
    fs.copyFileSync(path.join(SAMPLES, ready.file), abs(rel(kit, 'reel.mp4')));
    kit.content = normaliseContent(ready, db.products.filter((p) => kit.productIds.includes(p.id)), [], 'own-film');
    kit.notes = found.filter((f) => !f.product).map((f) => `The film shows ${f.name} (${f.unit}) for ₹${f.price}, which is not in your catalogue. Check that price yourself.`);
    kit.assets.reelFile = rel(kit, 'reel.mp4');
    kit.assets.renderKey = renderFingerprint(kit);
    kit.contentHash = fingerprint(kit);
    touch(kit, { status: 'AWAITING_APPROVAL', progress: 100, message: 'Ready for you to check.' });
  } else {
    fs.renameSync(upload, abs(rel(kit, 'source')));
    saveDatabase(db);
    runInBackground(kit, 'FAILED', () => prepareFilm(kit));
  }
  return kit;
}

/** Used by "Try again" and by "Ask for a change". */
export function redoFilmWords(kit: MarketingKit, note = ''): void {
  if (isBusy(kit)) throw new KitError('Wait until the current step is finished.', 409);
  touch(kit, { status: 'WRITING', progress: 5, message: 'Writing the words that go with it...', error: undefined, approvedHash: undefined, contentHash: undefined, scheduledAtUtc: undefined });
  runInBackground(kit, 'FAILED', () => prepareFilm(kit, note.trim().slice(0, 1000)));
}
