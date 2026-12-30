import { isGeminiApiKeyConfigured, isOpenRouterConfigured } from './aiProviders.ts';
import { isQwenApiKeyConfigured } from './alibabaQwenProvider.ts';
import { resolveImageModel, resolveTextModel } from './geminiService.ts';
import {
  fetchOpenRouterEndpointDetails,
  fetchOpenRouterImageModels,
  fetchOpenRouterVideoModels,
  fetchWithTimeout,
  resolveOpenRouterBaseUrl,
} from './openrouterProvider.ts';
import { isClaudeSubscriptionReady } from './claudeCli.ts';
import type { SheetPlan } from './storyboard.ts';
import type { ModelChoice, ModelChoices, ModelProvider, ModelStep, ModelTask, OpenRouterVideoModelInfo, StudioDatabase, VisualMode, VisualStyle } from './types.ts';
import { VAAYA_INR_PER_USD, isVaayaConfigured, listVaayaClips, listVaayaPictures, listVaayaVoices, vaayaTextPrices } from './vaaya.ts';
import { isLocalVoiceReady } from './voiceLocal.ts';

export interface VoiceModelInfo {
  /** What even the shortest line costs, where whole blocks are charged, and how many letters a block has. */
  leastInr?: number;
  block?: number;
  voices: string[];
  languages: string[];
  formats: string[];
  takesInstructions: boolean;
}

export interface CatalogModel {
  provider: ModelProvider;
  model: string;
  name: string;
  /** Plain-language price, e.g. "₹1.6 per image". */
  price: string;
  /** Rupees per unit: per finished script, per image, per second of video, per 100 spoken characters. */
  unitInr: number | null;
  connected: boolean;
  /** Why this model suits or does not suit the studio's reels and posts. */
  fit: 'great' | 'ok' | 'poor';
  notes: string[];
  maxReferences?: number;
  /** What the maker says about it. */
  about?: string;
  /** Pictures only: the sizes it offers, such as 1K, 2K and 4K. */
  sizes?: string[];
  /** Pictures only: what one storyboard sheet costs, when the piece uses one. */
  sheet?: SheetPlan;
  /** Video only: the quality the owner chose. */
  quality?: string;
  video?: OpenRouterVideoModelInfo;
  voice?: VoiceModelInfo;
}

const TTL_MS = 10 * 60_000;
const cache = new Map<string, { at: number; value: unknown }>();

async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;
  const value = await load();
  cache.set(key, { at: Date.now(), value });
  return value;
}

const rate = (db: StudioDatabase) => Number(db.brandSettings.usdToInrRate) || 85;
const inr = (n: number) => `₹${n < 1 ? n.toFixed(2) : n.toFixed(n < 10 ? 1 : 0)}`;

/** A complete kit script is roughly this many tokens. */
const SCRIPT_TOKENS = { input: 4500, output: 3500 };

interface RawTextModel {
  id: string;
  name: string;
  description?: string;
  pricing?: { prompt?: string; completion?: string };
  supported_parameters?: string[];
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetchWithTimeout(`${resolveOpenRouterBaseUrl()}${path}`, { method: 'GET' }, 15_000);
  if (!res.ok) throw new Error(`The model list could not be loaded (HTTP ${res.status}).`);
  return ((await res.json()) as { data: T }).data;
}

async function listScriptModels(db: StudioDatabase): Promise<CatalogModel[]> {
  const direct: CatalogModel[] = [
    // Only for owners who switched it on. Asking for it otherwise would start Claude for nothing.
    ...(db.useClaudePlan ? [{
      provider: 'claude-subscription' as const, model: '', name: 'Claude (your Claude plan)', price: 'Included in your plan', unitInr: 0,
      connected: await isClaudeSubscriptionReady(), fit: 'ok' as const,
      notes: ['Uses the Claude Code sign-in on this computer. For your own use only.'],
    }] : []),
    {
      provider: 'claude-api', model: '', name: 'Claude (API key)', price: 'Billed by Anthropic', unitInr: null,
      connected: Boolean(process.env.ANTHROPIC_API_KEY), fit: 'ok', notes: [],
    },
    {
      provider: 'gemini', model: resolveTextModel(db.brandSettings.textModel), name: `Gemini direct (${resolveTextModel(db.brandSettings.textModel)})`,
      price: 'Billed by Google', unitInr: null, connected: isGeminiApiKeyConfigured(), fit: 'ok', notes: [],
    },
  ];
  const raw = await cached('text', () => getJson<RawTextModel[]>('/models'));
  const viaOpenRouter = raw
    // Batch and alias entries are not usable for an instant answer.
    .filter((m) => (m.supported_parameters || []).includes('structured_outputs') && !/:(batch|flex)$/.test(m.id) && !m.id.startsWith('~'))
    .map((m): CatalogModel => {
      const usd = Number(m.pricing?.prompt) * SCRIPT_TOKENS.input + Number(m.pricing?.completion) * SCRIPT_TOKENS.output;
      const unitInr = Number.isFinite(usd) && usd >= 0 ? usd * rate(db) : null;
      return {
        provider: 'openrouter', model: m.id, name: m.name, unitInr,
        price: unitInr === null ? 'Price varies' : unitInr === 0 ? 'Free' : `about ${inr(unitInr)} per script`,
        connected: isOpenRouterConfigured(), fit: 'ok', notes: [],
      };
    });
  // The same models, paid in rupees. Vaaya being unreachable must not empty the list.
  const prices = await vaayaTextPrices().catch(() => new Map<string, [number, number]>());
  const viaVaaya = viaOpenRouter.filter((m) => prices.has(m.model)).map((m): CatalogModel => {
    const [a, b] = prices.get(m.model)!;
    const unitInr = (a * SCRIPT_TOKENS.input + b * SCRIPT_TOKENS.output) * VAAYA_INR_PER_USD;
    return { ...m, provider: 'vaaya', name: `${m.name} (Vaaya)`, unitInr, price: `about ${inr(unitInr)} per script`, connected: isVaayaConfigured() };
  }).filter((m) => m.unitInr! > 0);
  return [...viaOpenRouter, ...viaVaaya, ...direct];
}

/** Good writers to start from. Order and reasons: votes for creative writing on arena.ai and OpenRouter's prices, December 2026. Nobody publishes such a test for Hindi. */
const WRITERS: Array<[RegExp, string]> = [
  [/^google\/gemini-4-carbon$/, 'Near the top in votes for creative writing.'],
  [/^openai\/gpt-6\.3-astra$/, 'First in votes for creative writing, and the dearest here.'],
  [/^anthropic\/claude-opus-5\.6$/, 'From the Claude family, which does well in votes for creative writing.'],
  [/^anthropic\/claude-sonnet-5\.6$/, 'Half the price of Claude Opus.'],
  [/^google\/gemini-helium$/, 'A good price for everyday writing.'],
  [/^deepseek\/deepseek-v4\.1-flash-1214$/, 'Very cheap. Good for trying many ideas.'],
];
/** The writer before anything is picked: good, and about three rupees for a whole script. */
const FIRST_WRITER = 'google/gemini-helium';

export function suggestedFor(m: CatalogModel, step: ModelStep): { at: number; why: string } | undefined {
  if (step === 'script') {
    const at = WRITERS.findIndex(([re]) => re.test(m.model));
    return at < 0 || (m.provider !== 'openrouter' && m.provider !== 'vaaya') ? undefined : { at, why: WRITERS[at][1] };
  }
  if (step !== 'voice') return undefined;
  if (m.provider === 'local') return { at: 0, why: 'Speaks Hindi, and needs no internet.' };
  return m.fit === 'great' ? { at: m.model.startsWith('sarvam/') ? 1 : 2, why: m.notes[0] || 'Names Hindi as one of its languages.' } : undefined;
}

/** What the owner is offered. A direct connection to one maker is only shown once its key is there; the rest comes from OpenRouter and Vaaya. */
export const offered = (m: CatalogModel) => m.connected || ['openrouter', 'vaaya', 'local'].includes(m.provider);

/** What some spoken letters cost with this voice, one line at a time. */
export function speechInr(m: CatalogModel, letters: number[]): number {
  const { leastInr, block } = m.voice || {};
  if (!leastInr || !block) return (letters.reduce((a, b) => a + b, 0) / 100) * (m.unitInr || 0);
  return letters.reduce((sum, n) => sum + (n ? Math.max(leastInr, Math.ceil(n / block) * (block / 100) * (m.unitInr || 0)) : 0), 0);
}

async function listImageModels(db: StudioDatabase): Promise<CatalogModel[]> {
  const catalog = await fetchOpenRouterImageModels();
  const direct: CatalogModel[] = [
    {
      provider: 'gemini', model: resolveImageModel(db.brandSettings.imageModel), name: `Gemini direct (${resolveImageModel(db.brandSettings.imageModel)})`,
      price: 'Billed by Google', unitInr: null, connected: isGeminiApiKeyConfigured(), fit: 'poor', maxReferences: 0,
      notes: ['The direct connection cannot send your character picture. Pick a Gemini image model from OpenRouter for that.'],
    },
    {
      provider: 'qwen', model: db.brandSettings.qwenModel, name: `Qwen direct (${db.brandSettings.qwenModel})`,
      price: inr(db.brandSettings.qwenPricePerImageUsd * rate(db)) + ' per image', unitInr: db.brandSettings.qwenPricePerImageUsd * rate(db),
      connected: isQwenApiKeyConfigured(), fit: 'poor', maxReferences: 0,
      notes: ['The direct connection cannot send your character picture. Pick Qwen from OpenRouter for that.'],
    },
  ];
  const viaOpenRouter = catalog.models
    .filter((m) => m.supportedAspectRatios.includes('9:16') && !/vector|remove-background|panorama|utility|:(batch|flex)$|^openrouter\//i.test(m.id))
    .map((m): CatalogModel => {
      const unitInr = m.costUsdPerImage === null ? null : m.costUsdPerImage * rate(db);
      const refs = m.maxInputReferences;
      return {
        provider: 'openrouter', model: m.id, name: m.name, unitInr, maxReferences: refs, sizes: m.supportedResolutions, about: m.description,
        price: unitInr === null ? 'Select to see the price' : `${inr(unitInr)} per image`,
        connected: isOpenRouterConfigured(),
        fit: refs >= 2 ? 'great' : refs === 1 ? 'ok' : 'poor',
        notes: refs ? [] : ['Cannot look at your character picture, so the person may change from scene to scene.'],
      };
    });
  return [...viaOpenRouter, ...listVaayaPictures(), ...direct];
}

async function listVideoModels(db: StudioDatabase): Promise<CatalogModel[]> {
  const catalog = await fetchOpenRouterVideoModels();
  return catalog.models
    .filter((m) => m.compatibleForTextToVideo && (m.supportedAspectRatios.length === 0 || m.supportedAspectRatios.includes('9:16')))
    .map((m): CatalogModel => {
      const from = m.minCostPerSecUsd === null ? null : m.minCostPerSecUsd * rate(db);
      const firstFrame = m.supportedFrameImages.includes('first_frame');
      return {
        provider: 'openrouter', model: m.id, name: m.name, unitInr: from,
        price: from === null ? 'Price not published' : `from ${inr(from)} per second`,
        connected: isOpenRouterConfigured(), fit: firstFrame ? 'great' : 'poor', video: m,
        notes: firstFrame ? [] : ['Cannot start from your scene picture, so characters will not stay the same.'],
      };
    })
    .concat(listVaayaClips())
    .sort((a, b) => (a.unitInr ?? 1e9) - (b.unitInr ?? 1e9));
}

interface RawVoiceModel {
  id: string;
  name: string;
  output_modalities?: Array<{
    type: string;
    languages?: string[];
    supported_parameters?: Record<string, { values?: string[] } | undefined>;
  }>;
}

async function listVoiceModels(db: StudioDatabase): Promise<CatalogModel[]> {
  const [details, prices] = await Promise.all([
    cached('voice', () => getJson<RawVoiceModel[]>('/audio/speech/models')),
    cached('voice-prices', () => getJson<RawTextModel[]>('/models?output_modalities=speech')),
  ]);
  const local: CatalogModel = {
    provider: 'local', model: 'kokoro', name: 'Free Hindi voices on this computer', price: 'Free', unitInr: 0,
    connected: isLocalVoiceReady(), fit: 'ok', notes: ['Clear, but less expressive than paid voices.'],
  };
  const viaOpenRouter = details.map((m): CatalogModel => {
    const speech = m.output_modalities?.find((o) => o.type === 'speech');
    const params = speech?.supported_parameters || {};
    const languages = speech?.languages || [];
    const listing = prices.find((p) => p.id === m.id);
    const price = listing?.pricing;
    const about = listing?.description || '';
    const perChar = Number(price?.prompt);
    const billedOnAudio = Number(price?.completion) > 0;
    const unitInr = Number.isFinite(perChar) && !billedOnAudio ? perChar * 100 * rate(db) : null;
    const hindi = languages.some((l) => /^hi\b|^hi-/i.test(l)) || /\bhindi\b/i.test(about);
    const many = /multilingual|\b\d+\+?\s+languages/i.test(about);
    const doubt = many
      ? 'Speaks many languages, but does not name Hindi. Use "Hear it" under Characters first.'
      : languages.length
        ? 'Does not list Hindi as a supported language.'
        : 'Does not say which languages it speaks. Use "Hear it" under Characters first.';
    return {
      provider: 'openrouter', model: m.id, name: m.name, unitInr,
      price: unitInr === null ? 'Billed by length of audio' : unitInr === 0 ? 'Free' : `about ${inr(unitInr)} per 100 letters`,
      connected: isOpenRouterConfigured(),
      fit: hindi ? 'great' : many || !languages.length ? 'ok' : 'poor',
      notes: hindi ? [] : [doubt],
      voice: {
        voices: params.voice?.values || [],
        languages,
        formats: params.response_format?.values || ['mp3'],
        takesInstructions: Boolean(params.instructions),
      },
    };
  });
  const order = { great: 0, ok: 1, poor: 2 };
  return [local, ...(await listVaayaVoices().catch(() => [])), ...viaOpenRouter.sort((a, b) => order[a.fit] - order[b.fit])];
}

export function listModels(db: StudioDatabase, step: ModelStep): Promise<CatalogModel[]> {
  return { script: listScriptModels, image: listImageModels, video: listVideoModels, voice: listVoiceModels }[step](db);
}

export async function findModel(db: StudioDatabase, step: ModelStep, choice: ModelChoice): Promise<CatalogModel | undefined> {
  const found = (await listModels(db, step)).find((m) => m.provider === choice.provider && (!choice.model || m.model === choice.model));
  if (found && step === 'image' && found.provider === 'openrouter' && found.unitInr === null) {
    const details = await fetchOpenRouterEndpointDetails(found.model);
    if (typeof details?.costUsdPerImage !== 'number') return { ...found, price: 'Billed by size, no fixed price' };
    // Up to two reference pictures (the character and the first scene) go with every request.
    const usd = details.costUsdPerImage + (details.costUsdPerReference || 0) * Math.min(2, details.maxInputReferences);
    return { ...found, unitInr: usd * rate(db), price: `about ${inr(usd * rate(db))} per image` };
  }
  return found && step === 'video' && choice.quality ? { ...found, quality: choice.quality } : found;
}

/** The Claude plan is only used by owners who switched it on, also in films that were made with it before. */
const allowed = (db: StudioDatabase, choice: ModelChoice) => choice.provider !== 'claude-subscription' || Boolean(db.useClaudePlan);
export const writerFor = (db: StudioDatabase, choice: ModelChoice): ModelChoice => (allowed(db, choice) ? choice : choiceForTask(db, 'script'));

/** The owner's saved choice for each step, with sensible defaults for what they have not chosen. */
export function getModelChoices(db: StudioDatabase): ModelChoices {
  const saved = db.modelChoices || {};
  return {
    script: saved.script && allowed(db, saved.script) ? saved.script : { provider: isVaayaConfigured() && !isOpenRouterConfigured() ? 'vaaya' : 'openrouter', model: FIRST_WRITER },
    image: saved.image || { provider: 'openrouter', model: db.brandSettings.openRouterModel },
    video: saved.video || { provider: 'openrouter', model: db.brandSettings.openRouterVideoModel || '' },
    voice: saved.voice || { provider: 'local', model: 'kokoro' },
  };
}

/** size: how much there is to read and write, next to a complete film script. The price shown for a job follows it. */
export const MODEL_TASKS: Array<{ id: ModelTask; step: 'script' | 'image'; title: string; hint: string; size?: number }> = [
  { id: 'character', step: 'script', title: 'New characters', hint: 'Invents the name, nature, look and voice from your description.', size: 0.12 },
  { id: 'story', step: 'script', title: 'Stories', hint: 'Suggests storylines and turns your idea into a story.', size: 0.2 },
  { id: 'advice', step: 'script', title: 'Model suggestions', hint: 'Reads your story and compares the models that can film it.', size: 0.7 },
  { id: 'script', step: 'script', title: 'Film scripts', hint: 'Writes scenes, dialogue, captions and messages.' },
  { id: 'week', step: 'script', title: 'Weekly plan', hint: 'Thinks of the stories for a whole week.', size: 0.35 },
  { id: 'film', step: 'script', title: 'Words for finished films', hint: 'Writes the caption for a video you upload.', size: 0.4 },
  { id: 'poster', step: 'script', title: 'Poster words', hint: 'Writes headlines, posters and ads in the Poster Editor.', size: 0.1 },
  { id: 'poster-picture', step: 'image', title: 'Poster pictures', hint: 'Draws the background in the Poster Editor.' },
];

/** The same model with the price of one such job instead of a whole script. */
export function pricedFor<T extends CatalogModel>(m: T, task: ModelTask | undefined): T {
  const size = MODEL_TASKS.find((t) => t.id === task)?.size;
  return size && (m.provider === 'openrouter' || m.provider === 'vaaya') && m.unitInr ? { ...m, unitInr: m.unitInr * size, price: `about ${inr(m.unitInr * size)} each time` } : m;
}

/** The model picked for this job, or the default writer when none was picked. */
export const choiceForTask = (db: StudioDatabase, task: ModelTask): ModelChoice => {
  const own = db.modelsByTask?.[task];
  return own && allowed(db, own) ? own : getModelChoices(db).script;
};

/** 3D and realistic videos each remember the models last used for them. */
export function choicesFor(db: StudioDatabase, mode: VisualMode, style: VisualStyle): ModelChoices {
  const general = { ...getModelChoices(db), script: choiceForTask(db, 'script') };
  return structuredClone(mode === 'ai-images' || mode === 'ai-video' ? { ...general, ...db.modelsByStyle?.[style] } : general);
}
