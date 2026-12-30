import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';
import fs from 'node:fs';
import path from 'node:path';
import {
  ART_DIRECTIONS,
  PERMANENT_CREATIVE_DIRECTOR_GUIDELINES,
  type ConcreteArtStyleId,
} from './creativeDirector.ts';
import {
  buildGroundedReelFallback,
  REEL_VISUAL_STYLES,
  resolveReelStyleSpec,
  selectReelVisualStyleAuto,
  type ConcreteReelVisualStyleId,
} from './reelDirector.ts';
import type {
  AiUsageRecord,
  CreativeDirectorPlan,
  CreativeDirectorScenePlan,
  GeneratedCampaignContent,
  LanguageOption,
  ProductItem,
  ReelMotionEffect,
  ReelMusicTrackId,
  ReelScene,
  ReelSceneType,
  ReelTransitionType,
  ReelVisualStyleId,
  StudioDatabase,
} from './types.ts';

export function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('Google Gemini needs its key. Add it in "Connections", or pick another AI model.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface ModelCapabilityEntry {
  id: string;
  label: string;
  modality: 'text' | 'image' | 'video' | 'audio';
  tier: 'free-tier-compatible' | 'paid-key-required';
  available: boolean;
  consentEnabled: boolean;
  estimatedCostInr: number;
  notes: string;
}

const VALID_TEXT_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-4-argon'];
const VALID_IMAGE_MODELS = [
  'gemini-3.1-flash-lite-image',
  'gemini-nano-banana-2.1',
  'gemini-3-pro-image',
];

export function resolveTextModel(configured?: string): string {
  if (configured && VALID_TEXT_MODELS.includes(configured)) {
    return configured;
  }
  return 'gemini-4-hydrogen';
}

export function resolveImageModel(configured?: string): string {
  if (configured === 'gemini-3.1-flash-image') {
    return 'gemini-nano-banana-2.1';
  }
  if (configured && VALID_IMAGE_MODELS.includes(configured)) {
    return configured;
  }
  return 'gemini-3.1-flash-lite-image';
}

export function getModelAvailabilityReport(db: StudioDatabase): {
  geminiKeyPresent: boolean;
  paidImageConsent: boolean;
  paidVideoConsent: boolean;
  monthSpendInr: number;
  monthlyBudgetInr: number;
  todayJobs: number;
  maxDailyJobs: number;
  models: ModelCapabilityEntry[];
} {
  const apiKey = process.env.GEMINI_API_KEY;
  const geminiKeyPresent = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
  const todayStr = new Date().toISOString().slice(0, 10);
  const monthStr = new Date().toISOString().slice(0, 7);
  const todayJobs = db.aiUsage.filter((u) => u.timestamp.startsWith(todayStr)).length;
  const monthSpendInr = db.aiUsage
    .filter((u) => u.timestamp.startsWith(monthStr))
    .reduce((acc, u) => acc + u.estimatedCostInr, 0);

  const paidImageConsent = Boolean(db.brandSettings.enablePaidImageGen);
  const paidVideoConsent = Boolean(db.brandSettings.enablePaidVideoGen);

  return {
    geminiKeyPresent,
    paidImageConsent,
    paidVideoConsent,
    monthSpendInr: Number(monthSpendInr.toFixed(2)),
    monthlyBudgetInr: db.brandSettings.monthlyBudgetInr,
    todayJobs,
    maxDailyJobs: db.brandSettings.maxDailyJobs,
    models: [
      {
        id: 'gemini-4-hydrogen',
        label: 'Gemini 4 Flash (Default Text & Creative Director)',
        modality: 'text',
        tier: 'free-tier-compatible',
        available: geminiKeyPresent,
        consentEnabled: true,
        estimatedCostInr: 0.04,
        notes: 'Recommended fast text & JSON planning model.',
      },
      {
        id: 'gemini-3.1-flash-lite',
        label: 'Gemini 3.1 Flash-Lite (Ultra Low-Cost Text)',
        modality: 'text',
        tier: 'free-tier-compatible',
        available: geminiKeyPresent,
        consentEnabled: true,
        estimatedCostInr: 0.01,
        notes: 'Minimal token cost for short captions and tags.',
      },
      {
        id: 'gemini-4-argon',
        label: 'Gemini 4 Pro (Deep Strategy Copy)',
        modality: 'text',
        tier: 'paid-key-required',
        available: geminiKeyPresent,
        consentEnabled: true,
        estimatedCostInr: 0.25,
        notes: 'Requires paid API key quota on Google AI Studio.',
      },
      {
        id: 'gemini-3.1-flash-lite-image',
        label: 'Nano Banana 2 Lite (gemini-3.1-flash-lite-image)',
        modality: 'image',
        tier: 'paid-key-required',
        available: geminiKeyPresent,
        consentEnabled: paidImageConsent,
        estimatedCostInr: 1.7,
        notes: 'Low-cost AI background generation (requires paid key + owner consent).',
      },
      {
        id: 'gemini-nano-banana-2.1',
        label: 'Nano Banana 2 (gemini-nano-banana-2.1)',
        modality: 'image',
        tier: 'paid-key-required',
        available: geminiKeyPresent,
        consentEnabled: paidImageConsent,
        estimatedCostInr: 3.4,
        notes: 'High-quality studio backdrop generation (1K/2K).',
      },
      {
        id: 'gemini-3-pro-image',
        label: 'Nano Banana Pro (gemini-3-pro-image)',
        modality: 'image',
        tier: 'paid-key-required',
        available: geminiKeyPresent,
        consentEnabled: paidImageConsent,
        estimatedCostInr: 6.5,
        notes: 'Flagship complex backdrop artwork (paid key required).',
      },
      {
        id: 'gemini-3.8-flash-lite-tts',
        label: 'Gemini 3.8 Flash-Lite TTS (Hindi / Hinglish Voice-Over)',
        modality: 'audio',
        tier: 'free-tier-compatible',
        available: geminiKeyPresent,
        consentEnabled: true,
        estimatedCostInr: 0.08,
        notes: 'Generates real 24kHz WAV narration for Reel voice-overs.',
      },
      {
        id: 'gemini-omni-1.2-flash',
        label: 'Gemini Omni Video (gemini-omni-1.2-flash)',
        modality: 'video',
        tier: 'paid-key-required',
        available: geminiKeyPresent && paidVideoConsent,
        consentEnabled: paidVideoConsent,
        estimatedCostInr: 18.0,
        notes: 'Requires paid API key + explicit video toggle; free FFmpeg motion-graphics engine is active by default.',
      },
    ],
  };
}

export function checkBudgetAndLimits(
  db: StudioDatabase,
  options?: {
    estimatedAdCostInr?: number;
    estimatedSceneCostInr?: number;
    isPaidRequest?: boolean;
  }
): {
  allowed: boolean;
  reason?: string;
  code?:
    | 'BUDGET_EXCEEDED'
    | 'DAILY_LIMIT_REACHED'
    | 'AD_COST_CAP_EXCEEDED'
    | 'SCENE_COST_CAP_EXCEEDED';
} {
  const todayStr = new Date().toISOString().slice(0, 10);
  const monthStr = new Date().toISOString().slice(0, 7);
  const estAdCost = Number(options?.estimatedAdCostInr || 0);
  const estSceneCost = Number(options?.estimatedSceneCostInr || 0);

  const todayJobs = db.aiUsage.filter(
    (u) => u.timestamp.startsWith(todayStr) && u.status !== 'FAILED'
  ).length;
  if (todayJobs >= db.brandSettings.maxDailyJobs) {
    return {
      allowed: false,
      code: 'DAILY_LIMIT_REACHED',
      reason: `Daily generation limit reached (${todayJobs}/${db.brandSettings.maxDailyJobs} jobs). Increase limit in Settings -> Budget if needed.`,
    };
  }

  const dailyBudgetInr = Number(db.brandSettings.dailyBudgetInr) || 250;
  const todaySpendInr = db.aiUsage
    .filter((u) => u.timestamp.startsWith(todayStr))
    .reduce((acc, u) => acc + u.estimatedCostInr, 0);

  if (options?.isPaidRequest && todaySpendInr + estAdCost > dailyBudgetInr) {
    return {
      allowed: false,
      code: 'DAILY_LIMIT_REACHED',
      reason: `Daily spending limit reached or exceeded (₹${todaySpendInr.toFixed(2)} + est. ₹${estAdCost.toFixed(2)} > ₹${dailyBudgetInr}/day). Paid generation blocked.`,
    };
  }

  const monthSpendInr = db.aiUsage
    .filter((u) => u.timestamp.startsWith(monthStr))
    .reduce((acc, u) => acc + u.estimatedCostInr, 0);

  if (
    monthSpendInr >= db.brandSettings.monthlyBudgetInr ||
    (options?.isPaidRequest && monthSpendInr + estAdCost > db.brandSettings.monthlyBudgetInr)
  ) {
    return {
      allowed: false,
      code: 'BUDGET_EXCEEDED',
      reason: `Monthly AI spending limit exhausted (₹${monthSpendInr.toFixed(2)} / ₹${db.brandSettings.monthlyBudgetInr}). Paid generation is blocked.`,
    };
  }

  const maxPerAd = Number(db.brandSettings.maxCostPerAdInr) || 50;
  if (options?.isPaidRequest && estAdCost > maxPerAd) {
    return {
      allowed: false,
      code: 'AD_COST_CAP_EXCEEDED',
      reason: `Estimated ad cost (₹${estAdCost.toFixed(2)}) exceeds Max Cost Per Ad limit (₹${maxPerAd}). Reduce scenes or increase limit in Settings -> Budget.`,
    };
  }

  const maxPerScene = Number(db.brandSettings.maxCostPerSceneInr) || 15;
  if (options?.isPaidRequest && estSceneCost > maxPerScene) {
    return {
      allowed: false,
      code: 'SCENE_COST_CAP_EXCEEDED',
      reason: `Estimated per-scene cost (₹${estSceneCost.toFixed(2)}) exceeds Max Cost Per Scene limit (₹${maxPerScene}). Switch to a lower-cost model or adjust Budget.`,
    };
  }

  return { allowed: true };
}

function estimateImageCostUsd(model: string): number {
  if (model === 'gemini-3-pro-image') return 0.075;
  if (model === 'gemini-nano-banana-2.1') return 0.04;
  return 0.02;
}

export function recordUsage(
  db: StudioDatabase,
  model: string,
  operation: AiUsageRecord['operation'],
  inputTokens: number,
  outputTokens: number,
  campaignId?: string
): AiUsageRecord {
  const isImage = operation === 'poster_image';
  const costUsd = isImage
    ? estimateImageCostUsd(model)
    : inputTokens * 0.00000015 + outputTokens * 0.0000006;
  const costInr = Number((costUsd * 85).toFixed(4));
  const entry: AiUsageRecord = {
    id: `aiu-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    provider: 'gemini',
    model,
    operation,
    status: 'SUCCESS',
    inputTokens,
    outputTokens,
    estimatedCostUsd: Number(costUsd.toFixed(6)),
    estimatedCostInr: costInr,
    campaignId,
  };
  db.aiUsage.unshift(entry);
  return entry;
}

class WriterError extends Error {}

function normalizeGeminiError(err: unknown): Error & {
  code?: 'QUOTA_EXHAUSTED' | 'PAID_KEY_REQUIRED' | 'MODEL_UNAVAILABLE' | 'API_ERROR';
} {
  if (err instanceof WriterError) return err; // Not from Gemini, so its own words are the right ones.
  const raw = err instanceof Error ? err.message : String(err || 'Gemini request failed.');
  const error = new Error(raw) as Error & {
    code?: 'QUOTA_EXHAUSTED' | 'PAID_KEY_REQUIRED' | 'MODEL_UNAVAILABLE' | 'API_ERROR';
  };
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(raw)) {
    error.code = 'QUOTA_EXHAUSTED';
    error.message = 'Gemini quota exhausted or model requires a paid tier API key. Using free template renderer.';
  } else if (/403|PERMISSION_DENIED|API_KEY_INVALID|billing/i.test(raw)) {
    error.code = 'PAID_KEY_REQUIRED';
    error.message = 'This Gemini model requires a valid billing-enabled API key in Settings > Secrets.';
  } else if (/404|NOT_FOUND|not found/i.test(raw)) {
    error.code = 'MODEL_UNAVAILABLE';
    error.message = 'Requested Gemini model is unavailable for this project. Switched cleanly or select another model in Brand Settings.';
  } else {
    error.code = 'API_ERROR';
  }
  return error;
}

export interface CampaignGenerateInput {
  objective: string;
  brief?: string;
  platform: string;
  targetAudience: string;
  language: LanguageOption;
  tone: string;
  deliveryArea: string;
  style: string;
  artDirection?: ConcreteArtStyleId;
  format: string;
  verifiedOffer: string;
  products: ProductItem[];
}

export async function generateCampaignWithGemini(
  db: StudioDatabase,
  input: CampaignGenerateInput
): Promise<{ content: GeneratedCampaignContent; usage: AiUsageRecord }> {
  const guard = checkBudgetAndLimits(db);
  if (!guard.allowed) {
    throw new Error(guard.reason);
  }


  const verifiedProductCatalogContext =
    input.products.length > 0
      ? input.products
          .map(
            (p) =>
              `- ${p.name} (${p.nameHindi}) | Unit: ${p.unit} | Verified Selling Price: ₹${p.price} | MRP: ₹${p.mrp} | Stock: ${p.stockQty} (${p.inStock ? 'IN STOCK' : 'OUT OF STOCK'}) | Offer: ${p.offerText || 'Standard Price'}`
          )
          .join('\n')
      : 'No specific SKU selected — highlight daily groceries, fresh produce, staples, and local home delivery.';

  const artSpec = input.artDirection ? ART_DIRECTIONS[input.artDirection] : undefined;
  const orderingLine = db.brandSettings.customerOrderingUrl
    ? `Customer PWA URL: ${db.brandSettings.customerOrderingUrl}`
    : 'No ordering website URL configured — direct customers to Store WhatsApp or in-store app.';

  const systemInstruction = `${PERMANENT_CREATIVE_DIRECTOR_GUIDELINES}

You are the Creative Director and Senior Retail Copywriter for "${db.brandSettings.storeName}".
${orderingLine}
Rules:
1. STRICT FACTUALITY: Never invent prices, discounts, percentages, delivery time guarantees, or products not explicitly listed in Verified Catalog Context or Verified Offer input.
2. LANGUAGE: Write headline, caption, whatsappCaption, facebookDescription, CTA, and alternatives strictly in "${input.language}".
   - Hindi: natural Devanagari Hindi.
   - Hinglish: crisp relatable Hinglish for Indian families.
   - English: warm Indian neighborhood retail English.
3. IMAGE PROMPT SAFETY: imageGenerationPrompt must describe ONLY background lighting, textures, surfaces, and negative space — ZERO text, logos, prices, or packaging.`;

  const userPrompt = `Creative Brief: ${input.brief || input.objective}
- Objective: ${input.objective}
- Primary Platform: ${input.platform}
- Content Format: ${input.format}
- Art Direction: ${artSpec ? `${artSpec.name} (${artSpec.description})` : input.style}
- Target Audience: ${input.targetAudience}
- Language: ${input.language}
- Tone: ${input.tone}
- Delivery Area: ${input.deliveryArea}
- Verified Offer: ${input.verifiedOffer || 'None — emphasize freshness, verified quality, and reliable local delivery'}
- Verified Store Areas: ${db.brandSettings.serviceableAreas.join(', ')}
- Verified Catalog Products:
${verifiedProductCatalogContext}`;

  try {
    const response = await askWriter(db, {
      contents: userPrompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING, description: 'Punchy poster headline under 9 words.' },
            caption: { type: Type.STRING, description: 'Natural, non-robotic Instagram caption.' },
            whatsappCaption: { type: Type.STRING, description: 'Concise WhatsApp Status / broadcast message.' },
            facebookDescription: { type: Type.STRING, description: 'Clear neighborhood Facebook post description.' },
            hashtags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '5-8 crisp hyperlocal and grocery hashtags.',
            },
            callToAction: { type: Type.STRING, description: 'Short 2-5 word CTA.' },
            creativeDescription: { type: Type.STRING, description: 'Art direction rationale.' },
            visualLayoutRecommendation: { type: Type.STRING, description: 'Composition, podium, lighting, and hierarchy notes.' },
            imageGenerationPrompt: { type: Type.STRING, description: 'Background-only lighting/surface prompt with zero text or products.' },
            reelScript: { type: Type.STRING, description: 'Short 15-20s vertical reel concept.' },
            reelVoiceoverScript: { type: Type.STRING, description: 'Spoken Hindi/Hinglish/English voice-over script.' },
            suggestedSchedule: { type: Type.STRING, description: 'Suggested IST day and time window.' },
            alternatives: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  versionName: { type: Type.STRING },
                  headline: { type: Type.STRING },
                  caption: { type: Type.STRING },
                  callToAction: { type: Type.STRING },
                },
                required: ['versionName', 'headline', 'caption', 'callToAction'],
              },
            },
          },
          required: [
            'headline',
            'caption',
            'hashtags',
            'callToAction',
            'creativeDescription',
            'visualLayoutRecommendation',
            'imageGenerationPrompt',
            'suggestedSchedule',
            'alternatives',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as GeneratedCampaignContent;
    const usageMeta = response.usageMetadata;
    const usage = response.usage ?? recordUsage(
      db,
      response.model,
      'campaign_text',
      usageMeta?.promptTokenCount ?? 620,
      usageMeta?.candidatesTokenCount ?? 580
    );

    return { content: parsed, usage };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

/** Gemini's own way of writing a form, turned into the plain JSON schema every other provider reads. */
function plainSchema(node: unknown): Record<string, unknown> {
  const { type, properties, items, required: _r, ...rest } = (node || {}) as { type?: string; properties?: Record<string, unknown>; items?: unknown; required?: string[] } & Record<string, unknown>;
  const keep = Object.fromEntries(Object.entries(rest).filter(([k]) => ['description', 'enum'].includes(k)));
  const kind = String(type || 'string').toLowerCase();
  if (kind === 'object') {
    const props = Object.fromEntries(Object.entries(properties || {}).map(([k, v]) => [k, plainSchema(v)]));
    return { ...keep, type: 'object', properties: props, required: Object.keys(props), additionalProperties: false };
  }
  return { ...keep, type: kind, ...(kind === 'array' ? { items: plainSchema(items) } : {}) };
}

interface TextAnswer { text: string; model: string; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number }; usage?: AiUsageRecord }

/** Only the direct Gemini connection needs a Gemini key. */
async function writerReady(db: StudioDatabase): Promise<boolean> {
  const { choiceForTask } = await import('./modelCatalog.ts');
  return choiceForTask(db, 'poster').provider !== 'gemini' || Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
}

/** Words for posters and ads come from the model the owner picked in the Poster Editor. Gemini keeps its direct connection. */
async function askWriter(db: StudioDatabase, request: { contents: string; config: { systemInstruction?: string; responseMimeType?: string; responseSchema?: unknown } & Record<string, unknown> }): Promise<TextAnswer> {
  // Loaded when needed, because both files build on this one.
  const [{ choiceForTask }, { writeJson }] = await Promise.all([import('./modelCatalog.ts'), import('./textEngine.ts')]);
  const choice = choiceForTask(db, 'poster');
  if (choice.provider === 'gemini') {
    const model = resolveTextModel(choice.model || db.brandSettings.textModel);
    const res = await getClient().models.generateContent({ model, ...request } as Parameters<ReturnType<typeof getClient>['models']['generateContent']>[0]);
    return { text: res.text || '', model, usageMetadata: res.usageMetadata };
  }
  const { data, model } = await writeJson<unknown>(db, choice, { system: request.config.systemInstruction || '', prompt: request.contents, schema: plainSchema(request.config.responseSchema) })
    .catch((err) => { throw new WriterError(err instanceof Error ? err.message : 'The words could not be written.'); });
  return { text: JSON.stringify(data), model, usage: db.aiUsage[0] };
}

export async function generatePosterCopyWithCreativeDirector(
  db: StudioDatabase,
  input: {
    brief: string;
    objective: string;
    language: LanguageOption;
    artDirection: ConcreteArtStyleId;
    products: ProductItem[];
    verifiedOffer: string;
  }
): Promise<{
  headline: string;
  bodyText: string;
  ctaText: string;
  deliveryBadge: string;
  backgroundPrompt: string;
  usage: AiUsageRecord;
  modelUsed: string;
}> {
  const guard = checkBudgetAndLimits(db);
  if (!guard.allowed) {
    throw new Error(guard.reason);
  }

  const spec = ART_DIRECTIONS[input.artDirection];
  const catalogList =
    input.products.length > 0
      ? input.products.map((p) => `${p.name} (₹${p.price}, MRP ₹${p.mrp}, ${p.unit})`).join('; ')
      : 'General daily household groceries';

  try {
    const response = await askWriter(db, {
      contents: `Create agency poster copy for "${db.brandSettings.storeName}".
Brief: ${input.brief}
Objective: ${input.objective}
Art Direction Style: ${spec.name} — ${spec.description}
Typography Style: ${spec.fontFamily} (Devanagari fallback: ${spec.hindiFontFamily})
Visual Style Directives: ${spec.imagePromptDirectives}
Language: ${input.language}
Verified Products: ${catalogList}
Verified Offer: ${input.verifiedOffer || 'None'}
Service Areas: ${db.brandSettings.serviceableAreas.join(', ')}
Ordering Link Available: ${Boolean(db.brandSettings.customerOrderingUrl)}

Return concise poster text and a style-pure background image generation prompt ONLY (never invent prices/discounts/URLs, and never put text/logos inside backgroundPrompt).`,
      config: {
        systemInstruction: PERMANENT_CREATIVE_DIRECTOR_GUIDELINES,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING, description: 'Powerful 4-8 word commercial headline in requested language.' },
            bodyText: { type: Type.STRING, description: '1 concise supporting sentence under 18 words.' },
            ctaText: { type: Type.STRING, description: '2-4 word actionable CTA.' },
            deliveryBadge: { type: Type.STRING, description: '2-3 word top corner badge.' },
            backgroundPrompt: { type: Type.STRING, description: 'Background surface & lighting description only, zero text/products.' },
          },
          required: ['headline', 'bodyText', 'ctaText', 'deliveryBadge', 'backgroundPrompt'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      headline: string;
      bodyText: string;
      ctaText: string;
      deliveryBadge: string;
      backgroundPrompt: string;
    };
    const usageMeta = response.usageMetadata;
    const usage = response.usage ?? recordUsage(
      db,
      response.model,
      'campaign_text',
      usageMeta?.promptTokenCount ?? 360,
      usageMeta?.candidatesTokenCount ?? 180
    );

    return {
      ...parsed,
      usage,
      modelUsed: response.model,
    };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

export async function regenerateCampaignElementWithGemini(
  db: StudioDatabase,
  element: 'headline' | 'caption' | 'hashtags' | 'callToAction' | 'imageGenerationPrompt' | 'reelScript',
  currentContent: GeneratedCampaignContent,
  context: { language: LanguageOption; objective: string; tone: string; deliveryArea: string }
): Promise<{ value: string | string[]; usage: AiUsageRecord }> {
  const guard = checkBudgetAndLimits(db);
  if (!guard.allowed) {
    throw new Error(guard.reason);
  }


  try {
    const response = await askWriter(db, {
      contents: `Regenerate ONLY the "${element}" field for ${db.brandSettings.storeName}.
Make it distinct from the previous value while keeping verified store facts:
- Language: ${context.language}
- Objective: ${context.objective}
- Tone: ${context.tone}
- Delivery Area: ${context.deliveryArea}
- Previous Headline: ${currentContent.headline}
- Previous Caption: ${currentContent.caption}`,
      config: {
        systemInstruction: PERMANENT_CREATIVE_DIRECTOR_GUIDELINES,
        responseMimeType: 'application/json',
        responseSchema:
          element === 'hashtags'
            ? {
                type: Type.OBJECT,
                properties: {
                  hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['hashtags'],
              }
            : {
                type: Type.OBJECT,
                properties: {
                  value: { type: Type.STRING },
                },
                required: ['value'],
              },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as { value?: string; hashtags?: string[] };
    const usageMeta = response.usageMetadata;
    const usage = response.usage ?? recordUsage(
      db,
      response.model,
      'element_regen',
      usageMeta?.promptTokenCount ?? 250,
      usageMeta?.candidatesTokenCount ?? 150
    );

    return {
      value: element === 'hashtags' ? parsed.hashtags || currentContent.hashtags : parsed.value || '',
      usage,
    };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

export async function generatePosterBackgroundWithGemini(
  db: StudioDatabase,
  prompt: string,
  aspectRatio: '1:1' | '3:4' | '9:16',
  requestedModel?: string,
  options?: { confirmPaidUsage?: boolean; skipCache?: boolean }
): Promise<{ dataUrl: string; modelUsed: string; cacheHit: boolean; usage?: AiUsageRecord }> {
  const model = resolveImageModel(requestedModel || db.brandSettings.imageModel);
  const cacheKey = crypto
    .createHash('sha256')
    .update(`${model}|${aspectRatio}|${prompt.trim().toLowerCase()}`)
    .digest('hex')
    .slice(0, 16);

  if (!options?.skipCache) {
    const cached = (db.cachedBackgrounds || []).find((c) => c.key === cacheKey);
    if (cached) {
      return { dataUrl: cached.dataUrl, modelUsed: cached.model, cacheHit: true };
    }
  }

  // Free-Tier First Guard: never invoke paid image models silently
  if (!db.brandSettings.enablePaidImageGen && !options?.confirmPaidUsage) {
    const err = new Error(
      `AI image generation (${model}) uses a paid Gemini image model (est. ₹${(estimateImageCostUsd(model) * 85).toFixed(2)}/image). Enable Paid AI Image Generation in Brand Settings or confirm paid usage to proceed, or use the Free Agency Template renderer.`
    ) as Error & { code?: string };
    err.code = 'CONSENT_REQUIRED';
    throw err;
  }

  const guard = checkBudgetAndLimits(db);
  if (!guard.allowed) {
    throw new Error(guard.reason);
  }

  const ai = getClient();
  const safePrompt = `${prompt}. Clean studio background atmosphere & lighting surface ONLY with generous negative space for retail poster overlays. Strictly NO text, NO letters, NO numbers, NO logos, NO price tags, and NO invented product packaging.`;

  const config: Record<string, unknown> = {
    imageConfig: {
      aspectRatio,
      ...(model === 'gemini-nano-banana-2.1' || model === 'gemini-3-pro-image' ? { imageSize: '1K' } : {}),
    },
  };

  try {
    const response = await ai.models.generateContent({
      model,
      contents: {
        parts: [{ text: safePrompt }],
      },
      config,
    });

    let dataUrl = '';
    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType || 'image/png';
        dataUrl = `data:${mime};base64,${part.inlineData.data}`;
        break;
      }
    }

    if (!dataUrl) {
      throw new Error('Gemini image model returned no image data.');
    }

    // Cache reusable background asset to save future API cost
    db.cachedBackgrounds = db.cachedBackgrounds || [];
    db.cachedBackgrounds.unshift({
      key: cacheKey,
      prompt: prompt.slice(0, 220),
      aspectRatio,
      model,
      dataUrl,
      createdAt: new Date().toISOString(),
    });
    if (db.cachedBackgrounds.length > 24) {
      db.cachedBackgrounds = db.cachedBackgrounds.slice(0, 24);
    }

    const usage = recordUsage(db, model, 'poster_image', 180, 0);
    return { dataUrl, modelUsed: model, cacheHit: false, usage };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

export async function generateReelStoryboardWithGemini(
  db: StudioDatabase,
  input: {
    topic: string;
    campaignType?: string;
    language: LanguageOption;
    visualStyle?: ReelVisualStyleId;
    products: ProductItem[];
    durationTargetSec: number;
  }
): Promise<{
  title: string;
  resolvedVisualStyle: ConcreteReelVisualStyleId;
  hookLine: string;
  voiceoverScript: string;
  caption: string;
  hashtags: string[];
  musicTrackId: ReelMusicTrackId;
  scenes: ReelScene[];
  endCardHeadline: string;
  endCardCta: string;
  usage: AiUsageRecord;
}> {
  const guard = checkBudgetAndLimits(db);
  if (!guard.allowed) {
    throw new Error(guard.reason);
  }

  const campaignType = input.campaignType || 'Home delivery advertisement';
  const requestedStyle = input.visualStyle || 'auto';
  const resolvedStyle: ConcreteReelVisualStyleId =
    requestedStyle === 'auto'
      ? selectReelVisualStyleAuto(input.topic, campaignType, input.products)
      : (resolveReelStyleSpec(requestedStyle).id as ConcreteReelVisualStyleId);
  const styleSpec = resolveReelStyleSpec(resolvedStyle);

  const validTransitions: ReelTransitionType[] = ['wipe-left', 'wipe-up', 'zoom-blur', 'radial', 'slide', 'zoom', 'fade', 'cut'];
  const validMotions: ReelMotionEffect[] = ['pop-bounce', 'zoom-burst', 'parallax-pan', 'float-orbit', 'slide-reveal'];
  const validSceneTypes: ReelSceneType[] = ['hook', 'product-showcase', 'convenience', 'easy-ordering', 'offer-highlight'];

  const productList = input.products
    .map((p) => `${p.id}: ${p.name} (${p.nameHindi}) | ₹${p.price} | MRP ₹${p.mrp} | ${p.unit}`)
    .join('\n');

  const bodyBudgetSec = Math.max(11, Math.min(27, (input.durationTargetSec || 18) - 3));
  const scenePlanArchetypes: ReelSceneType[] =
    bodyBudgetSec >= 14
      ? ['hook', 'product-showcase', 'convenience', 'easy-ordering', 'offer-highlight']
      : ['hook', 'product-showcase', 'convenience', 'easy-ordering'];

  const fallback = buildGroundedReelFallback({
    topic: input.topic,
    campaignType,
    language: input.language,
    visualStyle: resolvedStyle,
    brand: db.brandSettings,
    products: input.products,
    durationTargetSec: input.durationTargetSec,
  });

  try {

    const hasUrl = Boolean(db.brandSettings.customerOrderingUrl?.trim());
    const response = await askWriter(db, {
      contents: `Plan a high-energy, agency-grade ${input.durationTargetSec}-second 9:16 Instagram/Facebook/WhatsApp Reel for "${db.brandSettings.storeName}".
Brief / Topic: ${input.topic}
Campaign Type: ${campaignType}
Visual Design Style: ${styleSpec.name} (${styleSpec.description})
Language: ${input.language}
Serviceable Areas: ${db.brandSettings.serviceableAreas.join(', ')}
Ordering Channels: ${hasUrl ? `Customer App/PWA (${db.brandSettings.customerOrderingUrl}) & WhatsApp (${db.brandSettings.whatsappNumber})` : `WhatsApp (${db.brandSettings.whatsappNumber})`}
Verified In-Stock Catalog Products (ONLY use real IDs, names, and prices listed below):
${productList || 'Daily fresh household staples and neighborhood groceries.'}

Create EXACTLY ${scenePlanArchetypes.length} visually distinct scenes summing to ~${bodyBudgetSec} seconds (a 3s Brand End Card will follow automatically):
1. Scene 1 (sceneType: "hook", durationSec: 2 or 2.5): Scroll-stopping opening hook within first 2 seconds (e.g. "${input.language === 'Hindi' ? 'किराने के लिए बाहर क्यों जाना?' : 'Kirane ke liye bahar kyun jaana?'}").
2. Scene 2 (sceneType: "product-showcase", durationSec: 4): Multi-product grocery showcase with verified prices & productId.
3. Scene 3 (sceneType: "convenience", durationSec: 3 or 4): Home-delivery convenience at Indian doorstep (NEVER invent delivery-minute guarantees!).
4. Scene 4 (sceneType: "easy-ordering", durationSec: 3 or 4): App / mobile / WhatsApp easy ordering flow.
${scenePlanArchetypes.length === 5 ? '5. Scene 5 (sceneType: "offer-highlight", durationSec: 2.5 or 3): Verified top-pick quality & transparent price highlight.' : ''}

Keep overlayText short and punchy (3–6 words max for mobile readability). Provide natural spoken voiceoverSegment per scene.`,
      config: {
        systemInstruction: PERMANENT_CREATIVE_DIRECTOR_GUIDELINES,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            hookLine: { type: Type.STRING },
            voiceoverScript: { type: Type.STRING },
            caption: { type: Type.STRING },
            hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
            endCardHeadline: { type: Type.STRING },
            endCardCta: { type: Type.STRING },
            scenes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  sceneType: { type: Type.STRING },
                  overlayText: { type: Type.STRING },
                  subText: { type: Type.STRING },
                  subtitleText: { type: Type.STRING },
                  voiceoverSegment: { type: Type.STRING },
                  badgeText: { type: Type.STRING },
                  durationSec: { type: Type.NUMBER },
                  transition: { type: Type.STRING },
                  motionEffect: { type: Type.STRING },
                  showPodium: { type: Type.BOOLEAN },
                  productId: { type: Type.STRING },
                },
                required: ['title', 'sceneType', 'overlayText', 'subText', 'subtitleText', 'voiceoverSegment', 'durationSec', 'transition', 'motionEffect'],
              },
            },
          },
          required: ['title', 'hookLine', 'voiceoverScript', 'caption', 'hashtags', 'endCardHeadline', 'endCardCta', 'scenes'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      title?: string;
      hookLine?: string;
      voiceoverScript?: string;
      caption?: string;
      hashtags?: string[];
      endCardHeadline?: string;
      endCardCta?: string;
      scenes?: Array<{
        title?: string;
        sceneType?: string;
        overlayText?: string;
        subText?: string;
        subtitleText?: string;
        voiceoverSegment?: string;
        badgeText?: string;
        durationSec?: number;
        transition?: string;
        motionEffect?: string;
        showPodium?: boolean;
        productId?: string;
      }>;
    };

    const rawScenes = Array.isArray(parsed.scenes) && parsed.scenes.length >= 4 ? parsed.scenes : fallback.scenes;
    const inStockProducts = input.products.filter((p) => p.inStock && p.active);

    const scenes: ReelScene[] = rawScenes.map((s, idx) => {
      const archetype: ReelSceneType = validSceneTypes.includes(s.sceneType as ReelSceneType)
        ? (s.sceneType as ReelSceneType)
        : scenePlanArchetypes[idx] || 'product-showcase';

      const matchedProd =
        inStockProducts.find((p) => p.id === s.productId) ||
        inStockProducts[idx % Math.max(1, inStockProducts.length)];

      const secondaryProds =
        archetype === 'product-showcase' && inStockProducts.length > 1
          ? inStockProducts.filter((p) => p.id !== matchedProd?.id).slice(0, 2)
          : [];

      const rawDur = Number(s.durationSec) || (idx === 0 ? 2.5 : 3.5);
      const clampedDur = idx === 0 ? Math.max(2, Math.min(3, rawDur)) : Math.max(2.5, Math.min(6, rawDur));

      const bgAlternating =
        idx === 0
          ? styleSpec.accentColor === '#171717'
            ? '#EA580C'
            : styleSpec.accentColor
          : idx % 2 === 1
            ? styleSpec.bgPrimary
            : styleSpec.bgSecondary;

      return {
        id: `sc-${idx + 1}-${crypto.randomUUID().slice(0, 4)}`,
        order: idx + 1,
        title: s.title || fallback.scenes[idx]?.title || `Scene ${idx + 1}`,
        sceneType: archetype,
        overlayText: (s.overlayText || fallback.scenes[idx]?.overlayText || input.topic).slice(0, 70),
        subText: (s.subText || (matchedProd ? `${matchedProd.name} · ₹${matchedProd.price}` : db.brandSettings.storeName)).slice(0, 70),
        subtitleText: (s.subtitleText || s.voiceoverSegment || s.overlayText || '').slice(0, 95),
        voiceoverSegment: s.voiceoverSegment || s.subtitleText || s.overlayText,
        badgeText: s.badgeText || (matchedProd ? `₹${matchedProd.price} / ${matchedProd.unit}` : 'BALAJI FRESH'),
        durationSec: Number(clampedDur.toFixed(1)),
        transition: validTransitions.includes(s.transition as ReelTransitionType)
          ? (s.transition as ReelTransitionType)
          : styleSpec.defaultTransition,
        motionEffect: validMotions.includes(s.motionEffect as ReelMotionEffect)
          ? (s.motionEffect as ReelMotionEffect)
          : archetype === 'hook'
            ? 'zoom-burst'
            : archetype === 'product-showcase'
              ? 'pop-bounce'
              : archetype === 'convenience'
                ? 'parallax-pan'
                : styleSpec.defaultMotion,
        particlesEnabled: styleSpec.particlesEnabled,
        bgColor: bgAlternating,
        accentColor: styleSpec.accentColor === bgAlternating ? '#171717' : styleSpec.accentColor,
        showPodium: s.showPodium ?? (archetype === 'product-showcase' || archetype === 'offer-highlight' ? styleSpec.showPodium : false),
        productId: matchedProd?.id,
        mediaUrl: matchedProd?.imageUrl,
        extraProductIds: secondaryProds.map((p) => p.id),
        extraMediaUrls: secondaryProds.map((p) => p.imageUrl),
      };
    });

    const usageMeta = response.usageMetadata;
    const usage = response.usage ?? recordUsage(
      db,
      response.model,
      'reel_script',
      usageMeta?.promptTokenCount ?? 520,
      usageMeta?.candidatesTokenCount ?? 620
    );

    const voiceoverScript =
      parsed.voiceoverScript || scenes.map((sc) => sc.voiceoverSegment || sc.subtitleText).join(' ');

    return {
      title: parsed.title || fallback.title,
      resolvedVisualStyle: resolvedStyle,
      hookLine: parsed.hookLine || scenes[0]?.overlayText || fallback.hookLine,
      voiceoverScript,
      caption: parsed.caption || fallback.caption,
      hashtags: Array.isArray(parsed.hashtags) && parsed.hashtags.length > 0 ? parsed.hashtags : fallback.hashtags,
      musicTrackId: styleSpec.defaultMusicTrackId,
      scenes,
      endCardHeadline: parsed.endCardHeadline || db.brandSettings.storeName,
      endCardCta:
        parsed.endCardCta ||
        (input.language === 'Hindi'
          ? 'अब किराना मंगाइए घर बैठे!'
          : input.language === 'Hinglish'
            ? 'Ab Kirana Mangaiye Ghar Baithe!'
            : fallback.endCardCta),
      usage,
    };
  } catch (err) {
    // Graceful grounded fallback if Gemini text fails so storyboard creation remains reliable
    const usage = recordUsage(db, 'grounded-local-director', 'reel_script', 0, 0);
    return {
      ...fallback,
      resolvedVisualStyle: resolvedStyle,
      musicTrackId: styleSpec.defaultMusicTrackId,
      usage,
    };
  }
}

export const VOICEOVER_DIR = path.resolve(process.cwd(), '.studio-data/audio');

export async function generateReelVoiceoverWithGeminiTts(
  db: StudioDatabase,
  reelId: string,
  script: string,
  options?: { language?: LanguageOption; voiceName?: 'Kore' | 'Puck' | 'Zephyr' | 'Charon' | 'Fenrir' }
): Promise<{
  ok: boolean;
  filePath?: string;
  publicUrl?: string;
  durationSec?: number;
  usage?: AiUsageRecord;
  error?: string;
}> {
  const cleanScript = script.trim();
  if (!cleanScript) {
    return { ok: false, error: 'Voice-over script is empty.' };
  }

  const guard = checkBudgetAndLimits(db);
  if (!guard.allowed) {
    return { ok: false, error: guard.reason };
  }

  try {
    const ai = getClient();
    const voiceName = options?.voiceName || 'Kore';
    const langHint =
      options?.language === 'Hindi'
        ? 'Warm, energetic Indian Hindi grocery commercial narrator'
        : options?.language === 'Hinglish'
          ? 'Friendly, crisp Indian Hinglish retail commercial host'
          : 'Warm, upbeat neighborhood retail narrator';

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: cleanScript.slice(0, 750),
              speechMetadata: {
                style: langHint,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      return { ok: false, error: 'Gemini TTS returned no audio data.' };
    }

    const wavBuffer = Buffer.from(base64Audio, 'base64');
    if (wavBuffer.length <= 44) {
      return { ok: false, error: 'Generated TTS audio buffer was empty.' };
    }

    if (!fs.existsSync(VOICEOVER_DIR)) {
      fs.mkdirSync(VOICEOVER_DIR, { recursive: true });
    }
    const safeId = reelId.replace(/[^a-zA-Z0-9_-]/g, '');
    const filePath = path.join(VOICEOVER_DIR, `vo-${safeId}.wav`);
    fs.writeFileSync(filePath, wavBuffer);

    // Unary Gemini 3.8 TTS returns 24kHz mono 16-bit WAV (48000 bytes/sec after 44-byte RIFF header)
    const pcmBytes = Math.max(0, wavBuffer.length - 44);
    const durationSec = Number((pcmBytes / 48000).toFixed(2));
    const usage = recordUsage(db, 'gemini-3.8-flash-lite-tts', 'tts_audio', cleanScript.length, 0);

    return {
      ok: true,
      filePath,
      publicUrl: `/api/reels/${safeId}/voiceover`,
      durationSec,
      usage,
    };
  } catch (err) {
    const normalized = normalizeGeminiError(err);
    return { ok: false, error: normalized.message };
  }
}

export function getReelVoiceoverPath(reelId: string): string | null {
  const safeId = reelId.replace(/[^a-zA-Z0-9_-]/g, '');
  const p = path.join(VOICEOVER_DIR, `vo-${safeId}.wav`);
  return fs.existsSync(p) ? p : null;
}

function detectLanguageHeuristic(text: string): LanguageOption {
  const clean = text || '';
  if (/[\u0900-\u097F]/.test(clean)) return 'Hindi';
  const lower = clean.toLowerCase();
  if (/\bhindi\b|हिन्दी|हिंदी/.test(lower) && !/\bhinglish\b/.test(lower)) return 'Hindi';
  if (/\b(kya|hai|nahi|abhi|ghar|khana|kirana|mangao|karo|bhai|didi|aaj|taaza|sasta|accha|bilkul)\b/.test(lower)) {
    return 'Hinglish';
  }
  return /\benglish\b/.test(lower) ? 'English' : 'Hindi';
}

export async function transcribeAudioWithGemini(
  db: StudioDatabase,
  input: {
    audioBase64: string;
    mimeType: string;
    languageHint?: string;
    consentToUpload?: boolean;
  }
): Promise<{
  transcript: string;
  detectedLanguage: LanguageOption;
  modelUsed: string;
  estimatedCostInr: number;
  usage: AiUsageRecord;
}> {
  if (!input.consentToUpload) {
    const err = new Error(
      'Audio upload consent is required before sending microphone audio to Gemini transcription.'
    ) as Error & { code?: string; statusCode?: number };
    err.code = 'CONSENT_REQUIRED';
    err.statusCode = 402;
    throw err;
  }

  const rawB64 = (input.audioBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!rawB64) {
    throw new Error('Recorded audio payload is empty.');
  }
  const approxBytes = Math.floor((rawB64.length * 3) / 4);
  if (approxBytes > 8 * 1024 * 1024) {
    throw new Error('Recorded audio clip exceeds 8 MB limit. Please record under 90 seconds.');
  }

  const allowedMimes = [
    'audio/webm',
    'audio/mp4',
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/ogg',
    'audio/x-m4a',
    'audio/aac',
  ];
  const normalizedMime = (input.mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
  const mappedMime = normalizedMime === 'audio/mp3' ? 'audio/mpeg' : normalizedMime;
  const safeMime = allowedMimes.includes(mappedMime) ? mappedMime : 'audio/webm';

  const guard = checkBudgetAndLimits(db);
  if (!guard.allowed) {
    throw new Error(guard.reason);
  }

  const ai = getClient();
  const promptText = [
    'You are transcribing a voice recording from the owner of "Balaji Provision Store" inside their Marketing Studio.',
    'STRICT VERBATIM RULES:',
    '1. The speaker may speak Hindi (transcribe naturally in Hindi Devanagari OR clean natural Hinglish if Romanized mixed), Indian English, or Hinglish code-switching mid-sentence. Preserve the exact spoken meaning, tone, numbers, timings, character clothes, actions, and dialogue cues.',
    '2. Thinking pauses (even 5-20+ seconds of silence) are normal. NEVER invent or hallucinate words during silence.',
    '3. Eliminate accidental stutter/recognition duplicates cleanly (do not repeat words back-to-back unless clearly intended for real emphasis).',
    '4. Do NOT rewrite, summarize, or polish this into advertisement copy — keep it faithful verbatim to what was actually spoken (Stage A).',
    '5. If any word or phrase is truly noisy or unintelligible, write [unclear] instead of guessing.',
    '6. Domain vocabulary to spell accurately ONLY when genuinely spoken: Balaji Provision Store, Marketing Studio, AI Marketing Director, Campaign, Reel, Realistic advertisement, Poster, OpenRouter, Gemini, Qwen, Seedance, Kling, Wan, MiniMax, Supabase.',
    '7. Also set detectedLanguage to strictly one of: "Hindi", "Hinglish", or "English".',
    `Language hint: ${input.languageHint || 'auto'}.`,
  ].join('\n');

  const requestConfig = {
    responseMimeType: 'application/json',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        transcript: { type: Type.STRING },
        detectedLanguage: { type: Type.STRING },
      },
      required: ['transcript', 'detectedLanguage'],
    },
  };

  let activeModel = 'gemini-3.5-transcribe';
  try {
    let response;
    try {
      response = await ai.models.generateContent({
        model: activeModel,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: rawB64,
              },
            },
            { text: promptText },
          ],
        },
        config: requestConfig,
      });
    } catch (primaryErr) {
      const msg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
      if (/404|NOT_FOUND|not found|not supported/i.test(msg)) {
        activeModel = 'gemini-4-hydrogen';
        response = await ai.models.generateContent({
          model: activeModel,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: safeMime,
                  data: rawB64,
                },
              },
              { text: promptText },
            ],
          },
          config: requestConfig,
        });
      } else {
        throw primaryErr;
      }
    }

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      transcript?: string;
      detectedLanguage?: string;
    };
    const transcript = (parsed.transcript || '').trim();
    if (!transcript) {
      throw new Error('Transcription returned empty text. Please speak clearly or type your idea.');
    }

    const langRaw = (parsed.detectedLanguage || '').trim();
    const detectedLanguage: LanguageOption =
      langRaw === 'Hindi' || langRaw === 'Hinglish' || langRaw === 'English'
        ? langRaw
        : detectLanguageHeuristic(transcript);

    const usageMeta = response.usageMetadata;
    const usage = recordUsage(
      db,
      activeModel,
      'campaign_text',
      usageMeta?.promptTokenCount ?? Math.max(120, Math.round(approxBytes / 240)),
      usageMeta?.candidatesTokenCount ?? Math.max(40, Math.round(transcript.length / 3))
    );

    return {
      transcript,
      detectedLanguage,
      modelUsed: activeModel,
      estimatedCostInr: usage.estimatedCostInr,
      usage,
    };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

export interface RichVideoDirectorPlanOutput {
  campaignName: string;
  objective: string;
  coreMessage: string;
  openingHook: string;
  targetAudience: string;
  creativeConcept: string;
  storyline: string;
  characters: string[];
  locations: string[];
  musicDirection: string;
  audioDirection: string;
  voiceoverScript: string;
  headline: string;
  caption: string;
  ctaText: string;
  hashtags: string[];
  clarificationQuestions: string[];
  scenes: CreativeDirectorScenePlan[];
  modelUsed: string;
  usage: AiUsageRecord;
}

export function buildDynamicVideoStoryboardFallback(
  db: StudioDatabase,
  input: {
    description: string;
    language: LanguageOption;
    durationSec: number;
    styleName: string;
    products: ProductItem[];
    videoModelId?: string;
    videoResolution?: string;
    videoAspectRatio?: string;
    videoGenerateAudio?: boolean;
  }
): Omit<RichVideoDirectorPlanOutput, 'modelUsed' | 'usage'> {
  const storeName = db.brandSettings.storeName || 'Balaji Provision Store';
  const area = db.brandSettings.serviceableAreas[0] || 'local neighborhood';
  const desc = input.description.trim();
  const lower = desc.toLowerCase();
  const totalDur = Math.max(4, Math.min(30, Number(input.durationSec) || 20));
  const prods = input.products.slice(0, 3);
  const leadProd = prods[0];

  const mentionsWoman = /\bwoman|lady|mother|mom|wife|mahila|grahini|she|her\b|महिला|माँ|गृहिणी/.test(lower);
  const mentionsMan = /\bman|husband|father|shopkeeper|delivery\s+boy|rider|he|his\b|आदमी|दुकानदार|डिलीवरी/.test(lower);
  const mentionsKitchen = /\bkitchen|cook|cooking|stove|sabzi|dinner|lunch|rasoi\b|रसोई|खाना/.test(lower);
  const mentionsAppOrder = /\bapp|phone|mobile|order|online|whatsapp|click|tap\b|ऐप|ऑर्डर/.test(lower);
  const mentionsDelivery = /\bdeliver|doorstep|door|bag|receive|arrival|ghare\b|डिलीवरी|दरवाजे/.test(lower);
  const mentionsShop = /\bstore|shop|kirana|counter|aisle|dukaan\b|दुकान|किराना/.test(lower);

  const characters: string[] = [];
  if (mentionsWoman) {
    characters.push(
      mentionsKitchen
        ? 'Indian Homemaker (30s, natural cotton kurta, cooking in warm sunlit home kitchen)'
        : `Lead Female Customer (natural relatable look interacting with ${storeName})`
    );
  }
  if (mentionsDelivery || mentionsMan) {
    characters.push(
      `${storeName} Delivery Associate (clean orange-accented store apron/tee carrying fresh grocery bag)`
    );
  }
  if (characters.length === 0) {
    characters.push(
      `Neighborhood Customer (authentic local shopper ordering daily groceries from ${storeName})`,
      `${storeName} Store Associate (packing verified fresh staples cleanly)`
    );
  }

  const locations: string[] = [];
  if (mentionsKitchen) locations.push('Warm Indian home kitchen with stainless utensils, spices & morning window light');
  if (mentionsDelivery) locations.push(`Indian apartment/home doorstep in ${area}`);
  if (mentionsShop || locations.length === 0) locations.push(`${storeName} organized fresh grocery shelves & counter`);

  // Extract explicit quoted dialogue if the owner provided one
  const quotedDialogue = desc.match(/["“]([^"”]{4,140})["”]/)?.[1]?.trim();

  const perSceneDurs =
    totalDur <= 6
      ? [1, 1.5, 1.5, 1, 1]
      : totalDur <= 10
        ? [2, 2, 2, 2, 2]
        : [
            Math.max(2, Math.round(totalDur * 0.16)),
            Math.max(2, Math.round(totalDur * 0.2)),
            Math.max(2, Math.round(totalDur * 0.22)),
            Math.max(2, Math.round(totalDur * 0.24)),
            Math.max(
              2,
              totalDur -
                (Math.max(2, Math.round(totalDur * 0.16)) +
                  Math.max(2, Math.round(totalDur * 0.2)) +
                  Math.max(2, Math.round(totalDur * 0.22)) +
                  Math.max(2, Math.round(totalDur * 0.24)))
            ),
          ];

  const negativeBase =
    'No distorted hands or faces, no random unreadable overlaid text, no fake discount percentages, no invented prices, no foreign supermarkets, no watermarks.';

  const modelSettings = input.videoModelId
    ? {
        modelId: input.videoModelId,
        durationSec: totalDur,
        resolution: input.videoResolution || '720p',
        aspectRatio: input.videoAspectRatio || '9:16',
        generateAudio: Boolean(input.videoGenerateAudio),
      }
    : undefined;

  const hookDialogue =
    input.language === 'Hindi'
      ? mentionsKitchen
        ? 'अरे! खाना बनाते वक्त किराना खत्म हो गया?'
        : `घर का ताज़ा राशन चाहिए? ${storeName} है ना!`
      : input.language === 'Hinglish'
        ? mentionsKitchen
          ? 'Arre! Khana banate waqt rashan khatam ho gaya?'
          : `Ghar ka taaza kirana chahiye? ${storeName} hai na!`
        : mentionsKitchen
          ? 'Mid-cooking kitchen check — out of essential groceries?'
          : `Need fresh household groceries delivered from ${storeName}?`;

  const orderingDialogue =
    input.language === 'Hindi'
      ? `बस कुछ सेकंड में ${storeName} से ताज़ा सामान ऑर्डर करें।`
      : input.language === 'Hinglish'
        ? `Bas kuch tap mein ${storeName} app se taaza rashan order karo.`
        : `Open the ${storeName} ordering experience and pick fresh essentials in seconds.`;

  const deliveryDialogue =
    input.language === 'Hindi'
      ? `${area} में सीधे आपके दरवाजे तक भरोसेमंद होम डिलीवरी।`
      : input.language === 'Hinglish'
        ? `${area} mein seedhe aapke darwaze tak bharosemand delivery.`
        : `Reliable local doorstep delivery right across ${area}.`;

  const closingDialogue =
    quotedDialogue ||
    (input.language === 'Hindi'
      ? `ताज़गी और भरोसा, अब हर दिन ${storeName} के साथ!`
      : input.language === 'Hinglish'
        ? `Ab har din taaza rashan seedhe ghar — ${storeName}!`
        : `Freshness and trust delivered daily by ${storeName}.`);

  const scenes: CreativeDirectorScenePlan[] = [
    {
      sceneNumber: 1,
      title: mentionsKitchen ? 'Everyday Kitchen Moment & Hook' : 'Relatable Opening Hook',
      sceneType: 'hook',
      durationSec: perSceneDurs[0],
      sceneObjective: 'Capture immediate viewer attention within first 2 seconds with the real household need.',
      shotDescription: mentionsKitchen
        ? 'Woman cooking in an Indian kitchen notices an empty jar/staple container and reacts naturally.'
        : `Authentic opening in ${locations[0]} introducing the customer need cleanly.`,
      visualDescription: mentionsKitchen
        ? `Warm sunlit Indian home kitchen; homemaker in cotton attire stirring a pan on gas stove, checking an empty spice/oil jar with an expressive relatable glance.`
        : `Warm morning scene for ${storeName} showing everyday Indian household shopping need.`,
      characterContinuity: characters[0],
      environment: locations[0],
      physicalActions: mentionsKitchen
        ? 'Opens kitchen cabinet, tilts empty jar gently, smiles and reaches for smartphone.'
        : 'Notices missing pantry staple and picks up phone cleanly.',
      cameraAngle: 'Medium close-up · eye-level handheld steadicam',
      cameraMovement: 'Slow natural push-in toward subject expression',
      lightingAndColor: 'Warm golden daylight through kitchen window, crisp skin tones, subtle orange accents',
      emotionalTone: 'Relatable, warm, authentic',
      transition: 'wipe-left',
      motionEffect: 'zoom-burst',
      visualPrompt: `${desc}. Scene 1 opening hook, photorealistic Indian setting, warm daylight, ${input.styleName}, ${negativeBase}`,
      videoPrompt: `Cinematic photorealistic vertical 9:16 video beat 1: ${mentionsKitchen ? 'Indian woman cooking in warm home kitchen discovers empty grocery container and reaches for smartphone' : desc.slice(0, 140)}. Warm golden morning light, shallow depth of field, natural skin texture, smooth dolly-in.`,
      negativeConstraints: negativeBase,
      audioRequirements:
        input.language === 'Hindi'
          ? 'Warm acoustic kitchen ambiance + gentle Hindi gasp/dialogue cue'
          : 'Warm Indian kitchen ambiance + light acoustic percussion intro',
      dialogueLine: hookDialogue,
      onScreenText:
        input.language === 'Hindi'
          ? 'किराना खत्म? टेंशन नहीं!'
          : input.language === 'Hinglish'
            ? 'Rashan Khatam? Tension Nahi!'
            : 'Out of Kitchen Essentials?',
      subtitleText: hookDialogue,
      productId: leadProd?.id,
      modelSettings,
    },
    {
      sceneNumber: 2,
      title: mentionsAppOrder ? 'Effortless Mobile Ordering' : 'Fresh Catalog Selection',
      sceneType: 'easy-ordering',
      durationSec: perSceneDurs[1],
      sceneObjective: `Show how effortless it is to select authentic staples from ${storeName}.`,
      shotDescription: 'Medium close shot of a customer ordering on a phone held so that only its back faces the camera.',
      visualDescription: `Natural home light; the customer looks at the phone and smiles. The phone's screen is never visible: the app is shown only with its real screenshots.`,
      characterContinuity: characters[0],
      environment: locations[0],
      physicalActions: 'Taps phone screen smoothly to confirm fresh household groceries.',
      cameraAngle: 'Three-quarter front view of the customer',
      cameraMovement: 'Gentle lateral glide around the customer',
      lightingAndColor: 'Warm ambient home light balanced with crisp screen illumination',
      emotionalTone: 'Effortless, reassuring, modern',
      transition: 'slide',
      motionEffect: 'slide-reveal',
      visualPrompt: `Vertical Indian lifestyle shot of a customer at home smiling at a phone held in one hand, seen from the back of the phone, screen not visible, ${input.styleName}, ${negativeBase}`,
      videoPrompt: `Photorealistic beat 2: Indian customer in a warm home kitchen taps a phone with one thumb and smiles. The phone is seen only from its back or edge and its screen is never visible. Natural hand movement, soft light.`,
      negativeConstraints: negativeBase,
      audioRequirements: 'Subtle clean UI tap SFX under upbeat acoustic background rhythm',
      dialogueLine: orderingDialogue,
      onScreenText: `${storeName} · Easy Order`,
      subtitleText: orderingDialogue,
      productId: leadProd?.id,
      modelSettings,
    },
    {
      sceneNumber: 3,
      title: 'Fresh Store Packing & Quality',
      sceneType: 'product-showcase',
      durationSec: perSceneDurs[2],
      sceneObjective: `Showcase real freshness and care in packing staples at ${storeName}.`,
      shotDescription: leadProd
        ? `Fresh stock spotlight featuring ${leadProd.name} (${leadProd.unit}) packed neatly into delivery bag.`
        : `Clean organized grocery packing at ${storeName} with fresh staples and produce.`,
      visualDescription: `${storeName} clean counter; neatly packed fresh staples${prods.length ? ` (${prods.map((p) => p.name).join(', ')})` : ''} placed carefully inside crisp kraft/orange store bag.`,
      characterContinuity: characters[1] || characters[0],
      environment: `${storeName} clean store counter`,
      physicalActions: 'Inspects fresh seal cleanly and places items securely into delivery bag.',
      cameraAngle: 'Hero 3/4 tabletop tracking shot',
      cameraMovement: 'Smooth horizontal pan across fresh groceries into tote bag',
      lightingAndColor: 'Bright crisp commercial studio daylight with warm Balaji orange tones',
      emotionalTone: 'Trustworthy, vibrant, hygienic',
      transition: 'wipe-up',
      motionEffect: 'pop-bounce',
      visualPrompt: `Fresh Indian grocery staples packed carefully at local provision store counter, crisp photography, ${negativeBase}`,
      videoPrompt: `Photorealistic beat 3: Clean grocery store counter shot showcasing fresh Indian kitchen staples placed neatly into a neat delivery bag, crisp tabletop lighting, smooth horizontal camera track.`,
      negativeConstraints: negativeBase,
      audioRequirements: 'Crisp paper-bag rustle SFX + confident warm voiceover',
      dialogueLine: leadProd
        ? `${leadProd.name} — ₹${leadProd.price} (${leadProd.unit}), ekdum taaza stock.`
        : `Har item chuna hua aur taaza, seedhe ${storeName} se.`,
      onScreenText: leadProd ? `${leadProd.name} · ₹${leadProd.price}` : '100% Taaza & Verified Quality',
      subtitleText: leadProd
        ? `${leadProd.name} ₹${leadProd.price} · ${storeName}`
        : `100% Verified Quality · ${storeName}`,
      productId: leadProd?.id,
      modelSettings,
    },
    {
      sceneNumber: 4,
      title: mentionsDelivery ? 'Warm Doorstep Delivery & Hindi Dialogue' : 'Satisfied Customer Dialogue',
      sceneType: 'convenience',
      durationSec: perSceneDurs[3],
      sceneObjective: 'Deliver emotional payoff as customer receives order happily and delivers closing line.',
      shotDescription: 'Happy doorstep handoff / joyful reaction shot followed by warm spoken closing dialogue.',
      visualDescription: mentionsKitchen
        ? `At the home doorway and back into the kitchen, the homemaker receives the fresh grocery bag with a genuine smile and speaks warmly to camera.`
        : `Customer receives neat grocery bag in warm afternoon sunlight and speaks directly to camera with satisfaction.`,
      characterContinuity: `${characters[0]} ${characters[1] ? `+ ${characters[1]}` : ''}`,
      environment: locations[1] || locations[0],
      physicalActions: 'Accepts fresh grocery bag with grateful smile, looks warmly toward camera and delivers dialogue.',
      cameraAngle: 'Medium portrait framing (eye-level)',
      cameraMovement: 'Slow intimate push-in during spoken dialogue',
      lightingAndColor: 'Warm golden afternoon rim light, rich natural textures',
      emotionalTone: 'Emotional, joyful, relieved, trustworthy',
      transition: 'fade',
      motionEffect: 'parallax-pan',
      visualPrompt: `Warm doorstep grocery delivery in India, happy Indian customer receiving fresh bag and smiling, photorealistic, ${negativeBase}`,
      videoPrompt: `Photorealistic beat 4: Friendly doorstep delivery moment in India; woman receives fresh grocery bag with a genuine warm smile, golden natural daylight, smooth medium-portrait push-in as she speaks naturally.`,
      negativeConstraints: negativeBase,
      audioRequirements:
        input.language === 'Hindi'
          ? 'Clear spoken Hindi lip-sync / voice-over dialogue over soft uplifting flute & guitar'
          : 'Clear conversational spoken dialogue over warm uplifting acoustic bed',
      dialogueLine: `${deliveryDialogue} "${closingDialogue}"`,
      onScreenText:
        input.language === 'Hindi' ? 'भरोसेमंद होम डिलीवरी' : 'Ghar Baithe Fresh Delivery',
      subtitleText: closingDialogue,
      productId: prods[1]?.id || leadProd?.id,
      modelSettings,
    },
    {
      sceneNumber: 5,
      title: `${storeName} Brand End Card & CTA`,
      sceneType: 'offer-highlight',
      durationSec: perSceneDurs[4],
      sceneObjective: `Lock in recall of "${storeName}" and clear call-to-action.`,
      shotDescription: `Clean centered brand frame with warm store visual and clear ordering CTA for ${area}.`,
      visualDescription: `High-contrast clean brand showcase with warm marigold-orange studio lighting, fresh produce backdrop, and negative space for ${storeName} wordmark.`,
      characterContinuity: characters[0],
      environment: `${storeName} branded hero studio lockup`,
      physicalActions: 'Warm smile in background while crisp storefront identity settles cleanly.',
      cameraAngle: 'Centered hero portrait framing',
      cameraMovement: 'Subtle steady settle with soft depth bokeh',
      lightingAndColor: 'Signature Balaji amber-orange rim glow (#F97316) on clean neutral charcoal/cream',
      emotionalTone: 'Confident, memorable, inviting',
      transition: 'zoom-blur',
      motionEffect: 'float-orbit',
      visualPrompt: `Clean studio end-frame warm marigold orange and fresh Indian produce bokeh backdrop, ${negativeBase}`,
      videoPrompt: `Photorealistic beat 5 closing brand shot: Warm sunlit Indian kitchen table filled with fresh groceries and subtle golden-orange studio ambiance, serene slow pull-back.`,
      negativeConstraints: negativeBase,
      audioRequirements: 'Uplifting closing chime + crisp CTA voiceover readout',
      dialogueLine: closingDialogue,
      onScreenText: storeName,
      subtitleText: `${storeName} · ${area}`,
      productId: prods[2]?.id || leadProd?.id,
      modelSettings,
    },
  ];

  const voiceoverScript = scenes.map((s) => s.dialogueLine).filter(Boolean).join(' ');
  const campaignName = `${storeName} · ${mentionsKitchen ? 'Kitchen Story' : 'Neighborhood Commercial'} (${totalDur}s)`;

  return {
    campaignName,
    objective: mentionsAppOrder ? 'Customer App & Home Delivery Ad' : 'Neighborhood Grocery Commercial',
    coreMessage: `${storeName} makes fresh daily grocery shopping and ${area} home delivery effortless.`,
    openingHook: scenes[0].onScreenText,
    targetAudience: `Families and daily homemakers across ${area}`,
    creativeConcept: `Custom ${totalDur}s ${input.language} commercial directed directly from your brief in ${input.styleName} style: blends relatable storytelling${mentionsKitchen ? ' in an Indian kitchen' : ''}, clear ordering, and ${storeName} trust.`,
    storyline: scenes.map((s) => `Scene ${s.sceneNumber} (${s.title}): ${s.shotDescription}`).join(' → '),
    characters,
    locations,
    musicDirection: `Warm Indian acoustic guitar & soft percussion groove matching ${input.styleName} mood, ducked cleanly during dialogue.`,
    audioDirection: `${input.language} voice-over / natural dialogue + soft kitchen & doorstep ambiance + upbeat closing chime.`,
    voiceoverScript,
    headline: scenes[0].onScreenText,
    caption: `${closingDialogue}\n\n${storeName} — Fresh everyday groceries delivered across ${area}.`,
    ctaText:
      input.language === 'Hindi'
        ? 'अभी ऑर्डर करें'
        : input.language === 'Hinglish'
          ? 'Abhi Order Karein'
          : 'Order Fresh Today',
    hashtags: ['#BalajiProvisionStore', '#FreshKirana', '#IndianKitchen', '#LocalDelivery'],
    clarificationQuestions:
      desc.length < 18
        ? [
            'Who is the main character or speaker in this video?',
            'Do you want spoken Hindi dialogue or background voiceover only?',
          ]
        : [],
    scenes,
  };
}

export async function generateRichVideoDirectorPlanWithGemini(
  db: StudioDatabase,
  input: {
    description: string;
    language: LanguageOption;
    durationSec: number;
    styleName: string;
    products: ProductItem[];
    videoModelId?: string;
    videoResolution?: string;
    videoAspectRatio?: string;
    videoGenerateAudio?: boolean;
  }
): Promise<RichVideoDirectorPlanOutput> {
  const fallback = buildDynamicVideoStoryboardFallback(db, input);

  const guard = checkBudgetAndLimits(db);
  if (!guard.allowed || !(await writerReady(db))) {
    const usage = recordUsage(db, 'grounded-local-director', 'reel_script', 0, 0);
    return {
      ...fallback,
      modelUsed: 'grounded-local-director',
      usage,
    };
  }

  const productList =
    input.products.length > 0
      ? input.products
          .map((p) => `${p.id}: ${p.name} (${p.nameHindi}) | ₹${p.price} | MRP ₹${p.mrp} | ${p.unit}`)
          .join('\n')
      : 'Everyday fresh Indian kitchen staples, atta, rice, cooking oils, dals, and vegetables.';

  const hasUrl = Boolean(db.brandSettings.customerOrderingUrl?.trim());

  try {
    const response = await askWriter(db, {
      contents: `Act as an elite Indian Commercial Film Director planning a ${input.durationSec}-second ${input.videoAspectRatio || '9:16'} advertisement for "${db.brandSettings.storeName}".

OWNER VIDEO DESCRIPTION (Follow every character, location, emotion, dialogue, and story detail faithfully!):
"""
${input.description}
"""

PRODUCTION CONSTRAINTS:
- Language: ${input.language}
- Target Total Duration: ${input.durationSec} seconds
- Visual Design Style: ${input.styleName}
- Serviceable Areas: ${db.brandSettings.serviceableAreas.join(', ')}
- Ordering Channels: ${hasUrl ? `App/Website (${db.brandSettings.customerOrderingUrl}) & WhatsApp (${db.brandSettings.whatsappNumber})` : `WhatsApp (${db.brandSettings.whatsappNumber})`}
- Target Video Engine: ${input.videoModelId || 'FFmpeg Studio'} (${input.videoResolution || '720p'} · ${input.videoAspectRatio || '9:16'} · Audio: ${input.videoGenerateAudio ? 'Native Audio On' : 'Visual / External TTS'})
- Verified Products (NEVER invent prices, discounts, percentages, delivery minutes, phone numbers, or ordering URLs not listed here):
${productList}

DELIVER:
1. A cohesive 5-scene commercial storyboard whose sum of scene durations matches ~${input.durationSec}s.
2. Rich directorial details per scene: objective, visual description, character continuity, environment, actions, camera angle & movement, lighting/color, emotional tone, dialogue/voiceover in ${input.language}, on-screen text (<= 6 words), audio cue, negative constraints, and a cinematic generative videoPrompt tailored for ${input.videoModelId || 'AI video generation'}.
3. clarificationQuestions: return [] if the owner's description is clear; ONLY ask 1-2 short questions if the description is extremely vague (< 5 words).`,
      config: {
        systemInstruction: PERMANENT_CREATIVE_DIRECTOR_GUIDELINES,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            campaignName: { type: Type.STRING },
            objective: { type: Type.STRING },
            coreMessage: { type: Type.STRING },
            openingHook: { type: Type.STRING },
            targetAudience: { type: Type.STRING },
            creativeConcept: { type: Type.STRING },
            storyline: { type: Type.STRING },
            characters: { type: Type.ARRAY, items: { type: Type.STRING } },
            locations: { type: Type.ARRAY, items: { type: Type.STRING } },
            musicDirection: { type: Type.STRING },
            audioDirection: { type: Type.STRING },
            voiceoverScript: { type: Type.STRING },
            headline: { type: Type.STRING },
            caption: { type: Type.STRING },
            ctaText: { type: Type.STRING },
            hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
            clarificationQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
            scenes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  sceneType: { type: Type.STRING },
                  durationSec: { type: Type.NUMBER },
                  sceneObjective: { type: Type.STRING },
                  visualDescription: { type: Type.STRING },
                  characterContinuity: { type: Type.STRING },
                  environment: { type: Type.STRING },
                  physicalActions: { type: Type.STRING },
                  cameraAngle: { type: Type.STRING },
                  cameraMovement: { type: Type.STRING },
                  lightingAndColor: { type: Type.STRING },
                  emotionalTone: { type: Type.STRING },
                  dialogueLine: { type: Type.STRING },
                  onScreenText: { type: Type.STRING },
                  subtitleText: { type: Type.STRING },
                  audioRequirements: { type: Type.STRING },
                  negativeConstraints: { type: Type.STRING },
                  videoPrompt: { type: Type.STRING },
                  productId: { type: Type.STRING },
                },
                required: [
                  'title',
                  'durationSec',
                  'visualDescription',
                  'cameraAngle',
                  'cameraMovement',
                  'lightingAndColor',
                  'emotionalTone',
                  'dialogueLine',
                  'onScreenText',
                  'videoPrompt',
                ],
              },
            },
          },
          required: [
            'campaignName',
            'objective',
            'coreMessage',
            'storyline',
            'characters',
            'locations',
            'musicDirection',
            'voiceoverScript',
            'headline',
            'caption',
            'ctaText',
            'scenes',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<RichVideoDirectorPlanOutput>;
    const validSceneTypes: ReelSceneType[] = [
      'hook',
      'product-showcase',
      'convenience',
      'easy-ordering',
      'offer-highlight',
    ];
    const rawScenes = Array.isArray(parsed.scenes) && parsed.scenes.length >= 3 ? parsed.scenes : [];
    const scenes: CreativeDirectorScenePlan[] =
      rawScenes.length >= 3
        ? rawScenes.slice(0, 6).map((sc, idx) => {
            const fb = fallback.scenes[idx % fallback.scenes.length];
            const st: ReelSceneType = validSceneTypes.includes(sc.sceneType as ReelSceneType)
              ? (sc.sceneType as ReelSceneType)
              : fb.sceneType;
            return {
              sceneNumber: idx + 1,
              title: sc.title || fb.title,
              sceneType: st,
              durationSec: Math.max(1, Math.min(10, Number(sc.durationSec) || fb.durationSec)),
              sceneObjective: sc.sceneObjective || fb.sceneObjective,
              shotDescription: sc.visualDescription || fb.shotDescription,
              visualDescription: sc.visualDescription || fb.visualDescription,
              characterContinuity: sc.characterContinuity || fb.characterContinuity,
              environment: sc.environment || fb.environment,
              physicalActions: sc.physicalActions || fb.physicalActions,
              cameraAngle: sc.cameraAngle || fb.cameraAngle,
              cameraMovement: sc.cameraMovement || fb.cameraMovement,
              lightingAndColor: sc.lightingAndColor || fb.lightingAndColor,
              emotionalTone: sc.emotionalTone || fb.emotionalTone,
              transition: fb.transition,
              motionEffect: fb.motionEffect,
              visualPrompt: sc.videoPrompt || fb.visualPrompt,
              videoPrompt: sc.videoPrompt || fb.videoPrompt,
              negativeConstraints: sc.negativeConstraints || fb.negativeConstraints,
              audioRequirements: sc.audioRequirements || fb.audioRequirements,
              dialogueLine: sc.dialogueLine || fb.dialogueLine,
              onScreenText: (sc.onScreenText || fb.onScreenText).slice(0, 65),
              subtitleText: (sc.subtitleText || sc.dialogueLine || fb.subtitleText).slice(0, 110),
              productId: sc.productId || fb.productId,
              modelSettings: fb.modelSettings,
            };
          })
        : fallback.scenes;

    const usageMeta = response.usageMetadata;
    const usage = response.usage ?? recordUsage(
      db,
      response.model,
      'reel_script',
      usageMeta?.promptTokenCount ?? 720,
      usageMeta?.candidatesTokenCount ?? 860
    );

    return {
      campaignName: parsed.campaignName || fallback.campaignName,
      objective: parsed.objective || fallback.objective,
      coreMessage: parsed.coreMessage || fallback.coreMessage,
      openingHook: parsed.openingHook || scenes[0]?.onScreenText || fallback.openingHook,
      targetAudience: parsed.targetAudience || fallback.targetAudience,
      creativeConcept: parsed.creativeConcept || fallback.creativeConcept,
      storyline: parsed.storyline || fallback.storyline,
      characters:
        Array.isArray(parsed.characters) && parsed.characters.length > 0 ? parsed.characters : fallback.characters,
      locations:
        Array.isArray(parsed.locations) && parsed.locations.length > 0 ? parsed.locations : fallback.locations,
      musicDirection: parsed.musicDirection || fallback.musicDirection,
      audioDirection: parsed.audioDirection || fallback.audioDirection,
      voiceoverScript:
        parsed.voiceoverScript || scenes.map((s) => s.dialogueLine).filter(Boolean).join(' '),
      headline: parsed.headline || scenes[0]?.onScreenText || fallback.headline,
      caption: parsed.caption || fallback.caption,
      ctaText: parsed.ctaText || fallback.ctaText,
      hashtags:
        Array.isArray(parsed.hashtags) && parsed.hashtags.length > 0 ? parsed.hashtags : fallback.hashtags,
      clarificationQuestions: Array.isArray(parsed.clarificationQuestions)
        ? parsed.clarificationQuestions.slice(0, 3)
        : fallback.clarificationQuestions,
      scenes,
      modelUsed: response.model,
      usage,
    };
  } catch {
    const usage = recordUsage(db, 'grounded-local-director', 'reel_script', 0, 0);
    return {
      ...fallback,
      modelUsed: 'grounded-local-director',
      usage,
    };
  }
}

export interface ContextualScenePatchItem {
  sceneIndex: number; // 0-indexed
  title?: string;
  visualDescription?: string;
  physicalActions?: string;
  dialogueLine?: string;
  subtitleText?: string;
  onScreenText?: string;
  emotionalTone?: string;
  cameraAngle?: string;
  lightingAndColor?: string;
  videoPrompt?: string;
}

export async function applyVoiceInstructionToStoryboardWithGemini(
  db: StudioDatabase,
  plan: CreativeDirectorPlan,
  instruction: string
): Promise<{
  directorReply: string;
  scenePatches: ContextualScenePatchItem[];
  storyline?: string;
  modelUsed: string;
  usage: AiUsageRecord;
} | null> {
  const guard = checkBudgetAndLimits(db);
  if (
    !guard.allowed ||
    !(await writerReady(db)) ||
    !plan.scenes?.length
  ) {
    return null;
  }

  const sceneSummary = plan.scenes
    .map((sc, idx) =>
      JSON.stringify({
        sceneIndex: idx,
        sceneNumber: sc.sceneNumber,
        title: sc.title,
        visualDescription: sc.visualDescription || sc.shotDescription,
        physicalActions: sc.physicalActions || '',
        dialogueLine: sc.dialogueLine,
        onScreenText: sc.onScreenText,
        emotionalTone: sc.emotionalTone || '',
        cameraAngle: sc.cameraAngle,
        lightingAndColor: sc.lightingAndColor || '',
        videoPrompt: sc.videoPrompt || sc.visualPrompt,
      })
    )
    .join('\n');

  const recentHistory = (plan.directorHistory || [])
    .slice(-4)
    .map((m) => `${m.role.toUpperCase()}: ${m.text}`)
    .join('\n');

  try {
    const response = await askWriter(db, {
      contents: `You are the AI Marketing Director for "${db.brandSettings.storeName}".
The owner gave a follow-up revision instruction in English, Hindi, or Hinglish.

CAMPAIGN CONTEXT:
- Idea: ${plan.campaignIdea}
- Language: ${plan.language}
- Characters: ${(plan.characters || []).join(', ')}
- Locations: ${(plan.locations || []).join(', ')}
${recentHistory ? `- Recent Conversation:\n${recentHistory}\n` : ''}
CURRENT SCENES (0-indexed sceneIndex, 1-indexed sceneNumber):
${sceneSummary}

OWNER INSTRUCTION:
"""
${instruction}
"""

RULES:
1. Understand multi-clause Hindi, Hinglish, and English instructions precisely (e.g., wardrobe changes like "orange shirt pehnao", dialogue rewrites in Hindi Devanagari when asked "Hindi mein bolna hai", emotion/lighting tweaks).
2. SURGICAL TARGETING: Return entries in "scenePatches" ONLY for the specific 0-based sceneIndex values affected by the owner's instruction. Leave unmentioned scenes completely OUT of "scenePatches" so they remain 100% preserved!
3. When modifying a scene's visual appearance (clothing, props, character appearance, action), update BOTH visualDescription/physicalActions AND the generative videoPrompt so the video generation prompt matches accurately.
4. When modifying dialogue to Hindi, write natural idiomatic Devanagari Hindi dialogue in dialogueLine & subtitleText (unless English/Romanized Hinglish was explicitly requested) and note the spoken cue in videoPrompt.
5. Never invent unverified prices, discounts, phone numbers, or delivery minute guarantees.
6. Provide a concise, clear "directorReply" summarizing only the changes made.`,
      config: {
        systemInstruction: PERMANENT_CREATIVE_DIRECTOR_GUIDELINES,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            directorReply: { type: Type.STRING },
            storyline: { type: Type.STRING },
            scenePatches: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  sceneIndex: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  visualDescription: { type: Type.STRING },
                  physicalActions: { type: Type.STRING },
                  dialogueLine: { type: Type.STRING },
                  subtitleText: { type: Type.STRING },
                  onScreenText: { type: Type.STRING },
                  emotionalTone: { type: Type.STRING },
                  cameraAngle: { type: Type.STRING },
                  lightingAndColor: { type: Type.STRING },
                  videoPrompt: { type: Type.STRING },
                },
                required: ['sceneIndex'],
              },
            },
          },
          required: ['directorReply', 'scenePatches'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      directorReply?: string;
      storyline?: string;
      scenePatches?: ContextualScenePatchItem[];
    };

    const validPatches = (Array.isArray(parsed.scenePatches) ? parsed.scenePatches : []).filter(
      (p) => Number.isInteger(p.sceneIndex) && p.sceneIndex >= 0 && p.sceneIndex < plan.scenes!.length
    );
    if (validPatches.length === 0) {
      return null;
    }

    const usageMeta = response.usageMetadata;
    const usage = response.usage ?? recordUsage(
      db,
      response.model,
      'reel_script',
      usageMeta?.promptTokenCount ?? 420,
      usageMeta?.candidatesTokenCount ?? 260
    );

    return {
      directorReply: (parsed.directorReply || '').trim() || 'Updated requested scenes cleanly.',
      scenePatches: validPatches,
      storyline: parsed.storyline?.trim() || undefined,
      modelUsed: response.model,
      usage,
    };
  } catch {
    return null;
  }
}


