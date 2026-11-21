import {
  DEFAULT_OPENROUTER_VIDEO_MODEL,
  estimateOpenRouterVideoCost,
  isOpenRouterApiKeyConfigured,
  pickDefaultVideoModelParams,
  validateOpenRouterVideoRequest,
} from './openrouterProvider.ts';
import type {
  CreativeArtStyleId,
  CreativeDirectorPlan,
  DirectorFormatType,
  DiscoveredAiModel,
  GenerationQualityTier,
  ModelAvailabilityState,
  OpenRouterVideoModelInfo,
  ProviderRegistryReport,
  StudioDatabase,
} from './types.ts';

export interface ModelRoutingRequest {
  adType: DirectorFormatType;
  qualityTier: GenerationQualityTier;
  designStyle?: CreativeArtStyleId;
  requiredCapabilities: Array<'text' | 'image' | 'video' | 'audio'>;
  resolution?: string;
  durationSec?: number;
  audioRequired?: boolean;
  budgetRemainingInr: number;
  preferredVideoModel?: string;
  videoResolution?: string;
  videoAspectRatio?: string;
  videoGenerateAudio?: boolean;
  hasReferenceImage?: boolean;
  videoCatalog?: OpenRouterVideoModelInfo[];
}

export interface ModelRoutingDecision {
  tierLabel: string;
  textModelEntry: DiscoveredAiModel | null;
  textProvider: 'openrouter' | 'gemini' | 'local';
  textModel: string;
  textModelFree: boolean;
  imageModelEntry: DiscoveredAiModel | null;
  imageProvider: 'openrouter' | 'qwen' | 'gemini' | 'none';
  imageModel: string;
  imageModelFree: boolean;
  perImageCostInr: number;
  imagePricingVerified: boolean;
  audioModel?: string;
  ttsCostInr: number;
  videoProvider?: 'openrouter' | 'gemini' | 'none';
  videoModel?: string;
  videoResolution?: string;
  videoAspectRatio?: string;
  videoAudioEnabled?: boolean;
  videoCostUsd?: number | null;
  videoCostInr?: number | null;
  videoPerSecUsd?: number | null;
  videoPricingAvailable?: boolean;
  videoPricingReliability?: 'verified' | 'estimated' | 'unknown';
  videoPricingBasis?: string;
  videoPricingUnavailableReason?: string;
  videoEngine: 'ffmpeg-motion' | 'native-ai-video' | 'generative-cloud-unconfigured';
  videoSupportNote: string;
  realisticBlockedReason?: string;
  selectionReason: string;
}

export interface FailureClassification {
  category: 'RATE_LIMITED' | 'QUOTA_EXHAUSTED' | 'MODEL_UNAVAILABLE' | 'RESTRICTED' | 'AUTH_ERROR' | 'UNKNOWN';
  message: string;
  freeAlternatives: DiscoveredAiModel[];
  paidAlternativesRequiringConsent: DiscoveredAiModel[];
}

function isUsableStatus(status: ModelAvailabilityState): boolean {
  return status === 'connected';
}

/**
 * Select the best compatible text model strictly honoring zero-cost / free-tier preferences
 * and never routing to OpenCode or image/video-only models.
 */
function pickTextModel(
  registry: ProviderRegistryReport,
  tier: GenerationQualityTier,
  budgetRemainingInr: number
): { entry: DiscoveredAiModel | null; provider: 'openrouter' | 'gemini' | 'local'; modelId: string; isFree: boolean } {
  const connectedText = registry.models.filter(
    (m) => m.capability === 'text' && isUsableStatus(m.availability) && m.provider !== 'opencode'
  );

  // 1. In Economy & Balanced: ALWAYS prefer genuinely free ($0) OpenRouter API models first
  if (tier === 'economy' || tier === 'balanced') {
    const orAutoFree = connectedText.find((m) => m.provider === 'openrouter' && m.modelId === 'openrouter/free' && m.isFreeApi);
    if (orAutoFree) {
      return { entry: orAutoFree, provider: 'openrouter', modelId: orAutoFree.modelId, isFree: true };
    }
    const orAnyFree = connectedText
      .filter((m) => m.provider === 'openrouter' && m.isFreeApi)
      .sort((a, b) => b.qualityScore - a.qualityScore)[0];
    if (orAnyFree) {
      return { entry: orAnyFree, provider: 'openrouter', modelId: orAnyFree.modelId, isFree: true };
    }
    // Next: Gemini Free-Tier Quota Flash-Lite / Hydrogen
    const gemFree = connectedText
      .filter((m) => m.provider === 'gemini' && m.pricingCategory === 'free_tier_quota')
      .sort((a, b) => (tier === 'economy' ? a.estimatedCostInr - b.estimatedCostInr : b.qualityScore - a.qualityScore))[0];
    if (gemFree) {
      return { entry: gemFree, provider: 'gemini', modelId: gemFree.modelId, isFree: true };
    }
    return { entry: null, provider: 'local', modelId: 'local-director', isFree: true };
  }

  // 2. In Premium & Realistic: Prefer highest quality free-quota or within-budget Pro model
  if (budgetRemainingInr >= 5) {
    const gemPro = connectedText.find((m) => m.provider === 'gemini' && m.modelId === 'gemini-4-argon');
    if (gemPro) {
      return { entry: gemPro, provider: 'gemini', modelId: gemPro.modelId, isFree: false };
    }
  }
  const gemFlash = connectedText.find((m) => m.provider === 'gemini' && m.modelId === 'gemini-4-hydrogen');
  if (gemFlash) {
    return { entry: gemFlash, provider: 'gemini', modelId: gemFlash.modelId, isFree: true };
  }
  const orFree = connectedText.find((m) => m.provider === 'openrouter' && m.isFreeApi);
  if (orFree) {
    return { entry: orFree, provider: 'openrouter', modelId: orFree.modelId, isFree: true };
  }

  return { entry: null, provider: 'local', modelId: 'local-director', isFree: true };
}

/**
 * Select image generator strictly by capability === 'image', tier quality & budget bounds.
 * Never picks a text model for image tasks, and never treats Economy & Balanced as identical when paid!
 */
function pickImageModel(
  registry: ProviderRegistryReport,
  db: StudioDatabase,
  tier: GenerationQualityTier,
  budgetRemainingInr: number
): {
  entry: DiscoveredAiModel | null;
  provider: 'openrouter' | 'qwen' | 'gemini' | 'none';
  modelId: string;
  isFree: boolean;
  costInr: number;
  verified: boolean;
} {
  const connectedImages = registry.models.filter(
    (m) => m.capability === 'image' && isUsableStatus(m.availability) && m.provider !== 'opencode'
  );

  // Check if any genuinely FREE image API model exists (0 currently on OpenRouter)
  const genuinelyFreeImg = connectedImages
    .filter((m) => m.isFreeApi && m.estimatedCostInr === 0)
    .sort((a, b) => b.qualityScore - a.qualityScore)[0];

  if (tier === 'economy') {
    if (genuinelyFreeImg) {
      return {
        entry: genuinelyFreeImg,
        provider: genuinelyFreeImg.provider === 'openrouter' ? 'openrouter' : genuinelyFreeImg.provider === 'qwen' ? 'qwen' : 'gemini',
        modelId: genuinelyFreeImg.modelId,
        isFree: true,
        costInr: 0,
        verified: true,
      };
    }
    // Economy avoids unnecessary paid image generation — uses ₹0 catalog assets & template architecture
    return {
      entry: null,
      provider: 'none',
      modelId: 'template-free',
      isFree: true,
      costInr: 0,
      verified: true,
    };
  }

  // Filter affordable connected image models
  const affordable = connectedImages.filter(
    (m) => budgetRemainingInr <= 0 || m.estimatedCostInr <= budgetRemainingInr
  );
  const pool = affordable.length > 0 ? affordable : connectedImages;
  if (pool.length === 0) {
    return { entry: null, provider: 'none', modelId: 'template-free', isFree: true, costInr: 0, verified: false };
  }

  if (tier === 'balanced') {
    // Balanced picks low-cost Qwen Turbo or lowest-cost quality image generator (~₹1.56)
    const preferredTurbo =
      pool.find((m) => m.provider === 'openrouter' && m.modelId === 'qwen/qwen-image-2.1-turbo') ||
      pool.find((m) => m.provider === 'openrouter' && m.modelId === db.brandSettings.openRouterModel) ||
      pool.slice().sort((a, b) => a.estimatedCostInr - b.estimatedCostInr)[0];

    const prov =
      preferredTurbo.provider === 'openrouter'
        ? 'openrouter'
        : preferredTurbo.provider === 'qwen'
          ? 'qwen'
          : 'gemini';
    return {
      entry: preferredTurbo,
      provider: prov,
      modelId: preferredTurbo.modelId,
      isFree: false,
      costInr: preferredTurbo.estimatedCostInr,
      verified: preferredTurbo.pricingKnown,
    };
  }

  // Premium: choose higher-quality distinct model within budget
  const premiumCandidates = pool
    .filter((m) => m.modelId !== 'qwen/qwen-image-2.1-turbo')
    .sort((a, b) => b.qualityScore - a.qualityScore);

  const chosen =
    premiumCandidates.find((m) => m.modelId === 'qwen/qwen-image-3-pro') ||
    premiumCandidates.find((m) => m.modelId === 'qwen/qwen-image-2.1-pro') ||
    premiumCandidates.find((m) => m.modelId === 'gemini-nano-banana-2.1') ||
    premiumCandidates[0] ||
    pool.slice().sort((a, b) => b.qualityScore - a.qualityScore)[0];

  const prov = chosen.provider === 'openrouter' ? 'openrouter' : chosen.provider === 'qwen' ? 'qwen' : 'gemini';
  return {
    entry: chosen,
    provider: prov,
    modelId: chosen.modelId,
    isFree: false,
    costInr: chosen.estimatedCostInr,
    verified: chosen.pricingKnown,
  };
}

export function selectModelsForRequest(
  registry: ProviderRegistryReport,
  db: StudioDatabase,
  req: ModelRoutingRequest
): ModelRoutingDecision {
  const tier = req.qualityTier;
  const tierLabel =
    tier === 'economy'
      ? 'Economy'
      : tier === 'premium'
        ? 'Premium'
        : tier === 'realistic'
          ? 'Realistic'
          : 'Balanced';

  const textChoice = pickTextModel(registry, tier, req.budgetRemainingInr);
  const imgChoice = pickImageModel(registry, db, tier, req.budgetRemainingInr);

  // Audio selection (Hindi/Hinglish TTS)
  const audioEntry = req.audioRequired
    ? registry.models.find((m) => m.capability === 'audio' && isUsableStatus(m.availability)) || null
    : null;
  const ttsCostInr = audioEntry ? audioEntry.estimatedCostInr : 0;

  // Video selection — STRICT capability integrity
  const needsVideo = req.adType === 'reel' || req.requiredCapabilities.includes('video');

  if (tier === 'realistic' && needsVideo) {
    const inrRate = Number(db.brandSettings.usdToInrRate) || 85;
    const videoCatalog = req.videoCatalog || [];

    if (!isOpenRouterApiKeyConfigured()) {
      const blockedMsg =
        'OpenRouter API key is not configured or has invalid format (expected sk-or-v1-...). Add your OpenRouter key in environment variables to connect Realistic generative AI video.';
      return {
        tierLabel,
        textModelEntry: textChoice.entry,
        textProvider: textChoice.provider,
        textModel: textChoice.modelId,
        textModelFree: textChoice.isFree,
        imageModelEntry: null,
        imageProvider: 'none',
        imageModel: 'none',
        imageModelFree: false,
        perImageCostInr: 0,
        imagePricingVerified: false,
        ttsCostInr: 0,
        videoProvider: 'none',
        videoModel: undefined,
        videoPricingAvailable: false,
        videoPricingUnavailableReason: blockedMsg,
        videoEngine: 'generative-cloud-unconfigured',
        videoSupportNote: blockedMsg,
        realisticBlockedReason: blockedMsg,
        selectionReason: blockedMsg,
      };
    }

    const hasCustomExplicitModel = Boolean(req.preferredVideoModel?.trim());
    let requestedModelId = (
      req.preferredVideoModel ||
      db.brandSettings.openRouterVideoModel ||
      DEFAULT_OPENROUTER_VIDEO_MODEL
    ).trim();

    let selectedMeta = videoCatalog.find((m) => m.id === requestedModelId) || null;
    if (!hasCustomExplicitModel && req.audioRequired && (!selectedMeta || selectedMeta.generateAudio !== true)) {
      const audioCapable =
        videoCatalog.find(
          (m) => m.compatibleForTextToVideo && m.generateAudio === true && m.supportedAspectRatios.includes('9:16')
        ) || videoCatalog.find((m) => m.compatibleForTextToVideo && m.generateAudio === true);
      if (audioCapable) {
        selectedMeta = audioCapable;
        requestedModelId = audioCapable.id;
      }
    }
    if (!selectedMeta && !hasCustomExplicitModel) {
      selectedMeta =
        videoCatalog.find((m) => m.compatibleForTextToVideo && m.supportedAspectRatios.includes('9:16')) ||
        videoCatalog.find((m) => m.compatibleForTextToVideo) ||
        null;
      if (selectedMeta) requestedModelId = selectedMeta.id;
    }

    const defaults = selectedMeta
      ? pickDefaultVideoModelParams(selectedMeta)
      : {
          durationSec: 5,
          resolution: '720p',
          aspectRatio: '9:16',
          generateAudio: true,
        };

    const effDuration = typeof req.durationSec === 'number' && req.durationSec > 0 ? req.durationSec : defaults.durationSec;
    const effResolution = req.videoResolution || defaults.resolution;
    const effAspectRatio = req.videoAspectRatio || defaults.aspectRatio;
    const effAudio = typeof req.videoGenerateAudio === 'boolean' ? req.videoGenerateAudio : defaults.generateAudio;

    const validation = validateOpenRouterVideoRequest(selectedMeta, {
      modelId: requestedModelId,
      durationSec: effDuration,
      resolution: effResolution,
      aspectRatio: effAspectRatio,
      generateAudio: effAudio,
      hasReferenceImage: req.hasReferenceImage,
    });

    const costEst = estimateOpenRouterVideoCost(
      selectedMeta,
      {
        durationSec: effDuration,
        resolution: effResolution,
        aspectRatio: effAspectRatio,
        generateAudio: effAudio,
        hasReferenceImage: req.hasReferenceImage,
      },
      inrRate
    );

    const blockedReasons: string[] = [];
    if (!validation.valid) {
      blockedReasons.push(...validation.errors);
    }
    if (!costEst.pricingAvailable) {
      blockedReasons.push(costEst.unavailableReason || 'Verified pricing is unavailable for this video configuration.');
    }
    const realisticBlockedReason = blockedReasons.length > 0 ? blockedReasons.join(' ') : undefined;

    return {
      tierLabel,
      textModelEntry: textChoice.entry,
      textProvider: textChoice.provider,
      textModel: textChoice.modelId,
      textModelFree: textChoice.isFree,
      imageModelEntry: null,
      imageProvider: 'none',
      imageModel: 'none',
      imageModelFree: false,
      perImageCostInr: 0,
      imagePricingVerified: false,
      audioModel: effAudio ? `${selectedMeta?.id || requestedModelId} (native audio)` : 'Silent video (no native audio)',
      ttsCostInr: 0,
      videoProvider: selectedMeta ? 'openrouter' : 'none',
      videoModel: selectedMeta?.id || requestedModelId,
      videoResolution: effResolution,
      videoAspectRatio: effAspectRatio,
      videoAudioEnabled: effAudio,
      videoCostUsd: costEst.costUsd,
      videoCostInr: costEst.costInr,
      videoPerSecUsd: costEst.perSecUsd,
      videoPricingAvailable: !realisticBlockedReason && costEst.pricingAvailable,
      videoPricingReliability: costEst.pricingReliability,
      videoPricingBasis: costEst.pricingBasis,
      videoPricingUnavailableReason: realisticBlockedReason || costEst.unavailableReason,
      videoEngine: !realisticBlockedReason ? 'native-ai-video' : 'generative-cloud-unconfigured',
      videoSupportNote: realisticBlockedReason
        ? realisticBlockedReason
        : `Live OpenRouter video endpoint connected: ${selectedMeta!.name} (${effDuration}s · ${effResolution} · ${effAspectRatio} · ${effAudio ? 'with native audio' : 'without audio'}). ${costEst.pricingBasis}.`,
      realisticBlockedReason,
      selectionReason: realisticBlockedReason
        ? `Realistic video blocked: ${realisticBlockedReason}`
        : `Realistic tier routed to OpenRouter video model ${selectedMeta!.id} (${effDuration}s, ${effResolution}, ${effAspectRatio}) and ${textChoice.modelId} for script direction.`,
    };
  }

  // Non-realistic reel (Economy / Balanced / Premium) uses Local FFmpeg motion compositor cleanly
  const ffmpegEntry = registry.models.find((m) => m.provider === 'local-ffmpeg' && isUsableStatus(m.availability));
  const videoEngine: CreativeDirectorPlan['modelSelection']['videoEngine'] = 'ffmpeg-motion';
  const videoSupportNote = needsVideo
    ? tier === 'economy'
      ? `Uses ₹0 reusable catalog assets + local FFmpeg 1080×1920 30fps motion graphics${audioEntry ? ' & Hindi/Hinglish voiceover' : ''}. No paid image calls required.`
      : `Generates ${imgChoice.modelId} scene visuals + Hindi/Hinglish voice-over (${audioEntry?.modelId || 'local'}) rendered to 1080×1920 30fps MP4 via FFmpeg. Note: FFmpeg motion reels are studio motion graphics, not generative human-acting video.`
    : `Renders sharp editable ${req.adType} layout${imgChoice.provider !== 'none' ? ` with ${imgChoice.modelId} artwork` : ' at ₹0 using Balaji reusable catalog visuals'}.`;

  const selectionReason =
    tier === 'economy'
      ? `Economy selected free text model (${textChoice.modelId}) and ₹0 reusable catalog/template visuals (${imgChoice.modelId}) because no unconditional ₹0 image API model is active.`
      : tier === 'balanced'
        ? `Balanced paired free text planning (${textChoice.modelId}) with affordable ${imgChoice.modelId} visuals (~₹${imgChoice.costInr.toFixed(2)}/img).`
        : `${tierLabel} selected ${textChoice.modelId} for creative strategy and high-detail ${imgChoice.modelId} (~₹${imgChoice.costInr.toFixed(2)}/img).`;

  return {
    tierLabel,
    textModelEntry: textChoice.entry,
    textProvider: textChoice.provider,
    textModel: textChoice.modelId,
    textModelFree: textChoice.isFree,
    imageModelEntry: imgChoice.entry,
    imageProvider: imgChoice.provider,
    imageModel: imgChoice.modelId,
    imageModelFree: imgChoice.isFree,
    perImageCostInr: imgChoice.costInr,
    imagePricingVerified: imgChoice.verified,
    audioModel: audioEntry?.modelId,
    ttsCostInr,
    videoProvider: needsVideo && ffmpegEntry ? undefined : 'none',
    videoModel: needsVideo && ffmpegEntry ? ffmpegEntry.modelId : undefined,
    videoPricingAvailable: true,
    videoEngine,
    videoSupportNote,
    selectionReason,
  };
}

export function classifyModelFailureAndSuggestAlternative(
  registry: ProviderRegistryReport,
  failedModelId: string,
  err: unknown
): FailureClassification {
  const msg = err instanceof Error ? err.message : String(err || 'Model error');
  const code = (err as { code?: string })?.code;
  const lower = msg.toLowerCase();

  let category: FailureClassification['category'] = 'UNKNOWN';
  if (code === 'RATE_LIMITED' || /\b429\b|rate limit|too many requests/.test(lower)) {
    category = 'RATE_LIMITED';
  } else if (code === 'INSUFFICIENT_CREDITS' || /quota|insufficient|credit|402/.test(lower)) {
    category = 'QUOTA_EXHAUSTED';
  } else if (code === 'RESTRICTED' || /opencode|freetiererror|client only/.test(lower)) {
    category = 'RESTRICTED';
  } else if (code === 'MODEL_UNAVAILABLE' || /not found|unavailable|404|deprecated/.test(lower)) {
    category = 'MODEL_UNAVAILABLE';
  } else if (code === 'PROVIDER_NOT_CONFIGURED' || /401|403|auth|key/.test(lower)) {
    category = 'AUTH_ERROR';
  }

  const failedEntry = registry.models.find((m) => m.modelId === failedModelId);
  const targetCap = failedEntry?.capability || 'text';

  const candidates = registry.models.filter(
    (m) =>
      m.capability === targetCap &&
      m.modelId !== failedModelId &&
      m.provider !== 'opencode' &&
      m.availability === 'connected'
  );

  const freeAlternatives = candidates
    .filter((m) => m.isFreeApi || m.pricingCategory === 'free_tier_quota')
    .sort((a, b) => b.qualityScore - a.qualityScore)
    .slice(0, 4);

  const paidAlternativesRequiringConsent = candidates
    .filter((m) => !m.isFreeApi && m.pricingCategory !== 'free_tier_quota')
    .sort((a, b) => a.estimatedCostInr - b.estimatedCostInr)
    .slice(0, 4);

  return {
    category,
    message: msg,
    freeAlternatives,
    paidAlternativesRequiringConsent,
  };
}
