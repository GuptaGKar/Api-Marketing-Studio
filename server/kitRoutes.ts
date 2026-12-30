import fs from 'node:fs';
import path from 'node:path';
import { Router, type NextFunction, type Response } from 'express';
import { requireRole, requireStudioAuth, rateLimit, type AuthenticatedRequest } from './auth.ts';
import {
  KitError, addLesson, createKit, deleteKit, editKit, findKit, getKits, plannedInr, rateKit, retakeScene, retryKit, rewriteScript,
  startProduction, stepInr, switchModels, type NewKit, type ProductionStep,
} from './autopilot.ts';
import { getBrain, listSampleContacts } from './brandBrain.ts';
import { HAIR_STYLES, KINDS, KIND_STYLE, OUTFIT_STYLES, ensureCharacterArt, getCharacters, normaliseCharacter, saveCharacterImage } from './characters.ts';
import { approveKit, cancelSchedule, listTargets, publishDueKits, type Approval } from './delivery.ts';
import { suggestStories, writeStory } from './ideas.ts';
import { adviseModels, type AdviceRequest } from './advisor.ts';
import { estimateReel } from './estimate.ts';
import { helpFilm, listHelp } from './helpTopics.ts';
import { estimateClipInr, makeSceneImage, speakLines, videoQualities, videoQuality, voiceFor } from './mediaModels.ts';
import { buildMetaAuthUrl, currentMetaState, getBaseUrl, getMetaOAuthConfig, selectMetaPage } from './metaConnector.ts';
import { MODEL_TASKS, choiceForTask, choicesFor, findModel, getModelChoices, listModels, offered, pricedFor, suggestedFor } from './modelCatalog.ts';
import { acceptUpload, createFilmKit, readyFilmFile, readyFilms, redoFilmWords, removeOwnVoice, saveOwnVoice, saveWholeVoice, type NewFilm } from './ownMedia.ts';
import { describeCharacter } from './promptForge.ts';
import { howPicturesArePublic } from './publisher.ts';
import { readinessScore } from './readiness.ts';
import { MEDIA_DIR } from './reelRenderer.ts';
import { STUDIO_KEYS, describeStudioKeys, saveStudioKey, type StudioKey } from './secrets.ts';
import { TYPICAL_REEL, modelsForStyle, styleFit, suggestedModel } from './styleGuide.ts';
import { cartoonProblem } from './cartoonReel.ts';
import { appendAuditLog, loadDatabase, posterFingerprint, recomputeCampaignHash, saveDatabase } from './store.ts';
import { writeJson } from './textEngine.ts';
import type { BrandBrain, MarketingKit, ModelChoice, ModelStep, StudioCharacter, StudioDatabase, VisualStyle } from './types.ts';
import { LOCAL_VOICES, isLocalVoiceReady } from './voiceLocal.ts';
import { approveWeek, closeWeek, editWeek, makeWeek, planWeek, type WeekApproval } from './week.ts';
import { getWeekly, runWeeklyAutopilot } from './weekly.ts';
import { getWhatsAppStatus, maskPhone, normalisePhone, publicContacts } from './whatsapp.ts';

export const kitRoutes = Router();
const owner = requireRole(['owner', 'admin']);
const STEPS: ModelStep[] = ['script', 'image', 'video', 'voice'];
const STYLES: VisualStyle[] = ['3d-animated', 'real-photo', 'flat-illustration'];

type Handler = (req: AuthenticatedRequest, res: Response) => unknown;

/** Turns thrown errors into a message the owner can read. */
const safe = (fn: Handler) => async (req: AuthenticatedRequest, res: Response, _next: NextFunction) => {
  try {
    await fn(req, res);
  } catch (err) {
    const status = err instanceof KitError ? err.status : 400;
    if (!(err instanceof KitError)) console.error(`${req.method} ${req.path}:`, err);
    if (!res.headersSent) res.status(status).json({ error: err instanceof Error ? err.message : 'Something went wrong.' });
  }
};

const actor = (req: AuthenticatedRequest) => ({ name: req.studioSession!.name, role: req.studioSession!.role });
const lines = (v: unknown, max = 30) => (Array.isArray(v) ? v : []).map((x) => String(x).trim().slice(0, 300)).filter(Boolean).slice(0, max);

const view = (kit: MarketingKit) => {
  const db = loadDatabase();
  // Job addresses and contact ids are internal.
  const { assets, deliveries, ...rest } = kit;
  return {
    ...rest,
    assets: { ...assets, scenes: assets.scenes.map(({ clipJob, ...s }) => ({ ...s, waiting: Boolean(clipJob) })) },
    deliveries: deliveries.map(({ sentTo: _ids, ...d }) => d),
    plannedInr: plannedInr(kit),
    stepInr: { frames: stepInr(kit, 'frames'), voice: stepInr(kit, 'voice'), film: stepInr(kit, 'film') },
    score: readinessScore(kit.readiness),
    options: listTargets(db, kit),
  };
};

kitRoutes.use(requireStudioAuth);

/* ---- Overview ---- */

kitRoutes.get('/autopilot', safe((_req, res) => {
  const db = loadDatabase();
  res.json({
    kits: getKits(db).map(view),
    brain: getBrain(db),
    sampleContacts: listSampleContacts(db),
    characters: getCharacters(db).map((c) => ({ ...c, description: describeCharacter(c) })),
    choices: getModelChoices(db),
    lessons: db.promptLessons || [],
    weekly: getWeekly(db),
    week: db.weekPlan || null,
    localVoices: LOCAL_VOICES,
    localVoiceReady: isLocalVoiceReady(),
    cartoonProblem: cartoonProblem(),
    films: readyFilms().map(({ id, title, about }) => ({ id, title, about })),
    looks: { hairStyles: HAIR_STYLES, outfitStyles: OUTFIT_STYLES },
  });
}));

/* ---- Kits ---- */

/** Checks a picked picture or video model against the live list, and against the kind of video it must make. */
async function checkedModels(db: StudioDatabase, style: VisualStyle, wanted: unknown): Promise<NonNullable<NewKit['models']>> {
  const out: NonNullable<NewKit['models']> = {};
  for (const step of ['image', 'video'] as const) {
    const w = (wanted as NewKit['models'])?.[step];
    if (!w?.model) continue;
    const found = (await listModels(db, step)).find((m) => m.provider === w.provider && m.model === w.model);
    if (!found) throw new KitError('One of the chosen models is no longer offered. Pick another.');
    const fit = styleFit(step, style, found);
    if (fit.level === 'unable') throw new KitError(`${found.name} cannot be used here. ${fit.why}`);
    if (step === 'video' && w.quality && !found.video?.supportedResolutions.includes(w.quality)) throw new KitError(`${found.name} does not offer ${String(w.quality).slice(0, 12)}. Pick another quality.`);
    out[step] = { provider: found.provider, model: found.model, ...(step === 'video' && w.quality ? { quality: w.quality } : {}) };
  }
  for (const step of ['script', 'voice'] as const) {
    const w = (wanted as NewKit['models'])?.[step];
    if (!w?.provider) continue;
    const found = (await listModels(db, step)).find((m) => m.provider === w.provider && m.model === String(w.model || ''));
    if (!found) throw new KitError('One of the chosen models is no longer offered. Pick another.');
    out[step] = { provider: found.provider, model: found.model };
  }
  return out;
}

/** The next piece of the same kind starts with the same models. */
function rememberModels(db: StudioDatabase, style: VisualStyle, { image, video }: NonNullable<NewKit['models']>): void {
  const models = { ...(image ? { image } : {}), ...(video ? { video } : {}) };
  if (!Object.keys(models).length) return;
  db.modelsByStyle = { ...db.modelsByStyle, [style]: { ...db.modelsByStyle?.[style], ...models } };
  saveDatabase(db);
}

kitRoutes.post('/kits', rateLimit(20, 60_000), safe(async (req, res) => {
  const db = loadDatabase();
  const input = (req.body || {}) as NewKit;
  const style = STYLES.find((s) => s === input.visualStyle) || 'real-photo';
  const paid = input.visualMode === 'ai-video' || input.visualMode === 'ai-images';
  const models = await checkedModels(db, style, paid ? input.models : { script: input.models?.script, voice: input.models?.voice });
  const kit = createKit(db, { ...input, models }, actor(req));
  rememberModels(db, style, models);
  res.json({ kit: view(kit) });
}));

/** What a reel with these choices costs, before anything is written. */
kitRoutes.post('/estimate', safe(async (req, res) => {
  const db = loadDatabase();
  const input = (req.body || {}) as NewKit;
  const style = STYLES.find((s) => s === input.visualStyle) || 'real-photo';
  res.json(await estimateReel(db, { ...input, visualStyle: style, models: await checkedModels(db, style, input.models) }));
}));

/** Three or four little stories to choose from, so nobody has to start from an empty page. */
kitRoutes.post('/stories', rateLimit(10, 60_000), safe(async (req, res) => {
  const count = Math.min(4, Math.max(1, Number(req.body?.count) || 4));
  const stories = await suggestStories(loadDatabase(), { count, hint: String(req.body?.hint || ''), characterIds: lines(req.body?.characterIds, 3) });
  if (!stories.length) throw new KitError('No story came back. Please try again.');
  res.json({ stories });
}));

/** A rough idea, typed or spoken, becomes a full little story. */
kitRoutes.post('/story', rateLimit(10, 60_000), safe(async (req, res) => {
  const idea = String(req.body?.idea || '');
  if (idea.trim().length < 5) throw new KitError('Say in a few words what the film is about.');
  res.json(await writeStory(loadDatabase(), { idea, characterIds: lines(req.body?.characterIds, 3), productIds: lines(req.body?.productIds, 4), lengthSec: Number(req.body?.lengthSec) || undefined }));
}));

/** Which models suit this story, and what each choice costs. */
kitRoutes.post('/advise', rateLimit(10, 60_000), safe(async (req, res) => {
  const b = (req.body || {}) as Partial<AdviceRequest>;
  if (String(b.story || '').trim().length < 10) throw new KitError('Write the story first, so the advice fits it.');
  res.json({ advice: await adviseModels(loadDatabase(), { story: String(b.story), wish: String(b.wish || ''), style: STYLES.find((s) => s === b.style), lengthSec: Number(b.lengthSec) || undefined, characters: Number(b.characters) || undefined }) });
}));

/* ---- Finished films and uploads ---- */

kitRoutes.get('/films/:id/video', safe((req, res) => {
  const file = readyFilmFile(req.params.id);
  if (!file) throw new KitError('That film is not here.', 404);
  res.sendFile(file);
}));
kitRoutes.post('/films/upload', rateLimit(10, 60_000), safe(async (req, res) => {
  if (!/^(video\/|application\/octet-stream)/.test(req.headers['content-type'] || '')) throw new KitError('Choose a video file.');
  res.json(await acceptUpload(req));
}));
kitRoutes.post('/films', rateLimit(10, 60_000), safe((req, res) => {
  res.json({ kit: view(createFilmKit(loadDatabase(), (req.body || {}) as NewFilm, actor(req))) });
}));

const withKit = (fn: (kit: MarketingKit, req: AuthenticatedRequest) => unknown) =>
  safe(async (req, res) => {
    const kit = findKit(loadDatabase(), req.params.id);
    await fn(kit, req);
    res.json({ kit: view(kit) });
  });

kitRoutes.get('/kits/:id', withKit(() => undefined));
kitRoutes.put('/kits/:id', withKit((kit, req) => editKit(loadDatabase(), kit, req.body || {})));
kitRoutes.post('/kits/:id/make', withKit((kit, req) => {
  const approved = Number(req.body?.approvedInr) || 0;
  if (approved > 0 && !['owner', 'admin'].includes(req.studioSession!.role)) throw new KitError('Only the owner can approve spending.', 403);
  const step = (['frames', 'voice', 'film'] as ProductionStep[]).find((s) => s === req.body?.step) || 'film';
  startProduction(loadDatabase(), kit, approved, step);
}));
kitRoutes.post('/kits/:id/rewrite', rateLimit(20, 60_000), withKit((kit, req) => {
  const note = String(req.body?.note || '');
  if (kit.visualMode !== 'own-film') return rewriteScript(loadDatabase(), kit, note, Boolean(req.body?.remember));
  if (!note.trim()) throw new KitError('Write what should be different.');
  if (req.body?.remember) addLesson(loadDatabase(), { step: 'script', model: '', verdict: 'keep', text: note });
  redoFilmWords(kit, note);
}));
kitRoutes.post('/kits/:id/retake', withKit((kit, req) =>
  retakeScene(loadDatabase(), kit, Number(req.body?.sceneIndex ?? 0), req.body?.step === 'video' ? 'video' : 'image', String(req.body?.note || ''), Boolean(req.body?.remember))
));
kitRoutes.post('/kits/:id/rate', withKit((kit, req) => rateKit(loadDatabase(), kit, req.body?.verdict === 'avoid' ? 'avoid' : 'keep', String(req.body?.note || ''))));
kitRoutes.post('/kits/:id/switch-models', withKit(async (kit, req) => {
  const db = loadDatabase();
  const models = await checkedModels(db, kit.visualStyle, req.body?.models);
  await switchModels(db, kit, models);
  rememberModels(db, kit.visualStyle, models);
}));
kitRoutes.post('/kits/:id/retry', withKit((kit) => (kit.visualMode === 'own-film' ? redoFilmWords(kit) : retryKit(loadDatabase(), kit))));
kitRoutes.post('/kits/:id/voiceover', rateLimit(10, 60_000), withKit((kit, req) => saveWholeVoice(loadDatabase(), kit, String(req.body?.dataUrl || ''))));
kitRoutes.post('/kits/:id/voice/:scene', withKit((kit, req) => saveOwnVoice(loadDatabase(), kit, Number(req.params.scene), String(req.body?.dataUrl || ''))));
kitRoutes.delete('/kits/:id/voice/:scene', withKit((kit, req) => removeOwnVoice(loadDatabase(), kit, Number(req.params.scene))));
kitRoutes.post('/kits/:id/approve', owner, withKit((kit, req) => {
  approveKit(loadDatabase(), kit, (req.body || {}) as Approval, actor(req));
  if (!kit.scheduledAtUtc) void publishDueKits();
}));
kitRoutes.post('/kits/:id/cancel', owner, withKit((kit, req) => cancelSchedule(loadDatabase(), kit, actor(req))));
kitRoutes.delete('/kits/:id', safe((req, res) => {
  const db = loadDatabase();
  deleteKit(db, findKit(db, req.params.id));
  res.json({ ok: true });
}));

kitRoutes.get('/kits/:id/file/:kind', safe((req, res) => {
  const { assets, content } = findKit(loadDatabase(), req.params.id);
  const scene = /^scene-(\d+)$/.exec(req.params.kind);
  const clip = /^clip-(\d+)$/.exec(req.params.kind);
  const voice = /^voice-(\d+)$/.exec(req.params.kind);
  const preview = /^preview-(\d+)$/.exec(req.params.kind);
  const name = scene ? assets.scenes[Number(scene[1])]?.image
    : preview ? assets.scenes[Number(preview[1])]?.preview
    : clip ? assets.scenes[Number(clip[1])]?.clip
      : voice ? assets.scenes[Number(voice[1])]?.ownVoice?.file || path.join(req.params.id, `line-${Number(voice[1])}.wav`)
      : ({ reel: assets.reelFile, post: assets.postFile, story: assets.storyFile, sheet: assets.sheet?.file } as Record<string, string | undefined>)[req.params.kind];
  const full = name ? path.join(MEDIA_DIR, name) : '';
  if (!full || !fs.existsSync(full)) throw new KitError('That file has not been made yet.', 404);
  if (req.query.download) {
    const slug = (content?.title || 'balaji').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').slice(0, 50);
    res.attachment(`${slug}-${req.params.kind}${path.extname(full)}`);
  }
  res.setHeader('Cache-Control', 'private, no-cache');
  res.sendFile(full);
}));

/* ---- Guide ---- */

const SAMPLES = path.resolve(import.meta.dirname, '../samples');
const GUIDES = [
  { id: 'first-post', title: 'Your first post', about: 'From opening the studio to Instagram.' },
  { id: 'studio-guide', title: 'Full tour', about: 'Every page, from a new character to weekly drafts.' },
];
kitRoutes.get('/guides', safe((_req, res) => {
  const read = (id: string) => (fs.existsSync(path.join(SAMPLES, `${id}.json`)) ? JSON.parse(fs.readFileSync(path.join(SAMPLES, `${id}.json`), 'utf-8')) : []);
  res.json({ guides: GUIDES.filter((g) => fs.existsSync(path.join(SAMPLES, `${g.id}.mp4`))).map((g) => ({ ...g, chapters: read(g.id) })) });
}));
kitRoutes.get('/guides/:id/video', safe((req, res) => {
  const guide = GUIDES.find((g) => g.id === req.params.id);
  const file = guide && path.join(SAMPLES, `${guide.id}.mp4`);
  if (!file || !fs.existsSync(file)) throw new KitError('That video is not here.', 404);
  res.sendFile(file);
}));

kitRoutes.get('/help', safe((_req, res) => res.json({ topics: listHelp() })));
kitRoutes.get('/help/:id/video', safe((req, res) => {
  const file = helpFilm(req.params.id);
  if (!file) throw new KitError('That video is not here.', 404);
  res.sendFile(file);
}));

/* ---- Business memory ---- */

kitRoutes.put('/brain', owner, safe((req, res) => {
  const db = loadDatabase();
  const brain = getBrain(db);
  const { brain: b = {}, contacts } = (req.body || {}) as { brain?: Partial<BrandBrain>; contacts?: Record<string, string> & { areas?: string[] } };
  const text = (v: unknown, old: string, max = 1500) => (typeof v === 'string' ? v.trim().slice(0, max) : old);
  Object.assign(brain, {
    about: text(b.about, brain.about),
    audience: text(b.audience, brain.audience),
    tone: text(b.tone, brain.tone),
    language: ['Hindi', 'Hinglish', 'English'].includes(String(b.language)) ? b.language : brain.language,
    sellingPoints: b.sellingPoints ? lines(b.sellingPoints) : brain.sellingPoints,
    appFeatures: b.appFeatures ? lines(b.appFeatures) : brain.appFeatures,
    offers: b.offers ? lines(b.offers) : brain.offers,
    always: b.always ? lines(b.always) : brain.always,
    never: b.never ? lines(b.never) : brain.never,
    hashtags: b.hashtags ? lines(b.hashtags, 10).map((h) => `#${h.replace(/[^\p{L}\p{M}\p{N}_]/gu, '')}`).filter((h) => h.length > 1) : brain.hashtags,
    contactsConfirmed: typeof b.contactsConfirmed === 'boolean' ? b.contactsConfirmed : brain.contactsConfirmed,
    updatedAt: new Date().toISOString(),
  });
  if (contacts) {
    const s = db.brandSettings;
    s.storeName = text(contacts.storeName, s.storeName, 80) || s.storeName;
    const oldNumber = s.whatsappNumber;
    s.whatsappNumber = text(contacts.whatsappNumber, s.whatsappNumber, 30);
    if (oldNumber && s.whatsappNumber !== oldNumber) {
      // Saved posters follow the new number. They count as a new version, so they need approval again.
      for (const poster of db.posters.filter((p) => p.storePhone === oldNumber)) {
        poster.storePhone = s.whatsappNumber;
        poster.versionHash = posterFingerprint(poster);
        poster.approvalStatus = 'PENDING';
      }
      db.campaigns.forEach((c) => recomputeCampaignHash(db, c));
    }
    s.storeAddress = text(contacts.storeAddress, s.storeAddress, 200);
    s.customerOrderingUrl = text(contacts.customerOrderingUrl, s.customerOrderingUrl, 300);
    s.androidAppUrl = text(contacts.androidAppUrl, s.androidAppUrl, 300);
    if (contacts.areas) s.serviceableAreas = lines(contacts.areas, 20);
  }
  appendAuditLog(db, { ...{ actor: actor(req).name, role: actor(req).role }, action: 'BUSINESS_UPDATED', details: 'Updated business facts.' });
  saveDatabase(db);
  res.json({ brain, sampleContacts: listSampleContacts(db) });
}));

kitRoutes.post('/lessons', safe((req, res) => {
  const db = loadDatabase();
  const { step, verdict, text, model } = req.body || {};
  if (!STEPS.includes(step)) throw new KitError('Choose which step this is about.');
  if (!String(text || '').trim()) throw new KitError('Write the lesson first.');
  addLesson(db, { step, verdict: verdict === 'avoid' ? 'avoid' : 'keep', text: String(text), model: String(model || '') });
  saveDatabase(db);
  res.json({ lessons: db.promptLessons });
}));

kitRoutes.delete('/lessons/:id', safe((req, res) => {
  const db = loadDatabase();
  db.promptLessons = (db.promptLessons || []).filter((l) => l.id !== req.params.id);
  saveDatabase(db);
  res.json({ lessons: db.promptLessons });
}));

/* ---- Characters ---- */

const findCharacter = (id: string): StudioCharacter => {
  const c = getCharacters(loadDatabase()).find((x) => x.id === id);
  if (!c) throw new KitError('That character no longer exists.', 404);
  return c;
};

kitRoutes.post('/characters', safe((req, res) => {
  const db = loadDatabase();
  if (getCharacters(db).length >= 40) throw new KitError('You already have 40 characters. Delete one you no longer use.');
  const character = normaliseCharacter({ ...(req.body || {}), artType: 'illustrated' });
  getCharacters(db).push(character);
  saveDatabase(db);
  res.json({ character });
}));

kitRoutes.put('/characters/:id', safe((req, res) => {
  const c = findCharacter(req.params.id);
  Object.assign(c, normaliseCharacter(req.body || {}, c));
  saveDatabase(loadDatabase());
  res.json({ character: c });
}));

kitRoutes.delete('/characters/:id', safe((req, res) => {
  const db = loadDatabase();
  findCharacter(req.params.id);
  db.characters = getCharacters(db).filter((c) => c.id !== req.params.id);
  saveDatabase(db);
  res.json({ ok: true });
}));

kitRoutes.get('/characters/:id/art', safe(async (req, res) => {
  const art = await ensureCharacterArt(findCharacter(req.params.id));
  res.setHeader('Cache-Control', 'private, no-cache');
  res.sendFile(art.closed);
}));

kitRoutes.post('/characters/:id/image', safe(async (req, res) => {
  const c = findCharacter(req.params.id);
  await saveCharacterImage(c, String(req.body?.dataUrl || ''));
  saveDatabase(loadDatabase());
  res.json({ character: c });
}));

/** Describes a new character in plain words and lets the chosen script model fill in the details. */
kitRoutes.post('/characters/invent', rateLimit(10, 60_000), safe(async (req, res) => {
  const db = loadDatabase();
  const wish = String(req.body?.description || '').trim().slice(0, 600);
  if (wish.length < 5) throw new KitError('Describe the character in a few words.');
  const kind = KINDS.find((k) => k === req.body?.kind) || 'cartoon';
  const str = { type: 'string' };
  const colour = { type: 'string', description: 'Hex colour such as #C98D5E' };
  const flag = { type: 'boolean' };
  const look = {
    skin: colour, hair: colour, hairStyle: { type: 'string', enum: [...HAIR_STYLES] }, outfit: colour, outfitStyle: { type: 'string', enum: [...OUTFIT_STYLES] },
    accent: colour, glasses: flag, moustache: flag, bindi: flag, cap: flag,
  };
  const props = {
    name: str, role: str,
    appearance: { type: 'string', description: 'In English, 40 to 80 words, for a photographer who will find this person: face shape, features, skin tone, build, hair, exact clothes with fabric and colour, jewellery. Keep every detail the owner gave. Only what can be seen: no name, job, mood, place or brand' },
    personality: { type: 'string', description: 'Two short sentences, under 40 words in total: how they think and how they talk' },
    gender: { type: 'string', enum: ['female', 'male'] }, ageGroup: { type: 'string', enum: ['child', 'young', 'adult', 'senior'] },
    look: { type: 'object', properties: look, required: Object.keys(look), additionalProperties: false },
    voiceId: { type: 'string', enum: LOCAL_VOICES.map((v) => v.id) },
  };
  const { data } = await writeJson<Partial<StudioCharacter>>(db, choiceForTask(db, 'character'), {
    system: `You design recurring characters for a small Indian grocery shop's short films. They are warm, believable, fictional people, from a small North Indian town unless the owner says otherwise, never stereotypes and never based on a real or famous person. The look must agree with the appearance as closely as its few options allow. Voices: ${LOCAL_VOICES.map((v) => `${v.id} = ${v.label}`).join('; ')}.`,
    prompt: `Design this character: ${wish}\n\nExisting characters, make this one clearly different: ${getCharacters(db).map((c) => `${c.name} (${c.role})`).join(', ')}`,
    schema: { type: 'object', properties: props, required: Object.keys(props), additionalProperties: false },
  });
  const character = normaliseCharacter({ ...data, kind, artType: 'illustrated' });
  getCharacters(db).push(character);
  saveDatabase(db);
  res.json({ character });
}));

/** The same person on another shelf: a realistic Meera Didi next to the cartoon one, with the same looks, nature and voice. */
kitRoutes.post('/characters/:id/copy', safe((req, res) => {
  const db = loadDatabase();
  const from = findCharacter(req.params.id);
  const kind = KINDS.find((k) => k === req.body?.kind);
  if (!kind) throw new KitError('Choose what kind of character it should be.');
  const same = getCharacters(db).find((c) => c.name === from.name && (c.kind || 'cartoon') === kind);
  if (same) return res.json({ character: same });
  if (getCharacters(db).length >= 40) throw new KitError('You already have 40 characters. Delete one you no longer use.');
  const { id: _id, createdAt: _made, artVersion: _v, ...rest } = from;
  const character = normaliseCharacter({ ...rest, kind, artType: 'illustrated' });
  getCharacters(db).push(character);
  saveDatabase(db);
  res.json({ character });
}));

const PORTRAIT: Record<VisualStyle, string> = {
  'real-photo': 'A real photograph of a real-looking person, taken with a full-frame camera and an 85mm lens in soft window light: visible pores, fine hairs, natural skin and small imperfections, real fabric. It is a photo, not a drawing, cartoon, painting or 3D render',
  '3d-animated': 'A frame from a high-quality 3D animated feature film: a modelled character with friendly rounded features, expressive eyes, detailed hair and cloth, soft global light. It is 3D, not a flat drawing',
  'flat-illustration': 'Clean flat vector illustration, bold simple shapes, warm colours',
};

/** A portrait made once with the chosen picture model, then reused so the face stays the same everywhere. */
kitRoutes.post('/characters/:id/portrait', owner, rateLimit(10, 60_000), safe(async (req, res) => {
  const db = loadDatabase();
  const c = findCharacter(req.params.id);
  const style = STYLES.find((s) => s === req.body?.style) || KIND_STYLE[c.kind || 'cartoon'];
  // The model the owner just saw and confirmed is the one that is used.
  const picked = await checkedModels(db, style, { image: req.body?.model });
  const model = await findModel(db, 'image', picked.image || choicesFor(db, 'ai-images', style).image);
  if (!model) throw new KitError('That picture model is no longer offered. Pick another.');
  if (!model.connected) throw new KitError(`${model.name} needs its key first. Add it in "Connections", or upload a photo.`);
  if (!req.body?.confirmed) throw new KitError(`This makes one picture with ${model.name} (${model.price}). Please confirm.`, 402);
  const prompt = `${PORTRAIT[style]}. Portrait of ${describeCharacter(c)}. Waist-up, facing the camera with a slight friendly smile, both hands relaxed and visible, plain light cream background, even light, whole head in frame. One person only. A fictional person who does not resemble anyone famous. No text, letters, logos or watermarks.`;
  const dir = path.join(MEDIA_DIR, 'portraits');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${c.id}.jpg`);
  const costInr = await makeSceneImage(db, model, prompt, [], file, c.id);
  await saveCharacterImage(c, `data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')}`);
  saveDatabase(db);
  res.json({ character: c, costInr });
}));

/** Speaks one short line, so a voice can be judged before it is used in a whole reel. */
kitRoutes.post('/characters/:id/voice-test', rateLimit(15, 60_000), safe(async (req, res) => {
  const db = loadDatabase();
  const c = normaliseCharacter(req.body?.character || {}, findCharacter(req.params.id));
  const model = await findModel(db, 'voice', getModelChoices(db).voice);
  if (!model?.connected) throw new KitError('The chosen voice model is not connected.');
  if (model.unitInr !== 0 && !['owner', 'admin'].includes(req.studioSession!.role)) throw new KitError('Only the owner can use paid voices.', 403);
  const dir = path.join(MEDIA_DIR, 'voice-tests');
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `${c.id}.wav`);
  await speakLines(db, model, [{ text: `नमस्ते! मैं ${c.name} हूँ। आज क्या भिजवा दूँ आपके घर?`, character: c, out }], false);
  saveDatabase(db);
  res.json({ audio: `data:audio/wav;base64,${fs.readFileSync(out).toString('base64')}`, voice: voiceFor(model, c, 0) });
}));

/* ---- Models and connections ---- */

kitRoutes.get('/model-tasks', safe((_req, res) => res.json({ tasks: MODEL_TASKS })));

kitRoutes.get('/models/:step', safe(async (req, res) => {
  const step = STEPS.find((s) => s === req.params.step);
  if (!step) throw new KitError('Unknown step.', 404);
  const db = loadDatabase();
  const models = (await listModels(db, step)).filter(offered);
  const style = STYLES.find((s) => s === req.query.style);
  if (style && (step === 'image' || step === 'video')) {
    const fit = modelsForStyle(db, step, style, models, estimateClipInr, videoQualities);
    const saved = db.modelsByStyle?.[style]?.[step];
    const start = fit.find((m) => m.provider === saved?.provider && m.model === saved.model) || suggestedModel(fit, Number(db.brandSettings.maxCostPerAdInr) || 50);
    // Most picture models publish their price only on their own page, so it is looked up for the recommended ones and the one in use.
    await Promise.all(fit.filter((m) => m.unitInr === null && (m.style.level === 'best' || m === start)).map(async (m) => {
      const known = await findModel(db, step, m).catch(() => undefined);
      if (typeof known?.unitInr === 'number') Object.assign(m, { unitInr: known.unitInr, price: known.price, reelInr: Number((known.unitInr * TYPICAL_REEL.scenes).toFixed(2)) });
    }));
    // Each row says which quality is selected on it: the saved one for the model in use, the usual one for the rest.
    const rows = fit.map((m) => ({ ...m, quality: step === 'video' ? videoQuality(m === start && saved?.model === m.model ? { ...m, quality: saved.quality } : m) : undefined }));
    const picked = rows[fit.indexOf(start!)];
    const choice = picked && { provider: picked.provider, model: picked.model, ...(picked.quality ? { quality: picked.quality } : {}) };
    return res.json({ models: rows.map(({ video: _v, voice: _s, ...m }) => m), choice });
  }
  const task = MODEL_TASKS.find((t) => t.id === req.query.task && t.step === step)?.id;
  const own = task && db.modelsByTask?.[task];
  // The Poster Editor's picture model has no default of its own: without a choice the quality mode picks one.
  const choice = own || (task === 'poster-picture' ? null : getModelChoices(db)[step]);
  const chosen = choice ? await findModel(db, step, choice) : undefined;
  res.json({ own: Boolean(own), models: models.map(({ video: _v, ...m }) => (chosen && m.provider === chosen.provider && m.model === chosen.model ? { ...m, price: chosen.price, unitInr: chosen.unitInr } : m)).map((m) => ({ ...pricedFor(m, task), suggested: suggestedFor(m, step) })), choice, claudePlan: Boolean(db.useClaudePlan) });
}));

kitRoutes.put('/claude-plan', owner, safe((req, res) => {
  const db = loadDatabase();
  db.useClaudePlan = Boolean(req.body?.on);
  saveDatabase(db);
  res.json({ on: db.useClaudePlan });
}));

kitRoutes.put('/models/:step', owner, safe(async (req, res) => {
  const step = STEPS.find((s) => s === req.params.step);
  if (!step) throw new KitError('Unknown step.', 404);
  const db = loadDatabase();
  const task = MODEL_TASKS.find((t) => t.id === req.body?.task && t.step === step);
  if (task && req.body?.clear) {
    const { [task.id]: _gone, ...rest } = db.modelsByTask || {};
    db.modelsByTask = rest;
    saveDatabase(db);
    return res.json({ choices: getModelChoices(db) });
  }
  const choice = { provider: req.body?.provider, model: String(req.body?.model || ''), ...(req.body?.quality ? { quality: String(req.body.quality) } : {}) } as ModelChoice;
  const found = (await listModels(db, step)).find((m) => m.provider === choice.provider && m.model === choice.model);
  if (!found) throw new KitError('That model is not in the current list.');
  const style = STYLES.find((s) => s === req.body?.style);
  if (style && (step === 'image' || step === 'video')) rememberModels(db, style, await checkedModels(db, style, { [step]: choice }));
  else if (task) db.modelsByTask = { ...db.modelsByTask, [task.id]: { provider: found.provider, model: found.model } };
  else db.modelChoices = { ...db.modelChoices, [step]: { provider: found.provider, model: found.model } };
  appendAuditLog(db, { actor: actor(req).name, role: actor(req).role, action: 'MODEL_CHOSEN', details: `${task?.title || step}${style ? ` (${style})` : ''}: ${found.name}` });
  saveDatabase(db);
  res.json({ choices: getModelChoices(db) });
}));

kitRoutes.get('/connections', owner, safe((_req, res) => {
  const db = loadDatabase();
  const cfg = getMetaOAuthConfig();
  res.json({
    keys: describeStudioKeys(),
    meta: currentMetaState(),
    metaAppReady: cfg.configured,
    redirectUri: cfg.redirectUri,
    baseUrl: getBaseUrl(),
    pictures: howPicturesArePublic(db),
    whatsapp: getWhatsAppStatus(db),
    contacts: publicContacts(db),
  });
}));

const KEY_SHAPE: Partial<Record<StudioKey, [RegExp, string]>> = {
  OPENROUTER_API_KEY: [/^sk-or-/, 'An OpenRouter key starts with "sk-or-".'],
  ANTHROPIC_API_KEY: [/^sk-ant-/, 'An Anthropic key starts with "sk-ant-".'],
  META_APP_ID: [/^\d{6,20}$/, 'The Meta App ID is a number.'],
  WHATSAPP_PHONE_NUMBER_ID: [/^\d{6,20}$/, 'The phone number ID is a long number from the WhatsApp page of your Meta app. It is not your phone number.'],
  WHATSAPP_TEMPLATE_NAME: [/^[a-z0-9_]+$/, 'A template name has only small letters, numbers and underscores.'],
  APP_URL: [/^https:\/\/[^\s/]+\/?$/, 'Use a full address such as https://studio.example.com'],
};

kitRoutes.put('/connections/keys', owner, safe((req, res) => {
  const name = STUDIO_KEYS.find((k) => k === req.body?.name);
  if (!name) throw new KitError('Unknown key.');
  const value = String(req.body?.value || '').trim();
  const shape = KEY_SHAPE[name];
  if (value && shape && !shape[0].test(value)) throw new KitError(shape[1]);
  saveStudioKey(name, value);
  const db = loadDatabase();
  appendAuditLog(db, { actor: actor(req).name, role: actor(req).role, action: 'KEY_UPDATED', details: `${name} was ${value ? 'saved' : 'removed'}.` });
  saveDatabase(db);
  res.json({ keys: describeStudioKeys() });
}));

kitRoutes.get('/connections/meta-link', owner, safe((_req, res) => {
  const link = buildMetaAuthUrl();
  if (!link.ok) throw new KitError(link.error || 'Meta is not set up yet.');
  res.json({ url: link.url });
}));

kitRoutes.post('/connections/meta-page', owner, safe((req, res) => {
  const db = loadDatabase();
  db.metaIntegration = selectMetaPage(String(req.body?.pageId || ''));
  saveDatabase(db);
  res.json({ meta: db.metaIntegration });
}));

kitRoutes.put('/connections/whatsapp', owner, safe((req, res) => {
  const db = loadDatabase();
  db.brandSettings.enablePaidWhatsAppMessaging = Boolean(req.body?.enabled);
  appendAuditLog(db, { actor: actor(req).name, role: actor(req).role, action: 'WHATSAPP_PAID_MESSAGES', details: db.brandSettings.enablePaidWhatsAppMessaging ? 'Switched on.' : 'Switched off.' });
  saveDatabase(db);
  res.json({ whatsapp: getWhatsAppStatus(db) });
}));

kitRoutes.post('/contacts', owner, safe((req, res) => {
  const db = loadDatabase();
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const phone = normalisePhone(String(req.body?.phone || ''));
  if (!name) throw new KitError('Enter the customer\'s name.');
  if (!phone) throw new KitError('Enter a valid mobile number.');
  if (!req.body?.agreed) throw new KitError('Only add customers who agreed to receive messages.');
  if (db.whatsappContacts.some((c) => c.phoneE164 === phone)) throw new KitError('That number is already in the list.');
  db.whatsappContacts.unshift({
    id: `wa-${Date.now().toString(36)}`, name, phoneE164: phone, phoneMasked: maskPhone(phone), area: String(req.body?.area || '').trim().slice(0, 60),
    optedIn: true, consentSource: String(req.body?.source || 'Told us in the shop').trim().slice(0, 80), consentedAt: new Date().toISOString(),
  });
  saveDatabase(db);
  res.json({ contacts: publicContacts(db) });
}));

kitRoutes.delete('/contacts/:id', owner, safe((req, res) => {
  const db = loadDatabase();
  db.whatsappContacts = db.whatsappContacts.filter((c) => c.id !== req.params.id);
  saveDatabase(db);
  res.json({ contacts: publicContacts(db) });
}));

/* ---- My whole week ---- */

kitRoutes.post('/week/plan', owner, rateLimit(5, 60_000), safe(async (req, res) => {
  res.json({ week: await planWeek(loadDatabase(), req.body || {}) });
}));
kitRoutes.put('/week', owner, safe((req, res) => {
  const db = loadDatabase();
  editWeek(db, req.body?.slots);
  res.json({ week: db.weekPlan });
}));
kitRoutes.post('/week/make', owner, rateLimit(5, 60_000), safe((req, res) => {
  res.json({ started: makeWeek(loadDatabase(), actor(req)) });
}));
kitRoutes.post('/week/approve', owner, safe((req, res) => {
  const picks = (Array.isArray(req.body?.picks) ? req.body.picks : []).slice(0, 7) as WeekApproval[];
  if (!picks.length) throw new KitError('Tick at least one film.');
  res.json({ results: approveWeek(loadDatabase(), picks, actor(req)) });
}));
kitRoutes.delete('/week', owner, safe((req, res) => {
  closeWeek(loadDatabase(), actor(req));
  res.json({ ok: true });
}));

/* ---- Weekly autopilot ---- */

kitRoutes.put('/weekly', owner, safe((req, res) => {
  const db = loadDatabase();
  const plan = getWeekly(db);
  const b = req.body || {};
  Object.assign(plan, {
    enabled: Boolean(b.enabled),
    days: [...new Set((Array.isArray(b.days) ? b.days : plan.days).map(Number))].filter((d) => (d as number) >= 0 && (d as number) <= 6),
    hour: Math.min(22, Math.max(5, Number(b.hour ?? plan.hour) || 9)),
    language: ['Hindi', 'Hinglish', 'English'].includes(b.language) ? b.language : plan.language,
    formats: (['reel', 'post', 'story', 'whatsapp'] as const).filter((f) => (b.formats || plan.formats).includes(f)),
    characterIds: lines(b.characterIds ?? plan.characterIds, 3),
    topics: lines(b.topics ?? plan.topics, 20),
  });
  saveDatabase(db);
  res.json({ weekly: plan });
}));

kitRoutes.post('/weekly/run', owner, rateLimit(5, 60_000), safe(async (_req, res) => {
  res.json({ kitId: await runWeeklyAutopilot(true) });
}));
