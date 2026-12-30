import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getPrintableBrand } from './brandBrain.ts';
import { buildCartoonJob, drawPreviews, posterFile, renderCartoon } from './cartoonReel.ts';
import { canGuide, ensureCharacterArt, getCharacters } from './characters.ts';
import { VOICEOVER_DIR } from './geminiService.ts';
import { renderStill } from './kitImages.ts';
import { findProblems, normaliseContent, writeKitContent } from './kitScript.ts';
import { cleanLength, scenesFor } from './filmLength.ts';
import { estimateClipInr, joinVoice, makeSceneClip, makeSceneImage, makeSheetImage, mouthTimes, probeSeconds, speakLines } from './mediaModels.ts';
import { choicesFor, findModel, type CatalogModel, speechInr, writerFor } from './modelCatalog.ts';
import {
  forgeKitPrompts, forgeVideoPrompt, guessSeconds, pickClipSeconds, resultKey, sceneContext, sendsPlaceReference, usesPictures, usesSheet, type ForgeInput,
} from './promptForge.ts';
import { checkBudget, checkReadiness, estimateCost, fetchProductPhoto, hasRealPhoto, neededSteps } from './readiness.ts';
import { MEDIA_DIR, RENDER_DIR, computeSceneStarts, renderReelToMp4 } from './reelRenderer.ts';
import { cutSheet, planSheet } from './storyboard.ts';
import { appendAuditLog, loadDatabase, saveDatabase } from './store.ts';
import type {
  CartoonLook, KitContent, KitFormat, KitSceneAssets, LanguageOption, MarketingKit, ModelChoices, ModelStep, ProductItem, PromptLesson, ReelProject,
  ReelScene, StudioCharacter, StudioDatabase, VisualMode, VisualStyle,
} from './types.ts';

export class KitError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const now = () => new Date().toISOString();
const message = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong.');

export function getKits(db: StudioDatabase): MarketingKit[] {
  db.kits ??= [];
  return db.kits;
}

export function findKit(db: StudioDatabase, id: string): MarketingKit {
  const kit = getKits(db).find((k) => k.id === id);
  if (!kit) throw new KitError('That piece no longer exists.', 404);
  return kit;
}

const BUSY = new Set(['WRITING', 'PRODUCING', 'PUBLISHING']);
export const isBusy = (kit: MarketingKit) => BUSY.has(kit.status);

export function touch(kit: MarketingKit, patch: Partial<MarketingKit>): void {
  Object.assign(kit, patch, { updatedAt: now() });
  saveDatabase(loadDatabase());
}

/*
 * One film at a time: rendering two together can exhaust a small computer. Writing is light and mostly
 * waiting for an answer, so it has its own queue and a new script never waits for a film.
 */
const queues: Record<'film' | 'words', Promise<void>> = { film: Promise.resolve(), words: Promise.resolve() };
let films = 0;

export function runInBackground(kit: MarketingKit, onFail: MarketingKit['status'], work: () => Promise<void>, queue: keyof typeof queues = 'film'): void {
  if (queue === 'film' && films++ > 0) touch(kit, { message: 'Waiting for the piece before it to finish...' });
  queues[queue] = queues[queue].then(work).catch((err) => {
    console.error(`Kit ${kit.id}:`, err);
    touch(kit, { status: onFail, error: message(err), message: 'Stopped before finishing.', progress: 0 });
  }).finally(() => {
    if (queue === 'film') films--;
  });
}

/** For tests and shutdown: resolves when no job is running, including jobs started by other jobs. */
export async function whenIdle(): Promise<void> {
  for (let seen: unknown[] = []; seen[0] !== queues.words || seen[1] !== queues.film;) {
    seen = [queues.words, queues.film];
    await Promise.all(seen);
  }
}

interface Cast {
  characters: StudioCharacter[];
  products: ProductItem[];
  models: Partial<Record<ModelStep, CatalogModel>>;
}

async function gather(db: StudioDatabase, kit: MarketingKit): Promise<Cast> {
  const models: Cast['models'] = {};
  kit.models.script = writerFor(db, kit.models.script);
  for (const step of neededSteps(kit)) models[step] = await findModel(db, step, kit.models[step]);
  if (usesSheet(kit) && models.image) {
    const frames = kit.content?.scenes.length || scenesFor(kit.lengthSec || 25, kit.visualMode);
    models.image = { ...models.image, sheet: await planSheet(db, models.image, frames, Math.max(1, kit.characterIds.length)) };
  }
  return {
    characters: kit.characterIds.map((id) => getCharacters(db).find((c) => c.id === id)).filter((c): c is StudioCharacter => Boolean(c)),
    products: kit.productIds.map((id) => db.products.find((p) => p.id === id)).filter((p): p is ProductItem => Boolean(p)),
    models,
  };
}

export interface NewKit {
  idea: string;
  language?: LanguageOption;
  formats?: KitFormat[];
  characterIds?: string[];
  productIds?: string[];
  visualMode?: VisualMode;
  visualStyle?: VisualStyle;
  look?: CartoonLook;
  /** How long the film should be, in seconds. */
  lengthSec?: number;
  /** 'sheet': all frames in one picture, which is cheaper and keeps the people the same. */
  frames?: 'sheet';
  /** Picture and video model for this piece. Already checked against the live list. */
  models?: Partial<ModelChoices>;
  /** Go straight on to production when that costs nothing. */
  autoProduce?: boolean;
  source?: MarketingKit['source'];
}

const FORMATS: KitFormat[] = ['reel', 'post', 'story', 'whatsapp'];

export function createKit(db: StudioDatabase, input: NewKit, actor: { name: string; role: string }): MarketingKit {
  const idea = String(input.idea || '').trim().slice(0, 3000);
  if (idea.length < 5) throw new KitError('Describe your idea in a sentence or two.');
  const formats = FORMATS.filter((f) => (input.formats || FORMATS).includes(f));
  if (!formats.length) throw new KitError('Choose at least one thing to make.');
  const characterIds = (input.characterIds || []).filter((id) => getCharacters(db).some((c) => c.id === id)).slice(0, 3);
  const productIds = (input.productIds || []).filter((id) => db.products.some((p) => p.id === id)).slice(0, 4);
  const visualMode = (['cartoon-3d', 'animated', 'ai-images', 'ai-video'] as const).find((v) => v === input.visualMode) || 'animated';
  const visualStyle = (['real-photo', '3d-animated', 'flat-illustration'] as const).find((v) => v === input.visualStyle) || 'real-photo';
  if (visualMode === 'cartoon-3d' && !characterIds.length) throw new KitError('Choose at least one character for the 3D cartoon.');
  const at = now();
  const kit: MarketingKit = {
    id: `kit-${crypto.randomUUID().slice(0, 8)}`,
    idea,
    source: input.source || 'owner',
    language: (['Hindi', 'Hinglish', 'English'] as const).find((l) => l === input.language) || 'Hinglish',
    formats,
    characterIds,
    productIds,
    visualMode,
    visualStyle,
    ...(visualMode === 'cartoon-3d' && input.look === 'game' ? { look: 'game' as const } : {}),
    ...(cleanLength(input.lengthSec) ? { lengthSec: cleanLength(input.lengthSec) } : {}),
    ...(input.frames === 'sheet' && usesPictures(visualMode) && formats.includes('reel') ? { frames: 'sheet' as const } : {}),
    status: 'WRITING',
    progress: 5,
    message: 'Writing the script...',
    models: { ...choicesFor(db, visualMode, visualStyle), ...input.models },
    prompts: [],
    readiness: [],
    cost: { lines: [], approvedInr: 0, spentInr: 0 },
    issues: [],
    notes: [],
    priceSnapshot: {},
    assets: { scenes: [] },
    targets: [],
    deliveries: [],
    aiDisclosure: true,
    feedback: [],
    createdAt: at,
    updatedAt: at,
  };
  getKits(db).unshift(kit);
  appendAuditLog(db, { actor: actor.name, role: actor.role, action: 'KIT_CREATED', details: `Started "${idea.slice(0, 80)}".` });
  saveDatabase(db);
  runInBackground(kit, 'FAILED', () => writeStage(kit, '', input.autoProduce !== false), 'words');
  return kit;
}

async function writeStage(kit: MarketingKit, extra: string, autoProduce: boolean): Promise<void> {
  const db = loadDatabase();
  const cast = await gather(db, kit);
  const stop = (await checkReadiness({ db, kit, ...cast })).filter((i) => i.level === 'stop' && (i.area === 'products' || /script/i.test(i.message)));
  if (stop.length) throw new Error(stop.map((s) => s.message).join(' '));

  const written = await writeKitContent(db, kit, cast.products, cast.characters, extra);
  kit.content = written.content;
  kit.engine = written.engine;
  kit.issues = written.issues;
  kit.cost.spentInr = Number((kit.cost.spentInr + written.costInr).toFixed(2));
  kit.priceSnapshot = Object.fromEntries(cast.products.map((p) => [p.id, p.price]));
  // A rewritten script starts from freshly built prompts. Your own recordings stay only where the line is unchanged.
  kit.prompts = [];
  kit.assets.scenes.forEach((a, i) => {
    if (a.ownVoice && a.ownVoice.text !== kit.content!.scenes[i]?.spoken) delete a.ownVoice;
  });
  await refreshPlan(db, kit, cast);
  touch(kit, { status: 'SCRIPT_READY', progress: 0, message: 'The script is ready.', error: undefined });

  if (autoProduce && isFree(kit) && !kit.issues.length && !kit.readiness.some((r) => r.level === 'stop')) {
    touch(kit, { status: 'PRODUCING', progress: 3, message: 'Starting...' });
    produceInBackground(kit);
  }
}

export const isFree = (kit: MarketingKit) => kit.cost.lines.every((l) => l.inr === 0);
export const plannedInr = (kit: MarketingKit) => Number(kit.cost.lines.reduce((sum, l) => sum + (l.inr || 0), 0).toFixed(2));

/** The storyboard sheet depends on its words, the model and every person drawn in it. */
const sheetKey = (kit: MarketingKit, cast: Cast) =>
  resultKey('sheet', kit.models.image, cast.models.image?.sheet?.size, kit.prompts.find((p) => p.key === 'sheet')?.text, cast.characters.map((c) => [c.id, c.artVersion]));
const imageKey = (kit: MarketingKit, i: number, cast: Cast) =>
  usesSheet(kit) && !kit.assets.scenes[i]?.solo
    ? resultKey('frame', sheetKey(kit, cast), i)
    : resultKey('image', kit.models.image, kit.prompts.find((p) => p.key === `image-${i}`)?.text, artVersions(cast, kit.content!, i));
/** A quick cartoon drawing of a scene is still right as long as the scene and its people are the same. */
const previewKey = (kit: MarketingKit, i: number, cast: Cast) => resultKey('preview', kit.content!.scenes[i], kit.look, cast.characters.map((c) => [c.id, c.artVersion]));
const clipKey = (kit: MarketingKit, i: number) =>
  resultKey('clip', kit.models.video, kit.prompts.find((p) => p.key === `video-${i}`)?.text, kit.assets.scenes[i]?.imageKey);

const artVersions = (cast: Cast, content: KitContent, i: number) => {
  const c = cast.characters.find((x) => x.id === content.scenes[i].characterId);
  return c ? [c.id, String(c.artVersion)] : [];
};

/** The owner's own recording of a line, if there is one. */
export const ownVoice = (kit: MarketingKit, i: number) => {
  const own = kit.assets.scenes[i]?.ownVoice;
  return own && mediaExists(own.file) ? path.join(MEDIA_DIR, own.file) : undefined;
};

/** Recorded lines are kept per words, voice and direction. Returns the scenes that still need recording. */
function voicePlan(kit: MarketingKit, cast: Cast) {
  const dir = path.join(MEDIA_DIR, kit.id);
  const keyFile = path.join(dir, 'lines.json');
  const keys = kit.content!.scenes.map((s, i) => {
    const c = cast.characters.find((x) => x.id === s.characterId);
    return resultKey(s.spoken, kit.models.voice, kit.prompts.find((p) => p.key === `voice-${i}`)?.text, c?.voiceId, c?.voiceSpeed, c?.modelVoices?.[kit.models.voice.model]);
  });
  const saved: string[] = fs.existsSync(keyFile) ? JSON.parse(fs.readFileSync(keyFile, 'utf-8')) : [];
  const todo = new Set(keys.map((_, i) => i).filter((i) => !ownVoice(kit, i) && (saved[i] !== keys[i] || !fs.existsSync(path.join(dir, `line-${i}.wav`)))));
  return { keys, keyFile, todo };
}

const mediaExists = (name: string | undefined) => Boolean(name && fs.existsSync(path.join(MEDIA_DIR, name)));

/** Rebuilds prompts, checks and prices from the current script, data and models. Costs nothing. */
export async function refreshPlan(db: StudioDatabase, kit: MarketingKit, known?: Cast): Promise<void> {
  if (!kit.content) return;
  const cast = known || (await gather(db, kit));
  const forge: ForgeInput = { db, kit, content: kit.content, ...cast };
  kit.prompts = forgeKitPrompts(forge);
  const images = new Set<number>();
  const clips = new Set<number>();
  kit.content.scenes.forEach((_, i) => {
    const a = kit.assets.scenes[i];
    if (a?.imageKey === imageKey(kit, i, cast) && mediaExists(a.image)) images.add(i);
    if (images.has(i) && a?.clipKey === clipKey(kit, i) && mediaExists(a.clip)) clips.add(i);
  });
  const input = { db, kit, content: kit.content, ...cast };
  const { todo } = voicePlan(kit, cast);
  kit.cost.lines = estimateCost({ ...input, reuse: { images, clips, voiceTodo: todo } });
  kit.ready = {
    frames: kit.content.scenes.map((_, i) => images.has(i) || (kit.assets.scenes[i]?.previewKey === previewKey(kit, i, cast) && mediaExists(kit.assets.scenes[i].preview))),
    voices: kit.content.scenes.map((_, i) => !todo.has(i)),
  };
  kit.readiness = [...(await checkReadiness(input)), ...(await checkBudget(input, kit.cost.lines))];
}

/** Everything that is seen or heard. Captions and messages are left out, so editing them needs no new render. */
export function renderFingerprint(kit: MarketingKit): string {
  const c = kit.content!;
  if (kit.visualMode === 'own-film') return resultKey('own-film', kit.assets.reelFile);
  const own = kit.assets.scenes.map((a) => a.ownVoice?.file || '');
  return resultKey(c.world, c.scenes, c.post, c.story, kit.formats, kit.visualMode, kit.prompts.map((p) => p.text), kit.models, ...(own.some(Boolean) ? [own] : []), ...(kit.look ? [kit.look] : []));
}

/** 'frames' makes only the storyboard, 'voice' only the recordings. 'film' makes everything that is still missing. */
export type ProductionStep = 'frames' | 'voice' | 'film';
const STEP_COST: Record<ProductionStep, ModelStep[]> = { frames: ['image'], voice: ['voice'], film: ['image', 'voice', 'video', 'script'] };
/** What one step costs, from the plan the owner sees. */
export const stepInr = (kit: MarketingKit, step: ProductionStep) =>
  Number(kit.cost.lines.filter((l) => STEP_COST[step].includes(l.step)).reduce((sum, l) => sum + (l.inr || 0), 0).toFixed(2));

export function startProduction(db: StudioDatabase, kit: MarketingKit, approvedInr: number, upTo: ProductionStep = 'film'): void {
  if (isBusy(kit)) throw new KitError('This piece is still being worked on.', 409);
  if (!kit.content) throw new KitError('Write the script first.');
  if (kit.visualMode === 'own-film') throw new KitError('This video is already finished.');
  if (kit.issues.length) throw new KitError('Fix the highlighted problems in the script first.');
  // The storyboard can be made before a voice is set up, and the voice before a video model is connected.
  const free = kit.cost.lines.filter((l) => STEP_COST[upTo].includes(l.step)).every((l) => l.inr === 0);
  // Spending limits have no say in a step that costs nothing.
  const stop = kit.readiness.filter((r) => r.level === 'stop' && (!r.step || STEP_COST[upTo].includes(r.step)) && !(free && r.area === 'budget'));
  if (stop.length) throw new KitError(stop.map((s) => s.message).join(' '));
  const planned = stepInr(kit, upTo);
  if (!free && !(approvedInr >= planned)) {
    throw new KitError(`This will cost about ₹${planned.toFixed(2)}. Please approve that amount first.`, 402);
  }
  kit.cost.approvedInr = Number((kit.cost.spentInr + Math.max(0, approvedInr || 0)).toFixed(2));
  touch(kit, { status: 'PRODUCING', progress: 3, message: 'Starting...', error: undefined, approvedHash: undefined, contentHash: undefined, scheduledAtUtc: undefined });
  produceInBackground(kit, upTo);
}

function produceInBackground(kit: MarketingKit, upTo: ProductionStep = 'film'): void {
  runInBackground(kit, 'NEEDS_ATTENTION', async () => {
    try {
      await produceStage(kit, upTo);
    } catch (err) {
      // Show what is already made and paid for, so the next price covers only what is missing.
      await refreshPlan(loadDatabase(), kit).catch(() => undefined);
      throw err;
    }
  });
}

/** Prices are estimates, so a small overshoot is allowed; anything more needs a new yes from the owner. */
function assertApproved(kit: MarketingKit, nextInr: number): void {
  if (kit.cost.spentInr + nextInr > kit.cost.approvedInr * 1.15 + 2) {
    throw new Error(
      `Stopped to protect your money: the next step would take the total to ₹${(kit.cost.spentInr + nextInr).toFixed(2)}, more than the ₹${kit.cost.approvedInr.toFixed(2)} you approved. What is already made is kept.`
    );
  }
}

const SCENE_COLOURS = [
  { bg: '#7C2D12', accent: '#FB923C' },
  { bg: '#1F2937', accent: '#F97316' },
  { bg: '#9A3412', accent: '#FDBA74' },
  { bg: '#134E4A', accent: '#FBBF24' },
];
const TRANSITIONS: ReelScene['transition'][] = ['fade', 'wipe-left', 'slide', 'zoom', 'wipe-up'];
const MOTIONS: ReelScene['motionEffect'][] = ['pop-bounce', 'float-orbit', 'slide-reveal', 'parallax-pan'];

/** Files the cartoon where the older pages of the studio look for finished reels. */
async function finishedCartoon(reelId: string, file: string) {
  fs.mkdirSync(RENDER_DIR, { recursive: true });
  fs.copyFileSync(file, path.join(RENDER_DIR, `balaji-reel-${reelId}.mp4`));
  return {
    ok: true, filePath: file, publicUrl: `/api/reels/${reelId}/download`, fileSizeBytes: fs.statSync(file).size,
    durationActualSec: await probeSeconds(file), error: undefined as string | undefined,
  };
}

async function produceStage(kit: MarketingKit, upTo: ProductionStep = 'film'): Promise<void> {
  const db = loadDatabase();
  const cast = await gather(db, kit);
  const content = kit.content!;
  const brand = getPrintableBrand(db);
  const dir = path.join(MEDIA_DIR, kit.id);
  fs.mkdirSync(dir, { recursive: true });
  const rel = (name: string) => path.join(kit.id, name);
  const abs = (name: string) => path.join(MEDIA_DIR, name);
  const save = () => saveDatabase(db);
  const step = (progress: number, text: string) => touch(kit, { progress, message: text });
  const forge: ForgeInput = { db, kit, content, ...cast };
  const wantsReel = kit.formats.includes('reel');
  const notes: string[] = [];
  kit.assets.scenes = content.scenes.map((_, i): KitSceneAssets => kit.assets.scenes[i] || {});

  // 1. Voice first: its real length decides how long each clip has to be, so no paid seconds are wasted.
  /** Ends a single step: the owner looks at the result before the next one. */
  const pause = async (text: string) => {
    await refreshPlan(db, kit, cast);
    touch(kit, { status: 'SCRIPT_READY', progress: 0, message: text, error: undefined });
  };
  const voiceFiles: string[] = [];
  const seconds: number[] = content.scenes.map((s) => guessSeconds(s.spoken));
  if (wantsReel && upTo !== 'frames') {
    step(8, 'Recording the voices...');
    const model = cast.models.voice;
    const lines = content.scenes.map((s, i) => ({
      text: s.spoken,
      character: cast.characters.find((c) => c.id === s.characterId),
      instructions: kit.prompts.find((p) => p.key === `voice-${i}`)?.text,
      out: path.join(dir, `line-${i}.wav`),
    }));
    const plan = voicePlan(kit, cast);
    const todo = lines.filter((_, i) => plan.todo.has(i));
    if (todo.length) {
      if (!model) throw new Error('Choose a voice model in "AI Models" first.');
      assertApproved(kit, speechInr(model, todo.map((l) => l.text.length)));
      const spent = await speakLines(db, model, todo, kit.language === 'English');
      kit.cost.spentInr = Number((kit.cost.spentInr + spent).toFixed(2));
      fs.writeFileSync(plan.keyFile, JSON.stringify(plan.keys));
      save();
    }
    for (let i = 0; i < lines.length; i++) {
      voiceFiles.push(ownVoice(kit, i) || lines[i].out);
      seconds[i] = Math.max(2.6, (await probeSeconds(voiceFiles[i])) + 0.95);
    }
  }

  if (upTo === 'voice') return pause('The voices are recorded. Listen to them, then make the film.');

  // 2a. The storyboard: every frame in one picture, cut into scenes. A frame the owner asked for on its own is left alone.
  if (usesSheet(kit)) {
    const model = cast.models.image!;
    const plan = model.sheet!;
    const key = sheetKey(kit, cast);
    const mine = content.scenes.map((_, i) => i).filter((i) => !kit.assets.scenes[i].solo);
    if (mine.some((i) => kit.assets.scenes[i].imageKey !== imageKey(kit, i, cast) || !mediaExists(kit.assets.scenes[i].image))) {
      const file = rel(`sheet-${key}.jpg`);
      if (!mediaExists(file)) {
        step(20, `Drawing all ${content.scenes.length} frames in one picture...`);
        assertApproved(kit, plan.inr ?? 0);
        const references: string[] = [];
        for (const c of cast.characters.filter((x) => content.scenes.some((s) => s.characterId === x.id)).slice(0, 3)) {
          if (canGuide(c, kit.visualStyle) && (model.maxReferences || 0) > references.length) references.push((await ensureCharacterArt(c)).closed);
        }
        const spent = await makeSheetImage(db, model, plan, kit.prompts.find((p) => p.key === 'sheet')!.text, references, abs(file), kit.id, content.scenes.length);
        kit.cost.spentInr = Number((kit.cost.spentInr + spent).toFixed(2));
        kit.assets.sheet = { file, key };
        save();
      }
      step(38, 'Cutting the picture into frames...');
      const names = content.scenes.map((_, i) => rel(`frame-${i}-${key}.jpg`));
      await cutSheet(abs(file), plan.layout, names.map(abs));
      kit.assets.sheet = { file, key };
      for (const i of mine) Object.assign(kit.assets.scenes[i], { image: names[i], imageKey: imageKey(kit, i, cast) });
      save();
    }
  }

  // 2b. Pictures one by one. The same first picture is reused for the post and story, at no extra cost.
  if (usesPictures(kit.visualMode)) {
    const model = cast.models.image!;
    const total = wantsReel ? content.scenes.length : 1;
    for (let i = 0; i < total; i++) {
      const a = kit.assets.scenes[i];
      const key = imageKey(kit, i, cast);
      if (a.imageKey === key && mediaExists(a.image)) continue;
      step(15 + Math.round((i / total) * 25), `Making picture ${i + 1} of ${total}...`);
      assertApproved(kit, model.unitInr ?? 0);
      const character = cast.characters.find((c) => c.id === content.scenes[i].characterId);
      const references: string[] = [];
      const guided = Boolean(character && canGuide(character, kit.visualStyle) && (model.maxReferences || 0) > 0);
      if (character && guided) references.push((await ensureCharacterArt(character)).closed);
      // The first finished picture fixes the room, light and face for the ones that follow.
      const first = kit.assets.scenes[0];
      if (sendsPlaceReference(i, guided, model.maxReferences || 0) && mediaExists(first.image)) references.push(abs(first.image!));
      const name = rel(`scene-${i}-${key}.jpg`);
      const spent = await makeSceneImage(db, model, kit.prompts.find((p) => p.key === `image-${i}`)!.text, references, abs(name), kit.id);
      Object.assign(a, { image: name, imageKey: key });
      kit.cost.spentInr = Number((kit.cost.spentInr + spent).toFixed(2));
      save();
    }
  }

  if (upTo === 'frames') {
    if (kit.visualMode === 'cartoon-3d') {
      step(30, 'Drawing a quick look at every scene...');
      const names = content.scenes.map((_, i) => rel(`preview-${i}-${previewKey(kit, i, cast)}.jpg`));
      await drawPreviews({ id: kit.id, content, characters: cast.characters, products: cast.products, voices: [], photos: new Map(), areas: brand.serviceableAreas, folder: path.join(dir, 'preview'), look: kit.look }, names.map(abs));
      names.forEach((preview, i) => Object.assign(kit.assets.scenes[i], { preview, previewKey: previewKey(kit, i, cast) }));
    }
    return pause('The storyboard is ready. Check every frame, then go on.');
  }

  // 3. Clips, each starting from its picture.
  if (wantsReel && kit.visualMode === 'ai-video') {
    const model = cast.models.video!;
    for (let i = 0; i < content.scenes.length; i++) {
      const a = kit.assets.scenes[i];
      const key = clipKey(kit, i);
      if (a.clipKey === key && mediaExists(a.clip)) continue;
      step(42 + Math.round((i / content.scenes.length) * 28), `Making video clip ${i + 1} of ${content.scenes.length}. This can take a few minutes...`);
      const length = pickClipSeconds(model, seconds[i]);
      if (!a.clipJob) assertApproved(kit, estimateClipInr(db, model, length) ?? 0);
      const saved = kit.prompts.find((p) => p.key === `video-${i}`)!;
      const text = saved.edited ? saved.text : forgeVideoPrompt(sceneContext(forge, i, 'video'), length);
      const name = rel(`clip-${i}-${key}.mp4`);
      const spent = await makeSceneClip(db, model, text, abs(a.image!), length, abs(name), a, key, kit.id, save);
      Object.assign(a, { clip: name, clipKey: key });
      kit.cost.spentInr = Number((kit.cost.spentInr + spent).toFixed(2));
      save();
    }
  }

  const photos = new Map<string, string>();
  for (const p of cast.products) {
    const file = hasRealPhoto(p) ? await fetchProductPhoto(db, p).catch(() => null) : null;
    if (file) photos.set(p.id, file);
    else notes.push(`${p.name.trim()} is shown without a picture because no usable photo was found.`);
  }

  // 4. The reel. The 3D cartoon also leaves a picture without words, which the post and the story use.
  const cartoon = kit.visualMode === 'cartoon-3d';
  const cartoonDir = path.join(dir, 'cartoon');
  if (cartoon && (wantsReel || kit.formats.some((f) => f !== 'reel'))) {
    step(wantsReel ? 16 : 40, 'Setting up the cartoon...');
    await buildCartoonJob({ id: kit.id, content, characters: cast.characters, products: cast.products, voices: voiceFiles, photos, areas: brand.serviceableAreas, folder: cartoonDir, look: kit.look });
    await renderCartoon(cartoonDir, wantsReel ? abs(rel('reel.mp4')) : null, (pct, text) => step(16 + Math.round(pct * 0.76), text));
  }
  if (wantsReel) {
    const reelId = `reel-${kit.id}`;
    const scenes = content.scenes.map((s, i): ReelScene => ({
      id: `sc-${i + 1}`,
      order: i + 1,
      title: s.onScreenText || content.title,
      sceneType: 'product-showcase',
      overlayText: s.onScreenText,
      subText: s.subText,
      subtitleText: s.subtitle,
      voiceoverSegment: s.spoken,
      badgeText: { Hindi: 'ऐप पर ऑर्डर', Hinglish: 'App par order', English: 'Order on app' }[kit.language],
      durationSec: Number(seconds[i].toFixed(2)),
      transition: TRANSITIONS[i % TRANSITIONS.length],
      motionEffect: MOTIONS[i % MOTIONS.length],
      bgColor: SCENE_COLOURS[i % SCENE_COLOURS.length].bg,
      accentColor: SCENE_COLOURS[i % SCENE_COLOURS.length].accent,
      productId: s.productId && photos.has(s.productId) ? s.productId : undefined,
      mediaUrl: s.productId && photos.has(s.productId) ? cast.products.find((p) => p.id === s.productId)!.imageUrl : undefined,
      characterId: s.characterId,
      plate: !usesPictures(kit.visualMode) ? undefined : { image: kit.assets.scenes[i].image, clip: kit.visualMode === 'ai-video' ? kit.assets.scenes[i].clip : undefined },
    }));
    const starts = computeSceneStarts(scenes);
    const lead = 0.35;
    for (let i = 0; i < scenes.length; i++) scenes[i].mouthOpen = await mouthTimes(voiceFiles[i], lead);
    await joinVoice(voiceFiles.map((file, i) => ({ file, at: starts[i] + lead })), path.join(VOICEOVER_DIR, `vo-${reelId}.wav`));

    const existing = db.reels.find((r) => r.id === reelId);
    const reel: ReelProject = {
      id: reelId,
      title: content.title,
      briefPrompt: kit.idea,
      visualStyle: 'vector-art',
      look: 'kit',
      hookLine: content.hook,
      voiceoverScript: content.scenes.map((s) => s.spoken).join(' '),
      caption: content.caption,
      hashtags: content.hashtags,
      language: kit.language,
      aspectRatio: '9:16',
      resolution: '1080x1920',
      fps: 30,
      audioTrackName: 'Minimal groove',
      musicTrackId: 'minimal-groove',
      enableSfx: true,
      enableVoiceoverTts: true,
      voiceoverAudioUrl: `/api/reels/${reelId}/voiceover`,
      subtitleTimings: content.scenes.map((s, i) => ({
        startSec: Number((starts[i] + lead).toFixed(2)), endSec: Number((starts[i] + seconds[i] - 0.3).toFixed(2)), text: s.subtitle,
      })),
      includeEndCard: true,
      endCardHeadline: kit.language === 'Hindi' ? 'बालाजी प्रोविज़न स्टोर' : brand.storeName,
      endCardCta: content.story.cta || content.post.cta,
      scenes,
      renderStatus: 'RENDERING',
      createdAt: existing?.createdAt || now(),
      updatedAt: now(),
    };
    const name = rel('reel.mp4');
    const result = cartoon
      ? await finishedCartoon(reelId, abs(name))
      : await renderReelToMp4(reel, brand, undefined, db.supabaseConfig, cast.products, (_stage, pct, text) => step(72 + Math.round(pct * 0.2), text));
    if (!result.ok || !result.filePath) throw new Error(result.error || 'The video could not be put together.');
    Object.assign(reel, {
      renderStatus: 'READY', renderedVideoUrl: result.publicUrl, fileSizeBytes: result.fileSizeBytes, durationActualSec: result.durationActualSec,
    });
    if (existing) Object.assign(existing, reel);
    else db.reels.unshift(reel);
    if (!cartoon) fs.copyFileSync(result.filePath, abs(name));
    Object.assign(kit.assets, { reelId, reelFile: name, reelDurationSec: result.durationActualSec });
  }

  // 5. The still images.
  step(94, 'Designing the post and story...');
  const lead = cast.characters[0] ? (await ensureCharacterArt(cast.characters[0])).closed : undefined;
  const sceneImage = cartoon ? posterFile(cartoonDir) : kit.assets.scenes[0]?.image && usesPictures(kit.visualMode) ? abs(kit.assets.scenes[0].image) : undefined;
  const postProduct = cast.products.find((p) => p.id === content.post.productId && photos.has(p.id));
  if (kit.formats.includes('post') || kit.formats.includes('whatsapp')) {
    await renderStill({
      kind: 'post', ...content.post, product: postProduct, productImageFile: postProduct && photos.get(postProduct.id),
      characterImageFile: lead, sceneImageFile: sceneImage, brand,
    }, abs(rel('post.jpg')));
    kit.assets.postFile = rel('post.jpg');
  }
  if (kit.formats.includes('story')) {
    const second = cast.characters[1] ? (await ensureCharacterArt(cast.characters[1])).closed : lead;
    await renderStill({
      kind: 'story', headline: content.story.headline, subheadline: content.story.body, body: '', cta: content.story.cta,
      product: postProduct, productImageFile: postProduct && photos.get(postProduct.id),
      characterImageFile: second, sceneImageFile: sceneImage, brand,
    }, abs(rel('story.jpg')));
    kit.assets.storyFile = rel('story.jpg');
  }

  kit.assets.renderKey = renderFingerprint(kit);
  kit.contentHash = fingerprint(kit);
  kit.notes = notes;
  await refreshPlan(db, kit, cast);
  touch(kit, { status: 'AWAITING_APPROVAL', progress: 100, message: 'Ready for you to check.', error: undefined });
}

/** Ties an approval to the exact words and files that will be published. */
export function fingerprint(kit: MarketingKit): string {
  const files = [kit.assets.reelFile, kit.assets.postFile, kit.assets.storyFile].map((f) =>
    f && mediaExists(f) ? crypto.createHash('sha256').update(fs.readFileSync(path.join(MEDIA_DIR, f))).digest('hex') : ''
  );
  const c = kit.content!;
  return resultKey(files, c.caption, c.hashtags, c.whatsappMessage, kit.aiDisclosure);
}

/** Saves the owner's edits. Only changes that are seen or heard need the media to be made again. */
export async function editKit(
  db: StudioDatabase, kit: MarketingKit, patch: { content?: Partial<KitContent>; prompts?: Record<string, string>; aiDisclosure?: boolean }
): Promise<void> {
  if (isBusy(kit)) throw new KitError('Wait until the current step is finished.', 409);
  if (!kit.content) throw new KitError('There is no script to edit yet.');
  const cast = await gather(db, kit);
  if (patch.content) {
    kit.content = normaliseContent({ ...kit.content, ...patch.content }, cast.products, cast.characters, kit.visualMode);
    kit.issues = findProblems(db, kit, kit.content, cast.products);
  }
  for (const [key, text] of Object.entries(patch.prompts || {})) {
    const prompt = kit.prompts.find((p) => p.key === key);
    const clean = String(text).trim().slice(0, 6000);
    if (!prompt) continue;
    if (!clean) prompt.edited = false; // Empty means: go back to the studio's own prompt.
    else if (clean !== prompt.text) Object.assign(prompt, { text: clean, edited: true });
  }
  if (typeof patch.aiDisclosure === 'boolean') kit.aiDisclosure = patch.aiDisclosure;
  await refreshPlan(db, kit, cast);
  invalidateApproval(kit);
}

export function invalidateApproval(kit: MarketingKit): void {
  const upToDate = Boolean(kit.assets.renderKey) && kit.assets.renderKey === renderFingerprint(kit) && !kit.issues.length;
  kit.contentHash = upToDate ? fingerprint(kit) : undefined;
  touch(kit, {
    status: upToDate ? 'AWAITING_APPROVAL' : 'SCRIPT_READY',
    message: upToDate ? 'Ready for you to check.' : 'Changed. Press Make to update the video and images.',
    approvedHash: undefined, approvedAt: undefined, approvedBy: undefined, scheduledAtUtc: undefined, error: undefined,
  });
}

export function addLesson(db: StudioDatabase, lesson: Omit<PromptLesson, 'id' | 'createdAt'>): void {
  const text = lesson.text.trim().slice(0, 240);
  if (!text) return;
  db.promptLessons = [{ ...lesson, text, id: `les-${crypto.randomUUID().slice(0, 8)}`, createdAt: now() }, ...(db.promptLessons || [])].slice(0, 80);
}

/** Rewrites the script with the owner's note. */
export function rewriteScript(db: StudioDatabase, kit: MarketingKit, note: string, remember: boolean): void {
  if (isBusy(kit)) throw new KitError('Wait until the current step is finished.', 409);
  const text = note.trim().slice(0, 1000);
  if (!text) throw new KitError('Write what should be different.');
  kit.feedback.push({ text, at: now() });
  if (remember) addLesson(db, { step: 'script', model: '', verdict: 'keep', text });
  const before = kit.content ? `The owner read the version below and asks for this change: "${text}". Change what is needed and keep the rest.\n\n${JSON.stringify(kit.content)}` : text;
  touch(kit, { status: 'WRITING', progress: 5, message: 'Rewriting the script...', error: undefined, approvedHash: undefined, contentHash: undefined, scheduledAtUtc: undefined });
  runInBackground(kit, 'FAILED', () => writeStage(kit, before, false), 'words');
}

/** Orders a new take of one scene. The note goes into that prompt, and into later work if asked. */
export async function retakeScene(
  db: StudioDatabase, kit: MarketingKit, sceneIndex: number, step: 'image' | 'video', note: string, remember: boolean
): Promise<void> {
  if (isBusy(kit)) throw new KitError('Wait until the current step is finished.', 409);
  const assets = kit.assets.scenes[sceneIndex];
  if (step === 'image' && usesSheet(kit) && sceneIndex >= 0 && assets && !assets.solo) {
    // One frame of the sheet is drawn again as its own picture; the others stay as they are.
    assets.solo = true;
    await refreshPlan(db, kit);
  }
  const prompt = kit.prompts.find((p) => p.key === (sceneIndex < 0 ? 'sheet' : `${step}-${sceneIndex}`));
  if (!prompt || (!assets && sceneIndex >= 0)) throw new KitError('That scene has no such result to redo.', 404);
  const text = note.trim().slice(0, 400);
  if (!text) throw new KitError('Say what was wrong, so the next take is better.');
  if (remember) addLesson(db, { step, model: kit.models[step].model, verdict: 'avoid', text });
  Object.assign(prompt, { text: `${prompt.text}\n\nImportant correction after the last take: ${text}`, edited: true });
  // A new sheet brings a new frame for every scene.
  if (sceneIndex < 0) kit.assets.scenes.forEach((a) => delete a.solo);
  await refreshPlan(db, kit);
  invalidateApproval(kit);
}

export function rateKit(db: StudioDatabase, kit: MarketingKit, verdict: 'keep' | 'avoid', note: string): void {
  kit.rating = { verdict, note: note.trim().slice(0, 240) };
  if (kit.rating.note) addLesson(db, { step: 'script', model: '', verdict, text: kit.rating.note });
  touch(kit, {});
}

export function switchModels(db: StudioDatabase, kit: MarketingKit, chosen: NewKit['models'] = {}): Promise<void> {
  if (isBusy(kit)) throw new KitError('Wait until the current step is finished.', 409);
  // Who will write the next version changes nothing that is already seen or heard, so a finished film stays finished.
  const same = Boolean(kit.assets.renderKey) && kit.assets.renderKey === renderFingerprint(kit) && Object.keys(chosen).join() === 'script';
  kit.models = Object.keys(chosen).length ? { ...kit.models, ...chosen } : choicesFor(db, kit.visualMode, kit.visualStyle);
  if (same) kit.assets.renderKey = renderFingerprint(kit);
  return refreshPlan(db, kit).then(() => (same ? touch(kit, {}) : invalidateApproval(kit)));
}

/** Jobs that were running when the studio stopped are marked clearly instead of hanging forever. */
export function recoverKits(db: StudioDatabase): void {
  for (const kit of getKits(db)) {
    if (kit.status === 'WRITING') Object.assign(kit, { status: 'FAILED', error: 'The studio was closed while this was being prepared. Press Try again.' });
    if (kit.status === 'PRODUCING') Object.assign(kit, { status: 'NEEDS_ATTENTION', error: 'The studio was closed while this was being made. Press Make to continue. Anything already paid for is reused.' });
    if (kit.status === 'PUBLISHING') {
      kit.deliveries.filter((d) => d.status === 'SENDING').forEach((d) => {
        Object.assign(d, { status: 'UNKNOWN', error: 'The studio was closed while this was being sent. Check the account before trying again.' });
      });
      Object.assign(kit, { status: 'NEEDS_ATTENTION', error: 'The studio was closed while publishing. Check which posts went out.' });
    }
  }
  saveDatabase(db);
}

export function retryKit(db: StudioDatabase, kit: MarketingKit): void {
  if (isBusy(kit)) throw new KitError('This piece is still being worked on.', 409);
  if (kit.content) throw new KitError('The script is already written. Press Make instead.');
  kit.models = choicesFor(db, kit.visualMode, kit.visualStyle);
  touch(kit, { status: 'WRITING', progress: 5, message: 'Writing the script...', error: undefined });
  runInBackground(kit, 'FAILED', () => writeStage(kit, '', true), 'words');
}

export function deleteKit(db: StudioDatabase, kit: MarketingKit): void {
  if (isBusy(kit)) throw new KitError('Wait until the current step is finished.', 409);
  db.kits = getKits(db).filter((k) => k.id !== kit.id);
  db.reels = db.reels.filter((r) => r.id !== `reel-${kit.id}`);
  saveDatabase(db);
  if (/^kit-[0-9a-f]{8}$/.test(kit.id)) fs.rmSync(path.join(MEDIA_DIR, kit.id), { recursive: true, force: true });
}
