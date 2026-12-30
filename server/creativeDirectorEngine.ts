import crypto from 'node:crypto';
import {
  getCostDashboardMetrics,
  generateAdImageUnified,
  isGeminiApiKeyConfigured,
} from './aiProviders.ts';
import {
  ART_DIRECTIONS,
  buildArtDirectedPoster,
  buildGroundedFallbackCopy,
  buildImagePromptForStyle,
  inferFormatTypeFromSize,
  normalizeDesignStyleId,
  recommendTypographyForStyle,
  selectArtDirectionAuto,
  type ConcreteArtStyleId,
} from './creativeDirector.ts';
import {
  generatePosterCopyWithCreativeDirector,
  generateReelVoiceoverWithGeminiTts,
  generateRichVideoDirectorPlanWithGemini,
} from './geminiService.ts';
import { getAiModelRegistry } from './modelRegistry.ts';
import { selectModelsForRequest } from './modelRouter.ts';
import {
  fetchOpenRouterVideoModels,
  submitOpenRouterVideoJob,
} from './openrouterProvider.ts';
import { auditGeneratedPoster, auditGeneratedReel } from './postGenAuditor.ts';
import { runPreflightValidation } from './preflightValidator.ts';
import { REEL_VISUAL_STYLES, selectReelVisualStyleAuto } from './reelDirector.ts';
import { computeSubtitleTimeline } from './reelMotionEngine.ts';
import { renderReelToMp4 } from './reelRenderer.ts';
import { appendAuditLog, recomputeCampaignHash } from './store.ts';
import { saveCreativeToSupabase } from './supabaseConnector.ts';
import { checkBudgetAndLimits } from './geminiService.ts';
import { listVaayaPictures, vaayaPicture } from './vaaya.ts';
import { choiceForTask, findModel, pricedFor, type CatalogModel } from './modelCatalog.ts';
import type {
  CampaignRecord,
  CreativeArtStyleId,
  CreativeDirectorPlan,
  CreativeDirectorScenePlan,
  DirectorFormatType,
  GenerationQualityTier,
  ImageSourceMode,
  LanguageOption,
  PlatformId,
  PosterDesign,
  PosterFormatType,
  PosterSize,
  ProductItem,
  ReelProject,
  ReelScene,
  StudioDatabase,
  TrackingLink,
} from './types.ts';

// Temporary in-memory plan store (regenerable at will, also round-tripped from UI)
const recentPlans = new Map<string, CreativeDirectorPlan>();

/** Vaaya's pictures come over its own connection. All others use the studio's shared picture maker. */
async function makeAdPicture(
  db: StudioDatabase, params: Omit<Parameters<typeof generateAdImageUnified>[1], 'provider'> & { provider?: Parameters<typeof generateAdImageUnified>[1]['provider'] | 'vaaya' | 'none' }
): Promise<Omit<Awaited<ReturnType<typeof generateAdImageUnified>>, 'providerUsed'> & { providerUsed?: 'openrouter' | 'qwen' | 'gemini' }> {
  if (params.provider !== 'vaaya') return generateAdImageUnified(db, params as Parameters<typeof generateAdImageUnified>[1]);
  const model = listVaayaPictures().find((m) => m.model === params.model);
  if (!model) throw new Error('That picture model is no longer offered. Pick another.');
  const guard = checkBudgetAndLimits(db, { estimatedAdCostInr: model.unitInr!, estimatedSceneCostInr: model.unitInr!, isPaidRequest: true });
  if (!guard.allowed) throw new Error(guard.reason || 'Spending limit reached.');
  const res = await vaayaPicture(db, model, params.prompt, params.aspectRatio, (params.referenceImageUrls || []).filter((u) => /^(https:|data:image)/.test(u)));
  return { ...res, modelUsed: model.model, cacheHit: false };
}

export function getRecentPlan(planId: string): CreativeDirectorPlan | undefined {
  return recentPlans.get(planId);
}

export function updateRecentPlan(plan: CreativeDirectorPlan): void {
  recentPlans.set(plan.planId, plan);
}

export function detectLanguageFromIdea(idea: string, explicit?: LanguageOption): LanguageOption {
  if (explicit) return explicit;
  const lower = idea.toLowerCase();
  if (/[\u0900-\u097F]/.test(idea) || /\bhindi\b|हिन्दी|हिंदी/.test(lower)) {
    return 'Hindi';
  }
  if (/\benglish\b/.test(lower) && !/\bhinglish\b|\bhindi\b/.test(lower)) {
    return 'English';
  }
  return 'Hinglish';
}

export function inferObjectiveFromIdea(idea: string, format: DirectorFormatType): string {
  const lower = idea.toLowerCase();
  if (/\bdeliver|doorstep|home delivery|ghar|gharelu\b/.test(lower)) return 'Home Delivery Awareness';
  if (/\bfestival|diwali|holi|navratri|rakhi|eid|puja\b/.test(lower)) return 'Festival Shopping Campaign';
  if (/\bweekend|sunday|saturday|hafta\b/.test(lower)) return 'Weekend Grocery Savings';
  if (/\bapp|download|pwa|install|order online\b/.test(lower)) return 'Customer App Adoption';
  if (/\bnew|fresh stock|arrival\b/.test(lower)) return 'New Stock & Fresh Arrivals';
  if (format === 'product-ad') return 'Featured Product Showcase';
  return 'Home Delivery Awareness';
}

export function resolvePosterGeometry(format: DirectorFormatType): {
  posterSize: PosterSize;
  posterFormatType: PosterFormatType;
} {
  switch (format) {
    case 'product-ad':
      return { posterSize: '1080x1350', posterFormatType: 'portrait-ad' };
    case 'story':
      return { posterSize: '1080x1920', posterFormatType: 'story-status' };
    case 'carousel':
      return { posterSize: '1080x1080', posterFormatType: 'carousel' };
    case 'other':
      return { posterSize: '1200x628', posterFormatType: 'banner' };
    case 'reel':
      return { posterSize: '1080x1920', posterFormatType: 'story-status' };
    case 'poster':
    default:
      return { posterSize: '1080x1080', posterFormatType: 'poster' };
  }
}

export function matchRelevantProducts(
  db: StudioDatabase,
  idea: string,
  explicitProductIds?: string[]
): ProductItem[] {
  const activeInStock = db.products.filter((p) => p.active && p.inStock && p.stockQty > 0);
  if (explicitProductIds && explicitProductIds.length > 0) {
    return activeInStock.filter((p) => explicitProductIds.includes(p.id));
  }
  const tokens = idea
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3);
  if (tokens.length > 0) {
    const scored = activeInStock
      .map((p) => {
        const hay = `${p.name} ${p.nameHindi} ${p.category}`.toLowerCase();
        const score = tokens.reduce((acc, tk) => (hay.includes(tk) ? acc + 1 : acc), 0);
        return { p, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);
    if (scored.length > 0) {
      return scored.slice(0, 3).map((x) => x.p);
    }
  }
  return [];
}

export async function resolveTierModelsAndCost(
  db: StudioDatabase,
  params: {
    tier: GenerationQualityTier;
    format: DirectorFormatType;
    durationSec: number;
    styleId?: CreativeArtStyleId;
    videoModel?: string;
    videoResolution?: string;
    videoAspectRatio?: string;
    videoGenerateAudio?: boolean;
    hasReferenceImage?: boolean;
    /** The picture model the owner picked for posters. Without it the quality mode decides. */
    picture?: CatalogModel;
  }
): Promise<{
  modelSelection: CreativeDirectorPlan['modelSelection'];
  costEstimate: CreativeDirectorPlan['costEstimate'];
}> {
  const metrics = getCostDashboardMetrics(db);
  const isRealisticReel = params.tier === 'realistic' && params.format === 'reel';
  const [registry, orVideoCatalog] = await Promise.all([
    getAiModelRegistry(db),
    isRealisticReel ? fetchOpenRouterVideoModels(false) : Promise.resolve({ ok: true, models: [], compatibleCount: 0 }),
  ]);

  const requiredCaps: Array<'text' | 'image' | 'video' | 'audio'> =
    params.format === 'reel' ? ['text', 'image', 'video', 'audio'] : ['text', 'image'];

  const decision = selectModelsForRequest(registry, db, {
    adType: params.format,
    qualityTier: params.tier,
    designStyle: params.styleId,
    requiredCapabilities: requiredCaps,
    durationSec: params.durationSec,
    audioRequired: params.format === 'reel',
    budgetRemainingInr: metrics.remainingBudgetInr,
    preferredVideoModel: params.videoModel,
    videoResolution: params.videoResolution,
    videoAspectRatio: params.videoAspectRatio,
    videoGenerateAudio: params.videoGenerateAudio,
    hasReferenceImage: params.hasReferenceImage,
    videoCatalog: orVideoCatalog.models,
  });

  if (params.picture && !isRealisticReel && params.tier !== 'economy') {
    const p = params.picture;
    Object.assign(decision, p.connected
      ? { imageProvider: p.provider, imageModel: p.model, imageModelFree: p.unitInr === 0, perImageCostInr: p.unitInr ?? 0, imagePricingVerified: p.unitInr !== null, realisticBlockedReason: undefined, selectionReason: `${p.name}, picked by you (${p.price}).` }
      : { imageProvider: 'none', imageModel: 'none', perImageCostInr: 0, selectionReason: `${p.name} needs its key first.` });
  }

  const planningCostInr = decision.textModelFree
    ? 0
    : decision.textModelEntry?.estimatedCostInr ?? 0.04;

  const sceneImageCount = isRealisticReel
    ? 0
    : decision.imageProvider === 'none'
      ? 0
      : params.format === 'reel'
        ? params.tier === 'economy'
          ? 0
          : params.tier === 'premium'
            ? 4
            : 3
        : params.format === 'carousel'
          ? 3
          : 1;

  const perSceneCostInr = decision.perImageCostInr;
  const ttsCostInr = params.format === 'reel' ? decision.ttsCostInr : 0;
  const renderingHostingCostInr = 0; // Local FFmpeg & Sharp/SVG canvas rendering / OpenRouter hosting costs ₹0

  const pricingAvailable = isRealisticReel ? Boolean(decision.videoPricingAvailable) : true;
  const costUnavailableReason = !pricingAvailable
    ? decision.videoPricingUnavailableReason ||
      decision.realisticBlockedReason ||
      'Verified pricing unavailable for selected video model.'
    : undefined;

  const testSceneCostInr = isRealisticReel
    ? 0
    : decision.realisticBlockedReason || decision.imageProvider === 'none'
      ? 0
      : Number((perSceneCostInr + (params.format === 'reel' ? ttsCostInr : 0)).toFixed(2));

  const fullAdCostInr = isRealisticReel
    ? pricingAvailable && typeof decision.videoCostInr === 'number'
      ? decision.videoCostInr
      : 0
    : decision.realisticBlockedReason || decision.imageProvider === 'none'
      ? 0
      : Number((perSceneCostInr * sceneImageCount + ttsCostInr).toFixed(2));

  const estimatedCostUsd =
    isRealisticReel && pricingAvailable && typeof decision.videoCostUsd === 'number'
      ? decision.videoCostUsd
      : undefined;

  const pricingReliability: 'verified' | 'estimated' | 'unknown' = isRealisticReel
    ? !pricingAvailable
      ? 'unknown'
      : decision.videoPricingReliability || 'verified'
    : decision.realisticBlockedReason
      ? 'unknown'
      : decision.imageProvider === 'none' || decision.imagePricingVerified
        ? 'verified'
        : 'estimated';

  let pricingNote = '';
  if (decision.realisticBlockedReason) {
    pricingNote = decision.realisticBlockedReason;
  } else if (isRealisticReel) {
    pricingNote = `Live OpenRouter video pricing (${decision.videoPricingBasis || 'per-second SKU'}; $${(estimatedCostUsd ?? 0).toFixed(4)} USD / ₹${fullAdCostInr.toFixed(2)}). Hosting/delivery: ₹0.00.`;
  } else if (params.tier === 'economy' && decision.imageProvider === 'none') {
    pricingNote = `Economy mode uses ₹0.00 verified free text (${decision.textModel}) and reusable catalog assets / FFmpeg motion (no paid image API call needed). Rendering & hosting: ₹0.00.`;
  } else if (decision.imageProvider !== 'none') {
    pricingNote = `${decision.selectionReason} ${
      decision.imagePricingVerified
        ? 'Rate synced from live provider catalog; actual billed charge confirmed on usage response.'
        : 'Rate estimated from provider defaults.'
    } Rendering/hosting cost: ₹0.00.`;
  } else {
    pricingNote =
      'No paid image API key configured right now. Generate sharp Balaji branded ads at ₹0.00, or connect OpenRouter / Gemini in Settings.';
  }

  if (
    pricingAvailable &&
    fullAdCostInr > 0 &&
    metrics.remainingBudgetInr > 0 &&
    fullAdCostInr > metrics.remainingBudgetInr
  ) {
    pricingNote += ` Warning: Estimated spend exceeds monthly remaining budget (₹${metrics.remainingBudgetInr.toFixed(2)}).`;
  }

  return {
    modelSelection: {
      tierLabel: decision.tierLabel,
      textProvider: decision.textProvider,
      textModel: decision.textModel,
      textModelFree: decision.textModelFree,
      imageProvider: decision.imageProvider,
      imageModel: decision.imageModel,
      imageModelFree: decision.imageModelFree,
      audioModel: decision.audioModel,
      videoProvider: decision.videoProvider,
      videoModel: decision.videoModel,
      videoResolution: decision.videoResolution,
      videoAspectRatio: decision.videoAspectRatio,
      videoAudioEnabled: decision.videoAudioEnabled,
      videoCostPerSecUsd: decision.videoPerSecUsd,
      videoPricingKnown: decision.videoPricingAvailable,
      videoPricingBasis: decision.videoPricingBasis,
      videoEngine: decision.videoEngine,
      videoSupportNote: decision.videoSupportNote,
      realisticBlockedReason: decision.realisticBlockedReason,
      selectionReason: decision.selectionReason,
    },
    costEstimate: {
      currency: 'INR',
      pricingAvailable,
      costUnavailableReason,
      estimatedCostUsd,
      planningCostInr,
      freeBrandedCostInr: 0,
      testSceneCostInr,
      fullAdCostInr,
      perSceneCostInr,
      sceneImageCount,
      ttsCostInr,
      renderingHostingCostInr,
      pricingReliability,
      pricingNote,
      remainingBudgetInr: metrics.remainingBudgetInr,
      monthlyBudgetInr: metrics.monthlyBudgetInr,
      withinBudget: pricingAvailable ? fullAdCostInr <= metrics.remainingBudgetInr : false,
      requiresExplicitConsent:
        pricingAvailable && !decision.realisticBlockedReason && (fullAdCostInr > 0 || testSceneCostInr > 0),
    },
  };
}

export async function planAndEstimateCreativeDirector(
  db: StudioDatabase,
  input: {
    format?: DirectorFormatType;
    campaignIdea?: string;
    durationSec?: number;
    styleId?: CreativeArtStyleId;
    tier?: GenerationQualityTier;
    language?: LanguageOption;
    productIds?: string[];
    referenceImageUrls?: string[];
    verifiedOffer?: string;
    videoModel?: string;
    videoResolution?: string;
    videoAspectRatio?: string;
    videoGenerateAudio?: boolean;
  }
): Promise<CreativeDirectorPlan> {
  const format: DirectorFormatType = input.format || 'poster';
  const tier: GenerationQualityTier = input.tier || 'balanced';
  const durationSec =
    format === 'reel'
      ? tier === 'realistic'
        ? Math.max(1, Math.min(30, Number(input.durationSec) || 8))
        : Math.max(10, Math.min(30, Number(input.durationSec) || 20))
      : 0;
  const campaignIdea = (
    input.campaignIdea ||
    (format === 'reel'
      ? `Create a realistic ${durationSec}-second Hinglish advertisement for ${db.brandSettings.storeName} grocery home delivery.`
      : `Create a high-converting grocery advertisement for ${db.brandSettings.storeName} home delivery.`)
  ).trim();

  const language = detectLanguageFromIdea(campaignIdea, input.language);
  const writer = await findModel(db, 'script', choiceForTask(db, 'poster')).catch(() => undefined);
  const objective = inferObjectiveFromIdea(campaignIdea, format);
  const { posterSize, posterFormatType } = resolvePosterGeometry(format);
  const matchedProducts = matchRelevantProducts(db, campaignIdea, input.productIds);
  const hasRefImages = Boolean(input.referenceImageUrls && input.referenceImageUrls.length > 0);
  const imageSourceMode: ImageSourceMode =
    matchedProducts.length > 0 || hasRefImages ? 'hybrid' : 'ai-generated';

  const requestedStyle: CreativeArtStyleId = input.styleId || 'auto';
  const selectedStyleId: ConcreteArtStyleId =
    requestedStyle === 'auto'
      ? selectArtDirectionAuto(campaignIdea, objective, matchedProducts, imageSourceMode)
      : normalizeDesignStyleId(requestedStyle);

  const styleSpec = ART_DIRECTIONS[selectedStyleId];
  const { modelSelection, costEstimate } = await resolveTierModelsAndCost(db, {
    tier,
    format,
    durationSec,
    styleId: requestedStyle,
    videoModel: input.videoModel,
    videoResolution: input.videoResolution,
    videoAspectRatio: input.videoAspectRatio,
    videoGenerateAudio: input.videoGenerateAudio,
    hasReferenceImage: hasRefImages,
    picture: db.modelsByTask?.['poster-picture'] ? await findModel(db, 'image', db.modelsByTask['poster-picture']) : undefined,
  });

  if (writer) {
    Object.assign(modelSelection, { textModel: writer.name, textModelFree: writer.unitInr === 0 });
    // A poster needs far fewer words than a film script.
    costEstimate.planningCostInr = Number((format === 'reel' ? writer.unitInr || 0 : pricedFor(writer, 'poster').unitInr || 0).toFixed(2));
  }

  const promptPair = buildImagePromptForStyle({
    styleId: selectedStyleId,
    brief: campaignIdea,
    imageSourceMode,
    products: matchedProducts,
  });

  const fallbackCopy = buildGroundedFallbackCopy({
    brief: campaignIdea,
    objective,
    language,
    brand: db.brandSettings,
    products: matchedProducts,
    verifiedOffer: '',
  });

  let headline = fallbackCopy.headline;
  let bodyCopy = fallbackCopy.bodyText;
  let ctaText = fallbackCopy.ctaText;
  let caption = `${fallbackCopy.headline} — ${fallbackCopy.bodyText}`;
  let hashtags = ['#BalajiProvisionStore', '#FreshGroceries', '#KiranaHomeDelivery', '#LocalStore'];
  let imagePrompt = promptPair.positivePrompt;
  let campaignName = `${db.brandSettings.storeName} · ${objective}`;
  let coreMessage = `${db.brandSettings.storeName} brings verified fresh groceries to ${db.brandSettings.serviceableAreas[0] || 'your neighborhood'}.`;
  let openingHook = fallbackCopy.headline;
  let targetAudience = `Families & local shoppers in ${db.brandSettings.serviceableAreas.slice(0, 2).join(', ') || 'neighborhood'}`;
  let creativeConcept = `${styleSpec.name} neighborhood grocery spotlight crafted in ${language} with ${db.brandSettings.storeName} orange brand anchors.`;
  let storyline: string | undefined;
  let characters: string[] | undefined;
  let locations: string[] | undefined;
  let musicDirection: string | undefined;
  let voiceoverScript: string | undefined;
  let audioDirection: string | undefined;
  let scenes: CreativeDirectorScenePlan[] | undefined;
  let clarificationQuestions: string[] | undefined;

  if (format === 'reel') {
    const rich = await generateRichVideoDirectorPlanWithGemini(db, {
      description: campaignIdea,
      language,
      durationSec: durationSec || 20,
      styleName: styleSpec.name,
      products: matchedProducts.length > 0 ? matchedProducts : db.products.filter((p) => p.active && p.inStock).slice(0, 3),
      videoModelId: modelSelection.videoModel,
      videoResolution: modelSelection.videoResolution,
      videoAspectRatio: modelSelection.videoAspectRatio,
      videoGenerateAudio: modelSelection.videoAudioEnabled,
    });

    campaignName = rich.campaignName || campaignName;
    coreMessage = rich.coreMessage || coreMessage;
    openingHook = rich.openingHook || rich.headline || headline;
    targetAudience = rich.targetAudience || targetAudience;
    creativeConcept = rich.creativeConcept || creativeConcept;
    headline = rich.headline || headline;
    caption = rich.caption || caption;
    hashtags = rich.hashtags?.length ? rich.hashtags : hashtags;
    ctaText = rich.ctaText || ctaText;
    voiceoverScript = rich.voiceoverScript;
    storyline = rich.storyline;
    characters = rich.characters;
    locations = rich.locations;
    musicDirection = rich.musicDirection;
    audioDirection = rich.audioDirection;
    clarificationQuestions = rich.clarificationQuestions;
    scenes = rich.scenes;
    if (rich.modelUsed && rich.modelUsed !== 'grounded-local-director') {
      modelSelection.textModel = rich.modelUsed;
    } else {
      modelSelection.textModel = 'Plain words, without AI';
      costEstimate.pricingNote += ' The words were not written by AI, because the chosen writer did not answer. Try again, or pick another one.';
    }
  } else {
    // The words come from the writer the owner picked for posters.
    {
      try {
        const aiCopy = await generatePosterCopyWithCreativeDirector(db, {
          brief: campaignIdea,
          objective,
          language,
          artDirection: selectedStyleId,
          products: matchedProducts,
          verifiedOffer: '',
        });
        headline = aiCopy.headline || headline;
        bodyCopy = aiCopy.bodyText || bodyCopy;
        ctaText = aiCopy.ctaText || ctaText;
        if (aiCopy.backgroundPrompt) {
          imagePrompt = `${aiCopy.backgroundPrompt}. ${styleSpec.imagePromptDirectives}`;
        }
        if (aiCopy.modelUsed) modelSelection.textModel = aiCopy.modelUsed;
        caption = `${headline}\n\n${bodyCopy}\n\n${ctaText}`;
      } catch (err) {
        // The plain local words still make a correct poster, but the owner is told why they are plain.
        modelSelection.textModel = 'Plain words, without AI';
        costEstimate.pricingNote += ` The words were not written by AI: ${err instanceof Error ? err.message : 'the model did not answer.'}`;
      }
    }
  }

  const typo = recommendTypographyForStyle(selectedStyleId, language, headline);

  const wantsSpokenDialogue =
    format === 'reel' &&
    (/\b(speak|speaks|spoken|dialogue|voiceover|lip\s*-?sync|talk|bolti|bola)\b|संवाद|बोलती|कहती|डायलॉग/i.test(
      campaignIdea
    ) ||
      Boolean(scenes?.some((s) => s.dialogueLine && s.dialogueLine.length > 6)));

  const requiresExternalAudio =
    format === 'reel' &&
    tier === 'realistic' &&
    wantsSpokenDialogue &&
    !modelSelection.videoAudioEnabled;

  const audioLipSyncNote = requiresExternalAudio
    ? `Selected realistic video model (${modelSelection.videoModel || 'silent'}) will render visual scenes without native spoken audio. Spoken ${language} dialogue/lip-sync requires either switching to a native-audio video model or pairing optional Gemini 3.8 TTS narration (~₹0.08/clip).`
    : undefined;

  const plannedGenerationCount =
    format === 'reel'
      ? tier === 'realistic'
        ? 1
        : Math.max(1, costEstimate.sceneImageCount || 1)
      : Math.max(1, costEstimate.sceneImageCount || 1);

  const combinedVideoPrompt =
    format === 'reel' && scenes && scenes.length > 0
      ? scenes
          .map((s) => `Scene ${s.sceneNumber} (${s.durationSec}s, ${s.emotionalTone || 'warm'}): ${s.videoPrompt || s.visualDescription || s.shotDescription}`)
          .join(' ')
          .slice(0, 1400)
      : imagePrompt;

  const modelSpecificVideoPayload: Record<string, unknown> | undefined =
    format === 'reel'
      ? tier === 'realistic'
        ? {
            endpoint: 'POST /api/v1/videos',
            model: modelSelection.videoModel || null,
            duration: durationSec,
            resolution: modelSelection.videoResolution || '720p',
            aspect_ratio: modelSelection.videoAspectRatio || '9:16',
            generate_audio: Boolean(modelSelection.videoAudioEnabled),
            prompt: combinedVideoPrompt,
          }
        : {
            engine: 'local-ffmpeg-compositor',
            resolution: '1080x1920',
            fps: 30,
            scenesCount: scenes?.length || 0,
            imageModel: modelSelection.imageModel,
            audioModel: modelSelection.audioModel || 'none',
          }
      : undefined;

  const plan: CreativeDirectorPlan = {
    planId: `plan-${crypto.randomUUID().slice(0, 8)}`,
    campaignName,
    format,
    posterSize,
    posterFormatType,
    campaignIdea,
    objective,
    coreMessage,
    openingHook,
    targetAudience,
    language,
    creativeConcept,
    selectedStyleId,
    selectedStyleName: styleSpec.name,
    typographyRecommendation: {
      headlineFont: typo.fontFamily,
      bodyFont: 'DM Sans',
      hindiFont: 'Noto Sans Devanagari',
      reason: typo.rationale,
    },
    headline,
    subheadline: `${db.brandSettings.storeName} · ${db.brandSettings.serviceableAreas[0] || 'Home Delivery'}`,
    bodyCopy,
    caption,
    ctaText,
    hashtags,
    imagePrompt,
    negativePrompt: promptPair.negativePrompt,
    imageSourceMode,
    matchedProductIds: matchedProducts.map((p) => p.id),
    audioDirection,
    musicDirection,
    locations,
    characters,
    storyline,
    voiceoverScript,
    scenes,
    durationSec,
    tier,
    storyboardApproved: false,
    clarificationQuestions,
    plannedGenerationCount,
    requiresExternalAudio,
    audioLipSyncNote,
    modelSpecificVideoPayload,
    modelSelection,
    costEstimate,
    directorHistory: [
      {
        id: `dm-${crypto.randomUUID().slice(0, 6)}`,
        role: 'owner',
        text: campaignIdea,
        timestamp: new Date().toISOString(),
      },
    ],
    createdAt: new Date().toISOString(),
  };

  // Run mandatory Zero-Paid-Call Preflight Validator BEFORE returning Stage A Storyboard Plan
  const preflight = runPreflightValidation(db, plan, { verifiedOffer: input.verifiedOffer });
  const costMsg =
    plan.costEstimate.pricingAvailable === false
      ? 'Pricing: Not available'
      : `Est. full ad cost ₹${plan.costEstimate.fullAdCostInr.toFixed(2)}`;
  plan.directorHistory!.push({
    id: `dm-${crypto.randomUUID().slice(0, 6)}`,
    role: 'director',
    text: preflight.passed
      ? `Prepared Stage A storyboard (${plan.selectedStyleName}) · Preflight checks passed. ${costMsg}. Review or approve before spending credits.`
      : `Prepared Stage A plan with ${preflight.blockingReasons.length} preflight blocker(s): ${preflight.blockingReasons[0]}`,
    timestamp: new Date().toISOString(),
    actionsTaken: preflight.autoRepairs,
    costDeltaInr: 0,
  });

  recentPlans.set(plan.planId, plan);
  if (recentPlans.size > 40) {
    const firstKey = recentPlans.keys().next().value;
    if (firstKey) recentPlans.delete(firstKey);
  }

  return plan;
}

export async function executeCreativeDirectorPlan(
  db: StudioDatabase,
  actor: { name: string; role: string },
  params: {
    plan?: CreativeDirectorPlan;
    planId?: string;
    executionMode: 'free-branded' | 'test-scene' | 'full';
    confirmPaidUsage?: boolean;
    referenceImageUrls?: string[];
  }
): Promise<{
  poster?: PosterDesign;
  reel?: ReelProject;
  campaign?: CampaignRecord;
  trackingLink?: TrackingLink;
  plan: CreativeDirectorPlan;
  actualCostInr: number;
  estimatedCostInr: number;
  notice?: string;
}> {
  const plan = params.plan || (params.planId ? recentPlans.get(params.planId) : undefined);
  if (!plan) {
    const err = new Error('Creative Director plan expired or missing. Generate plan preview first.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 400;
    throw err;
  }

  // CRITICAL: Run mandatory Pre-Generation Quality Gate before any paid generation
  const isPaidExecution = params.executionMode === 'test-scene' || params.executionMode === 'full';
  const expectedEstCost =
    params.executionMode === 'free-branded'
      ? 0
      : params.executionMode === 'test-scene'
        ? plan.costEstimate.testSceneCostInr
        : plan.costEstimate.fullAdCostInr;

  const preflight = runPreflightValidation(db, plan);
  // In free-branded mode, ignore paid-model realistic blocker only if user didn't pick realistic, otherwise block critical claim/brand/capability blockers
  const claimOrProductBlockers = preflight.blockingReasons.filter((r) => !/Exceeds|budget|limit/i.test(r));
  if (!preflight.passed && (isPaidExecution || claimOrProductBlockers.length > 0)) {
    const firstErr = preflight.blockingReasons[0] || 'Pre-generation quality check failed.';
    const err = new Error(firstErr) as Error & {
      code?: string;
      statusCode?: number;
      preflightReport?: unknown;
      suggestedModels?: string[];
    };
    err.code = plan.modelSelection.realisticBlockedReason
      ? 'REALISTIC_VIDEO_UNAVAILABLE'
      : 'PREFLIGHT_BLOCKED';
    err.statusCode = 422;
    err.preflightReport = preflight;
    if (plan.modelSelection.realisticBlockedReason) {
      err.suggestedModels = ['balanced (FFmpeg Motion Video)', 'economy (₹0 Motion Video)'];
    }
    throw err;
  }

  // Hard backend budget + per-ad/per-scene cap + consent guard: never send paid AI calls without explicit approval
  if (isPaidExecution && expectedEstCost > 0) {
    const budgetGuard = checkBudgetAndLimits(db, {
      estimatedAdCostInr: expectedEstCost,
      estimatedSceneCostInr: plan.costEstimate.perSceneCostInr,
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

    if (!params.confirmPaidUsage) {
      const err = new Error(
        `Paid AI generation requires explicit cost approval (Estimated: ₹${expectedEstCost.toFixed(2)}). Approve cost before generating.`
      ) as Error & { code?: string; statusCode?: number };
      err.code = 'CONSENT_REQUIRED';
      err.statusCode = 402;
      throw err;
    }
  }

  const selectedProducts = db.products.filter((p) => plan.matchedProductIds.includes(p.id));
  const refUrls = [
    ...(params.referenceImageUrls || []),
    ...selectedProducts.map((p) => p.imageUrl).filter(Boolean),
  ].slice(0, 3);

  let actualCostInr = 0;
  let notice: string | undefined;

  // ==============================
  // CASE A: REEL / VIDEO COMMERCIAL
  // ==============================
  if (plan.format === 'reel') {
    const reelId = `reel-${crypto.randomUUID().slice(0, 8)}`;
    const styleKey = normalizeDesignStyleId(plan.selectedStyleId);
    const fallbackReelStyle = selectReelVisualStyleAuto(plan.campaignIdea, plan.objective, selectedProducts);
    const styleSpec = REEL_VISUAL_STYLES[styleKey] || REEL_VISUAL_STYLES[fallbackReelStyle];
    const planScenes = plan.scenes || [];

    const builtScenes: ReelScene[] = planScenes.map((sp, idx) => {
      const prod = selectedProducts.find((p) => p.id === sp.productId) || selectedProducts[idx % Math.max(1, selectedProducts.length)];
      return {
        id: `sc-${idx + 1}-${crypto.randomUUID().slice(0, 4)}`,
        order: idx + 1,
        title: sp.title,
        sceneType: sp.sceneType,
        overlayText: sp.onScreenText,
        subText: plan.subheadline,
        subtitleText: sp.subtitleText,
        voiceoverSegment: sp.dialogueLine,
        badgeText: prod ? `₹${prod.price}/${prod.unit}` : 'BALAJI STORE',
        durationSec: sp.durationSec,
        transition: sp.transition,
        motionEffect: sp.motionEffect,
        particlesEnabled: idx % 2 === 0,
        bgColor: styleSpec.bgPrimary || '#171717',
        accentColor: styleSpec.accentColor || '#F97316',
        showPodium: idx === 1 || idx === 4,
        productId: prod?.id,
        mediaUrl: prod?.imageUrl,
      };
    });

    // --------------------------------------------------------------
    // REALISTIC AI REEL -> OPENROUTER LIVE GENERATIVE VIDEO API ONLY
    // Never substitutes an FFmpeg image slideshow!
    // --------------------------------------------------------------
    if (plan.tier === 'realistic') {
      if (params.executionMode === 'free-branded') {
        const err = new Error(
          'Realistic AI Reel mode requires a paid generative video API model and never substitutes an FFmpeg image slideshow. Switch to Balanced or Economy if you want a ₹0 FFmpeg motion video.'
        ) as Error & { code?: string; statusCode?: number };
        err.code = 'REALISTIC_VIDEO_UNAVAILABLE';
        err.statusCode = 422;
        throw err;
      }

      if (!params.confirmPaidUsage) {
        const err = new Error(
          `Explicit owner approval is required before submitting Realistic AI Video (Est. ₹${plan.costEstimate.fullAdCostInr.toFixed(2)}).`
        ) as Error & { code?: string; statusCode?: number };
        err.code = 'CONSENT_REQUIRED';
        err.statusCode = 402;
        throw err;
      }

      const selectedModelId = plan.modelSelection.videoModel;
      if (!selectedModelId || plan.modelSelection.videoProvider !== 'openrouter') {
        const err = new Error(
          plan.modelSelection.realisticBlockedReason || 'No valid OpenRouter video model configured.'
        ) as Error & { code?: string; statusCode?: number };
        err.code = 'REALISTIC_VIDEO_UNAVAILABLE';
        err.statusCode = 422;
        throw err;
      }

      const videoRes = plan.modelSelection.videoResolution || '720p';
      const videoRatio = plan.modelSelection.videoAspectRatio || '9:16';
      const videoAudio = Boolean(plan.modelSelection.videoAudioEnabled);

      const prodSummary =
        selectedProducts.length > 0
          ? `Featuring genuine store items: ${selectedProducts.map((p) => p.name).join(', ')}.`
          : '';
      const refinedBeatSummary = (plan.scenes || [])
        .map(
          (sc) =>
            `Scene ${sc.sceneNumber} (${sc.durationSec}s, ${sc.emotionalTone || 'warm'}): ${
              sc.videoPrompt || sc.visualDescription || sc.shotDescription
            } ${sc.dialogueLine ? `Dialogue: "${sc.dialogueLine}"` : ''}`
        )
        .join(' ');
      const cinematicPrompt = [
        `Realistic commercial in India for ${db.brandSettings.storeName} (${plan.selectedStyleName} mood).`,
        plan.campaignIdea,
        plan.characters?.length ? `Characters: ${plan.characters.join('; ')}.` : '',
        prodSummary,
        refinedBeatSummary,
        videoAudio
          ? `Natural ${plan.language} spoken dialogue & store ambiance: ${plan.voiceoverScript || plan.caption}.`
          : 'Crisp natural lighting, photorealistic textures, authentic Indian kitchen & storefront atmosphere, smooth cinematic camera movement.',
      ]
        .filter(Boolean)
        .join(' ')
        .slice(0, 1400);

      const videoJob = await submitOpenRouterVideoJob(db, {
        modelId: selectedModelId,
        prompt: cinematicPrompt,
        durationSec: plan.durationSec || 8,
        resolution: videoRes,
        aspectRatio: videoRatio,
        generateAudio: videoAudio,
        referenceImageUrls: params.referenceImageUrls,
        confirmPaidUsage: true,
        idempotencyKey: plan.planId,
      });

      const reel: ReelProject = {
        id: reelId,
        campaignType: plan.objective,
        title: `${plan.objective} (${plan.language} ${plan.durationSec}s Realistic AI)`,
        briefPrompt: plan.campaignIdea,
        visualStyle: styleKey,
        resolvedVisualStyle: styleKey,
        hookLine: plan.headline,
        voiceoverScript: plan.voiceoverScript || plan.caption,
        caption: plan.caption,
        hashtags: plan.hashtags,
        language: plan.language,
        aspectRatio: videoRatio,
        resolution:
          videoRes === '1080p' || videoRes === '1080x1920' || videoRes === '1920x1080'
            ? '1080x1920'
            : videoRes === '480p'
              ? '540x960'
              : '720x1280',
        fps: 30,
        audioTrackName: videoAudio ? `${videoJob.modelUsed} Native Audio` : 'Silent Native Video',
        musicTrackId: 'none',
        enableSfx: false,
        enableVoiceoverTts: false,
        includeEndCard: false,
        endCardHeadline: db.brandSettings.storeName,
        endCardCta: plan.ctaText,
        scenes: builtScenes,
        renderStatus: 'RENDERING',
        renderProgress: videoJob.status === 'processing' ? 40 : 15,
        renderStage: 'encoding',
        renderStageMessage: `OpenRouter generating video (${videoJob.modelUsed} · job ${videoJob.jobId})...`,
        videoProvider: 'openrouter',
        videoModel: videoJob.modelUsed,
        videoResolution: videoRes,
        videoGenerateAudio: videoAudio,
        videoJobId: videoJob.jobId,
        videoPollingUrl: videoJob.pollingUrl,
        videoJobStatus: videoJob.status,
        videoJobCreatedAt: new Date().toISOString(),
        videoEstimatedCostUsd: videoJob.estimatedCostUsd,
        videoEstimatedCostInr: videoJob.estimatedCostInr,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      reel.subtitleTimings = computeSubtitleTimeline(reel);
      reel.directorHistory = [...(plan.directorHistory || [])];

      await auditGeneratedReel(db, reel, {
        estimatedCostInr: videoJob.estimatedCostInr,
        actualCostInr: 0,
        campaignObjective: plan.objective,
      });

      db.reels.unshift(reel);
      appendAuditLog(db, {
        actor: actor.name,
        role: actor.role,
        action: 'OPENROUTER_VIDEO_JOB_SUBMITTED',
        details: `Submitted OpenRouter video job ${videoJob.jobId} (${videoJob.modelUsed}, ${plan.durationSec}s ${videoRes} ${videoRatio}, Est. ₹${videoJob.estimatedCostInr.toFixed(2)}).`,
      });

      return {
        reel,
        plan,
        actualCostInr: 0,
        estimatedCostInr: videoJob.estimatedCostInr,
        notice: `OpenRouter video job ${videoJob.jobId} submitted (${videoJob.modelUsed}). Live status is polling automatically.`,
      };
    }

    // Generate requested paid scene artwork (1 scene for 'test-scene', or up to sceneImageCount for 'full')
    if (isPaidExecution && plan.modelSelection.imageProvider !== 'none' && builtScenes.length > 0) {
      const maxScenesToPaint =
        params.executionMode === 'test-scene'
          ? 1
          : Math.min(builtScenes.length, Math.max(1, plan.costEstimate.sceneImageCount));

      for (let i = 0; i < maxScenesToPaint; i++) {
        const sp = planScenes[i];
        const aspectRatio: '9:16' = '9:16';
        try {
          const imgRes = await makeAdPicture(db, {
            prompt: sp?.visualPrompt || plan.imagePrompt,
            negativePrompt: plan.negativePrompt,
            aspectRatio,
            sizeStr: '1080x1920',
            provider: plan.modelSelection.imageProvider,
            model: plan.modelSelection.imageModel !== 'none' ? plan.modelSelection.imageModel : undefined,
            referenceImageUrls: refUrls,
            confirmPaidUsage: true,
          });
          builtScenes[i].backdropImageUrl = imgRes.publicUrl || imgRes.dataUrl;
          actualCostInr += imgRes.usage?.estimatedCostInr ?? 0;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Scene backdrop failed.';
          notice = notice ? `${notice} · Scene ${i + 1}: ${msg}` : `Scene ${i + 1}: ${msg}`;
        }
      }
    }

    const reel: ReelProject = {
      id: reelId,
      campaignType: plan.objective,
      title: `${plan.objective} (${plan.language} ${plan.durationSec}s)`,
      briefPrompt: plan.campaignIdea,
      visualStyle: styleKey,
      resolvedVisualStyle: styleKey,
      hookLine: plan.headline,
      voiceoverScript: plan.voiceoverScript || plan.caption,
      caption: plan.caption,
      hashtags: plan.hashtags,
      language: plan.language,
      aspectRatio: '9:16',
      resolution: params.executionMode === 'test-scene' ? '540x960' : '1080x1920',
      fps: 30,
      audioTrackName: 'Upbeat Quick-Commerce Groove (122 BPM)',
      musicTrackId: 'upbeat-quick-commerce',
      enableSfx: true,
      enableVoiceoverTts: isGeminiApiKeyConfigured() && params.executionMode !== 'free-branded',
      voiceName: 'Kore',
      includeEndCard: true,
      endCardHeadline: db.brandSettings.storeName,
      endCardCta: plan.ctaText,
      scenes: builtScenes,
      renderStatus: 'DRAFT',
      renderProgress: 0,
      renderStage: 'planning',
      renderStageMessage: 'Created by AI Creative Director',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    reel.subtitleTimings = computeSubtitleTimeline(reel);

    // Optional real Gemini TTS WAV voiceover when running test-scene or full
    if (reel.enableVoiceoverTts && reel.voiceoverScript) {
      const tts = await generateReelVoiceoverWithGeminiTts(db, reel.id, reel.voiceoverScript, {
        language: reel.language,
        voiceName: reel.voiceName,
      });
      if (tts.ok && tts.publicUrl) {
        reel.voiceoverAudioUrl = tts.publicUrl;
        reel.voiceoverDurationSec = tts.durationSec;
        actualCostInr += tts.usage?.estimatedCostInr ?? 0;
      }
    }

    // Also render real playable MP4 when full advertisement is requested (or test-scene preview!)
    if (params.executionMode === 'full' || params.executionMode === 'free-branded') {
      try {
        const rendered = await renderReelToMp4(reel, db.brandSettings, undefined, db.supabaseConfig, db.products);
        if (rendered.ok && rendered.publicUrl) {
          reel.renderedVideoUrl = rendered.publicUrl;
          reel.fileSizeBytes = rendered.fileSizeBytes;
          reel.durationActualSec = rendered.durationActualSec;
          reel.renderStatus = 'READY';
          reel.renderProgress = 100;
          reel.renderStage = 'completed';
          reel.renderStageMessage = 'Ready to preview & download MP4';
        } else if (rendered.error) {
          reel.renderStatus = 'DRAFT';
          notice = notice ? `${notice} · ${rendered.error}` : rendered.error;
        }
      } catch (renderErr) {
        reel.renderStatus = 'DRAFT';
        notice = notice
          ? `${notice} · MP4 render deferred (${renderErr instanceof Error ? renderErr.message : 'FFmpeg error'}).`
          : 'Storyboard created. Click Render MP4 in editor if video needs re-encoding.';
      }
    }

    reel.directorHistory = [...(plan.directorHistory || [])];
    await auditGeneratedReel(db, reel, {
      estimatedCostInr: expectedEstCost,
      actualCostInr: Number(actualCostInr.toFixed(2)),
      campaignObjective: plan.objective,
    });

    db.reels.unshift(reel);
    appendAuditLog(db, {
      actor: actor.name,
      role: actor.role,
      action: 'CREATIVE_DIRECTOR_REEL_EXECUTED',
      details: `Executed ${params.executionMode} for Reel "${reel.title}" (Est. ₹${expectedEstCost.toFixed(2)}, Actual ₹${actualCostInr.toFixed(2)}).`,
    });

    return {
      reel,
      plan,
      actualCostInr: Number(actualCostInr.toFixed(2)),
      estimatedCostInr: expectedEstCost,
      notice,
    };
  }

  // ==============================
  // CASE B: POSTER / PRODUCT AD / STORY / CAROUSEL / OTHER
  // ==============================
  let backdropUrl: string | undefined;
  let supabasePublicUrl: string | undefined;
  let supabaseStoragePath: string | undefined;
  let imageModelUsed: string | undefined;
  let providerUsed: 'openrouter' | 'qwen' | 'gemini' | undefined;
  let cacheHit = false;

  if (isPaidExecution && plan.modelSelection.imageProvider !== 'none') {
    const aspectRatio: '1:1' | '3:4' | '9:16' | '16:9' =
      plan.posterSize === '1080x1350'
        ? '3:4'
        : plan.posterSize === '1080x1920'
          ? '9:16'
          : plan.posterSize === '1200x628' || plan.posterSize === '1920x1080'
            ? '16:9'
            : '1:1';
    try {
      const bg = await makeAdPicture(db, {
        prompt: plan.imagePrompt,
        negativePrompt: plan.negativePrompt,
        aspectRatio,
        sizeStr: plan.posterSize,
        provider: plan.modelSelection.imageProvider,
        model: plan.modelSelection.imageModel !== 'none' ? plan.modelSelection.imageModel : undefined,
        referenceImageUrls: refUrls,
        confirmPaidUsage: true,
      });
      backdropUrl = bg.publicUrl || bg.dataUrl;
      supabasePublicUrl = bg.supabasePublicUrl;
      supabaseStoragePath = bg.supabaseStoragePath;
      imageModelUsed = bg.modelUsed;
      providerUsed = bg.providerUsed;
      cacheHit = bg.cacheHit;
      actualCostInr += bg.usage?.estimatedCostInr ?? 0;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI visual generation fell back to branded layout.';
      notice = msg;
    }
  }

  const campaignId = `camp-${crypto.randomUUID().slice(0, 8)}`;
  const posterId = `poster-${crypto.randomUUID().slice(0, 8)}`;

  const { poster } = buildArtDirectedPoster({
    id: posterId,
    campaignId,
    title: `${plan.objective} · ${plan.selectedStyleName}`,
    artDirection: plan.selectedStyleId,
    imageSourceMode: plan.imageSourceMode,
    formatType: inferFormatTypeFromSize(plan.posterSize, plan.posterFormatType),
    size: plan.posterSize,
    language: plan.language,
    brief: plan.campaignIdea,
    brand: db.brandSettings,
    products: selectedProducts,
    headline: plan.headline,
    bodyText: plan.bodyCopy,
    offerLabel: '',
    ctaText: plan.ctaText,
    backgroundImageUrl: backdropUrl,
    supabasePublicUrl,
    supabaseStoragePath,
    aiProvider: providerUsed,
      modelInfo: {
      mode: backdropUrl
        ? plan.imageSourceMode === 'ai-generated'
          ? 'ai-generated'
          : 'ai-assisted'
        : 'template-free',
      aiProvider: providerUsed,
      textModel: plan.modelSelection.textModel,
      imageModel: imageModelUsed,
      imagePrompt: plan.imagePrompt,
      plannedCostInr: expectedEstCost,
      estimatedCostInr: Number(actualCostInr.toFixed(4)),
      cacheHit,
      generationStatus: notice ? 'FALLBACK' : 'COMPLETED',
    },
  });
  poster.directorHistory = [...(plan.directorHistory || [])];
  auditGeneratedPoster(db, poster, {
    estimatedCostInr: expectedEstCost,
    actualCostInr: Number(actualCostInr.toFixed(2)),
    campaignObjective: plan.objective,
  });

  const slug = `${plan.objective.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 22)}-${crypto
    .randomUUID()
    .slice(0, 4)}`;

  const targetPlatforms: PlatformId[] = ['instagram', 'facebook'];
  const priceSnapshot: Record<string, number> = {};
  for (const p of selectedProducts) {
    priceSnapshot[p.id] = p.price;
  }

  const campaign: CampaignRecord = {
    id: campaignId,
    title: `${plan.objective} (${plan.language})`,
    objective: plan.objective,
    platform: 'instagram',
    targetPlatforms,
    targetAudience: plan.targetAudience,
    language: plan.language,
    tone: 'Warm, trustworthy, neighborhood friendly',
    deliveryArea: db.brandSettings.serviceableAreas.join(', '),
    style: plan.selectedStyleName,
    format: plan.posterFormatType,
    productIds: selectedProducts.map((p) => p.id),
    productPriceSnapshot: priceSnapshot,
    verifiedOffer: '',
    generatedContent: {
      headline: plan.headline,
      caption: plan.caption,
      hashtags: plan.hashtags,
      callToAction: plan.ctaText,
      creativeDescription: plan.creativeConcept,
      visualLayoutRecommendation: `${plan.selectedStyleName} (${plan.typographyRecommendation.headlineFont})`,
      imageGenerationPrompt: plan.imagePrompt,
      suggestedSchedule: '7:00 PM IST',
      alternatives: [],
    },
    posterId,
    state: 'GENERATED',
    versionHash: '',
    timezone: db.brandSettings.timezone || 'Asia/Kolkata',
    trackingSlug: slug,
    isDemo: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    auditTrail: [],
  };
  recomputeCampaignHash(db, campaign);

  const trackingLink: TrackingLink = {
    id: `trk-${crypto.randomUUID().slice(0, 8)}`,
    slug,
    campaignId,
    platform: 'instagram',
    creativeId: posterId,
    destinationUrl: db.brandSettings.customerOrderingUrl || 'https://order.balajiprovision.in',
    utmSource: 'instagram',
    utmMedium: 'social_post',
    utmCampaign: slug,
    clicks: 0,
    verifiedOrders: 0,
    attributedRevenueInr: 0,
    createdAt: new Date().toISOString(),
  };

  db.posters.unshift(poster);
  db.campaigns.unshift(campaign);
  db.trackingLinks.unshift(trackingLink);
  if (db.supabaseConfig.connectionStatus === 'CONNECTED') {
    void saveCreativeToSupabase(db.supabaseConfig, poster);
  }

  appendAuditLog(
    db,
    {
      actor: actor.name,
      role: actor.role,
      action: 'CREATIVE_DIRECTOR_AD_CREATED',
      details: `Executed ${params.executionMode} for "${poster.title}" (Est. ₹${expectedEstCost.toFixed(2)}, Actual ₹${actualCostInr.toFixed(2)}).`,
      versionHash: poster.versionHash,
    },
    campaign
  );

  return {
    poster,
    campaign,
    trackingLink,
    plan,
    actualCostInr: Number(actualCostInr.toFixed(2)),
    estimatedCostInr: expectedEstCost,
    notice,
  };
}
