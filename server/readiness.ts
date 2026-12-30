import fs from 'node:fs';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { getBrain, listSampleContacts } from './brandBrain.ts';
import { cartoonProblem } from './cartoonReel.ts';
import { estimateClipInr, videoQuality, voiceFor } from './mediaModels.ts';
import { speechInr, type CatalogModel } from './modelCatalog.ts';
import { verifyOpenRouterConnection } from './openrouterProvider.ts';
import { guessSeconds, pickClipSeconds, resultKey, usesPictures, usesSheet } from './promptForge.ts';
import { MEDIA_DIR, resolveSceneMediaFile } from './reelRenderer.ts';
import type { CostLine, KitContent, MarketingKit, ModelStep, ProductItem, ReadinessItem, StudioCharacter, StudioDatabase } from './types.ts';

const PLACEHOLDER_PHOTO = /^\/src\/assets\/images\/product_/;
const MIN_PHOTO_PX = 450;
const photoWidths = new Map<string, number>();

export const hasRealPhoto = (p: ProductItem) => Boolean(p.imageUrl) && !PLACEHOLDER_PHOTO.test(p.imageUrl);

/** Downloads a product photo once and keeps it, so shaky image hosts cannot break a later render. */
export async function fetchProductPhoto(db: StudioDatabase, p: ProductItem): Promise<string | null> {
  if (!p.imageUrl) return null;
  const dir = path.join(MEDIA_DIR, 'products');
  fs.mkdirSync(dir, { recursive: true });
  const tag = resultKey(p.imageUrl);
  const existing = fs.readdirSync(dir).find((f) => f.startsWith(`media-${tag}.`));
  if (existing) return path.join(dir, existing);
  return resolveSceneMediaFile(p.imageUrl, dir, tag, db.supabaseConfig);
}

/** PNG, JPEG, WebP and GIF headers are read by ffprobe; 0 means it is not a usable picture. */
async function photoWidth(file: string): Promise<number> {
  const known = photoWidths.get(file);
  if (known !== undefined) return known;
  const width = await new Promise<number>((resolve) =>
    execFile('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width', '-of', 'csv=p=0', file], (err, out) =>
      resolve(err ? 0 : parseInt(out, 10) || 0)
    )
  );
  photoWidths.set(file, width);
  return width;
}

export interface ReadinessInput {
  db: StudioDatabase;
  kit: Pick<MarketingKit, 'formats' | 'visualMode' | 'language' | 'idea'> & Partial<Pick<MarketingKit, 'assets' | 'content' | 'frames'>>;
  characters: StudioCharacter[];
  products: ProductItem[];
  models: Partial<Record<ModelStep, CatalogModel>>;
  /** Known only after the script is written. */
  content?: KitContent;
}

/** The steps this kit really needs, so nobody is asked to connect a model they will not use. */
export function neededSteps(kit: Pick<MarketingKit, 'formats' | 'visualMode'> & Partial<Pick<MarketingKit, 'assets' | 'content'>>): ModelStep[] {
  if (kit.visualMode === 'own-film') return ['script'];
  const reel = kit.formats.includes('reel');
  const allRecorded = Boolean(kit.content?.scenes.length) && kit.content!.scenes.every((_, i) => kit.assets?.scenes[i]?.ownVoice);
  return [
    'script',
    ...(usesPictures(kit.visualMode) ? (['image'] as const) : []),
    ...(reel && kit.visualMode === 'ai-video' ? (['video'] as const) : []),
    ...(reel && !allRecorded ? (['voice'] as const) : []),
  ];
}

const STEP_NAME: Record<ModelStep, string> = { script: 'script', image: 'picture', video: 'video', voice: 'voice' };

/** Checks the data and the models before any money is spent. */
export async function checkReadiness(input: ReadinessInput): Promise<ReadinessItem[]> {
  const { db, kit, characters, products, models, content } = input;
  const items: ReadinessItem[] = [];
  const add = (level: ReadinessItem['level'], area: ReadinessItem['area'], message: string, step?: ModelStep) => items.push({ level, area, message, ...(step ? { step } : {}) });
  const brain = getBrain(db);

  if (!brain.updatedAt) add('improve', 'business', 'Your business facts have not been reviewed yet. Open "My Business", correct them and press Save.');
  else add('good', 'business', 'Business facts reviewed.');
  const samples = listSampleContacts(db);
  if (samples.length) add('improve', 'business', `Your ${samples.join(', ')} still show the template's sample values, so they are left out of posts. Enter the real ones in "My Business".`);
  if (!brain.offers.length) add('improve', 'business', 'No offers are saved, so none will be mentioned. Add current offers in "My Business" if you have any.');

  if (kit.idea.trim().length < 20) add('improve', 'idea', 'The idea is very short. One more sentence about who it is for or what should happen gives a much better script.');

  for (const p of products) {
    if (!p.active || !p.inStock || p.stockQty <= 0) add('stop', 'products', `${p.name} is out of stock.`);
    if (!hasRealPhoto(p)) {
      add('improve', 'products', `${p.name} has no real photo, so it is left out of the visuals. Add one in the product catalogue.`);
      continue;
    }
    const file = await fetchProductPhoto(db, p).catch(() => null);
    const width = file ? await photoWidth(file) : 0;
    if (!width) add('improve', 'products', `The photo of ${p.name} could not be loaded, so it is left out of the visuals.`);
    else if (width < MIN_PHOTO_PX) add('improve', 'products', `The photo of ${p.name} is only ${width} pixels wide and may look blurry. ${MIN_PHOTO_PX} or more is better.`);
    else add('good', 'products', `${p.name}: photo and price are ready.`);
  }

  for (const c of characters) {
    if (c.personality.trim().length < 25) add('improve', 'characters', `${c.name} has a very short personality. Two sentences make the dialogue far more natural.`);
  }
  if (kit.visualMode === 'cartoon-3d') {
    if (!characters.length) add('stop', 'characters', 'The 3D cartoon needs at least one character.');
    const problem = cartoonProblem();
    if (problem) add('stop', 'models', problem);
  } else if (kit.formats.includes('reel') && !characters.length) add('improve', 'characters', 'No character is chosen. Reels with a face on screen hold attention better.');

  for (const step of neededSteps(kit)) {
    // Once the script exists its model is no longer needed to make the rest.
    if (step === 'script' && content) continue;
    const m = models[step];
    if (!m) {
      add('stop', 'models', `The chosen ${STEP_NAME[step]} model is no longer offered. Pick another in "AI Models".`, step);
      continue;
    }
    if (!m.connected) {
      add('stop', 'models', m.provider === 'local'
        ? 'The free Hindi voices are not installed. Run "npm run setup:voice" once.'
        : `${m.name} is not connected. Add its key in "Connections".`, step);
      continue;
    }
    if (m.fit === 'poor') add('improve', 'models', `${m.name}: ${m.notes[0] || 'not a good match for this kind of content.'}`);
    else add('good', 'models', `${m.name} suits the ${STEP_NAME[step]} step.`);

    if (step === 'voice' && m.provider === 'openrouter') {
      characters.forEach((c) => {
        if (!c.modelVoices?.[m.model] && voiceFor(m, c, 0)) {
          add('improve', 'characters', `No ${m.name} voice is chosen for ${c.name}, so one is picked automatically. Choose it in "Characters" to be sure it fits.`);
        }
      });
    }
    if (step === 'video' && content && m.video) {
      const longest = Math.max(...content.scenes.map((s) => guessSeconds(s.spoken)));
      const max = Math.max(...m.video.supportedDurations, 0);
      if (max && longest > max + 0.5) add('improve', 'models', `${m.name} makes clips up to ${max} seconds, but one line needs about ${Math.ceil(longest)}. The last frame will be held. Shorten that line for a smoother scene.`);
    }
  }
  return items;
}

export function readinessScore(items: ReadinessItem[]): number {
  if (items.some((i) => i.level === 'stop')) return 0;
  return Math.max(20, 100 - items.filter((i) => i.level === 'improve').length * 10);
}

/** What producing this kit will cost, step by step, before anything is bought. */
export function estimateCost(input: ReadinessInput & { content: KitContent; reuse?: { images: Set<number>; clips: Set<number>; voiceTodo: Set<number> } }): CostLine[] {
  const { db, kit, models, content, reuse } = input;
  const steps = neededSteps(kit);
  const lines: CostLine[] = [];
  const reel = kit.formats.includes('reel');
  if (steps.includes('image')) {
    const total = reel ? content.scenes.length : 1;
    const count = Array.from({ length: total }, (_, i) => i).filter((i) => !reuse?.images.has(i)).length;
    const unit = models.image?.unitInr ?? null;
    const sheet = usesSheet(kit) ? models.image?.sheet : undefined;
    const solo = Array.from({ length: total }, (_, i) => i).filter((i) => kit.assets?.scenes[i]?.solo && !reuse?.images.has(i)).length;
    if (sheet) {
      const need = count > solo;
      const parts = [need ? `1 storyboard picture with ${total} frames${sheet.size ? ` in ${sheet.size}` : ''}` : '', solo ? `${solo} single frame${solo === 1 ? '' : 's'}` : ''].filter(Boolean);
      const inr = (need && sheet.inr === null) || (solo && unit === null) ? null : Number(((need ? sheet.inr! : 0) + solo * (unit || 0)).toFixed(2));
      lines.push({ step: 'image', label: parts.join(' and ') || '0 pictures, already made', inr });
    } else lines.push({ step: 'image', label: `${count} picture${count === 1 ? '' : 's'}`, inr: unit === null ? null : Number((count * unit).toFixed(2)) });
  }
  if (steps.includes('video') && models.video) {
    const parts = content.scenes.map((s, i) =>
      reuse?.clips.has(i) ? 0 : estimateClipInr(db, models.video!, pickClipSeconds(models.video, guessSeconds(s.spoken)))
    );
    const todo = content.scenes.filter((_, i) => !reuse?.clips.has(i));
    const count = todo.length;
    const seconds = todo.reduce((n, s) => n + pickClipSeconds(models.video, guessSeconds(s.spoken)), 0);
    lines.push({
      step: 'video', label: `${count} video clip${count === 1 ? '' : 's'}${count ? `, ${seconds} seconds in ${videoQuality(models.video)}` : ''}`,
      inr: parts.some((p) => p === null) ? null : Number(parts.reduce<number>((a, b) => a + (b || 0), 0).toFixed(2)),
    });
  }
  if (steps.includes('voice') && models.voice) {
    const letters = content.scenes.reduce((n, s, i) => (reuse && !reuse.voiceTodo.has(i) ? n : n + s.spoken.length), 0);
    const unit = models.voice.unitInr;
    lines.push({
      step: 'voice', label: letters ? `${letters} letters` : 'Already recorded',
      inr: !letters ? 0 : unit === null ? null : Number(speechInr(models.voice, content.scenes.filter((_, i) => !reuse || reuse.voiceTodo.has(i)).map((x) => x.spoken.length)).toFixed(2)),
    });
  }
  return lines;
}


const CREDIT_CHECK_MS = 2 * 60_000;
let creditCheckedAt = 0;

async function openRouterCreditInr(db: StudioDatabase): Promise<number | null> {
  if (Date.now() - creditCheckedAt > CREDIT_CHECK_MS) {
    creditCheckedAt = Date.now();
    await verifyOpenRouterConnection(db).catch(() => undefined);
  }
  const usd = db.providerStats?.openrouter?.creditBalanceUsd;
  return typeof usd === 'number' ? usd * (Number(db.brandSettings.usdToInrRate) || 85) : null;
}

/** Holds the whole plan against every limit first, so a job never stops half way after money was spent. */
export async function checkBudget(
  input: ReadinessInput & { content: KitContent }, lines: CostLine[]
): Promise<ReadinessItem[]> {
  const { db, kit, content, models } = input;
  const total = lines.reduce((sum, l) => sum + (l.inr || 0), 0);
  const paid = lines.some((l) => l.inr !== 0);
  if (!paid) return [];
  const b = db.brandSettings;
  const items: ReadinessItem[] = [];
  const stop = (message: string) => items.push({ level: 'stop', area: 'budget', message: `${message} Raise the limit under AI Models, or choose a cheaper model.` });
  const money = (n: number) => `₹${Number.isInteger(n) ? n : n.toFixed(2)}`;

  const largest = Math.max(
    lines.some((l) => l.step === 'image' && l.inr !== 0) ? (usesSheet(kit) && models.image?.sheet ? (models.image.sheet.inr || 0) / content.scenes.length : models.image?.unitInr || 0) : 0,
    ...(lines.some((l) => l.step === 'video' && l.inr !== 0) && models.video
      ? content.scenes.map((s) => estimateClipInr(db, models.video!, pickClipSeconds(models.video, guessSeconds(s.spoken))) || 0)
      : [0])
  );
  const perScene = Number(b.maxCostPerSceneInr) || 15;
  const perAd = Number(b.maxCostPerAdInr) || 50;
  if (largest > perScene) stop(`One scene costs about ${money(largest)}, above your limit of ${money(perScene)} for one scene.`);
  if (total > perAd) stop(`This piece costs about ${money(total)}, above your limit of ${money(perAd)} for one piece.`);

  const now = new Date().toISOString();
  const spent = (prefix: string) => db.aiUsage.filter((u) => u.timestamp.startsWith(prefix)).reduce((sum, u) => sum + u.estimatedCostInr, 0);
  const day = spent(now.slice(0, 10));
  const month = spent(now.slice(0, 7));
  const daily = Number(b.dailyBudgetInr) || 250;
  if (day + total > daily) stop(`You have spent ${money(day)} today, so this would go above your daily limit of ${money(daily)}.`);
  if (month + total > b.monthlyBudgetInr) stop(`You have spent ${money(month)} this month, so this would go above your monthly limit of ${money(b.monthlyBudgetInr)}.`);

  const calls = lines.reduce((n, l) => n + (l.inr === 0 ? 0 : l.step === 'voice' ? content.scenes.length : parseInt(l.label, 10) || 0), 0);
  const jobsToday = db.aiUsage.filter((u) => u.timestamp.startsWith(now.slice(0, 10)) && u.status !== 'FAILED').length;
  if (jobsToday + calls > b.maxDailyJobs) stop(`This needs ${calls} requests, but only ${Math.max(0, b.maxDailyJobs - jobsToday)} of your ${b.maxDailyJobs} per day are left.`);

  const usesOpenRouter = lines.some((l) => l.inr !== 0 && models[l.step]?.provider === 'openrouter' && models[l.step]?.connected);
  if (usesOpenRouter) {
    const credit = await openRouterCreditInr(db);
    if (credit !== null && credit < total) {
      items.push({ level: 'stop', area: 'budget', message: `Your OpenRouter balance is about ${money(credit)}, but this needs about ${money(total)}. Add credit at openrouter.ai first.` });
    }
  }
  if (!items.length) items.push({ level: 'good', area: 'budget', message: 'Within all your spending limits.' });
  return items;
}
