import crypto from 'node:crypto';
import fs from 'node:fs';
import type { CatalogModel } from './modelCatalog.ts';
import type { AiUsageRecord, OpenRouterVideoModelInfo, StudioDatabase } from './types.ts';

/*
 * Vaaya (vaaya.ai): an Indian service with the text models of OpenRouter, and picture, video and Hindi voice
 * models, on one key that is recharged in rupees by UPI. Read from its public pages on 30 December 2026.
 * Every order carries the most it may cost, so Vaaya refuses it instead of charging more.
 */

const BASE = 'https://vaaya.ai/api/llm/v1';
/** Vaaya's own rate: one US cent of its price list is one rupee. */
export const VAAYA_INR_PER_USD = 100;
const TTL_MS = 10 * 60_000;

export const isVaayaConfigured = () => Boolean(process.env.VAAYA_API_KEY?.trim());

const SEEDANCE = 'Vaaya says that Seedance refuses photos of real faces. A refused clip costs nothing.';
/** [id, name, dollars per picture, how many pictures it can look at] */
const PICTURES: Array<[string, string, number, number]> = [
  ['bytedance/seedream-5.0-pro', 'Seedream 5.0 Pro', 0.05, 10],
  ['google/nano-banana-pro', 'Nano Banana Pro', 0.15, 14],
  ['bytedance/seedream-5.5', 'Seedream 5.5', 0.02, 10],
  ['bytedance/seedream-5.0-flash', 'Seedream 5.0 Flash', 0.02, 10],
  ['openai/gpt-image-2.5-flare', 'GPT Image 2.5 Flare', 0.1, 10],
  ['openai/gpt-image-2.5-sunburst', 'GPT Image 2.5 Sunburst', 0.1, 10],
  ['qwen/qwen-image-3', 'Qwen Image 3', 0.04, 3],
];
/** [id, name, dollars per second, the quality that price is for, shortest and longest clip] */
const CLIPS: Array<[string, string, number, string, number, number, string?]> = [
  ['google/veo-3.1-lite', 'Veo 3.1 Lite', 0.05, '720p', 4, 8],
  ['bytedance/seedance-2.0-mini', 'Seedance 2.0 Mini', 0.08, '720p', 4, 15, SEEDANCE],
  ['lightricks/ltx-2.5-fast', 'LTX 2.5 Fast', 0.09, '720p', 6, 20],
  ['alibaba/wan-3.0', 'Wan 3.0', 0.1, '720p', 2, 30],
  ['google/gemini-omni-flash-1.1', 'Gemini Omni Flash 1.1', 0.1, '720p', 3, 10],
  ['bytedance/seedance-2.0-fast', 'Seedance 2.0 Fast', 0.12, '720p', 4, 15, SEEDANCE],
  ['kling/kling-v3-standard', 'Kling V3 Standard', 0.13, '720p', 3, 15],
  ['bytedance/seedance-2.0', 'Seedance 2.0', 0.15, '720p', 4, 15, SEEDANCE],
  ['bytedance/seedance-2.5-flash', 'Seedance 2.5 Flash', 0.15, '720p', 4, 30, SEEDANCE],
  ['kling/kling-v3-pro', 'Kling V3 Pro', 0.17, '1080p', 3, 15],
  ['black-forest-labs/flux-3', 'FLUX 3', 0.17, '720p', 5, 20],
  ['bytedance/seedance-2.5', 'Seedance 2.5', 0.23, '720p', 4, 30, SEEDANCE],
];

const rupees = (n: number) => `₹${n < 10 ? Number(n.toFixed(1)) : Math.round(n)}`;
const name = (n: string) => `${n} (Vaaya)`;

export const listVaayaPictures = (): CatalogModel[] => PICTURES.map(([model, n, usd, maxReferences]) => ({
  provider: 'vaaya', model, name: name(n), unitInr: usd * VAAYA_INR_PER_USD, price: `${rupees(usd * VAAYA_INR_PER_USD)} per image`,
  connected: isVaayaConfigured(), fit: 'great', notes: [], maxReferences,
}));

export const listVaayaClips = (): CatalogModel[] => CLIPS.map(([model, n, usd, quality, from, to, note]) => ({
  provider: 'vaaya', model, name: name(n), unitInr: usd * VAAYA_INR_PER_USD, price: `${rupees(usd * VAAYA_INR_PER_USD)} per second in ${quality}`,
  connected: isVaayaConfigured(), fit: 'great', notes: note ? [note] : [],
  video: {
    id: model, name: n, description: note || '', supportedDurations: Array.from({ length: Math.min(to, 15) - from + 1 }, (_, i) => from + i), supportedResolutions: [quality],
    supportedAspectRatios: ['9:16'], supportedSizes: [], supportedFrameImages: ['first_frame'], generateAudio: null, supportsSeed: false, allowedPassthroughParameters: [],
    pricingSkus: {}, compatibleForTextToVideo: true, minCostPerSecUsd: usd, maxCostPerSecUsd: usd, pricingCalculationType: 'per_second', pricingNote: 'Listed by Vaaya.',
  } satisfies OpenRouterVideoModelInfo,
}));

interface VaayaVoice { id: string; name: string; price_usd: number; charged_per_started_characters?: number; languages?: string[]; language?: string; voices?: string[]; format?: string }
let voiceCache: { at: number; list: VaayaVoice[] } | null = null;
export async function listVaayaVoices(): Promise<CatalogModel[]> {
  if (!voiceCache || Date.now() - voiceCache.at > TTL_MS) {
    const res = await fetch(`${BASE}/audio/speech`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`Vaaya did not send its voices (HTTP ${res.status}).`);
    voiceCache = { at: Date.now(), list: ((await res.json()) as { data?: VaayaVoice[] }).data || [] };
  }
  return voiceCache.list.filter((v) => v.price_usd > 0 && v.languages?.some((l) => /^hi\b/i.test(l))).map((v) => {
    // Vaaya charges whole blocks, so one short line costs as much as a full block. Sarvam's smallest charge is two cents.
    const block = v.charged_per_started_characters || 1000;
    const perBlock = Math.max(1, Math.ceil((v.price_usd * 100 * block) / 1000));
    const least = v.id.startsWith('sarvam/') ? Math.max(2, perBlock) : perBlock;
    return {
      provider: 'vaaya' as const, model: v.id, name: name(v.name), unitInr: (perBlock / block) * 100, price: `${rupees(least)} for a short line`,
      connected: isVaayaConfigured(), fit: 'great' as const, notes: [v.id.startsWith('sarvam/') ? 'Made in India for Indian languages.' : 'Speaks Hindi.'],
      voice: { voices: v.voices || [], languages: v.languages || [], formats: [v.format || 'mp3'], takesInstructions: false, leastInr: least, block },
    };
  });
}

/** Vaaya takes the same model names as OpenRouter for text. Its own list says which ones it carries, and the price. */
let textCache: { at: number; prices: Map<string, [number, number]> } | null = null;
export async function vaayaTextPrices(): Promise<Map<string, [number, number]>> {
  if (!textCache || Date.now() - textCache.at > TTL_MS) {
    const res = await fetch(`${BASE}/models`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`Vaaya did not send its models (HTTP ${res.status}).`);
    const data = ((await res.json()) as { data?: Array<{ id: string; pricing?: { prompt?: string; completion?: string } }> }).data || [];
    textCache = { at: Date.now(), prices: new Map(data.map((m) => [m.id, [Number(m.pricing?.prompt) || 0, Number(m.pricing?.completion) || 0]])) };
  }
  return textCache.prices;
}

/** The most an order may cost, in whole US cents, which is also whole rupees. */
const cap = (inr: number) => Math.max(1, Math.ceil(inr * 1.1));

async function call(path: string, body: unknown, timeoutMs: number): Promise<Response> {
  const key = process.env.VAAYA_API_KEY?.trim();
  if (!key) throw new Error('This model needs your Vaaya key. Add it in "Connections", or pick another AI model.');
  const res = await fetch(`${BASE}${path}`, {
    method: body === undefined ? 'GET' : 'POST', signal: AbortSignal.timeout(timeoutMs),
    headers: { Authorization: `Bearer ${key}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (res.ok) return res;
  const said = ((await res.json().catch(() => ({}))) as { error?: { message?: string } | string }).error;
  const text = typeof said === 'string' ? said : said?.message;
  throw new Error(`Vaaya: ${res.status === 401 ? 'the key was not accepted. Check it in "Connections".' : res.status === 402 ? `there is not enough balance. Recharge at vaaya.ai. ${text || ''}` : text || `the request failed (HTTP ${res.status}).`}`);
}

function log(db: StudioDatabase, model: string, operation: AiUsageRecord['operation'], inr: number, tokens: [number, number] = [0, 0]): AiUsageRecord {
  const usage: AiUsageRecord = {
    id: `aiu-${crypto.randomUUID().slice(0, 8)}`, timestamp: new Date().toISOString(), provider: 'vaaya', model, operation, status: 'SUCCESS',
    inputTokens: tokens[0], outputTokens: tokens[1], estimatedCostUsd: Number((inr / VAAYA_INR_PER_USD).toFixed(6)), estimatedCostInr: Number(inr.toFixed(4)),
  };
  db.aiUsage.unshift(usage);
  return usage;
}

/** Finished files wait at a link for a day. */
async function collect(url: string): Promise<{ bytes: Buffer; type: string }> {
  if (!/^https:\/\//.test(url)) throw new Error('Vaaya sent no usable link to the finished file.');
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`The finished file could not be downloaded (HTTP ${res.status}).`);
  return { bytes: Buffer.from(await res.arrayBuffer()), type: res.headers.get('content-type') || '' };
}

export async function vaayaText(db: StudioDatabase, model: string, system: string, prompt: string, schema: unknown): Promise<{ text: string; costInr: number }> {
  const res = await call('/chat/completions', {
    model, max_tokens: 12_000,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: `${prompt}\n\nAnswer with one JSON object and nothing else: no explanation and no code fence. It must follow this JSON schema exactly:\n${JSON.stringify(schema)}` },
    ],
  }, 4 * 60_000);
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }>; usage?: { prompt_tokens?: number; completion_tokens?: number } };
  const [a, b] = [json.usage?.prompt_tokens || 0, json.usage?.completion_tokens || 0];
  const [inPrice, outPrice] = (await vaayaTextPrices().catch(() => new Map<string, [number, number]>())).get(model) || [0, 0];
  const costInr = (a * inPrice + b * outPrice) * VAAYA_INR_PER_USD;
  log(db, model, 'kit_script', costInr, [a, b]);
  const text = json.choices?.[0]?.message?.content || '';
  const [from, to] = [text.indexOf('{'), text.lastIndexOf('}')];
  return { text: from >= 0 && to > from ? text.slice(from, to + 1) : text, costInr };
}

export async function vaayaPicture(db: StudioDatabase, model: CatalogModel, prompt: string, aspect: string, references: string[]): Promise<{ dataUrl: string; usage: AiUsageRecord }> {
  const inr = model.unitInr || 0;
  const res = await call('/images/generations', {
    // Looking at pictures can cost a little more, so the cap leaves a rupee for each.
    model: model.model, prompt, aspect_ratio: aspect, max_cost_cents: cap(inr) + references.length, ...(references.length ? { image_urls: references } : {}),
  }, 4 * 60_000);
  const first = ((await res.json()) as { data?: Array<{ url?: string; b64_json?: string }> }).data?.[0];
  const file = first?.b64_json ? { bytes: Buffer.from(first.b64_json, 'base64'), type: 'image/png' } : await collect(first?.url || '');
  const usage = log(db, model.model, 'poster_image', inr);
  return { dataUrl: `data:${/^image\//.test(file.type) ? file.type.split(';')[0] : 'image/png'};base64,${file.bytes.toString('base64')}`, usage };
}

export async function startVaayaClip(model: CatalogModel, prompt: string, firstFrame: string, seconds: number, inr: number): Promise<string> {
  const res = await call('/videos', {
    model: model.model, prompt, seconds, resolution: model.video!.supportedResolutions[0], aspect_ratio: '9:16', image_url: firstFrame, max_cost_cents: cap(inr),
  }, 120_000);
  const id = ((await res.json()) as { id?: string }).id;
  if (!id) throw new Error('Vaaya did not start the clip.');
  return id;
}

/** null while it is still being made. */
export async function checkVaayaClip(id: string): Promise<{ url: string } | { failed: string } | null> {
  const v = (await (await call(`/videos/${encodeURIComponent(id)}`, undefined, 60_000)).json()) as { status?: string; url?: string; error?: { message?: string } | string };
  if (v.status === 'completed') return { url: v.url || '' };
  if (v.status === 'failed') return { failed: (typeof v.error === 'string' ? v.error : v.error?.message) || 'no reason given' };
  return null;
}

export async function saveVaayaClip(db: StudioDatabase, model: string, url: string, file: string, inr: number): Promise<void> {
  fs.writeFileSync(file, (await collect(url)).bytes);
  log(db, model, 'video_generation', inr);
}

export async function vaayaSpeech(db: StudioDatabase, model: CatalogModel, text: string, voice: string | undefined, inr: number): Promise<{ bytes: Buffer; format: string }> {
  const hindi = model.voice?.languages.find((l) => /^hi\b/i.test(l));
  const res = await call('/audio/speech', { model: model.model, input: text, max_cost_cents: cap(inr), ...(voice ? { voice } : {}), ...(hindi ? { language: hindi } : {}) }, 90_000);
  const bytes = Buffer.from(await res.arrayBuffer());
  log(db, model.model, 'tts_audio', inr, [text.length, 0]);
  return { bytes, format: model.voice?.formats[0] || 'mp3' };
}
