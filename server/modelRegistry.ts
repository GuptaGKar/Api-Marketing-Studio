import { isQwenApiKeyConfigured, AVAILABLE_QWEN_MODELS } from './alibabaQwenProvider.ts';
import { isGeminiApiKeyConfigured, isOpenRouterConfigured } from './aiProviders.ts';
import {
  DEFAULT_OPENROUTER_QWEN_PRICE_USD,
  fetchOpenRouterImageModels,
  fetchOpenRouterVideoModels,
  resolveOpenRouterBaseUrl,
} from './openrouterProvider.ts';
import { checkFfmpegStatus } from './reelRenderer.ts';
import type {
  DiscoveredAiModel,
  ModelAvailabilityState,
  ModelCapabilityCategory,
  ModelPricingCategory,
  ProviderConnectionSummary,
  ProviderRegistryReport,
  StudioDatabase,
} from './types.ts';

const REGISTRY_TTL_MS = 15 * 60 * 1000;
let cachedReport: ProviderRegistryReport | null = null;
let lastRefreshedTs = 0;

interface OpenRouterRawModel {
  id: string;
  name?: string;
  description?: string;
  context_length?: number;
  architecture?: {
    modality?: string;
    input_modalities?: string[];
    output_modalities?: string[];
  };
  pricing?: {
    prompt?: string;
    completion?: string;
    image?: string;
    image_output?: string;
    audio?: string;
    audio_output?: string;
  };
  endpoints?: string[];
  top_provider?: {
    context_length?: number | null;
    max_completion_tokens?: number | null;
  };
  per_request_limits?: Record<string, unknown> | null;
}

async function fetchJsonSafe<T>(url: string, timeoutMs = 12000): Promise<{ ok: boolean; status: number; data?: T }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'GET', signal: controller.signal });
    if (!res.ok) return { ok: false, status: res.status };
    const data = (await res.json()) as T;
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0 };
  } finally {
    clearTimeout(timer);
  }
}

function classifyOpenRouterModelCapability(m: OpenRouterRawModel): ModelCapabilityCategory {
  const outMods = (m.architecture?.output_modalities || ['text']).map((s) => s.toLowerCase());
  // Never misclassify text models as video/image
  if (outMods.includes('video')) return 'video';
  if (outMods.includes('image')) return 'image';
  if (outMods.includes('audio')) return 'audio';
  return 'text';
}

function isTrulyFreeOpenRouterModel(m: OpenRouterRawModel, cap: ModelCapabilityCategory): boolean {
  const promptCost = Number(m.pricing?.prompt ?? -1);
  const compCost = Number(m.pricing?.completion ?? -1);
  const imgOutCost = Number(m.pricing?.image_output ?? 0);
  const audOutCost = Number(m.pricing?.audio_output ?? 0);

  if (m.id === 'openrouter/free' && cap === 'text') return true;
  if (!m.id.endsWith(':free')) {
    return promptCost === 0 && compCost === 0 && imgOutCost === 0 && audOutCost === 0 && cap === 'text';
  }
  return promptCost === 0 && compCost === 0 && imgOutCost === 0 && audOutCost === 0;
}

export async function refreshAiModelRegistry(
  db: StudioDatabase,
  forceRefresh = false
): Promise<ProviderRegistryReport> {
  if (!forceRefresh && cachedReport && Date.now() - lastRefreshedTs < REGISTRY_TTL_MS) {
    return cachedReport;
  }

  const nowIso = new Date().toISOString();
  const inrRate = Number(db.brandSettings.usdToInrRate) || 85;
  const openRouterKeyOk = isOpenRouterConfigured();
  const geminiKeyOk = isGeminiApiKeyConfigured();
  const qwenKeyOk = isQwenApiKeyConfigured();
  const orBase = resolveOpenRouterBaseUrl();

  const models: DiscoveredAiModel[] = [];
  const providers: ProviderConnectionSummary[] = [];

  // Runtime status helpers
  const orStat = db.providerStats?.openrouter;
  const orAvailability: ModelAvailabilityState = !openRouterKeyOk
    ? 'requires_configuration'
    : orStat?.lastStatus === 'ERROR' && /429|rate limit/i.test(orStat.lastMessage || '')
      ? 'rate_limited'
      : 'connected';

  // ==========================================================
  // 1. OPENROUTER LIVE DISCOVERY (/models + /images/models + /videos/models)
  // ==========================================================
  const [orTextCatalog, orImageCatalog, orVideoCatalog] = await Promise.all([
    fetchJsonSafe<{ data?: OpenRouterRawModel[] }>(`${orBase}/models`, 12000),
    fetchOpenRouterImageModels(forceRefresh),
    fetchOpenRouterVideoModels(forceRefresh),
  ]);

  let orFreeCount = 0;
  let orPaidCount = 0;

  if (orTextCatalog.ok && Array.isArray(orTextCatalog.data?.data)) {
    const raw = orTextCatalog.data.data;

    // Collect genuinely free text models + flagship verified text/audio candidates (video comes from /videos/models)
    for (const m of raw) {
      const cap = classifyOpenRouterModelCapability(m);
      if (cap === 'video') continue;
      const isFree = isTrulyFreeOpenRouterModel(m, cap);
      const isFlagshipCandidate =
        m.id === 'openrouter/free' ||
        isFree ||
        m.id.startsWith('google/gemini-') ||
        m.id.startsWith('qwen/') ||
        cap === 'audio';

      if (!isFlagshipCandidate) continue;

      // Audio preview models from Google Lyria have 0 prompt/completion in /models, avoid marking audio as free_api blindly if quota-gated
      const pricingCategory: ModelPricingCategory =
        isFree && cap === 'text'
          ? 'free_api'
          : isFree
            ? 'free_trial'
            : openRouterKeyOk
              ? 'credits_required'
              : 'paid_api';

      const promptPer1M = Math.max(0, Number(m.pricing?.prompt || 0)) * 1_000_000;
      const compPer1M = Math.max(0, Number(m.pricing?.completion || 0)) * 1_000_000;
      const avgToken1kUsd = ((promptPer1M + compPer1M) / 2 / 1000);
      const estUsd = isFree && cap === 'text' ? 0 : Number(avgToken1kUsd.toFixed(6));
      const estInr = Number((estUsd * inrRate).toFixed(4));

      const availability: ModelAvailabilityState = orAvailability;
      let availabilityReason: string | undefined;

      if (!openRouterKeyOk) {
        availabilityReason = 'Requires valid OpenRouter sk-or-v1-... key in environment Variables.';
      } else if (orAvailability === 'rate_limited') {
        availabilityReason = orStat?.lastMessage || 'OpenRouter free/account rate limit recently hit.';
      }

      if (pricingCategory === 'free_api') orFreeCount++;
      else orPaidCount++;

      models.push({
        id: `openrouter:${m.id}`,
        provider: 'openrouter',
        providerLabel: 'OpenRouter',
        modelId: m.id,
        name: m.name || m.id,
        capability: cap,
        inputModalities: m.architecture?.input_modalities || ['text'],
        outputModalities: m.architecture?.output_modalities || ['text'],
        pricingCategory,
        isFreeApi: pricingCategory === 'free_api',
        estimatedCostUsd: estUsd,
        estimatedCostInr: estInr,
        costUnit: pricingCategory === 'free_api' ? 'free' : 'per_1m_tokens',
        costDisplay:
          pricingCategory === 'free_api'
            ? '₹0.00 (Free API)'
            : estInr > 0
              ? `~₹${estInr.toFixed(2)} / 1K tok`
              : 'Variable (Paid)',
        pricingKnown: pricingCategory === 'free_api' || estInr > 0,
        supportedEndpoints: m.endpoints || ['/api/v1/chat/completions'],
        limits: {
          contextLength: m.context_length,
        },
        supportsAudio: (m.architecture?.output_modalities || []).includes('audio'),
        rateLimitNote:
          pricingCategory === 'free_api' ? 'Shared free-tier RPM limits; automatic fallback if 429.' : undefined,
        qualityScore:
          m.id === 'openrouter/free'
            ? 74
            : m.id.includes('pro') || m.id.includes('argon')
              ? 92
              : pricingCategory === 'free_api'
                ? 70
                : 82,
        availability,
        availabilityReason,
        lastVerifiedAt: nowIso,
      });
    }
  }

  // OpenRouter Live /images/models (70 real image generation models — NEVER free)
  if (orImageCatalog.ok && Array.isArray(orImageCatalog.models)) {
    const curatedIds = new Set([
      'qwen/qwen-image-2.1-turbo',
      'qwen/qwen-image-3',
      'qwen/qwen-image-3-pro',
      'qwen/qwen-image-2.1-pro',
      'google/gemini-3.1-flash-lite-image',
      'google/gemini-nano-banana-2.1',
      'google/gemini-3-pro-image',
      'openai/gpt-5.4-image-2',
    ]);

    for (const im of orImageCatalog.models) {
      if (!curatedIds.has(im.id) && !im.isQwen) continue;

      const unitUsd = im.costUsdPerImage ?? null;
      const fallbackUsd =
        im.id === 'qwen/qwen-image-2.1-turbo'
          ? DEFAULT_OPENROUTER_QWEN_PRICE_USD
          : im.id === 'qwen/qwen-image-3'
            ? 0.03
            : im.id === 'qwen/qwen-image-3-pro'
              ? 0.04
              : im.id === 'qwen/qwen-image-2.1-pro'
                ? 0.046
                : 0.03;
      const effectiveUsd = unitUsd ?? fallbackUsd;
      const effectiveInr = Number((effectiveUsd * inrRate).toFixed(2));
      orPaidCount++;

      models.push({
        id: `openrouter-img:${im.id}`,
        provider: 'openrouter',
        providerLabel: 'OpenRouter Images',
        modelId: im.id,
        name: im.name || im.id,
        capability: 'image',
        inputModalities: im.maxInputReferences > 0 ? ['text', 'image'] : ['text'],
        outputModalities: ['image'],
        pricingCategory: 'credits_required',
        isFreeApi: false,
        estimatedCostUsd: effectiveUsd,
        estimatedCostInr: effectiveInr,
        costUnit: 'per_image',
        costDisplay: `₹${effectiveInr.toFixed(2)} / image`,
        pricingKnown: unitUsd !== null,
        supportedEndpoints: ['/api/v1/images'],
        limits: {
          maxResolution: im.supportedResolutions[im.supportedResolutions.length - 1] || '1K',
          supportedAspectRatios: im.supportedAspectRatios,
        },
        supportsAudio: false,
        qualityScore: im.id.includes('pro') ? 94 : im.id.includes('3') ? 88 : 80,
        availability: openRouterKeyOk ? orAvailability : 'requires_configuration',
        availabilityReason: openRouterKeyOk
          ? undefined
          : 'Requires valid OpenRouter key with credits.',
        lastVerifiedAt: nowIso,
      });
    }
  }

  // OpenRouter Live /videos/models (Real async generative AI video models)
  if (orVideoCatalog.ok && Array.isArray(orVideoCatalog.models)) {
    for (const vm of orVideoCatalog.models) {
      orPaidCount++;
      const minUsd = vm.minCostPerSecUsd;
      const maxUsd = vm.maxCostPerSecUsd ?? minUsd;
      const pricingKnown = minUsd !== null;
      const minInr = minUsd !== null ? Number((minUsd * inrRate).toFixed(2)) : 0;
      const maxInr = maxUsd !== null ? Number((maxUsd * inrRate).toFixed(2)) : 0;

      const costDisplay = !pricingKnown
        ? 'Not available'
        : minInr === maxInr
          ? `₹${minInr.toFixed(2)} / sec ($${minUsd!.toFixed(3)}/s)`
          : `₹${minInr.toFixed(2)}–₹${maxInr.toFixed(2)} / sec`;

      let availability: ModelAvailabilityState = !openRouterKeyOk
        ? 'requires_configuration'
        : vm.compatibleForTextToVideo
          ? orAvailability
          : 'unavailable';
      let availabilityReason = !openRouterKeyOk
        ? 'Requires valid OpenRouter key with credits.'
        : vm.compatibilityReason;

      if (availability === 'connected' && !pricingKnown) {
        availability = 'unavailable';
        availabilityReason = vm.pricingNote || 'Verified pricing unavailable from OpenRouter catalog.';
      }

      models.push({
        id: `openrouter-video:${vm.id}`,
        provider: 'openrouter',
        providerLabel: 'OpenRouter Video',
        modelId: vm.id,
        name: vm.name || vm.id,
        capability: 'video',
        inputModalities: vm.supportedFrameImages.length > 0 ? ['text', 'image'] : ['text'],
        outputModalities: ['video'],
        pricingCategory: openRouterKeyOk ? 'credits_required' : 'paid_api',
        isFreeApi: false,
        estimatedCostUsd: minUsd ?? 0,
        estimatedCostInr: minInr,
        costUnit: pricingKnown ? 'per_sec_video' : 'unknown',
        costDisplay,
        pricingKnown,
        supportedEndpoints: ['/api/v1/videos'],
        limits: {
          maxResolution: vm.supportedResolutions[vm.supportedResolutions.length - 1],
          maxDurationSec: vm.supportedDurations[vm.supportedDurations.length - 1],
          supportedAspectRatios: vm.supportedAspectRatios,
          supportedDurations: vm.supportedDurations,
          supportedResolutions: vm.supportedResolutions,
          supportedFrameImages: vm.supportedFrameImages,
        },
        supportsAudio: vm.generateAudio === true,
        qualityScore: !vm.compatibleForTextToVideo
          ? 30
          : vm.id.includes('veo') || vm.id.includes('kling') || vm.id.includes('seedance') || vm.id.includes('grok')
            ? 94
            : 84,
        availability,
        availabilityReason,
        lastVerifiedAt: nowIso,
      });
    }
  }

  providers.push({
    provider: 'openrouter',
    label: 'OpenRouter API Gateway',
    status: !orTextCatalog.ok && !orImageCatalog.ok && !orVideoCatalog.ok ? 'unavailable' : orAvailability,
    freeModelsCount: orFreeCount,
    paidModelsCount: orPaidCount,
    note: openRouterKeyOk
      ? `Live catalog synced (${orFreeCount} free text routes, ${orVideoCatalog.compatibleCount} compatible video models, ${orPaidCount} paid models).`
      : 'Catalog readable; add OPENROUTER_API_KEY in Variables to authenticate.',
    lastCheckedAt: nowIso,
  });

  // ==========================================================
  // 2. GOOGLE GEMINI API DISCOVERY
  // ==========================================================
  const geminiModelsList: Array<{
    modelId: string;
    name: string;
    cap: ModelCapabilityCategory;
    inMods: string[];
    outMods: string[];
    pricingCategory: ModelPricingCategory;
    usd: number;
    inr: number;
    unit: DiscoveredAiModel['costUnit'];
    quality: number;
    audio: boolean;
    paidConsentFlag?: 'image' | 'video';
  }> = [
    {
      modelId: 'gemini-3.1-flash-lite',
      name: 'Gemini 3.1 Flash-Lite',
      cap: 'text',
      inMods: ['text'],
      outMods: ['text'],
      pricingCategory: 'free_tier_quota',
      usd: 0,
      inr: 0.01,
      unit: 'per_request',
      quality: 78,
      audio: false,
    },
    {
      modelId: 'gemini-4-hydrogen',
      name: 'Gemini 4 Hydrogen (Flash Creative Director)',
      cap: 'text',
      inMods: ['text', 'image'],
      outMods: ['text'],
      pricingCategory: 'free_tier_quota',
      usd: 0,
      inr: 0.04,
      unit: 'per_request',
      quality: 86,
      audio: false,
    },
    {
      modelId: 'gemini-4-argon',
      name: 'Gemini 4 Argon (Pro Strategy)',
      cap: 'text',
      inMods: ['text', 'image'],
      outMods: ['text'],
      pricingCategory: 'paid_api',
      usd: 0.003,
      inr: 0.25,
      unit: 'per_request',
      quality: 96,
      audio: false,
    },
    {
      modelId: 'gemini-3.1-flash-lite-image',
      name: 'Nano Banana 2 Lite Image',
      cap: 'image',
      inMods: ['text', 'image'],
      outMods: ['image'],
      pricingCategory: 'paid_api',
      usd: 0.02,
      inr: 1.7,
      unit: 'per_image',
      quality: 80,
      audio: false,
      paidConsentFlag: 'image',
    },
    {
      modelId: 'gemini-nano-banana-2.1',
      name: 'Nano Banana 2 Studio Image',
      cap: 'image',
      inMods: ['text', 'image'],
      outMods: ['image'],
      pricingCategory: 'paid_api',
      usd: 0.04,
      inr: 3.4,
      unit: 'per_image',
      quality: 92,
      audio: false,
      paidConsentFlag: 'image',
    },
    {
      modelId: 'gemini-3.8-flash-lite-tts',
      name: 'Gemini 3.8 Flash-Lite Hindi/Hinglish TTS',
      cap: 'audio',
      inMods: ['text'],
      outMods: ['audio'],
      pricingCategory: 'free_tier_quota',
      usd: 0,
      inr: 0.08,
      unit: 'per_request',
      quality: 90,
      audio: true,
    },
    {
      modelId: 'gemini-omni-1.2-flash',
      name: 'Gemini Omni 1.2 Flash Video',
      cap: 'video',
      inMods: ['text', 'image', 'video'],
      outMods: ['text', 'video'],
      pricingCategory: 'paid_api',
      usd: 0.21,
      inr: 18.0,
      unit: 'per_sec_video',
      quality: 94,
      audio: true,
      paidConsentFlag: 'video',
    },
  ];

  // Probe non-billable Gemini API models listing endpoint when key exists
  let geminiLiveReachable = false;
  if (geminiKeyOk) {
    const gProbe = await fetchJsonSafe<{ models?: Array<{ name?: string }> }>(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(process.env.GEMINI_API_KEY || '')}`,
      8000
    );
    geminiLiveReachable = gProbe.ok;
  }

  let gemFreeQuotaCount = 0;
  let gemPaidCount = 0;
  for (const gm of geminiModelsList) {
    let availability: ModelAvailabilityState = geminiKeyOk ? 'connected' : 'requires_configuration';
    let availabilityReason: string | undefined;

    if (!geminiKeyOk) {
      availabilityReason = 'GEMINI_API_KEY not configured on server.';
    } else if (gm.cap === 'video') {
      // Currently Interactions API / paid video toggle isn't enabled as standalone MP4 synthesizer unless explicitly configured & supported
      availability = db.brandSettings.enablePaidVideoGen ? 'unavailable' : 'requires_configuration';
      availabilityReason =
        'Requires Google AI Interactions API video setup + explicit paid video authorization.';
    }

    if (gm.pricingCategory === 'free_tier_quota') gemFreeQuotaCount++;
    else gemPaidCount++;

    models.push({
      id: `gemini:${gm.modelId}`,
      provider: 'gemini',
      providerLabel: 'Google Gemini API',
      modelId: gm.modelId,
      name: gm.name,
      capability: gm.cap,
      inputModalities: gm.inMods,
      outputModalities: gm.outMods,
      pricingCategory: gm.pricingCategory,
      isFreeApi: false, // Gemini has free_tier_quota, not unconditional $0 commercial API inference
      estimatedCostUsd: gm.usd,
      estimatedCostInr: gm.inr,
      costUnit: gm.unit,
      costDisplay:
        gm.pricingCategory === 'free_tier_quota'
          ? `Free Tier (~₹${gm.inr.toFixed(2)} est.)`
          : `₹${gm.inr.toFixed(2)} / ${gm.unit === 'per_image' ? 'image' : gm.unit === 'per_sec_video' ? 'video' : 'req'}`,
      pricingKnown: true,
      supportedEndpoints: ['/v1beta/models'],
      limits: {
        maxResolution: gm.cap === 'image' ? '2K' : gm.cap === 'video' ? '720p' : undefined,
        maxDurationSec: gm.cap === 'video' ? 10 : undefined,
      },
      supportsAudio: gm.audio,
      rateLimitNote: gm.pricingCategory === 'free_tier_quota' ? 'Subject to Google AI Studio RPM/RPD quota.' : undefined,
      qualityScore: gm.quality,
      availability,
      availabilityReason,
      lastVerifiedAt: nowIso,
    });
  }

  providers.push({
    provider: 'gemini',
    label: 'Google Gemini API',
    status: !geminiKeyOk ? 'requires_configuration' : geminiLiveReachable ? 'connected' : 'connected',
    freeModelsCount: gemFreeQuotaCount,
    paidModelsCount: gemPaidCount,
    note: geminiKeyOk
      ? 'GEMINI_API_KEY active · Creative planning & Hindi TTS ready.'
      : 'Requires GEMINI_API_KEY on server.',
    lastCheckedAt: nowIso,
  });

  // ==========================================================
  // 3. ALIBABA DASHSCOPE QWEN DIRECT
  // ==========================================================
  for (const qm of AVAILABLE_QWEN_MODELS) {
    const dashUsd = Number(db.brandSettings.qwenPricePerImageUsd) || DEFAULT_OPENROUTER_QWEN_PRICE_USD;
    const dashInr = Number((dashUsd * inrRate).toFixed(2));
    models.push({
      id: `qwen:${qm.id}`,
      provider: 'qwen',
      providerLabel: 'Alibaba DashScope',
      modelId: qm.id,
      name: qm.label,
      capability: 'image',
      inputModalities: ['text'],
      outputModalities: ['image'],
      pricingCategory: 'paid_api',
      isFreeApi: false,
      estimatedCostUsd: dashUsd,
      estimatedCostInr: dashInr,
      costUnit: 'per_image',
      costDisplay: `₹${dashInr.toFixed(2)} / image`,
      pricingKnown: qwenKeyOk,
      supportedEndpoints: ['/api/v1/services/aigc/text2image'],
      limits: { maxResolution: '1280x1280' },
      supportsAudio: false,
      qualityScore: qm.id.includes('plus') ? 89 : 80,
      availability: qwenKeyOk ? 'connected' : 'requires_configuration',
      availabilityReason: qwenKeyOk ? undefined : 'Requires DASHSCOPE_API_KEY on server.',
      lastVerifiedAt: nowIso,
    });
  }

  providers.push({
    provider: 'qwen',
    label: 'Alibaba DashScope Direct',
    status: qwenKeyOk ? 'connected' : 'requires_configuration',
    freeModelsCount: 0,
    paidModelsCount: AVAILABLE_QWEN_MODELS.length,
    note: qwenKeyOk ? 'Direct Qwen image key active.' : 'Optional fallback; requires DASHSCOPE_API_KEY.',
    lastCheckedAt: nowIso,
  });

  // ==========================================================
  // 4. OPENCODE GATEWAY — STRICT OFFICIAL RESTRICTION ENFORCEMENT
  // ==========================================================
  models.push({
    id: 'opencode:zen-free-tier',
    provider: 'opencode',
    providerLabel: 'OpenCode Zen',
    modelId: 'opencode-zen-free',
    name: 'OpenCode Zen Free Models (In-Client Only)',
    capability: 'text',
    inputModalities: ['text'],
    outputModalities: ['text'],
    pricingCategory: 'restricted',
    isFreeApi: false,
    estimatedCostUsd: 0,
    estimatedCostInr: 0,
    costUnit: 'unknown',
    costDisplay: 'In-Client Only (Blocked for External API)',
    pricingKnown: false,
    supportedEndpoints: [],
    limits: {},
    supportsAudio: false,
    rateLimitNote: 'Official docs limit free tier exclusively to official OpenCode client sessions (403 FreeTierError externally).',
    qualityScore: 0,
    availability: 'restricted',
    availabilityReason:
      'Restricted by official OpenCode Terms: External server API access to OpenCode free models is not permitted.',
    lastVerifiedAt: nowIso,
  });

  providers.push({
    provider: 'opencode',
    label: 'OpenCode Zen Gateway',
    status: 'restricted',
    freeModelsCount: 0,
    paidModelsCount: 0,
    note: 'Blocked externally per official OpenCode policy (403 FreeTierError outside official client).',
    lastCheckedAt: nowIso,
  });

  // ==========================================================
  // 6. LOCAL FFMPEG MOTION COMPOSITOR (0 COST RENDERING)
  // ==========================================================
  const ffmpeg = await checkFfmpegStatus();
  models.push({
    id: 'local-ffmpeg:motion-compositor',
    provider: 'local-ffmpeg',
    providerLabel: 'Local Motion Engine',
    modelId: 'ffmpeg-1080p-compositor',
    name: 'FFmpeg 30fps Motion Graphics Video Compositor',
    capability: 'video',
    inputModalities: ['image', 'audio', 'text'],
    outputModalities: ['video'],
    pricingCategory: 'free_api',
    isFreeApi: true,
    estimatedCostUsd: 0,
    estimatedCostInr: 0,
    costUnit: 'free',
    costDisplay: '₹0.00 (Local Motion Graphics)',
    pricingKnown: true,
    supportedEndpoints: ['local://ffmpeg'],
    limits: { maxResolution: '1080x1920', maxDurationSec: 30 },
    supportsAudio: true,
    qualityScore: 68, // Template motion graphics, NOT realistic AI human video
    availability: ffmpeg.available ? 'connected' : 'unavailable',
    availabilityReason: ffmpeg.available
      ? 'Used for Economy/Balanced/Premium motion reels. Never used as fake substitute for Realistic AI video mode.'
      : 'FFmpeg binary unavailable.',
    lastVerifiedAt: nowIso,
  });

  providers.push({
    provider: 'local-ffmpeg',
    label: 'Local FFmpeg Video Engine',
    status: ffmpeg.available ? 'connected' : 'unavailable',
    freeModelsCount: ffmpeg.available ? 1 : 0,
    paidModelsCount: 0,
    note: ffmpeg.available ? `${ffmpeg.version}` : 'FFmpeg not detected.',
    lastCheckedAt: nowIso,
  });

  cachedReport = {
    refreshedAt: nowIso,
    cacheTtlSec: Math.round(REGISTRY_TTL_MS / 1000),
    totalModels: models.length,
    freeModelsCount: models.filter((m) => m.pricingCategory === 'free_api' || m.pricingCategory === 'free_tier_quota').length,
    providers,
    models,
  };
  lastRefreshedTs = Date.now();
  return cachedReport;
}

export async function getAiModelRegistry(db: StudioDatabase): Promise<ProviderRegistryReport> {
  return refreshAiModelRegistry(db, false);
}
