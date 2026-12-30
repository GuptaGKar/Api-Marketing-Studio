import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { checkBudgetAndLimits } from './geminiService.ts';
import { uploadAssetToSupabaseStorage } from './supabaseConnector.ts';
import type {
  AiUsageRecord,
  OpenRouterVideoModelInfo,
  ReelProject,
  StudioDatabase,
} from './types.ts';

const ASSETS_DIR = path.resolve(process.cwd(), '.studio-data/assets');
const RENDERS_DIR = path.resolve(process.cwd(), '.studio-data/renders');

export const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
export const DEFAULT_OPENROUTER_QWEN_MODEL = 'qwen/qwen-image-2.1-turbo';
export const DEFAULT_OPENROUTER_QWEN_PRICE_USD = 0.0184;
export const DEFAULT_OPENROUTER_VIDEO_MODEL = 'x-ai/grok-imagine-video-1.5-lite';

export interface OpenRouterImageModelInfo {
  id: string;
  name: string;
  description: string;
  isQwen: boolean;
  supportedAspectRatios: string[];
  supportedResolutions: string[];
  maxN: number;
  maxInputReferences: number;
  supportsSeed: boolean;
  costUsdPerImage: number | null;
  /** Charged for each reference picture sent along. */
  costUsdPerReference?: number;
  pricingVariants: Array<{ variant?: string; billable: string; costUsd: number }>;
}

interface ModelCatalogCacheEntry {
  fetchedAt: number;
  models: OpenRouterImageModelInfo[];
  endpointDetails: Record<string, OpenRouterImageModelInfo>;
}

let catalogCache: ModelCatalogCacheEntry | null = null;
const CATALOG_TTL_MS = 10 * 60 * 1000;

function normalizeOpenRouterKey(raw: string | undefined): string {
  let k = (raw || '').trim();
  if (
    (k.startsWith('"') && k.endsWith('"')) ||
    (k.startsWith("'") && k.endsWith("'"))
  ) {
    k = k.slice(1, -1).trim();
  }
  if (k.startsWith('OPENROUTER_API_KEY=')) {
    k = k.slice('OPENROUTER_API_KEY='.length).trim();
  } else if (k.startsWith('OPENROUTER_NEW_API_KEY=')) {
    k = k.slice('OPENROUTER_NEW_API_KEY='.length).trim();
  }
  if (
    (k.startsWith('"') && k.endsWith('"')) ||
    (k.startsWith("'") && k.endsWith("'"))
  ) {
    k = k.slice(1, -1).trim();
  }
  if (/^bearer\s+/i.test(k)) {
    k = k.replace(/^bearer\s+/i, '').trim();
  }
  return k;
}

function isPlaceholderKey(k: string): boolean {
  if (!k) return true;
  const upper = k.toUpperCase();
  return (
    upper === 'MY_OPENROUTER_API_KEY' ||
    upper === 'MY_OPENROUTER_NEW_API_KEY' ||
    upper === 'YOUR_OPENROUTER_API_KEY' ||
    upper === 'OPENROUTER_API_KEY' ||
    upper === 'OPENROUTER_NEW_API_KEY' ||
    upper === 'PLACEHOLDER' ||
    k.length < 10
  );
}

function selectActiveOpenRouterKey(): string {
  const newKey = normalizeOpenRouterKey(process.env.OPENROUTER_NEW_API_KEY);
  const mainKey = normalizeOpenRouterKey(process.env.OPENROUTER_API_KEY);
  if (!isPlaceholderKey(newKey) && newKey.startsWith('sk-or-')) return newKey;
  if (!isPlaceholderKey(mainKey) && mainKey.startsWith('sk-or-')) return mainKey;
  if (!isPlaceholderKey(newKey)) return newKey;
  if (!isPlaceholderKey(mainKey)) return mainKey;
  return '';
}

export function getOpenRouterKeyFormatStatus(): 'VALID_FORMAT' | 'NON_OPENROUTER_KEY' | 'UNCONFIGURED' {
  const key = selectActiveOpenRouterKey();
  if (!key) return 'UNCONFIGURED';
  if (!key.startsWith('sk-or-')) return 'NON_OPENROUTER_KEY';
  return 'VALID_FORMAT';
}

export function isOpenRouterApiKeyConfigured(): boolean {
  return getOpenRouterKeyFormatStatus() === 'VALID_FORMAT';
}

export function resetOpenRouterConnectionState(db: StudioDatabase): void {
  db.providerStats = db.providerStats || {};
  db.providerStats.openrouter = {
    successCount: 0,
    failureCount: 0,
    totalEstimatedCostInr: 0,
    lastStatus: 'UNCONFIGURED',
    lastMessage:
      'Cleared cached OpenRouter state. Add a new sk-or-v1-... key to OPENROUTER_NEW_API_KEY or OPENROUTER_API_KEY in Variables and run Test Connection.',
  };
}

export function getOpenRouterApiKey(): string {
  const key = selectActiveOpenRouterKey();
  if (!key) {
    const err = new Error(
      'This model needs your OpenRouter key, and it is not configured yet. Add it in "Connections", or pick another AI model.'
    ) as Error & { code?: string };
    err.code = 'PROVIDER_NOT_CONFIGURED';
    throw err;
  }
  if (!key.startsWith('sk-or-')) {
    const err = new Error(
      `Existing value in OPENROUTER_API_KEY (len ${key.length}) is not an OpenRouter key (must start with "sk-or-v1-"). Paste your new OpenRouter key in OPENROUTER_NEW_API_KEY (or replace OPENROUTER_API_KEY) in the Variables section.`
    ) as Error & { code?: string };
    err.code = 'PROVIDER_NOT_CONFIGURED';
    throw err;
  }
  return key;
}

export function resolveOpenRouterBaseUrl(): string {
  const envUrl = (process.env.OPENROUTER_BASE_URL || '').trim();
  if (!envUrl) return DEFAULT_OPENROUTER_BASE_URL;
  try {
    const u = new URL(envUrl);
    if (u.protocol !== 'https:') return DEFAULT_OPENROUTER_BASE_URL;
    return `${u.origin}${u.pathname.replace(/\/$/, '')}`;
  } catch {
    return DEFAULT_OPENROUTER_BASE_URL;
  }
}

export function buildOpenRouterHeaders(apiKey?: string): Record<string, string> {
  const appUrl =
    process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
      ? process.env.APP_URL
      : 'https://balajiprovision.in';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'HTTP-Referer': appUrl,
    'X-Title': 'Balaji AI Marketing Studio',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  return headers;
}

export async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 30000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const GEMINI_IMAGE_TOKENS = 1300;

/** Gemini bills by token, and a bigger picture takes more of them. Rounded up, so the real cost is not higher than shown. */
const GEMINI_TOKENS_BY_SIZE: Record<string, number> = { '1k': GEMINI_IMAGE_TOKENS, '2k': 1700, '4k': 2600 };

/** What one picture of a given size costs, or null when the provider does not say. */
export function imageCostUsd(info: Pick<OpenRouterImageModelInfo, 'id' | 'pricingVariants' | 'costUsdPerImage'>, size?: string): number | null {
  if (!size) return info.costUsdPerImage;
  const wanted = size.toLowerCase();
  const perImage = info.pricingVariants.filter((p) => p.billable === 'output_image' && (p as { unit?: string }).unit !== 'token');
  const named = (name: string) => perImage.find((p) => String(p.variant || '').toLowerCase() === name)?.costUsd;
  if (perImage.length) {
    const big = !['768', '1k', '1.5k'].includes(wanted) ? named('high_resolution') : undefined;
    const plain = perImage.find((p) => !p.variant)?.costUsd;
    return named(wanted) ?? named(`high_${wanted}`) ?? big ?? plain ?? null;
  }
  const perToken = info.pricingVariants.find((p) => p.billable === 'output_image')?.costUsd;
  return perToken && info.id.startsWith('google/') && GEMINI_TOKENS_BY_SIZE[wanted] ? perToken * GEMINI_TOKENS_BY_SIZE[wanted] : null;
}

export async function fetchOpenRouterEndpointDetails(
  modelId: string
): Promise<OpenRouterImageModelInfo | null> {
  const safeId = modelId.trim();
  if (!safeId.includes('/')) return null;

  if (catalogCache && Date.now() - catalogCache.fetchedAt < CATALOG_TTL_MS && catalogCache.endpointDetails[safeId]) {
    return catalogCache.endpointDetails[safeId];
  }

  const baseUrl = resolveOpenRouterBaseUrl();
  try {
    const res = await fetchWithTimeout(`${baseUrl}/images/models/${safeId}/endpoints`, { method: 'GET' }, 10000);
    if (!res.ok) return null;
    const json = (await res.json()) as {
      id?: string;
      endpoints?: Array<{
        supported_parameters?: {
          aspect_ratio?: { values?: string[] };
          resolution?: { values?: string[] };
          n?: { min?: number; max?: number };
          input_references?: { min?: number; max?: number };
          seed?: boolean | { type?: string };
        };
        pricing?: Array<{ billable?: string; unit?: string; cost_usd?: number; variant?: string }>;
      }>;
    };

    const ep = json.endpoints?.[0];
    if (!ep) return null;
    const pricingVariants = (ep.pricing || [])
      .filter((p) => typeof p.cost_usd === 'number')
      .map((p) => ({
        variant: p.variant,
        billable: p.billable || 'output_image',
        unit: p.unit || 'image',
        costUsd: Number(p.cost_usd),
      }));
    const perImage = pricingVariants.filter((p) => p.billable === 'output_image' && p.unit === 'image');
    const perToken = pricingVariants.find((p) => p.billable === 'output_image' && p.unit === 'token');
    // Gemini image models use about 1,300 tokens for a 1K picture. Other token-billed models vary too much to promise a price.
    const tokenEstimate = perToken && safeId.startsWith('google/') ? perToken.costUsd * GEMINI_IMAGE_TOKENS : null;
    const output1k =
      perImage.find((p) => String(p.variant || '').toLowerCase() === '1k')?.costUsd ??
      // With a low and a high price and no word on which applies, the higher one is assumed.
      perImage.find((p) => String(p.variant || '').toLowerCase() === 'high_1k')?.costUsd ??
      perImage[0]?.costUsd ??
      tokenEstimate;
    const perReference = pricingVariants.find((p) => p.billable === 'input_image' && p.unit === 'image')?.costUsd ?? 0;

    const existing = catalogCache?.models.find((m) => m.id === safeId);
    const info: OpenRouterImageModelInfo = {
      id: safeId,
      name: existing?.name || safeId,
      description: existing?.description || '',
      isQwen: safeId.toLowerCase().includes('qwen'),
      supportedAspectRatios: ep.supported_parameters?.aspect_ratio?.values || existing?.supportedAspectRatios || ['1:1'],
      supportedResolutions: ep.supported_parameters?.resolution?.values || existing?.supportedResolutions || ['1K'],
      maxN: ep.supported_parameters?.n?.max ?? existing?.maxN ?? 1,
      maxInputReferences: ep.supported_parameters?.input_references?.max ?? existing?.maxInputReferences ?? 0,
      supportsSeed: Boolean(ep.supported_parameters?.seed),
      costUsdPerImage: output1k,
      costUsdPerReference: perReference,
      pricingVariants,
    };

    if (catalogCache) {
      catalogCache.endpointDetails[safeId] = info;
    }
    return info;
  } catch {
    return null;
  }
}

export async function fetchOpenRouterImageModels(forceRefresh = false): Promise<{
  ok: boolean;
  models: OpenRouterImageModelInfo[];
  qwenModels: OpenRouterImageModelInfo[];
  qwenTurboAvailable: boolean;
  error?: string;
}> {
  if (!forceRefresh && catalogCache && Date.now() - catalogCache.fetchedAt < CATALOG_TTL_MS) {
    const qwenModels = catalogCache.models.filter((m) => m.isQwen);
    return {
      ok: true,
      models: catalogCache.models,
      qwenModels,
      qwenTurboAvailable: catalogCache.models.some((m) => m.id === DEFAULT_OPENROUTER_QWEN_MODEL),
    };
  }

  const baseUrl = resolveOpenRouterBaseUrl();
  try {
    const res = await fetchWithTimeout(`${baseUrl}/images/models`, { method: 'GET' }, 12000);
    if (!res.ok) {
      return {
        ok: false,
        models: [],
        qwenModels: [],
        qwenTurboAvailable: false,
        error: `OpenRouter catalog returned HTTP ${res.status}`,
      };
    }

    const payload = (await res.json()) as {
      data?: Array<{
        id: string;
        name: string;
        description?: string;
        supported_parameters?: {
          aspect_ratio?: { values?: string[] };
          resolution?: { values?: string[] };
          n?: { max?: number };
          input_references?: { max?: number };
          seed?: boolean;
        };
      }>;
    };

    const rawList = Array.isArray(payload.data) ? payload.data : [];
    const mapped: OpenRouterImageModelInfo[] = rawList.map((m) => {
      const knownPrice =
        m.id === 'qwen/qwen-image-2.1-turbo'
          ? 0.0184
          : m.id === 'qwen/qwen-image-3'
            ? 0.03
            : m.id === 'qwen/qwen-image-2.1-pro'
              ? 0.046
              : m.id === 'qwen/qwen-image-3-pro'
                ? 0.04
                : null;
      return {
        id: m.id,
        name: m.name || m.id,
        description: (m.description || '').slice(0, 220),
        isQwen: m.id.toLowerCase().includes('qwen'),
        supportedAspectRatios: m.supported_parameters?.aspect_ratio?.values || ['1:1', '4:5', '9:16', '16:9'],
        supportedResolutions: m.supported_parameters?.resolution?.values || ['1K'],
        maxN: m.supported_parameters?.n?.max ?? 1,
        maxInputReferences: m.supported_parameters?.input_references?.max ?? 0,
        supportsSeed: Boolean(m.supported_parameters?.seed),
        costUsdPerImage: knownPrice,
        pricingVariants: knownPrice !== null ? [{ billable: 'output_image', variant: '1k', costUsd: knownPrice }] : [],
      };
    });

    // Prioritize Qwen models first for convenience
    mapped.sort((a, b) => Number(b.isQwen) - Number(a.isQwen));

    catalogCache = {
      fetchedAt: Date.now(),
      models: mapped,
      endpointDetails: catalogCache?.endpointDetails || {},
    };

    // Hydrate live pricing for available Qwen models in parallel (non-fatal)
    const qwenItems = mapped.filter((m) => m.isQwen);
    await Promise.all(
      qwenItems.slice(0, 4).map(async (qm) => {
        const ep = await fetchOpenRouterEndpointDetails(qm.id);
        if (ep) {
          Object.assign(qm, ep);
        }
      })
    );

    return {
      ok: true,
      models: mapped,
      qwenModels: qwenItems,
      qwenTurboAvailable: mapped.some((m) => m.id === DEFAULT_OPENROUTER_QWEN_MODEL),
    };
  } catch (err) {
    return {
      ok: false,
      models: [],
      qwenModels: [],
      qwenTurboAvailable: false,
      error: err instanceof Error ? err.message : 'Network error querying OpenRouter model catalog.',
    };
  }
}

export async function verifyOpenRouterConnection(db: StudioDatabase): Promise<{
  ok: boolean;
  configured: boolean;
  status: 'VERIFIED' | 'UNCONFIGURED' | 'ERROR';
  endpoint: string;
  selectedModel: string;
  modelAvailable: boolean;
  supportedAspectRatios: string[];
  supportedResolutions: string[];
  maxInputReferences: number;
  estimatedCostUsd: number;
  estimatedCostInr: number;
  accountCredits: {
    checked: boolean;
    limitUsd: number | null;
    limitRemainingUsd: number | null;
    usageUsd: number | null;
    usageMonthlyUsd: number | null;
    isFreeTier?: boolean;
    totalCreditsPurchasedUsd?: number | null;
    totalCreditsUsedUsd?: number | null;
  };
  message: string;
}> {
  const baseUrl = resolveOpenRouterBaseUrl();
  const selectedModel = db.brandSettings.openRouterModel || DEFAULT_OPENROUTER_QWEN_MODEL;
  const inrRate = Number(db.brandSettings.usdToInrRate) || 85;

  // Always inspect live catalog & model pricing (non-billable, public)
  const catalog = await fetchOpenRouterImageModels(true);
  const modelMeta =
    (await fetchOpenRouterEndpointDetails(selectedModel)) ||
    catalog.models.find((m) => m.id === selectedModel) ||
    null;

  const estUsd =
    modelMeta?.costUsdPerImage ??
    Number(db.brandSettings.openRouterPricePerImageUsd) ??
    DEFAULT_OPENROUTER_QWEN_PRICE_USD;
  const estInr = Number((estUsd * inrRate).toFixed(2));

  if (modelMeta?.costUsdPerImage !== null && modelMeta?.costUsdPerImage !== undefined) {
    db.brandSettings.openRouterPricePerImageUsd = modelMeta.costUsdPerImage;
  }

  const keyStatus = getOpenRouterKeyFormatStatus();
  if (keyStatus !== 'VALID_FORMAT') {
    const rawLen = normalizeOpenRouterKey(process.env.OPENROUTER_API_KEY).length;
    const msg =
      keyStatus === 'NON_OPENROUTER_KEY'
        ? `Previous non-OpenRouter key detected in OPENROUTER_API_KEY (len ${rawLen}, does not start with "sk-or-"). Delete or replace OPENROUTER_API_KEY in the Variables / Secrets panel with an "sk-or-v1-..." key, or set OPENAI_API_KEY instead.`
        : 'OPENROUTER_API_KEY is not configured in Variables / Secrets (Not Connected).';
    db.providerStats = db.providerStats || {};
    db.providerStats.openrouter = {
      ...(db.providerStats.openrouter || { successCount: 0, failureCount: 0, totalEstimatedCostInr: 0 }),
      lastVerifiedAt: new Date().toISOString(),
      lastStatus: 'UNCONFIGURED',
      lastMessage: msg,
    };
    return {
      ok: false,
      configured: false,
      status: 'UNCONFIGURED',
      endpoint: baseUrl,
      selectedModel,
      modelAvailable: Boolean(modelMeta),
      supportedAspectRatios: modelMeta?.supportedAspectRatios || ['1:1', '4:5', '9:16', '16:9'],
      supportedResolutions: modelMeta?.supportedResolutions || ['1K', '2K'],
      maxInputReferences: modelMeta?.maxInputReferences ?? 10,
      estimatedCostUsd: estUsd,
      estimatedCostInr: estInr,
      accountCredits: {
        checked: false,
        limitUsd: null,
        limitRemainingUsd: null,
        usageUsd: null,
        usageMonthlyUsd: null,
      },
      message: msg,
    };
  }

  const apiKey = getOpenRouterApiKey();
  try {
    // Non-billable key status & spending limit check via GET /api/v1/key (fallback /auth/key)
    let keyRes = await fetchWithTimeout(
      `${baseUrl}/key`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
      },
      10000
    );

    if (keyRes.status === 404 || keyRes.status === 405) {
      keyRes = await fetchWithTimeout(
        `${baseUrl}/auth/key`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${apiKey}` },
        },
        10000
      );
    }

    if (keyRes.status === 401 || keyRes.status === 403 || !keyRes.ok) {
      const errJson = (await keyRes.json().catch(() => ({}))) as {
        error?: { message?: string; code?: number | string };
      };
      const upstreamMsg = errJson.error?.message ? ` (${errJson.error.message})` : '';
      const formatHint = apiKey.startsWith('sk-or-')
        ? `Key prefix matches "sk-or-*" (len ${apiKey.length}) — verify this key is active and not revoked at openrouter.ai/keys.`
        : `Key in OPENROUTER_API_KEY does not start with "sk-or-" (len ${apiKey.length}) — ensure a valid OpenRouter API key is set in environment secrets.`;
      const msg = `OpenRouter authentication rejected (HTTP ${keyRes.status})${upstreamMsg}. ${formatHint}`;
      db.providerStats = db.providerStats || {};
      db.providerStats.openrouter = {
        ...(db.providerStats.openrouter || { successCount: 0, failureCount: 0, totalEstimatedCostInr: 0 }),
        lastVerifiedAt: new Date().toISOString(),
        lastStatus: 'ERROR',
        lastMessage: msg,
      };
      return {
        ok: false,
        configured: true,
        status: 'ERROR',
        endpoint: baseUrl,
        selectedModel,
        modelAvailable: Boolean(modelMeta),
        supportedAspectRatios: modelMeta?.supportedAspectRatios || [],
        supportedResolutions: modelMeta?.supportedResolutions || [],
        maxInputReferences: modelMeta?.maxInputReferences ?? 0,
        estimatedCostUsd: estUsd,
        estimatedCostInr: estInr,
        accountCredits: {
          checked: false,
          limitUsd: null,
          limitRemainingUsd: null,
          usageUsd: null,
          usageMonthlyUsd: null,
        },
        message: msg,
      };
    }

    const keyJson = (await keyRes.json().catch(() => ({}))) as {
      data?: {
        label?: string;
        limit?: number | null;
        limit_remaining?: number | null;
        usage?: number | null;
        usage_monthly?: number | null;
        is_free_tier?: boolean;
      };
    };

    // Optionally try /credits (only supported if management key; non-fatal if 403)
    let totalCreditsPurchasedUsd: number | null = null;
    let totalCreditsUsedUsd: number | null = null;
    try {
      const credRes = await fetchWithTimeout(
        `${baseUrl}/credits`,
        { method: 'GET', headers: { Authorization: `Bearer ${apiKey}` } },
        6000
      );
      if (credRes.ok) {
        const credJson = (await credRes.json().catch(() => ({}))) as {
          data?: { total_credits?: number; total_usage?: number };
        };
        if (typeof credJson.data?.total_credits === 'number') {
          totalCreditsPurchasedUsd = credJson.data.total_credits;
          totalCreditsUsedUsd = credJson.data.total_usage ?? 0;
        }
      }
    } catch {
      // Standard inference keys return 403 on /credits; /key remains authoritative
    }

    const limitUsd = keyJson.data?.limit ?? null;
    const walletRemainingUsd =
      totalCreditsPurchasedUsd !== null && totalCreditsUsedUsd !== null
        ? Number(Math.max(0, totalCreditsPurchasedUsd - totalCreditsUsedUsd).toFixed(4))
        : null;
    const keyLimitRemaining = keyJson.data?.limit_remaining ?? null;
    const limitRemainingUsd =
      walletRemainingUsd !== null && keyLimitRemaining !== null
        ? Number(Math.min(walletRemainingUsd, keyLimitRemaining).toFixed(4))
        : walletRemainingUsd ?? keyLimitRemaining;
    const usageUsd = keyJson.data?.usage ?? null;
    const usageMonthlyUsd = keyJson.data?.usage_monthly ?? null;

    const modelNote = modelMeta
      ? `${selectedModel} ready ($${estUsd.toFixed(4)} / ₹${estInr.toFixed(2)} per image)`
      : `Warning: "${selectedModel}" not found in live OpenRouter image catalog.`;

    const balNote =
      limitRemainingUsd !== null
        ? ` · Available credits: $${Number(limitRemainingUsd).toFixed(4)} (₹${(Number(limitRemainingUsd) * inrRate).toFixed(2)})`
        : '';

    const okMsg = `OpenRouter connected · ${modelNote}${balNote}`;
    db.providerStats = db.providerStats || {};
    db.providerStats.openrouter = {
      ...(db.providerStats.openrouter || { successCount: 0, failureCount: 0, totalEstimatedCostInr: 0 }),
      lastVerifiedAt: new Date().toISOString(),
      lastStatus: 'VERIFIED',
      lastMessage: okMsg,
      creditBalanceUsd: limitRemainingUsd,
      keyLimitRemainingUsd: keyLimitRemaining,
      keyLimitUsd: limitUsd,
      keyUsageMonthlyUsd: usageMonthlyUsd,
      isFreeTier: Boolean(keyJson.data?.is_free_tier),
    };

    return {
      ok: true,
      configured: true,
      status: 'VERIFIED',
      endpoint: baseUrl,
      selectedModel,
      modelAvailable: Boolean(modelMeta),
      supportedAspectRatios: modelMeta?.supportedAspectRatios || ['1:1', '4:5', '9:16', '16:9'],
      supportedResolutions: modelMeta?.supportedResolutions || ['1K', '2K'],
      maxInputReferences: modelMeta?.maxInputReferences ?? 10,
      estimatedCostUsd: estUsd,
      estimatedCostInr: estInr,
      accountCredits: {
        checked: true,
        limitUsd,
        limitRemainingUsd,
        usageUsd,
        usageMonthlyUsd,
        isFreeTier: Boolean(keyJson.data?.is_free_tier),
        totalCreditsPurchasedUsd,
        totalCreditsUsedUsd,
      },
      message: okMsg,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error connecting to OpenRouter.';
    return {
      ok: false,
      configured: true,
      status: 'ERROR',
      endpoint: baseUrl,
      selectedModel,
      modelAvailable: Boolean(modelMeta),
      supportedAspectRatios: modelMeta?.supportedAspectRatios || [],
      supportedResolutions: modelMeta?.supportedResolutions || [],
      maxInputReferences: modelMeta?.maxInputReferences ?? 0,
      estimatedCostUsd: estUsd,
      estimatedCostInr: estInr,
      accountCredits: {
        checked: false,
        limitUsd: null,
        limitRemainingUsd: null,
        usageUsd: null,
        usageMonthlyUsd: null,
      },
      message: msg,
    };
  }
}

export function mapSizeToSupportedOpenRouterAspectRatio(
  aspectOrSize: string | undefined,
  supportedRatios: string[]
): string {
  let target = '1:1';
  if (aspectOrSize === '1080x1350' || aspectOrSize === '4:5') target = '4:5';
  else if (aspectOrSize === '3:4') target = '3:4';
  else if (aspectOrSize === '1080x1920' || aspectOrSize === '9:16') target = '9:16';
  else if (aspectOrSize === '1200x628' || aspectOrSize === '1920x1080' || aspectOrSize === '16:9') target = '16:9';

  if (supportedRatios.includes(target)) return target;
  if (target === '4:5' && supportedRatios.includes('3:4')) return '3:4';
  if (supportedRatios.includes('1:1')) return '1:1';
  return supportedRatios[0] || '1:1';
}

function ensureAssetsDir(): void {
  if (!fs.existsSync(ASSETS_DIR)) {
    fs.mkdirSync(ASSETS_DIR, { recursive: true });
  }
}

function resolveReferenceInputUrls(rawUrls: string[], maxAllowed: number): Array<{ type: 'image_url'; image_url: { url: string } }> {
  if (maxAllowed <= 0 || rawUrls.length === 0) return [];
  const out: Array<{ type: 'image_url'; image_url: { url: string } }> = [];

  for (const raw of rawUrls) {
    if (out.length >= maxAllowed) break;
    let clean = (raw || '').trim();
    if (!clean) continue;

    if (clean.startsWith('/api/integrations/supabase/image-proxy')) {
      try {
        const u = new URL(`http://127.0.0.1:${process.env.PORT || 3000}${clean}`);
        const target = u.searchParams.get('url');
        if (target && target.startsWith('https://')) {
          clean = target;
        }
      } catch {
        // ignore invalid proxy URL
      }
    }

    if (clean.startsWith('https://') || clean.startsWith('data:image/')) {
      out.push({ type: 'image_url', image_url: { url: clean } });
      continue;
    }

    // If local studio product asset path (e.g. /src/assets/images/...), encode base64 safely
    if (clean.startsWith('/src/assets/')) {
      const localPath = path.resolve(process.cwd(), clean.replace(/^\//, ''));
      if (fs.existsSync(localPath)) {
        const ext = path.extname(localPath).toLowerCase();
        const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
        const b64 = fs.readFileSync(localPath).toString('base64');
        out.push({ type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } });
      }
    }
  }
  return out;
}

async function persistOpenRouterImageAsset(
  db: StudioDatabase,
  opts: { b64Json?: string; mediaType?: string; remoteUrl?: string },
  cacheKey: string
): Promise<{
  publicUrl: string;
  dataUrl: string;
  localPath: string;
  supabasePublicUrl?: string;
  supabaseStoragePath?: string;
}> {
  ensureAssetsDir();

  let buffer: Buffer;
  let mimeType = opts.mediaType || 'image/png';

  if (opts.b64Json) {
    const raw = opts.b64Json.includes(',') ? opts.b64Json.split(',')[1] : opts.b64Json;
    buffer = Buffer.from(raw, 'base64');
  } else if (opts.remoteUrl) {
    const imgRes = await fetchWithTimeout(opts.remoteUrl, { method: 'GET' }, 30000);
    if (!imgRes.ok) {
      throw new Error(`Failed to download generated OpenRouter image (HTTP ${imgRes.status}).`);
    }
    const headerMime = imgRes.headers.get('content-type') || 'image/png';
    if (!headerMime.startsWith('image/')) {
      throw new Error('OpenRouter image URL did not return valid image content.');
    }
    mimeType = headerMime.split(';')[0].trim();
    buffer = Buffer.from(await imgRes.arrayBuffer());
  } else {
    throw new Error('OpenRouter returned neither b64_json nor image URL.');
  }

  if (buffer.byteLength < 1024) {
    throw new Error('Generated OpenRouter image payload was unexpectedly small or empty.');
  }

  const ext = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
  const fileName = `or-qwen-${cacheKey}.${ext}`;
  const localPath = path.join(ASSETS_DIR, fileName);
  fs.writeFileSync(localPath, buffer);

  const dataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;
  let supabasePublicUrl: string | undefined;
  let supabaseStoragePath: string | undefined;

  if (db.supabaseConfig.connectionStatus === 'CONNECTED') {
    const uploaded = await uploadAssetToSupabaseStorage(
      db.supabaseConfig,
      'marketing-drafts',
      fileName,
      dataUrl
    );
    if (uploaded.ok) {
      supabaseStoragePath = uploaded.storagePath;
      supabasePublicUrl = uploaded.publicUrl || uploaded.storagePath;
    }
  }

  return {
    publicUrl: `/api/assets/generated/${fileName}`,
    dataUrl,
    localPath,
    supabasePublicUrl,
    supabaseStoragePath,
  };
}

function bumpOpenRouterStats(
  db: StudioDatabase,
  success: boolean,
  costInr: number,
  status: 'VERIFIED' | 'UNCONFIGURED' | 'ERROR',
  message: string
): void {
  db.providerStats = db.providerStats || {};
  const cur = db.providerStats.openrouter || {
    successCount: 0,
    failureCount: 0,
    totalEstimatedCostInr: 0,
  };
  db.providerStats.openrouter = {
    ...cur,
    successCount: cur.successCount + (success ? 1 : 0),
    failureCount: cur.failureCount + (success ? 0 : 1),
    totalEstimatedCostInr: Number((cur.totalEstimatedCostInr + costInr).toFixed(4)),
    lastVerifiedAt: new Date().toISOString(),
    lastStatus: status,
    lastMessage: message,
  };
}

export async function generateOpenRouterImage(
  db: StudioDatabase,
  params: {
    prompt: string;
    aspectOrSize?: string;
    modelOverride?: string;
    referenceImageUrls?: string[];
    confirmPaidUsage?: boolean;
    skipCache?: boolean;
    isRegeneration?: boolean;
    campaignId?: string;
    /** Send the prompt word for word, without the generic advertising suffix. */
    exactPrompt?: boolean;
    /** A bigger picture, such as '2K' for a storyboard. It is priced as such. */
    size?: string;
  }
): Promise<{
  dataUrl: string;
  publicUrl: string;
  supabasePublicUrl?: string;
  supabaseStoragePath?: string;
  modelUsed: string;
  provider: 'openrouter';
  cacheHit: boolean;
  usage?: AiUsageRecord;
}> {
  const model = (params.modelOverride || db.brandSettings.openRouterModel || DEFAULT_OPENROUTER_QWEN_MODEL).trim();
  const inrRate = Number(db.brandSettings.usdToInrRate) || 85;

  // Inspect live supported parameters & real pricing from OpenRouter (non-billable, cached 10m)
  const catalog = await fetchOpenRouterImageModels(false);
  const modelMeta =
    (await fetchOpenRouterEndpointDetails(model)) ||
    catalog.models.find((m) => m.id === model) ||
    null;

  const unitCostUsd =
    (modelMeta && params.size ? imageCostUsd(modelMeta, params.size) : null) ??
    modelMeta?.costUsdPerImage ??
    Number(db.brandSettings.openRouterPricePerImageUsd) ??
    DEFAULT_OPENROUTER_QWEN_PRICE_USD;
  const estCostInr = Number((unitCostUsd * inrRate).toFixed(4));

  const supportedRatios = modelMeta?.supportedAspectRatios || ['1:1', '4:5', '3:4', '9:16', '16:9'];
  const aspectRatio = mapSizeToSupportedOpenRouterAspectRatio(params.aspectOrSize, supportedRatios);

  const cacheKey = crypto
    .createHash('sha256')
    .update(`openrouter|${model}|${aspectRatio}|${params.prompt.trim().toLowerCase()}`)
    .digest('hex')
    .slice(0, 16);

  if (!params.skipCache) {
    const cached = (db.cachedBackgrounds || []).find((c) => c.key === cacheKey);
    if (cached) {
      return {
        dataUrl: cached.dataUrl,
        publicUrl: cached.localPath ? `/api/assets/generated/${path.basename(cached.localPath)}` : cached.dataUrl,
        supabasePublicUrl: cached.supabasePublicUrl,
        modelUsed: cached.model,
        provider: 'openrouter',
        cacheHit: true,
      };
    }
  }

  // Strict Owner Consent Check before any billable request
  if (!db.brandSettings.enablePaidImageGen && !params.confirmPaidUsage) {
    const err = new Error(
      `OpenRouter ${model} costs ~$${unitCostUsd.toFixed(4)} (~₹${estCostInr.toFixed(2)}) per image. Enable Paid AI Image Generation in Brand Settings or confirm this single generation.`
    ) as Error & { code?: string; estimatedCostUsd?: number; estimatedCostInr?: number };
    err.code = 'CONSENT_REQUIRED';
    err.estimatedCostUsd = unitCostUsd;
    err.estimatedCostInr = estCostInr;
    throw err;
  }

  const apiKey = getOpenRouterApiKey();
  const baseUrl = resolveOpenRouterBaseUrl();

  // Fail loudly (never silently switch to an expensive model) if live catalog explicitly loaded & excludes requested model
  if (catalog.ok && catalog.models.length > 0 && !modelMeta) {
    const suggested = catalog.qwenModels.map((m) => m.id).slice(0, 4);
    const err = new Error(
      `Model "${model}" is currently unavailable on OpenRouter. Select another supported Qwen model (${suggested.join(', ') || 'qwen/qwen-image-2.1-turbo'}) in Brand Settings.`
    ) as Error & { code?: string; suggestedModels?: string[] };
    err.code = 'MODEL_UNAVAILABLE';
    err.suggestedModels = suggested;
    throw err;
  }

  // Build strict schema-compliant OpenRouter POST /api/v1/images payload
  const requestBody: Record<string, unknown> = {
    model,
    prompt: params.exactPrompt
      ? params.prompt.trim()
      : `${params.prompt.trim()}. Clean editorial advertising artwork with intentional negative space for overlay typography. Strictly NO embedded text, NO letters, NO numbers, NO watermarks, NO fictional brand names.`,
    aspect_ratio: aspectRatio,
    n: 1,
  };

  if (params.size && modelMeta?.supportedResolutions.includes(params.size)) {
    requestBody.resolution = params.size;
  } else if (!modelMeta || modelMeta.supportedResolutions.includes('1K')) {
    requestBody.resolution = '1K';
  } else if (modelMeta.supportedResolutions.length > 0) {
    requestBody.resolution = modelMeta.supportedResolutions[0];
  }

  const maxRefs = modelMeta?.maxInputReferences ?? 0;
  if (params.referenceImageUrls?.length && maxRefs > 0) {
    const refs = resolveReferenceInputUrls(params.referenceImageUrls, Math.min(3, maxRefs));
    if (refs.length > 0) {
      requestBody.input_references = refs;
    }
  }

  // Strict Zero-Waste Retry Rule: 0 automatic paid retries by default (only uses explicit maxPaidRetries)
  const maxRetries = Math.max(0, Math.min(2, Number(db.brandSettings.maxPaidRetries ?? 0)));
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetchWithTimeout(
        `${baseUrl}/images`,
        {
          method: 'POST',
          headers: buildOpenRouterHeaders(apiKey),
          body: JSON.stringify(requestBody),
        },
        45000
      );

      const json = (await res.json().catch(() => ({}))) as {
        error?: { message?: string; code?: number | string };
        data?: Array<{ b64_json?: string; media_type?: string; url?: string }>;
        usage?: { cost?: number; prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
      };

      if (res.status === 401 || res.status === 403) {
        const err = new Error(
          json.error?.message || `OpenRouter authentication failed (HTTP ${res.status}). Check OPENROUTER_API_KEY.`
        ) as Error & { code?: string };
        err.code = 'PROVIDER_NOT_CONFIGURED';
        throw err;
      }
      if (res.status === 402) {
        const err = new Error(
          json.error?.message || 'Insufficient OpenRouter credits. Top up your OpenRouter balance or review key spending limits.'
        ) as Error & { code?: string };
        err.code = 'INSUFFICIENT_CREDITS';
        throw err;
      }
      if (res.status === 404) {
        const suggested = catalog.qwenModels.map((m) => m.id);
        const err = new Error(
          `OpenRouter model "${model}" is unavailable (HTTP 404). Pick an available Qwen model (${suggested.join(', ') || 'qwen/qwen-image-2.1-turbo'}).`
        ) as Error & { code?: string; suggestedModels?: string[] };
        err.code = 'MODEL_UNAVAILABLE';
        err.suggestedModels = suggested;
        throw err;
      }
      if (res.status === 429) {
        const err = new Error(
          json.error?.message || 'OpenRouter rate limit reached (HTTP 429). Please retry shortly.'
        ) as Error & { code?: string };
        err.code = 'RATE_LIMITED';
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
          lastError = err;
          continue;
        }
        throw err;
      }
      if (!res.ok) {
        throw new Error(json.error?.message || `OpenRouter image API error (HTTP ${res.status}).`);
      }

      const first = json.data?.[0];
      if (!first || (!first.b64_json && !first.url)) {
        throw new Error('OpenRouter completed without returning image data.');
      }

      const persisted = await persistOpenRouterImageAsset(
        db,
        { b64Json: first.b64_json, mediaType: first.media_type, remoteUrl: first.url },
        cacheKey
      );

      // Prefer actual OpenRouter billed cost returned in response usage object
      const actualCostUsd =
        typeof json.usage?.cost === 'number' && json.usage.cost >= 0 ? json.usage.cost : unitCostUsd;
      const actualCostInr = Number((actualCostUsd * inrRate).toFixed(4));

      db.cachedBackgrounds = db.cachedBackgrounds || [];
      db.cachedBackgrounds.unshift({
        key: cacheKey,
        prompt: params.prompt.slice(0, 220),
        aspectRatio,
        model,
        provider: 'openrouter',
        dataUrl: persisted.dataUrl,
        localPath: persisted.localPath,
        supabasePublicUrl: persisted.supabasePublicUrl,
        createdAt: new Date().toISOString(),
      });
      if (db.cachedBackgrounds.length > 36) {
        db.cachedBackgrounds = db.cachedBackgrounds.slice(0, 36);
      }

      const usage: AiUsageRecord = {
        id: `aiu-${crypto.randomUUID().slice(0, 8)}`,
        timestamp: new Date().toISOString(),
        provider: 'openrouter',
        model,
        operation: 'poster_image',
        status: 'SUCCESS',
        isRegeneration: Boolean(params.isRegeneration),
        inputTokens: json.usage?.prompt_tokens ?? params.prompt.length,
        outputTokens: json.usage?.completion_tokens ?? 0,
        estimatedCostUsd: Number(actualCostUsd.toFixed(6)),
        estimatedCostInr: actualCostInr,
        plannedEstimatedCostInr: estCostInr,
        campaignId: params.campaignId,
      };
      db.aiUsage.unshift(usage);
      bumpOpenRouterStats(
        db,
        true,
        actualCostInr,
        'VERIFIED',
        `Generated ${aspectRatio} via ${model} ($${actualCostUsd.toFixed(4)} / ₹${actualCostInr.toFixed(2)}).`
      );

      return {
        dataUrl: persisted.dataUrl,
        publicUrl: persisted.publicUrl,
        supabasePublicUrl: persisted.supabasePublicUrl,
        supabaseStoragePath: persisted.supabaseStoragePath,
        modelUsed: model,
        provider: 'openrouter',
        cacheHit: false,
        usage,
      };
    } catch (err) {
      const code = (err as { code?: string })?.code;
      // Never retry non-transient errors (consent, auth, insufficient credits, model unavailable)
      if (
        code === 'CONSENT_REQUIRED' ||
        code === 'PROVIDER_NOT_CONFIGURED' ||
        code === 'INSUFFICIENT_CREDITS' ||
        code === 'MODEL_UNAVAILABLE'
      ) {
        const msg = err instanceof Error ? err.message : 'OpenRouter image generation rejected.';
        bumpOpenRouterStats(db, false, 0, code === 'PROVIDER_NOT_CONFIGURED' ? 'UNCONFIGURED' : 'ERROR', msg);
        db.aiUsage.unshift({
          id: `aiu-${crypto.randomUUID().slice(0, 8)}`,
          timestamp: new Date().toISOString(),
          provider: 'openrouter',
          model,
          operation: 'poster_image',
          status: 'FAILED',
          isRegeneration: Boolean(params.isRegeneration),
          errorMessage: msg,
          inputTokens: params.prompt.length,
          outputTokens: 0,
          estimatedCostUsd: 0,
          estimatedCostInr: 0,
          campaignId: params.campaignId,
        });
        throw err;
      }

      lastError = err instanceof Error ? err : new Error('OpenRouter request failed.');
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
    }
  }

  const finalMsg = lastError?.message || 'OpenRouter image generation failed.';
  const isUncertainTimeout = /abort|timeout|network/i.test(finalMsg) || (lastError as { name?: string })?.name === 'AbortError';
  bumpOpenRouterStats(db, false, 0, 'ERROR', finalMsg);
  db.aiUsage.unshift({
    id: `aiu-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    provider: 'openrouter',
    model,
    operation: 'poster_image',
    status: isUncertainTimeout ? 'UNCERTAIN' : 'FAILED',
    isRegeneration: Boolean(params.isRegeneration),
    errorMessage: isUncertainTimeout
      ? `${finalMsg} (Uncertain network state — auto-retry stopped at 0 retries. Reconcile usage before re-submitting.)`
      : finalMsg,
    inputTokens: params.prompt.length,
    outputTokens: 0,
    estimatedCostUsd: 0,
    estimatedCostInr: 0,
    plannedEstimatedCostInr: estCostInr,
    campaignId: params.campaignId,
  });
  throw lastError || new Error(finalMsg);
}

export async function generateOpenRouterFreeText(
  db: StudioDatabase,
  params: {
    prompt: string;
    systemPrompt?: string;
    modelId?: string;
    jsonMode?: boolean;
  }
): Promise<{
  text: string;
  modelUsed: string;
  costUsd: number;
  costInr: number;
}> {
  const model = (params.modelId || 'openrouter/free').trim();
  const isFreeCandidate = model === 'openrouter/free' || model.endsWith(':free');
  if (!isFreeCandidate) {
    throw new Error(`Refusing unapproved paid text call on ${model}; use an explicit paid flow or verified :free model.`);
  }

  const apiKey = getOpenRouterApiKey();
  const baseUrl = resolveOpenRouterBaseUrl();
  const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
  if (params.systemPrompt) {
    messages.push({ role: 'system', content: params.systemPrompt });
  }
  messages.push({ role: 'user', content: params.prompt });

  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: 0.65,
    max_tokens: 900,
  };
  if (params.jsonMode) {
    body.response_format = { type: 'json_object' };
  }

  const res = await fetchWithTimeout(
    `${baseUrl}/chat/completions`,
    {
      method: 'POST',
      headers: buildOpenRouterHeaders(apiKey),
      body: JSON.stringify(body),
    },
    22000
  );

  const json = (await res.json().catch(() => ({}))) as {
    model?: string;
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
    error?: { message?: string; code?: number | string };
  };

  if (res.status === 429) {
    const err = new Error(json.error?.message || `OpenRouter free model "${model}" rate-limited (HTTP 429).`) as Error & {
      code?: string;
    };
    err.code = 'RATE_LIMITED';
    throw err;
  }
  if (!res.ok) {
    const err = new Error(json.error?.message || `OpenRouter free text error (HTTP ${res.status}).`) as Error & {
      code?: string;
    };
    err.code = res.status === 401 || res.status === 403 ? 'PROVIDER_NOT_CONFIGURED' : 'API_ERROR';
    throw err;
  }

  const text = json.choices?.[0]?.message?.content?.trim() || '';
  if (!text) {
    throw new Error('OpenRouter free model returned empty text.');
  }

  const inrRate = Number(db.brandSettings.usdToInrRate) || 85;
  const costUsd = typeof json.usage?.cost === 'number' ? json.usage.cost : 0;
  const costInr = Number((costUsd * inrRate).toFixed(4));

  db.aiUsage.unshift({
    id: `aiu-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    provider: 'openrouter',
    model: json.model || model,
    operation: 'campaign_text',
    status: 'SUCCESS',
    inputTokens: json.usage?.prompt_tokens ?? params.prompt.length,
    outputTokens: json.usage?.completion_tokens ?? text.length,
    estimatedCostUsd: costUsd,
    estimatedCostInr: costInr,
  });

  return {
    text,
    modelUsed: json.model || model,
    costUsd,
    costInr,
  };
}

// ============================================================================
// OPENROUTER VIDEO GENERATION API (/videos/models, /videos, /videos/{jobId})
// ============================================================================

interface VideoCatalogCacheEntry {
  fetchedAt: number;
  models: OpenRouterVideoModelInfo[];
}

let videoCatalogCache: VideoCatalogCacheEntry | null = null;

function resolutionLabelToPixels(resolution: string, aspectRatio: string): { width: number; height: number } {
  const resLow = (resolution || '720p').toLowerCase();
  const baseShort =
    resLow.includes('4k') || resLow.includes('2160')
      ? 2160
      : resLow.includes('2k') || resLow.includes('1440')
        ? 1440
        : resLow.includes('1080')
          ? 1080
          : resLow.includes('768')
            ? 768
            : resLow.includes('480')
              ? 480
              : resLow.includes('360')
                ? 360
                : 720;

  const parts = (aspectRatio || '9:16').split(':').map((n) => Number(n));
  if (parts.length === 2 && parts[0] > 0 && parts[1] > 0) {
    const rw = parts[0];
    const rh = parts[1];
    if (rw >= rh) {
      const h = baseShort;
      const w = Math.round((h * rw) / rh / 2) * 2;
      return { width: w, height: h };
    }
    const w = baseShort;
    const h = Math.round((w * rh) / rw / 2) * 2;
    return { width: w, height: h };
  }
  return aspectRatio === '16:9' ? { width: 1280, height: 720 } : { width: 720, height: 1280 };
}

function matchSupportedPixelSize(
  supportedSizes: string[],
  resolution: string,
  aspectRatio: string
): { width: number; height: number } {
  const est = resolutionLabelToPixels(resolution, aspectRatio);
  if (!supportedSizes.length) return est;
  const targetRatio = est.width / Math.max(1, est.height);
  const targetArea = est.width * est.height;

  let best: { width: number; height: number; score: number } | null = null;
  for (const s of supportedSizes) {
    const m = /^(\d+)x(\d+)$/.exec(s.trim());
    if (!m) continue;
    const w = Number(m[1]);
    const h = Number(m[2]);
    const ratioDiff = Math.abs(w / Math.max(1, h) - targetRatio);
    const areaDiff = Math.abs(w * h - targetArea) / Math.max(1, targetArea);
    const score = ratioDiff * 10 + areaDiff;
    if (!best || score < best.score) {
      best = { width: w, height: h, score };
    }
  }
  return best ? { width: best.width, height: best.height } : est;
}

export function estimateOpenRouterVideoCost(
  modelMeta: OpenRouterVideoModelInfo | null,
  params: {
    durationSec: number;
    resolution: string;
    aspectRatio: string;
    generateAudio: boolean;
    hasReferenceImage?: boolean;
  },
  inrRate = 85
): {
  pricingAvailable: boolean;
  costUsd: number | null;
  costInr: number | null;
  perSecUsd: number | null;
  pricingReliability: 'verified' | 'estimated' | 'unknown';
  pricingBasis: string;
  unavailableReason?: string;
} {
  if (!modelMeta) {
    return {
      pricingAvailable: false,
      costUsd: null,
      costInr: null,
      perSecUsd: null,
      pricingReliability: 'unknown',
      pricingBasis: 'No video model selected',
      unavailableReason: 'No OpenRouter video model selected.',
    };
  }

  const skus = modelMeta.pricingSkus || {};
  const keys = Object.keys(skus);
  if (keys.length === 0) {
    return {
      pricingAvailable: false,
      costUsd: null,
      costInr: null,
      perSecUsd: null,
      pricingReliability: 'unknown',
      pricingBasis: 'Pricing SKU missing in live catalog',
      unavailableReason: `Model "${modelMeta.id}" returned empty pricing_skus from OpenRouter.`,
    };
  }

  const dur = Math.max(1, Number(params.durationSec) || 5);
  const resLow = (params.resolution || modelMeta.supportedResolutions[0] || '720p').toLowerCase();
  const hasRef = Boolean(params.hasReferenceImage);
  const audioOn = Boolean(params.generateAudio);

  // Check megapixel-second or other input-video-dependent models first
  if (keys.every((k) => k.startsWith('cents_per_megapixel_second'))) {
    return {
      pricingAvailable: false,
      costUsd: null,
      costInr: null,
      perSecUsd: null,
      pricingReliability: 'unknown',
      pricingBasis: 'Priced per source video megapixel-second',
      unavailableReason: `Pricing for "${modelMeta.id}" depends on source video resolution & length (${keys.join(', ')}) and cannot be calculated for standalone text-to-video.`,
    };
  }

  // 1. Video token models (e.g. ByteDance Seedance)
  if (keys.some((k) => k.startsWith('video_tokens'))) {
    const dims = matchSupportedPixelSize(modelMeta.supportedSizes, resLow, params.aspectRatio);
    const tokens = Math.ceil((dims.width * dims.height * 24 * dur) / 1024);
    let tokenSkuKey: string | undefined;
    if (resLow === '4k' && typeof skus.video_tokens_4k === 'number') {
      tokenSkuKey = 'video_tokens_4k';
    } else if (resLow === '1080p' && typeof skus.video_tokens_1080p === 'number') {
      tokenSkuKey = 'video_tokens_1080p';
    } else if (!audioOn && typeof skus.video_tokens_without_audio === 'number') {
      tokenSkuKey = 'video_tokens_without_audio';
    } else if (typeof skus.video_tokens === 'number') {
      tokenSkuKey = 'video_tokens';
    }
    if (!tokenSkuKey) {
      return {
        pricingAvailable: false,
        costUsd: null,
        costInr: null,
        perSecUsd: null,
        pricingReliability: 'unknown',
        pricingBasis: 'Matching video_tokens SKU unavailable',
        unavailableReason: `Could not locate video_tokens pricing SKU for ${resLow} on "${modelMeta.id}".`,
      };
    }
    const tokenRate = skus[tokenSkuKey];
    const costUsd = Number((tokens * tokenRate).toFixed(6));
    const perSecUsd = Number((costUsd / dur).toFixed(6));
    const costInr = Number((costUsd * inrRate).toFixed(2));
    return {
      pricingAvailable: true,
      costUsd,
      costInr,
      perSecUsd,
      pricingReliability: 'estimated',
      pricingBasis: `${dims.width}×${dims.height} @ 24fps = ${tokens.toLocaleString()} tokens × $${tokenRate} (${tokenSkuKey})`,
    };
  }

  // 2. Per-second cent-based SKUs (Grok Imagine Video, Flux-3-Video, Runway, Mischief)
  const centKeys = keys.filter(
    (k) => k.startsWith('cents_per_video_output_second') || k.startsWith('cents_per_second_output') || k.startsWith('cents_per_second_reference')
  );
  if (centKeys.length > 0) {
    const preferredCentKeys = [
      `cents_per_video_output_second_${resLow}`,
      `cents_per_second_output_${resLow}`,
      'cents_per_second_output',
      'cents_per_video_output_second',
      // FLUX 3.1 lists a low and a high price without saying which one applies, so the higher one is assumed.
      ...(hasRef ? [`cents_per_second_reference_high_${resLow}`] : []),
      `cents_per_second_output_high_${resLow}`,
    ];
    const matchedKey = preferredCentKeys.find((k) => typeof skus[k] === 'number');
    if (matchedKey) {
      const perSecUsd = Number((skus[matchedKey] / 100).toFixed(6));
      let imageInputUsd = 0;
      if (hasRef && typeof skus.cents_per_image_input === 'number') {
        imageInputUsd = skus.cents_per_image_input / 100;
      }
      let costUsd = Number((perSecUsd * dur + imageInputUsd).toFixed(6));
      if (typeof skus.minimum_cents_per_generation === 'number') {
        costUsd = Math.max(costUsd, skus.minimum_cents_per_generation / 100);
      }
      const costInr = Number((costUsd * inrRate).toFixed(2));
      return {
        pricingAvailable: true,
        costUsd,
        costInr,
        perSecUsd,
        pricingReliability: 'verified',
        pricingBasis: `${dur}s × $${perSecUsd.toFixed(4)}/s (${matchedKey})${imageInputUsd > 0 ? ` + $${imageInputUsd.toFixed(4)} image input` : ''}`,
      };
    }
  }

  // 3. Per-second USD duration_seconds* SKUs (Veo, Kling, Wan, Hailuo, HappyHorse, Gemini Omni, HeyGen)
  const durationCandidates: string[] = [];
  if (hasRef) {
    if (dur > 15) durationCandidates.push(`long_reference_duration_seconds_${resLow}`);
    durationCandidates.push(`reference_duration_seconds_${resLow}`);
    durationCandidates.push(`image_to_video_duration_seconds_${resLow}`);
  } else {
    durationCandidates.push(`text_to_video_duration_seconds_${resLow}`);
  }
  if (dur > 15) {
    durationCandidates.push(`long_duration_seconds_${resLow}`);
  }
  if (audioOn) {
    durationCandidates.push(`duration_seconds_with_audio_${resLow}`);
    // Veo 3.1 / Fast / Lite and Gemini Omni map 1080p to the unsuffixed _with_audio key
    if (resLow === '1080p' || !keys.includes(`duration_seconds_with_audio_${resLow}`)) {
      durationCandidates.push('duration_seconds_with_audio');
    }
  } else {
    durationCandidates.push(`duration_seconds_without_audio_${resLow}`);
    if (resLow === '1080p' || !keys.includes(`duration_seconds_without_audio_${resLow}`)) {
      durationCandidates.push('duration_seconds_without_audio');
    }
  }
  durationCandidates.push(`duration_seconds_${resLow}`);
  durationCandidates.push('duration_seconds');

  const matchedUsdKey = durationCandidates.find((k) => typeof skus[k] === 'number');
  if (matchedUsdKey) {
    const perSecUsd = Number(skus[matchedUsdKey]);
    let refFeeUsd = 0;
    if (hasRef) {
      if (typeof skus.reference_images === 'number') refFeeUsd = skus.reference_images;
      else if (typeof skus.reference_input_images === 'number') refFeeUsd = skus.reference_input_images;
    }
    const costUsd = Number((perSecUsd * dur + refFeeUsd).toFixed(6));
    const costInr = Number((costUsd * inrRate).toFixed(2));
    return {
      pricingAvailable: true,
      costUsd,
      costInr,
      perSecUsd,
      pricingReliability: 'verified',
      pricingBasis: `${dur}s × $${perSecUsd.toFixed(4)}/s (${matchedUsdKey})${refFeeUsd > 0 ? ` + $${refFeeUsd.toFixed(2)} ref image` : ''}`,
    };
  }

  return {
    pricingAvailable: false,
    costUsd: null,
    costInr: null,
    perSecUsd: null,
    pricingReliability: 'unknown',
    pricingBasis: `Unrecognized SKU format (${keys.slice(0, 3).join(', ')})`,
    unavailableReason: `Unable to determine exact price for ${resLow} / ${dur}s from pricing_skus (${keys.join(', ')}).`,
  };
}

export async function fetchOpenRouterVideoModels(forceRefresh = false): Promise<{
  ok: boolean;
  models: OpenRouterVideoModelInfo[];
  compatibleCount: number;
  error?: string;
}> {
  if (!forceRefresh && videoCatalogCache && Date.now() - videoCatalogCache.fetchedAt < CATALOG_TTL_MS) {
    return {
      ok: true,
      models: videoCatalogCache.models,
      compatibleCount: videoCatalogCache.models.filter((m) => m.compatibleForTextToVideo).length,
    };
  }

  const baseUrl = resolveOpenRouterBaseUrl();
  const hasAuth = isOpenRouterApiKeyConfigured();
  try {
    const res = await fetchWithTimeout(
      `${baseUrl}/videos/models`,
      {
        method: 'GET',
        headers: hasAuth ? buildOpenRouterHeaders(getOpenRouterApiKey()) : undefined,
      },
      15000
    );
    if (!res.ok) {
      return {
        ok: false,
        models: [],
        compatibleCount: 0,
        error: `OpenRouter GET /videos/models returned HTTP ${res.status}`,
      };
    }

    const payload = (await res.json()) as {
      data?: Array<{
        id: string;
        canonical_slug?: string;
        name?: string;
        description?: string;
        supported_durations?: number[] | null;
        supported_resolutions?: string[] | null;
        supported_aspect_ratios?: string[] | null;
        supported_sizes?: string[] | null;
        supported_frame_images?: string[] | null;
        generate_audio?: boolean | null;
        seed?: boolean | null;
        allowed_passthrough_parameters?: string[] | null;
        pricing_skus?: Record<string, string | number> | null;
      }>;
    };

    const rawList = Array.isArray(payload.data) ? payload.data : [];
    const mapped: OpenRouterVideoModelInfo[] = rawList.map((m) => {
      const rawDurs = Array.isArray(m.supported_durations) ? m.supported_durations : [];
      const hasAutoDuration = rawDurs.includes(-1);
      const supportedDurations = rawDurs
        .filter((d): d is number => typeof d === 'number' && Number.isFinite(d) && d > 0)
        .sort((a, b) => a - b);

      const supportedResolutions = Array.isArray(m.supported_resolutions) ? m.supported_resolutions : [];
      const supportedAspectRatios = Array.isArray(m.supported_aspect_ratios) ? m.supported_aspect_ratios : [];
      const supportedSizes = Array.isArray(m.supported_sizes) ? m.supported_sizes : [];
      const supportedFrameImages = Array.isArray(m.supported_frame_images) ? m.supported_frame_images : [];

      const pricingSkus: Record<string, number> = {};
      if (m.pricing_skus && typeof m.pricing_skus === 'object') {
        for (const [k, v] of Object.entries(m.pricing_skus)) {
          const num = Number(v);
          if (Number.isFinite(num)) {
            pricingSkus[k] = num;
          }
        }
      }

      const idLow = m.id.toLowerCase();
      let compatibleForTextToVideo = true;
      let compatibilityReason: string | undefined;

      if (idLow.includes('upscale')) {
        compatibleForTextToVideo = false;
        compatibilityReason =
          'Video upscaling model only (priced per megapixel-second of an input video); standalone text-to-video generation is not supported.';
      } else if (idLow.includes('video-edit')) {
        compatibleForTextToVideo = false;
        compatibilityReason =
          'Video-to-video editing model only; requires a source video and exposes no standalone text-to-video durations or resolutions.';
      } else if (idLow.includes('avatar')) {
        compatibleForTextToVideo = false;
        compatibilityReason =
          'Avatar talking-head model requiring a source portrait and audio/speech input; fixed-duration text-to-video is not supported.';
      } else if (supportedDurations.length === 0) {
        compatibleForTextToVideo = false;
        compatibilityReason =
          'Model publishes no fixed supported_durations (requires existing input video or external timing source).';
      } else if (supportedResolutions.length === 0) {
        compatibleForTextToVideo = false;
        compatibilityReason = 'Model publishes no supported_resolutions for standalone text-to-video generation.';
      }

      const skuKeys = Object.keys(pricingSkus);
      let pricingCalculationType: OpenRouterVideoModelInfo['pricingCalculationType'] = 'uncomputable';
      if (skuKeys.some((k) => k.startsWith('video_tokens'))) {
        pricingCalculationType = 'video_tokens';
      } else if (
        skuKeys.some(
          (k) =>
            k.includes('duration_seconds') ||
            k.startsWith('cents_per_video_output_second') ||
            k.startsWith('cents_per_second_output')
        )
      ) {
        pricingCalculationType = 'per_second';
      }

      let minCostPerSecUsd: number | null = null;
      let maxCostPerSecUsd: number | null = null;
      let pricingNote = 'Pricing unavailable from OpenRouter catalog.';

      if (compatibleForTextToVideo && pricingCalculationType !== 'uncomputable') {
        const samplePrices: number[] = [];
        const testRes = supportedResolutions;
        const testAr = supportedAspectRatios.includes('9:16')
          ? '9:16'
          : supportedAspectRatios[0] || '16:9';
        const testDur = supportedDurations[0] || 5;
        for (const r of testRes) {
          for (const aud of m.generate_audio === true ? [false, true] : [false]) {
            const est = estimateOpenRouterVideoCost(
              {
                id: m.id,
                name: m.name || m.id,
                description: m.description || '',
                supportedDurations,
                supportedResolutions,
                supportedAspectRatios,
                supportedSizes,
                supportedFrameImages,
                generateAudio: m.generate_audio ?? null,
                supportsSeed: Boolean(m.seed),
                allowedPassthroughParameters: m.allowed_passthrough_parameters || [],
                pricingSkus,
                compatibleForTextToVideo,
                minCostPerSecUsd: null,
                maxCostPerSecUsd: null,
                pricingCalculationType,
                pricingNote: '',
              },
              { durationSec: testDur, resolution: r, aspectRatio: testAr, generateAudio: aud },
              85
            );
            if (est.pricingAvailable && est.perSecUsd !== null) {
              samplePrices.push(est.perSecUsd);
            }
          }
        }
        if (samplePrices.length > 0) {
          minCostPerSecUsd = Number(Math.min(...samplePrices).toFixed(6));
          maxCostPerSecUsd = Number(Math.max(...samplePrices).toFixed(6));
          pricingNote =
            pricingCalculationType === 'video_tokens'
              ? `Token-based estimate (~$${minCostPerSecUsd.toFixed(4)}–$${maxCostPerSecUsd.toFixed(4)}/s)`
              : minCostPerSecUsd === maxCostPerSecUsd
                ? `$${minCostPerSecUsd.toFixed(4)}/sec`
                : `$${minCostPerSecUsd.toFixed(4)}–$${maxCostPerSecUsd.toFixed(4)}/sec`;
        }
      } else if (compatibilityReason) {
        pricingNote = 'Not available for standalone text-to-video.';
      }

      return {
        id: m.id,
        canonicalSlug: m.canonical_slug,
        name: m.name || m.id,
        description: (m.description || '').slice(0, 260),
        supportedDurations,
        hasAutoDuration,
        supportedResolutions,
        supportedAspectRatios,
        supportedSizes,
        supportedFrameImages,
        generateAudio: m.generate_audio ?? null,
        supportsSeed: Boolean(m.seed),
        allowedPassthroughParameters: Array.isArray(m.allowed_passthrough_parameters)
          ? m.allowed_passthrough_parameters
          : [],
        pricingSkus,
        compatibleForTextToVideo,
        compatibilityReason,
        minCostPerSecUsd,
        maxCostPerSecUsd,
        pricingCalculationType,
        pricingNote,
      };
    });

    // Sort compatible standalone text-to-video models first, lowest cost per sec first
    mapped.sort((a, b) => {
      if (a.compatibleForTextToVideo !== b.compatibleForTextToVideo) {
        return Number(b.compatibleForTextToVideo) - Number(a.compatibleForTextToVideo);
      }
      const pa = a.minCostPerSecUsd ?? 999;
      const pb = b.minCostPerSecUsd ?? 999;
      return pa - pb;
    });

    videoCatalogCache = {
      fetchedAt: Date.now(),
      models: mapped,
    };

    return {
      ok: true,
      models: mapped,
      compatibleCount: mapped.filter((m) => m.compatibleForTextToVideo).length,
    };
  } catch (err) {
    return {
      ok: false,
      models: [],
      compatibleCount: 0,
      error: err instanceof Error ? err.message : 'Network error querying OpenRouter /videos/models.',
    };
  }
}

export function pickDefaultVideoModelParams(
  modelMeta: OpenRouterVideoModelInfo,
  requested?: {
    durationSec?: number;
    resolution?: string;
    aspectRatio?: string;
    generateAudio?: boolean;
  }
): {
  durationSec: number;
  resolution: string;
  aspectRatio: string;
  generateAudio: boolean;
} {
  const durReq = Number(requested?.durationSec);
  const durationSec =
    durReq && modelMeta.supportedDurations.includes(durReq)
      ? durReq
      : modelMeta.supportedDurations.find((d) => d >= 5 && d <= 10) ??
        modelMeta.supportedDurations[0] ??
        5;

  const resReq = requested?.resolution;
  const resolution =
    resReq && modelMeta.supportedResolutions.includes(resReq)
      ? resReq
      : modelMeta.supportedResolutions.includes('720p')
        ? '720p'
        : modelMeta.supportedResolutions.includes('480p')
          ? '480p'
          : modelMeta.supportedResolutions[0] || '720p';

  const arReq = requested?.aspectRatio;
  const aspectRatio =
    arReq && modelMeta.supportedAspectRatios.includes(arReq)
      ? arReq
      : modelMeta.supportedAspectRatios.includes('9:16')
        ? '9:16'
        : modelMeta.supportedAspectRatios[0] || '9:16';

  const keys = Object.keys(modelMeta.pricingSkus || {});
  const onlyWithAudioSkus =
    keys.length > 0 &&
    keys.every((k) => k.includes('with_audio')) &&
    !keys.some((k) => k.includes('without_audio'));

  let generateAudio = Boolean(requested?.generateAudio);
  if (modelMeta.generateAudio === false) {
    generateAudio = false;
  } else if (requested?.generateAudio === undefined && onlyWithAudioSkus) {
    generateAudio = true;
  }

  return { durationSec, resolution, aspectRatio, generateAudio };
}

export function validateOpenRouterVideoRequest(
  modelMeta: OpenRouterVideoModelInfo | null,
  params: {
    modelId?: string;
    durationSec: number;
    resolution: string;
    aspectRatio: string;
    generateAudio?: boolean;
    hasReferenceImage?: boolean;
  }
): {
  valid: boolean;
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isOpenRouterApiKeyConfigured()) {
    errors.push(
      'OpenRouter API key is not configured or has invalid format (expected sk-or-v1-... in environment variables).'
    );
    return { valid: false, errors, warnings };
  }

  if (!modelMeta) {
    errors.push(
      params.modelId
        ? `Video model "${params.modelId}" was not found in OpenRouter's live GET /api/v1/videos/models catalog.`
        : 'No OpenRouter video model selected.'
    );
    return { valid: false, errors, warnings };
  }

  if (!modelMeta.compatibleForTextToVideo) {
    errors.push(
      modelMeta.compatibilityReason ||
        `Model "${modelMeta.id}" cannot be used for standalone text-to-video generation.`
    );
    return { valid: false, errors, warnings };
  }

  if (!modelMeta.supportedDurations.includes(params.durationSec)) {
    errors.push(
      `Duration ${params.durationSec}s is not supported by ${modelMeta.id}. Supported durations: ${modelMeta.supportedDurations.join(', ')}s.`
    );
  }

  if (!modelMeta.supportedResolutions.includes(params.resolution)) {
    errors.push(
      `Resolution "${params.resolution}" is not supported by ${modelMeta.id}. Supported resolutions: ${modelMeta.supportedResolutions.join(', ')}.`
    );
  }

  if (
    modelMeta.supportedAspectRatios.length > 0 &&
    !modelMeta.supportedAspectRatios.includes(params.aspectRatio)
  ) {
    errors.push(
      `Aspect ratio "${params.aspectRatio}" is not supported by ${modelMeta.id}. Supported ratios: ${modelMeta.supportedAspectRatios.join(', ')}.`
    );
  }

  if (params.generateAudio === true && modelMeta.generateAudio === false) {
    errors.push(`Model ${modelMeta.id} does not support native audio generation (generate_audio is unsupported).`);
  }

  if (params.hasReferenceImage && modelMeta.supportedFrameImages.length === 0) {
    errors.push(`Reference frame images are not supported by ${modelMeta.id}.`);
  }

  if (modelMeta.pricingCalculationType === 'video_tokens') {
    warnings.push('Cost for token-billed Seedance models is estimated at 24 fps from output dimensions.');
  }

  return { valid: errors.length === 0, errors, warnings };
}

export async function runNonBillableVideoCompatibilityReport(db: StudioDatabase): Promise<{
  testedAt: string;
  billableCallsMade: 0;
  connection: Awaited<ReturnType<typeof verifyOpenRouterConnection>>;
  catalogOk: boolean;
  totalVideoModels: number;
  compatibleModelsCount: number;
  defaultModelId: string;
  inrRate: number;
  models: Array<{
    id: string;
    name: string;
    compatibleForTextToVideo: boolean;
    compatibilityReason?: string;
    supportedDurations: number[];
    supportedResolutions: string[];
    supportedAspectRatios: string[];
    supportsAudio: boolean;
    supportsFrameImages: boolean;
    sampleConfig?: { durationSec: number; resolution: string; aspectRatio: string; generateAudio: boolean };
    sampleCostUsd: number | null;
    sampleCostInr: number | null;
    perSecUsd: number | null;
    pricingReliability: 'verified' | 'estimated' | 'unknown';
    pricingBasis: string;
    withinAdCap: boolean | null;
  }>;
}> {
  const connection = await verifyOpenRouterConnection(db);
  const catalog = await fetchOpenRouterVideoModels(true);
  const inrRate = Number(db.brandSettings.usdToInrRate) || 85;
  const maxPerAdInr = Number(db.brandSettings.maxCostPerAdInr) || 50;

  const modelsReport = catalog.models.map((m) => {
    if (!m.compatibleForTextToVideo) {
      return {
        id: m.id,
        name: m.name,
        compatibleForTextToVideo: false,
        compatibilityReason: m.compatibilityReason,
        supportedDurations: m.supportedDurations,
        supportedResolutions: m.supportedResolutions,
        supportedAspectRatios: m.supportedAspectRatios,
        supportsAudio: m.generateAudio === true,
        supportsFrameImages: m.supportedFrameImages.length > 0,
        sampleCostUsd: null,
        sampleCostInr: null,
        perSecUsd: null,
        pricingReliability: 'unknown' as const,
        pricingBasis: m.compatibilityReason || 'Not available',
        withinAdCap: null,
      };
    }

    const sampleConfig = pickDefaultVideoModelParams(m);
    const est = estimateOpenRouterVideoCost(m, sampleConfig, inrRate);
    return {
      id: m.id,
      name: m.name,
      compatibleForTextToVideo: true,
      supportedDurations: m.supportedDurations,
      supportedResolutions: m.supportedResolutions,
      supportedAspectRatios: m.supportedAspectRatios,
      supportsAudio: m.generateAudio === true,
      supportsFrameImages: m.supportedFrameImages.length > 0,
      sampleConfig,
      sampleCostUsd: est.costUsd,
      sampleCostInr: est.costInr,
      perSecUsd: est.perSecUsd,
      pricingReliability: est.pricingReliability,
      pricingBasis: est.pricingBasis,
      withinAdCap: est.costInr !== null ? est.costInr <= maxPerAdInr : null,
    };
  });

  const configuredVideo =
    db.brandSettings.openRouterVideoModel ||
    catalog.models.find((m) => m.compatibleForTextToVideo && m.id === DEFAULT_OPENROUTER_VIDEO_MODEL)?.id ||
    catalog.models.find((m) => m.compatibleForTextToVideo && m.supportedAspectRatios.includes('9:16'))?.id ||
    DEFAULT_OPENROUTER_VIDEO_MODEL;

  return {
    testedAt: new Date().toISOString(),
    billableCallsMade: 0,
    connection,
    catalogOk: catalog.ok,
    totalVideoModels: catalog.models.length,
    compatibleModelsCount: catalog.compatibleCount,
    defaultModelId: configuredVideo,
    inrRate,
    models: modelsReport,
  };
}

const activeVideoSubmissions = new Set<string>();

export async function submitOpenRouterVideoJob(
  db: StudioDatabase,
  params: {
    modelId: string;
    prompt: string;
    durationSec: number;
    resolution: string;
    aspectRatio: string;
    generateAudio: boolean;
    referenceImageUrls?: string[];
    confirmPaidUsage: boolean;
    campaignId?: string;
    idempotencyKey?: string;
  }
): Promise<{
  jobId: string;
  pollingUrl: string;
  status: 'pending' | 'processing';
  modelUsed: string;
  estimatedCostUsd: number;
  estimatedCostInr: number;
  pricingReliability: 'verified' | 'estimated';
  usageRecordId: string;
}> {
  if (!params.confirmPaidUsage) {
    const err = new Error(
      'Explicit owner approval is required before submitting a paid OpenRouter video generation request.'
    ) as Error & { code?: string; statusCode?: number };
    err.code = 'CONSENT_REQUIRED';
    err.statusCode = 402;
    throw err;
  }

  const dedupeKey =
    params.idempotencyKey ||
    crypto
      .createHash('sha256')
      .update(`${params.modelId}|${params.durationSec}|${params.resolution}|${params.aspectRatio}|${params.prompt.trim().slice(0, 240)}`)
      .digest('hex')
      .slice(0, 16);

  if (activeVideoSubmissions.has(dedupeKey)) {
    const err = new Error(
      'A video generation request with these exact parameters is already in progress. Duplicate submission blocked.'
    ) as Error & { code?: string; statusCode?: number };
    err.code = 'DUPLICATE_SUBMISSION';
    err.statusCode = 409;
    throw err;
  }

  const recentDuplicate = (db.reels || []).find(
    (r) =>
      r.videoProvider === 'openrouter' &&
      r.renderStatus === 'RENDERING' &&
      r.videoModel === params.modelId &&
      r.briefPrompt?.trim() === params.prompt.trim() &&
      Date.now() - new Date(r.videoJobCreatedAt || r.createdAt).getTime() < 90_000
  );
  if (recentDuplicate) {
    const err = new Error(
      `Video job ${recentDuplicate.videoJobId || recentDuplicate.id} is already generating for this brief. Duplicate submission blocked.`
    ) as Error & { code?: string; statusCode?: number };
    err.code = 'DUPLICATE_SUBMISSION';
    err.statusCode = 409;
    throw err;
  }

  activeVideoSubmissions.add(dedupeKey);
  try {
  const catalog = await fetchOpenRouterVideoModels(false);
  const modelMeta = catalog.models.find((m) => m.id === params.modelId) || null;
  const hasRef = Boolean(params.referenceImageUrls && params.referenceImageUrls.length > 0);
  const validation = validateOpenRouterVideoRequest(modelMeta, {
    modelId: params.modelId,
    durationSec: params.durationSec,
    resolution: params.resolution,
    aspectRatio: params.aspectRatio,
    generateAudio: params.generateAudio,
    hasReferenceImage: hasRef,
  });
  if (!validation.valid || !modelMeta) {
    const err = new Error(validation.errors[0] || 'Video parameters failed compatibility check.') as Error & {
      code?: string;
      statusCode?: number;
    };
    err.code = 'MODEL_UNAVAILABLE';
    err.statusCode = 422;
    throw err;
  }

  const inrRate = Number(db.brandSettings.usdToInrRate) || 85;
  const costEst = estimateOpenRouterVideoCost(
    modelMeta,
    {
      durationSec: params.durationSec,
      resolution: params.resolution,
      aspectRatio: params.aspectRatio,
      generateAudio: params.generateAudio,
      hasReferenceImage: hasRef,
    },
    inrRate
  );
  if (!costEst.pricingAvailable || costEst.costUsd === null || costEst.costInr === null) {
    const err = new Error(
      costEst.unavailableReason || `Verified pricing is unavailable for ${modelMeta.id}; paid submission blocked.`
    ) as Error & { code?: string; statusCode?: number };
    err.code = 'MODEL_UNAVAILABLE';
    err.statusCode = 422;
    throw err;
  }

  const budgetGuard = checkBudgetAndLimits(db, {
    estimatedAdCostInr: costEst.costInr,
    estimatedSceneCostInr: costEst.costInr,
    isPaidRequest: true,
  });
  if (!budgetGuard.allowed) {
    const err = new Error(budgetGuard.reason || 'Spending limit exceeded.') as Error & {
      code?: string;
      statusCode?: number;
    };
    err.code = budgetGuard.code || 'BUDGET_EXCEEDED';
    err.statusCode = 402;
    throw err;
  }

  const knownBalanceUsd = db.providerStats?.openrouter?.creditBalanceUsd;
  if (typeof knownBalanceUsd === 'number' && knownBalanceUsd < costEst.costUsd) {
    const err = new Error(
      `Insufficient OpenRouter credits: remaining balance $${knownBalanceUsd.toFixed(4)} is below estimated $${costEst.costUsd.toFixed(4)}.`
    ) as Error & { code?: string; statusCode?: number };
    err.code = 'INSUFFICIENT_CREDITS';
    err.statusCode = 402;
    throw err;
  }

  const apiKey = getOpenRouterApiKey();
  const baseUrl = resolveOpenRouterBaseUrl();

  const requestBody: Record<string, unknown> = {
    model: modelMeta.id,
    prompt: params.prompt.trim(),
    duration: params.durationSec,
    resolution: params.resolution,
    aspect_ratio: params.aspectRatio,
  };

  if (modelMeta.generateAudio !== null) {
    requestBody.generate_audio = Boolean(params.generateAudio);
  }

  if (hasRef && modelMeta.supportedFrameImages.length > 0 && params.referenceImageUrls) {
    const refs = resolveReferenceInputUrls(params.referenceImageUrls, modelMeta.supportedFrameImages.length);
    if (refs.length > 0) {
      requestBody.frame_images = refs.map((r, i) => ({
        type: 'image_url',
        image_url: r.image_url,
        frame_type:
          i === 0 || !modelMeta.supportedFrameImages.includes('last_frame') ? 'first_frame' : 'last_frame',
      }));
    }
  }

  // Strictly 0 automatic paid retries for generative video submission to protect credits
  const res = await fetchWithTimeout(
    `${baseUrl}/videos`,
    {
      method: 'POST',
      headers: buildOpenRouterHeaders(apiKey),
      body: JSON.stringify(requestBody),
    },
    35000
  );

  const json = (await res.json().catch(() => ({}))) as {
    id?: string;
    polling_url?: string;
    status?: string;
    error?: { message?: string; code?: number | string };
  };

  if (!res.ok || !json.id) {
    const msg = json.error?.message || `OpenRouter video submission failed (HTTP ${res.status}).`;
    bumpOpenRouterStats(db, false, 0, res.status === 401 || res.status === 403 ? 'UNCONFIGURED' : 'ERROR', msg);
    const err = new Error(msg) as Error & { code?: string; statusCode?: number };
    err.code =
      res.status === 402
        ? 'INSUFFICIENT_CREDITS'
        : res.status === 401 || res.status === 403
          ? 'PROVIDER_NOT_CONFIGURED'
          : res.status === 404
            ? 'MODEL_UNAVAILABLE'
            : res.status === 429
              ? 'RATE_LIMITED'
              : 'API_ERROR';
    err.statusCode = res.status >= 400 ? res.status : 500;
    throw err;
  }

  const pollingUrl = json.polling_url || `${baseUrl}/videos/${json.id}`;
  const usageId = `aiu-${crypto.randomUUID().slice(0, 8)}`;
  db.aiUsage.unshift({
    id: usageId,
    timestamp: new Date().toISOString(),
    provider: 'openrouter',
    model: modelMeta.id,
    operation: 'video_generation',
    status: 'UNCERTAIN',
    inputTokens: params.prompt.length,
    outputTokens: 0,
    estimatedCostUsd: Number(costEst.costUsd.toFixed(6)),
    estimatedCostInr: Number(costEst.costInr.toFixed(2)),
    plannedEstimatedCostInr: Number(costEst.costInr.toFixed(2)),
    campaignId: params.campaignId,
  });

  bumpOpenRouterStats(
    db,
    true,
    0,
    'VERIFIED',
    `Submitted video job ${json.id} (${modelMeta.id}, ${params.durationSec}s ${params.resolution}).`
  );

  return {
    jobId: json.id,
    pollingUrl,
    status: json.status === 'processing' || json.status === 'in_progress' ? 'processing' : 'pending',
    modelUsed: modelMeta.id,
    estimatedCostUsd: costEst.costUsd,
    estimatedCostInr: costEst.costInr,
    pricingReliability: costEst.pricingReliability === 'verified' ? 'verified' : 'estimated',
    usageRecordId: usageId,
  };
  } finally {
    activeVideoSubmissions.delete(dedupeKey);
  }
}

export async function pollOpenRouterVideoJob(
  db: StudioDatabase,
  reel: ReelProject
): Promise<{
  status: 'pending' | 'processing' | 'completed' | 'failed';
  error?: string;
  fileSizeBytes?: number;
  actualCostUsd?: number;
  actualCostInr?: number;
}> {
  if (!reel.videoJobId) {
    return { status: 'failed', error: 'Reel has no OpenRouter video job ID.' };
  }

  const apiKey = getOpenRouterApiKey();
  const baseUrl = resolveOpenRouterBaseUrl();

  let pollTarget = `${baseUrl}/videos/${encodeURIComponent(reel.videoJobId)}`;
  if (reel.videoPollingUrl) {
    try {
      const u = new URL(reel.videoPollingUrl);
      if (u.protocol === 'https:' && u.hostname.endsWith('openrouter.ai')) {
        pollTarget = u.toString();
      }
    } catch {
      // keep default endpoint
    }
  }

  const res = await fetchWithTimeout(
    pollTarget,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
    },
    20000
  );

  const json = (await res.json().catch(() => ({}))) as {
    id?: string;
    status?: string;
    urls?: string[];
    unsigned_urls?: string[];
    error?: string | { message?: string };
    usage?: { cost?: number };
  };

  if (!res.ok) {
    const errText =
      typeof json.error === 'string'
        ? json.error
        : json.error?.message || `OpenRouter status poll failed (HTTP ${res.status}).`;
    return { status: 'processing', error: errText };
  }

  const rawStatus = (json.status || 'pending').toLowerCase();
  if (rawStatus === 'failed' || rawStatus === 'error' || rawStatus === 'cancelled') {
    const errMsg =
      (typeof json.error === 'string' ? json.error : json.error?.message) ||
      `OpenRouter video generation ended with status "${rawStatus}".`;
    reel.videoJobStatus = 'failed';
    reel.renderStatus = 'FAILED';
    reel.renderStage = 'failed';
    reel.renderError = errMsg;
    reel.videoJobError = errMsg;
    reel.updatedAt = new Date().toISOString();

    const usageEntry = db.aiUsage.find(
      (u) => u.operation === 'video_generation' && u.model === reel.videoModel && u.status === 'UNCERTAIN'
    );
    if (usageEntry) {
      usageEntry.status = 'FAILED';
      usageEntry.errorMessage = errMsg;
      usageEntry.estimatedCostUsd = 0;
      usageEntry.estimatedCostInr = 0;
    }
    return { status: 'failed', error: errMsg };
  }

  if (rawStatus === 'completed' || rawStatus === 'succeeded' || rawStatus === 'done') {
    const signedUrl = json.urls?.[0];
    const unsignedUrl = json.unsigned_urls?.[0];
    const fallbackContentUrl = `${baseUrl}/videos/${encodeURIComponent(reel.videoJobId)}/content`;

    const downloadCandidates: Array<{ url: string; auth: boolean }> = [];
    if (signedUrl) downloadCandidates.push({ url: signedUrl, auth: false });
    if (unsignedUrl) downloadCandidates.push({ url: unsignedUrl, auth: true });
    downloadCandidates.push({ url: fallbackContentUrl, auth: true });

    let videoBuf: Buffer | null = null;
    let lastDlErr = '';
    for (const cand of downloadCandidates) {
      try {
        const dlRes = await fetchWithTimeout(
          cand.url,
          {
            method: 'GET',
            headers: cand.auth ? { Authorization: `Bearer ${apiKey}` } : undefined,
          },
          60000
        );
        if (dlRes.ok) {
          const ab = await dlRes.arrayBuffer();
          if (ab.byteLength > 4096) {
            videoBuf = Buffer.from(ab);
            break;
          }
          lastDlErr = `Downloaded payload too small (${ab.byteLength} bytes)`;
        } else {
          lastDlErr = `HTTP ${dlRes.status} from ${cand.url}`;
        }
      } catch (e) {
        lastDlErr = e instanceof Error ? e.message : 'Download failed';
      }
    }

    if (!videoBuf) {
      const errMsg = `OpenRouter marked job completed, but MP4 download failed (${lastDlErr}).`;
      reel.videoJobStatus = 'failed';
      reel.renderStatus = 'FAILED';
      reel.renderStage = 'failed';
      reel.renderError = errMsg;
      reel.videoJobError = errMsg;
      reel.updatedAt = new Date().toISOString();
      return { status: 'failed', error: errMsg };
    }

    if (!fs.existsSync(RENDERS_DIR)) {
      fs.mkdirSync(RENDERS_DIR, { recursive: true });
    }
    const safeId = reel.id.replace(/[^a-zA-Z0-9_-]/g, '');
    const outPath = path.join(RENDERS_DIR, `balaji-reel-${safeId}.mp4`);
    fs.writeFileSync(outPath, videoBuf);

    const inrRate = Number(db.brandSettings.usdToInrRate) || 85;
    const actualUsd =
      typeof json.usage?.cost === 'number' && json.usage.cost >= 0
        ? json.usage.cost
        : reel.videoEstimatedCostUsd ?? 0;
    const actualInr = Number((actualUsd * inrRate).toFixed(2));

    reel.videoJobStatus = 'completed';
    reel.videoJobCompletedAt = new Date().toISOString();
    reel.renderStatus = 'READY';
    reel.renderProgress = 100;
    reel.renderStage = 'completed';
    reel.renderStageMessage = `Realistic AI Video ready via ${reel.videoModel || 'OpenRouter'}`;
    reel.renderedVideoUrl = `/api/reels/${reel.id}/download`;
    reel.fileSizeBytes = videoBuf.byteLength;
    reel.videoActualCostUsd = Number(actualUsd.toFixed(6));
    reel.videoActualCostInr = actualInr;
    reel.renderError = undefined;
    reel.videoJobError = undefined;
    reel.updatedAt = new Date().toISOString();

    const usageEntry = db.aiUsage.find(
      (u) => u.operation === 'video_generation' && u.model === reel.videoModel && u.status === 'UNCERTAIN'
    );
    if (usageEntry) {
      usageEntry.status = 'SUCCESS';
      usageEntry.estimatedCostUsd = Number(actualUsd.toFixed(6));
      usageEntry.estimatedCostInr = actualInr;
    }

    bumpOpenRouterStats(
      db,
      true,
      actualInr,
      'VERIFIED',
      `Completed OpenRouter video ${reel.videoJobId} (${Math.round(videoBuf.byteLength / 1024)} KB, ₹${actualInr.toFixed(2)}).`
    );

    return {
      status: 'completed',
      fileSizeBytes: videoBuf.byteLength,
      actualCostUsd: actualUsd,
      actualCostInr: actualInr,
    };
  }

  const normStatus = rawStatus === 'processing' || rawStatus === 'in_progress' ? 'processing' : 'pending';
  reel.videoJobStatus = normStatus;
  reel.renderStatus = 'RENDERING';
  reel.renderProgress = normStatus === 'processing' ? 55 : 20;
  reel.renderStage = 'encoding';
  reel.renderStageMessage = `OpenRouter generating realistic AI video (${normStatus})...`;
  reel.updatedAt = new Date().toISOString();
  return { status: normStatus };
}


