import {
  DEFAULT_QWEN_IMAGE_MODEL,
  generateQwenImage,
  isQwenApiKeyConfigured,
  verifyQwenConnection,
} from './alibabaQwenProvider.ts';
import {
  checkBudgetAndLimits,
  generatePosterBackgroundWithGemini,
  getModelAvailabilityReport,
} from './geminiService.ts';
import {
  DEFAULT_OPENROUTER_QWEN_MODEL,
  DEFAULT_OPENROUTER_QWEN_PRICE_USD,
  fetchOpenRouterImageModels,
  generateOpenRouterImage,
  getOpenRouterKeyFormatStatus,
  isOpenRouterApiKeyConfigured,
  resetOpenRouterConnectionState,
  verifyOpenRouterConnection,
} from './openrouterProvider.ts';
import type { AiImageProviderId, AiUsageRecord, StudioDatabase } from './types.ts';

export function isGeminiApiKeyConfigured(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

export function isOpenRouterConfigured(): boolean {
  return isOpenRouterApiKeyConfigured();
}

export function getCostDashboardMetrics(db: StudioDatabase) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const monthStr = new Date().toISOString().slice(0, 7);
  const monthRecords = db.aiUsage.filter((u) => u.timestamp.startsWith(monthStr));

  const monthSpendInr = Number(monthRecords.reduce((s, u) => s + u.estimatedCostInr, 0).toFixed(2));
  const monthSpendUsd = Number(monthRecords.reduce((s, u) => s + u.estimatedCostUsd, 0).toFixed(4));
  const todaySpendInr = Number(
    db.aiUsage
      .filter((u) => u.timestamp.startsWith(todayStr))
      .reduce((s, u) => s + u.estimatedCostInr, 0)
      .toFixed(2)
  );
  const dailyBudgetInr = Number(db.brandSettings.dailyBudgetInr) || 250;
  const monthlyBudgetInr = Number(db.brandSettings.monthlyBudgetInr) || 1500;
  const maxCostPerAdInr = Number(db.brandSettings.maxCostPerAdInr) || 50;
  const maxCostPerSceneInr = Number(db.brandSettings.maxCostPerSceneInr) || 15;
  const maxPaidRetries = Number(db.brandSettings.maxPaidRetries ?? 0);
  const remainingBudgetInr = Number(Math.max(0, monthlyBudgetInr - monthSpendInr).toFixed(2));
  const budgetUsedPct = monthlyBudgetInr > 0 ? Math.min(100, Math.round((monthSpendInr / monthlyBudgetInr) * 100)) : 0;

  const imagesGeneratedThisMonth = monthRecords.filter(
    (u) => u.operation === 'poster_image' && u.status !== 'FAILED'
  ).length;
  const todayImagesCount = db.aiUsage.filter(
    (u) => u.timestamp.startsWith(todayStr) && u.operation === 'poster_image' && u.status !== 'FAILED'
  ).length;
  const failedRequestsThisMonth = monthRecords.filter(
    (u) => u.status === 'FAILED' || u.status === 'UNCERTAIN'
  ).length;
  const regenerationSpendInr = Number(
    monthRecords
      .filter((u) => u.isRegeneration || u.operation === 'element_regen')
      .reduce((s, u) => s + u.estimatedCostInr, 0)
      .toFixed(2)
  );
  const plannedTotalInr = Number(
    monthRecords
      .reduce((s, u) => s + (u.plannedEstimatedCostInr ?? u.estimatedCostInr), 0)
      .toFixed(2)
  );
  const actualTotalInr = monthSpendInr;

  const inrRate = Number(db.brandSettings.usdToInrRate) || 85;
  const estPerImageUsd =
    Number(db.brandSettings.openRouterPricePerImageUsd) || DEFAULT_OPENROUTER_QWEN_PRICE_USD;
  const estPerImageInr = Number((estPerImageUsd * inrRate).toFixed(2));

  const openRouterStats = db.providerStats?.openrouter;
  const warningThreshold = Number(db.brandSettings.costWarningThresholdPct) || 80;

  return {
    monthSpendInr,
    monthSpendUsd,
    todaySpendInr,
    dailyBudgetInr,
    monthlyBudgetInr,
    maxCostPerAdInr,
    maxCostPerSceneInr,
    maxPaidRetries,
    remainingBudgetInr,
    budgetUsedPct,
    budgetWarningReached: budgetUsedPct >= warningThreshold,
    budgetExhausted: monthSpendInr >= monthlyBudgetInr,
    imagesGeneratedThisMonth,
    todayImagesCount,
    maxDailyJobs: db.brandSettings.maxDailyJobs,
    maxImagesPerGeneration: db.brandSettings.maxImagesPerGeneration || 1,
    failedRequestsThisMonth,
    regenerationSpendInr,
    plannedTotalInr,
    actualTotalInr,
    estimatedCostPerImageUsd: estPerImageUsd,
    estimatedCostPerImageInr: estPerImageInr,
    openRouterBalanceUsd: openRouterStats?.creditBalanceUsd ?? openRouterStats?.keyLimitRemainingUsd ?? null,
    openRouterKeyLimitUsd: openRouterStats?.keyLimitUsd ?? null,
    openRouterMonthlyUsd: openRouterStats?.keyUsageMonthlyUsd ?? null,
  };
}

export function getProviderOverviewReport(db: StudioDatabase) {
  const geminiReport = getModelAvailabilityReport(db);
  const qwenKey = isQwenApiKeyConfigured();
  const openRouterKey = isOpenRouterApiKeyConfigured();
  const openRouterKeyStatus = getOpenRouterKeyFormatStatus();
  const inrRate = Number(db.brandSettings.usdToInrRate) || 85;

  const orModelId = db.brandSettings.openRouterModel || DEFAULT_OPENROUTER_QWEN_MODEL;
  const orCostUsd = Number(db.brandSettings.openRouterPricePerImageUsd) || DEFAULT_OPENROUTER_QWEN_PRICE_USD;
  const orCostInr = Number((orCostUsd * inrRate).toFixed(2));

  const openRouterModelEntry = {
    id: orModelId,
    label: `OpenRouter Qwen Image (${orModelId})`,
    modality: 'image' as const,
    tier: 'paid-key-required' as const,
    available: openRouterKey,
    consentEnabled: Boolean(db.brandSettings.enablePaidImageGen),
    estimatedCostInr: orCostInr,
    notes: `Primary low-cost OpenRouter endpoint ($${orCostUsd.toFixed(4)}/img · ~₹${orCostInr.toFixed(2)}).`,
  };

  const dashCostUsd = Number(db.brandSettings.qwenPricePerImageUsd) || DEFAULT_OPENROUTER_QWEN_PRICE_USD;
  const dashCostInr = Number((dashCostUsd * inrRate).toFixed(2));

  const dashQwenEntry = {
    id: db.brandSettings.qwenModel || DEFAULT_QWEN_IMAGE_MODEL,
    label: `Alibaba DashScope Direct (${db.brandSettings.qwenModel || DEFAULT_QWEN_IMAGE_MODEL})`,
    modality: 'image' as const,
    tier: 'paid-key-required' as const,
    available: qwenKey,
    consentEnabled: Boolean(db.brandSettings.enablePaidImageGen),
    estimatedCostInr: dashCostInr,
    notes: `Direct Model Studio fallback ($${dashCostUsd.toFixed(4)}/img · Region: ${db.brandSettings.dashscopeRegion || 'intl'}).`,
  };

  return {
    ...geminiReport,
    qwenKeyPresent: qwenKey,
    openRouterKeyPresent: openRouterKey,
    openRouterKeyStatus,
    preferredImageProvider: db.brandSettings.preferredImageProvider || 'auto',
    providerStats: db.providerStats || {},
    costDashboard: getCostDashboardMetrics(db),
    models: [openRouterModelEntry, dashQwenEntry, ...geminiReport.models],
  };
}

export function resolveEffectiveImageProvider(
  db: StudioDatabase,
  requestedProvider?: AiImageProviderId
): 'openrouter' | 'qwen' | 'gemini' {
  const pref =
    requestedProvider && requestedProvider !== 'auto'
      ? requestedProvider
      : db.brandSettings.preferredImageProvider || 'auto';

  if (pref === 'openrouter') return 'openrouter';
  if (pref === 'qwen') return 'qwen';
  if (pref === 'gemini') return 'gemini';

  // Auto Smart Router: valid OpenRouter sk-or- key first, then Direct DashScope, then Gemini
  if (isOpenRouterApiKeyConfigured()) return 'openrouter';
  if (isQwenApiKeyConfigured()) return 'qwen';
  if (isGeminiApiKeyConfigured()) return 'gemini';
  return 'openrouter';
}

export async function generateAdImageUnified(
  db: StudioDatabase,
  params: {
    prompt: string;
    negativePrompt?: string;
    aspectRatio: '1:1' | '3:4' | '9:16' | '16:9';
    sizeStr?: string;
    provider?: AiImageProviderId;
    model?: string;
    referenceImageUrls?: string[];
    confirmPaidUsage?: boolean;
    skipCache?: boolean;
    isRegeneration?: boolean;
    campaignId?: string;
  }
): Promise<{
  dataUrl: string;
  publicUrl?: string;
  supabasePublicUrl?: string;
  supabaseStoragePath?: string;
  modelUsed: string;
  providerUsed: 'openrouter' | 'qwen' | 'gemini';
  cacheHit: boolean;
  usage?: AiUsageRecord;
}> {
  const inrRate = Number(db.brandSettings.usdToInrRate) || 85;
  const estPerSceneInr =
    Number((db.brandSettings.openRouterPricePerImageUsd || DEFAULT_OPENROUTER_QWEN_PRICE_USD) * inrRate) || 1.6;
  const guard = checkBudgetAndLimits(db, {
    estimatedAdCostInr: estPerSceneInr,
    estimatedSceneCostInr: estPerSceneInr,
    isPaidRequest: true,
  });
  if (!guard.allowed) {
    const err = new Error(guard.reason || 'Spending limit reached.') as Error & { code?: string };
    err.code = guard.code || 'BUDGET_EXCEEDED';
    throw err;
  }

  const chosenProvider = resolveEffectiveImageProvider(db, params.provider);

  if (chosenProvider === 'openrouter') {
    const orRes = await generateOpenRouterImage(db, {
      prompt: params.prompt,
      aspectOrSize: params.sizeStr || params.aspectRatio,
      modelOverride:
        params.model && params.model.includes('/') ? params.model : db.brandSettings.openRouterModel,
      referenceImageUrls: params.referenceImageUrls,
      confirmPaidUsage: params.confirmPaidUsage,
      skipCache: params.skipCache,
      isRegeneration: params.isRegeneration,
      campaignId: params.campaignId,
    });
    return {
      dataUrl: orRes.dataUrl,
      publicUrl: orRes.publicUrl,
      supabasePublicUrl: orRes.supabasePublicUrl,
      supabaseStoragePath: orRes.supabaseStoragePath,
      modelUsed: orRes.modelUsed,
      providerUsed: 'openrouter',
      cacheHit: orRes.cacheHit,
      usage: orRes.usage,
    };
  }

  if (chosenProvider === 'qwen') {
    const qRes = await generateQwenImage(db, {
      prompt: params.prompt,
      negativePrompt: params.negativePrompt,
      aspectOrSize: params.sizeStr || params.aspectRatio,
      modelOverride:
        params.model && params.model.includes('qwen') && !params.model.includes('/')
          ? params.model
          : db.brandSettings.qwenModel,
      confirmPaidUsage: params.confirmPaidUsage,
      skipCache: params.skipCache,
      campaignId: params.campaignId,
    });
    return {
      dataUrl: qRes.dataUrl,
      publicUrl: qRes.publicUrl,
      supabasePublicUrl: qRes.supabasePublicUrl,
      modelUsed: qRes.modelUsed,
      providerUsed: 'qwen',
      cacheHit: qRes.cacheHit,
      usage: qRes.usage,
    };
  }

  const geminiAspect: '1:1' | '3:4' | '9:16' =
    params.aspectRatio === '16:9' ? '1:1' : params.aspectRatio;

  const gRes = await generatePosterBackgroundWithGemini(
    db,
    params.prompt,
    geminiAspect,
    params.model && !params.model.includes('qwen') ? params.model : db.brandSettings.imageModel,
    { confirmPaidUsage: params.confirmPaidUsage, skipCache: params.skipCache }
  );

  db.providerStats = db.providerStats || {};
  const gCur = db.providerStats.gemini || { successCount: 0, failureCount: 0, totalEstimatedCostInr: 0 };
  db.providerStats.gemini = {
    successCount: gCur.successCount + 1,
    failureCount: gCur.failureCount,
    totalEstimatedCostInr: Number((gCur.totalEstimatedCostInr + (gRes.usage?.estimatedCostInr || 0)).toFixed(4)),
    lastVerifiedAt: new Date().toISOString(),
    lastStatus: 'VERIFIED',
    lastMessage: `Generated via ${gRes.modelUsed}`,
  };

  return {
    dataUrl: gRes.dataUrl,
    modelUsed: gRes.modelUsed,
    providerUsed: 'gemini',
    cacheHit: gRes.cacheHit,
    usage: gRes.usage,
  };
}

export {
  fetchOpenRouterImageModels,
  getOpenRouterKeyFormatStatus,
  resetOpenRouterConnectionState,
  verifyOpenRouterConnection,
  verifyQwenConnection,
};
