import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { runQualityControlAndRepair } from './creativeDirector.ts';
import { checkBudgetAndLimits } from './geminiService.ts';
import { computeSubtitleTimeline } from './reelMotionEngine.ts';
import { computeVersionHash } from './store.ts';
import type {
  CreativeDirectorPlan,
  PosterDesign,
  PreflightReport,
  PreflightValidationCheck,
  ReelProject,
  ReusableAssetMatch,
  StudioDatabase,
} from './types.ts';

const BRAND_ALIAS_PATTERNS: RegExp[] = [
  /\bbalaji\s+fresh\s+kirana\b/gi,
  /\bbalaji\s+basket\b/gi,
  /\bbalaji\s+express\b/gi,
  /\bbalaji\s+mart\b/gi,
  /\bbalaji\s+super\s*mart\b/gi,
  /\bbalaji\s+kirana\s+mart\b/gi,
  /\bbalaji\s+grocer(?:y|ies)\s+mart\b/gi,
];

/**
 * Replaces unapproved invented store aliases with canonical brandSettings.storeName,
 * UNLESS brandSettings.storeName itself explicitly matches that alias.
 */
export function normalizeBrandReferences(
  text: string | undefined,
  canonicalStoreName: string
): { normalized: string; repairedAliases: string[] } {
  const input = text || '';
  if (!input.trim()) return { normalized: input, repairedAliases: [] };

  const canonicalLower = canonicalStoreName.trim().toLowerCase();
  let out = input;
  const repairedAliases: string[] = [];

  for (const rx of BRAND_ALIAS_PATTERNS) {
    out = out.replace(rx, (matched) => {
      if (matched.trim().toLowerCase() === canonicalLower) {
        return matched;
      }
      repairedAliases.push(matched);
      return canonicalStoreName;
    });
  }

  return { normalized: out, repairedAliases };
}

/**
 * Scans copy for unverified commercial claims (discounts, coupon codes, delivery guarantees, phone numbers, fabricated prices)
 * that are NOT grounded in catalog products, brandSettings, or explicit verifiedOffer.
 */
export function detectUnverifiedBusinessClaims(
  text: string,
  db: StudioDatabase,
  productIds: string[] = [],
  verifiedOffer = ''
): string[] {
  const issues: string[] = [];
  if (!text.trim()) return issues;

  const verifiedCorpus = `${verifiedOffer} ${db.brandSettings.tagline || ''} ${db.brandSettings.whatsappNumber || ''} ${db.brandSettings.storeAddress || ''}`.toLowerCase();
  const matchedProducts = db.products.filter((p) => productIds.includes(p.id));
  const verifiedPrices = new Set<string>(
    matchedProducts.flatMap((p) => [String(p.price), String(p.mrp)])
  );
  const allCatalogOfferText = matchedProducts.map((p) => p.offerText.toLowerCase()).join(' ');

  // 1. Discount percentages (e.g. "50% off", "20% discount", "flat 30% छूट")
  const discountMatches = text.match(/\b\d{1,2}\s*%\s*(?:off|discount|छूट|बचत)\b/gi) || [];
  for (const m of discountMatches) {
    const ml = m.toLowerCase();
    if (!verifiedCorpus.includes(ml) && !allCatalogOfferText.includes(ml)) {
      issues.push(`Unverified discount claim "${m}" — not found in verified store offers or catalog pricing.`);
    }
  }

  // 2. Promo / Coupon codes
  const couponMatches =
    text.match(/\b(?:use\s+code|coupon(?:\s+code)?|promo(?:\s+code)?)\s*:?\s*[A-Z0-9]{3,16}\b/gi) || [];
  for (const m of couponMatches) {
    if (!verifiedCorpus.includes(m.toLowerCase())) {
      issues.push(`Unverified coupon/promo claim "${m}" — verify campaign code before generating paid assets.`);
    }
  }

  // 3. Explicit free delivery threshold or guaranteed minute claims unless in brandSettings
  const deliveryMinuteMatches = text.match(/\b(?:in\s+)?(?:5|10|12|15|20)\s*[-\s]?(?:min(?:ute)?s?|मिनट)\b/gi) || [];
  for (const m of deliveryMinuteMatches) {
    const ml = m.toLowerCase();
    if (!verifiedCorpus.includes(ml)) {
      issues.push(`Unverified delivery time guarantee "${m}" — confirm delivery speed is supported for your zones.`);
    }
  }

  const freeThresholdMatches = text.match(/\bfree\s+delivery\s+(?:above|on\s+orders?\s+(?:above|over))\s*₹?\s*\d+\b/gi) || [];
  for (const m of freeThresholdMatches) {
    if (!verifiedCorpus.includes(m.toLowerCase())) {
      issues.push(`Unverified free-delivery threshold "${m}" — provide a verified store offer or remove unverified threshold.`);
    }
  }

  // 4. Specific rupee price mentions when they don't match selected catalog products or verified offer
  const rupeeMatches = text.match(/₹\s*(\d{2,5})/g) || [];
  for (const r of rupeeMatches) {
    const num = r.replace(/[^\d]/g, '');
    if (
      matchedProducts.length > 0 &&
      !verifiedPrices.has(num) &&
      !verifiedCorpus.includes(num) &&
      !allCatalogOfferText.includes(num)
    ) {
      issues.push(`Unverified rupee figure "${r}" does not match attached product prices (${matchedProducts.map((p) => `₹${p.price}`).join(', ')}).`);
    }
  }

  // 5. Indian 10-digit phone numbers differing from official store whatsappNumber
  const officialDigits = (db.brandSettings.whatsappNumber || '').replace(/\D/g, '').slice(-10);
  const phoneMatches = text.match(/(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/g) || [];
  for (const ph of phoneMatches) {
    const digits = ph.replace(/\D/g, '').slice(-10);
    if (officialDigits && digits !== officialDigits) {
      issues.push(`Phone number "${ph}" does not match configured store WhatsApp (${db.brandSettings.whatsappNumber}).`);
    }
  }

  return Array.from(new Set(issues));
}

export function findReusableAssetsForPlan(
  db: StudioDatabase,
  plan: CreativeDirectorPlan
): ReusableAssetMatch[] {
  const matches: ReusableAssetMatch[] = [];
  const perImgSavings = plan.costEstimate.perSceneCostInr || 1.56;

  // 1. Official Store Logo
  if (db.brandSettings.logoDataUrl) {
    matches.push({
      assetType: 'logo',
      label: `Official ${db.brandSettings.storeName} Logo (local verified asset)`,
      url: db.brandSettings.logoDataUrl.slice(0, 64),
      savingsInr: 0,
    });
  }

  // 2. Attached in-stock catalog product photos
  const products = db.products.filter((p) => plan.matchedProductIds.includes(p.id) && p.imageUrl);
  for (const p of products.slice(0, 3)) {
    matches.push({
      assetType: 'product-photo',
      label: `${p.name} (₹${p.price}/${p.unit} catalog photo)`,
      url: p.imageUrl,
      savingsInr: Number(perImgSavings.toFixed(2)),
    });
  }

  // 3. Cached AI background assets matching prompt/style tokens
  const ideaTokens = `${plan.campaignIdea} ${plan.objective} ${plan.selectedStyleId}`
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 4);
  const cachedPool = db.cachedBackgrounds || [];
  for (const bg of cachedPool) {
    const hay = `${bg.prompt}`.toLowerCase();
    const score = ideaTokens.reduce((s, tk) => (hay.includes(tk) ? s + 1 : s), 0);
    if (score >= 1) {
      matches.push({
        assetType: 'cached-background',
        label: `Cached ${bg.aspectRatio} artwork (${bg.model})`,
        url: bg.localPath ? `/api/assets/generated/${path.basename(bg.localPath)}` : undefined,
        cacheKey: bg.key,
        savingsInr: Number(perImgSavings.toFixed(2)),
      });
      if (matches.filter((m) => m.assetType === 'cached-background').length >= 2) break;
    }
  }

  return matches;
}

/**
 * Full Pre-Generation Quality Control Validator.
 * Repairs canonical brand aliases deterministically at ₹0, detects unverified business claims &
 * capability mismatches, and blocks unsafe paid generation BEFORE any credits are spent.
 */
export function runPreflightValidation(
  db: StudioDatabase,
  plan: CreativeDirectorPlan,
  options?: { verifiedOffer?: string }
): PreflightReport {
  const canonicalStoreName = db.brandSettings.storeName || 'Balaji Provision Store';
  const checks: PreflightValidationCheck[] = [];
  const blockingReasons: string[] = [];
  const warnings: string[] = [];
  const autoRepairs: string[] = [];

  // Normalize invented brand aliases automatically across plan copy & storyboard scenes
  const aliasSet = new Set<string>();
  const cleanField = (val: string | undefined) => {
    const res = normalizeBrandReferences(val, canonicalStoreName);
    for (const a of res.repairedAliases) aliasSet.add(a);
    return res.normalized;
  };

  plan.headline = cleanField(plan.headline);
  plan.subheadline = cleanField(plan.subheadline);
  plan.bodyCopy = cleanField(plan.bodyCopy);
  plan.caption = cleanField(plan.caption);
  plan.ctaText = cleanField(plan.ctaText);
  if (plan.storyline) plan.storyline = cleanField(plan.storyline);
  if (plan.voiceoverScript) plan.voiceoverScript = cleanField(plan.voiceoverScript);
  if (plan.scenes) {
    plan.scenes = plan.scenes.map((sc) => ({
      ...sc,
      title: cleanField(sc.title),
      shotDescription: cleanField(sc.shotDescription),
      dialogueLine: cleanField(sc.dialogueLine),
      onScreenText: cleanField(sc.onScreenText),
      subtitleText: cleanField(sc.subtitleText),
    }));
  }

  if (aliasSet.size > 0) {
    const repairedStr = `Normalized non-canonical brand alias (${Array.from(aliasSet).join(', ')}) -> "${canonicalStoreName}".`;
    autoRepairs.push(repairedStr);
    checks.push({
      id: 'brand-name',
      label: 'Canonical Brand Consistency',
      status: 'repaired',
      detail: repairedStr,
      autoFixApplied: repairedStr,
    });
  } else {
    checks.push({
      id: 'brand-name',
      label: 'Canonical Brand Consistency',
      status: 'pass',
      detail: `Uses canonical business name "${canonicalStoreName}".`,
    });
  }

  // 2. Objective & Central Message Coherence
  const hasObjective = Boolean(plan.objective?.trim() && plan.creativeConcept?.trim() && plan.headline?.trim());
  checks.push({
    id: 'objective-hook',
    label: 'Objective, Hook & Single Message',
    status: hasObjective && plan.headline.length >= 6 ? 'pass' : 'warning',
    detail: hasObjective
      ? `Clear objective "${plan.objective}" with focused hook "${plan.headline.slice(0, 60)}".`
      : 'Headline or campaign objective is very short — clarify the hook before generating paid visuals.',
  });
  if (!hasObjective || plan.headline.length < 6) {
    warnings.push('Headline is missing or too short to grab attention.');
  }

  // 3. Official Logo Check (honest wordmark handling if raster logo missing)
  const logoAvailable = Boolean(db.brandSettings.logoDataUrl);
  checks.push({
    id: 'brand-logo',
    label: 'Official Store Logo',
    status: logoAvailable ? 'pass' : 'warning',
    detail: logoAvailable
      ? 'Official uploaded logo image ready for overlay compositing.'
      : `No PNG logo uploaded — using clean "${canonicalStoreName}" typographic lockup instead (upload PNG in Settings -> Business for emblem overlay).`,
  });
  if (!logoAvailable) {
    warnings.push('No raster PNG logo uploaded; typographic wordmark will be used honestly.');
  }

  // 4. Product Stock & Reference Relevance Check
  const selectedProds = db.products.filter((p) => plan.matchedProductIds.includes(p.id));
  const inactiveOrOos = selectedProds.filter((p) => !p.active || !p.inStock || p.stockQty <= 0);
  if (inactiveOrOos.length > 0) {
    const reason = `Out-of-stock or inactive products referenced: ${inactiveOrOos.map((p) => p.name).join(', ')}.`;
    blockingReasons.push(reason);
    checks.push({ id: 'product-refs', label: 'Product Reference Verification', status: 'blocked', detail: reason });
  } else {
    checks.push({
      id: 'product-refs',
      label: 'Product Reference Verification',
      status: 'pass',
      detail:
        selectedProds.length > 0
          ? `${selectedProds.length} verified in-stock product(s): ${selectedProds.map((p) => `${p.name} ₹${p.price}`).join(', ')}.`
          : 'General store awareness ad (no unverified product SKUs attached).',
    });
  }

  // 5. Factual Claims Check (Prices, Discounts, Coupons, Delivery Speed)
  const fullCorpus = [
    plan.campaignIdea,
    plan.headline,
    plan.subheadline,
    plan.bodyCopy,
    plan.caption,
    plan.voiceoverScript || '',
    ...(plan.scenes || []).flatMap((s) => [s.title, s.onScreenText, s.dialogueLine, s.subtitleText]),
  ].join('\n');

  const unverifiedClaims = detectUnverifiedBusinessClaims(
    fullCorpus,
    db,
    plan.matchedProductIds,
    options?.verifiedOffer || ''
  );
  if (unverifiedClaims.length > 0) {
    blockingReasons.push(...unverifiedClaims);
    checks.push({
      id: 'factual-claims',
      label: 'Verified Pricing, Offers & Delivery Claims',
      status: 'blocked',
      detail: unverifiedClaims.join(' '),
    });
  } else {
    checks.push({
      id: 'factual-claims',
      label: 'Verified Pricing, Offers & Delivery Claims',
      status: 'pass',
      detail: 'No unverified discounts, coupon codes, fabricated prices, or unsupported delivery promises found.',
    });
  }

  // 6. Dialogue & Devanagari / Language Alignment Check
  const hasHindiRequest = plan.language === 'Hindi';
  const isDevanagariFont = plan.typographyRecommendation.hindiFont.includes('Devanagari') || plan.typographyRecommendation.headlineFont.includes('Devanagari');
  if (hasHindiRequest && !isDevanagariFont) {
    plan.typographyRecommendation.hindiFont = 'Noto Sans Devanagari';
    autoRepairs.push('Paired Noto Sans Devanagari fallback font for clean Hindi script rendering.');
  }
  checks.push({
    id: 'dialogue-script',
    label: 'Language & Typography Pairing',
    status: 'pass',
    detail: `Configured ${plan.language} script with ${plan.typographyRecommendation.headlineFont} display font.`,
  });

  // 7. Storyboard & Scene Duration Check (For Reels/Video)
  if (plan.format === 'reel') {
    const scenes = plan.scenes || [];
    if (plan.tier === 'realistic') {
      checks.push({
        id: 'scene-timing',
        label: 'Generative Clip Duration & Beat Outline',
        status: plan.durationSec > 0 ? 'pass' : 'blocked',
        detail: `${plan.durationSec}s continuous generative AI video (${plan.modelSelection.videoModel || 'OpenRouter'}) structured across ${Math.max(1, scenes.length)} story beat(s).`,
      });
    } else {
      const sumSec = scenes.reduce((acc, s) => acc + (Number(s.durationSec) || 0), 0);
      if (scenes.length === 0) {
        const msg = 'Video plan has 0 storyboard scenes.';
        blockingReasons.push(msg);
        checks.push({ id: 'scene-timing', label: 'Storyboard Continuity & Duration', status: 'blocked', detail: msg });
      } else if (Math.abs(sumSec - plan.durationSec) > 1 && plan.durationSec > 0) {
        // Auto-rebalance scene timings at ₹0 so duration sums cleanly!
        const scale = plan.durationSec / Math.max(1, sumSec);
        let running = 0;
        for (let i = 0; i < scenes.length; i++) {
          if (i === scenes.length - 1) {
            scenes[i].durationSec = Math.max(2, plan.durationSec - running);
          } else {
            scenes[i].durationSec = Math.max(2, Math.round(scenes[i].durationSec * scale));
            running += scenes[i].durationSec;
          }
        }
        const fixMsg = `Rebalanced scene durations from ${sumSec}s to exact ${plan.durationSec}s target.`;
        autoRepairs.push(fixMsg);
        checks.push({
          id: 'scene-timing',
          label: 'Storyboard Continuity & Duration',
          status: 'repaired',
          detail: `${scenes.length} sequential scenes normalized to ${plan.durationSec}s total.`,
          autoFixApplied: fixMsg,
        });
      } else {
        checks.push({
          id: 'scene-timing',
          label: 'Storyboard Continuity & Duration',
          status: 'pass',
          detail: `${scenes.length} connected storyboard scenes totaling ${sumSec}s.`,
        });
      }
    }
  }

  // 8. Model Capability & Honesty Guard
  if (plan.modelSelection.realisticBlockedReason) {
    blockingReasons.push(plan.modelSelection.realisticBlockedReason);
    checks.push({
      id: 'model-capability',
      label: 'Model Capability Match',
      status: 'blocked',
      detail: plan.modelSelection.realisticBlockedReason,
    });
  } else if (plan.costEstimate.pricingAvailable === false) {
    const reason = plan.costEstimate.costUnavailableReason || 'Verified pricing unavailable for selected video model.';
    blockingReasons.push(reason);
    checks.push({
      id: 'model-capability',
      label: 'Model Capability Match',
      status: 'blocked',
      detail: reason,
    });
  } else {
    checks.push({
      id: 'model-capability',
      label: 'Model Capability Match',
      status: 'pass',
      detail:
        plan.format === 'reel' && plan.tier === 'realistic'
          ? `${plan.modelSelection.tierLabel}: Text=${plan.modelSelection.textModel}, Video=${plan.modelSelection.videoModel} (${plan.modelSelection.videoResolution || '720p'}, ${plan.modelSelection.videoAspectRatio || '9:16'}).`
          : `${plan.modelSelection.tierLabel}: Text=${plan.modelSelection.textModel}, Image=${plan.modelSelection.imageModel}, Video=${plan.modelSelection.videoEngine}.`,
    });
  }

  // 9. Prompt Quality & Negative Constraints Check
  if (!/no embedded text|no text|no letters/i.test(plan.imagePrompt) && plan.modelSelection.imageProvider !== 'none') {
    plan.imagePrompt = `${plan.imagePrompt}. Clean visual backdrop with negative space, strictly NO embedded text, NO letters, NO watermarks.`;
    autoRepairs.push('Added visual negative-space and no-embedded-text continuity instruction to image prompt.');
  }
  checks.push({
    id: 'prompt-continuity',
    label: 'Visual Prompt & Output Format Check',
    status: 'pass',
    detail: `Output ${plan.posterSize} (${plan.posterFormatType}) with typography reserve & negative constraints.`,
  });

  // 10. Strict Spending & Per-Ad/Per-Scene Budget Check
  if (plan.costEstimate.pricingAvailable === false) {
    plan.costEstimate.withinBudget = false;
    const unavailReason =
      plan.costEstimate.costUnavailableReason || 'Pricing unavailable — cannot verify budget limit before paid execution.';
    blockingReasons.push(unavailReason);
    checks.push({
      id: 'budget-guard',
      label: 'Budget & Spend Cap Guard',
      status: 'blocked',
      detail: unavailReason,
    });
  } else {
    const isPaidPlan = plan.costEstimate.fullAdCostInr > 0;
    const budgetCheck = checkBudgetAndLimits(db, {
      estimatedAdCostInr: plan.costEstimate.fullAdCostInr,
      estimatedSceneCostInr: plan.costEstimate.perSceneCostInr,
      isPaidRequest: isPaidPlan,
    });
    if (!budgetCheck.allowed) {
      blockingReasons.push(budgetCheck.reason || 'Spending limit exceeded.');
      plan.costEstimate.withinBudget = false;
      checks.push({
        id: 'budget-guard',
        label: 'Budget & Spend Cap Guard',
        status: 'blocked',
        detail: budgetCheck.reason || 'Exceeds configured budget.',
      });
    } else {
      plan.costEstimate.withinBudget = true;
      checks.push({
        id: 'budget-guard',
        label: 'Budget & Spend Cap Guard',
        status: 'pass',
        detail: isPaidPlan
          ? `Estimated ₹${plan.costEstimate.fullAdCostInr.toFixed(2)} within daily/monthly & per-ad limits (Max ₹${db.brandSettings.maxCostPerAdInr || 50}/ad, 0 auto paid retries).`
          : 'Zero paid AI spend required (₹0.00).',
      });
    }
  }

  // 11. Reusable Asset Matching (Zero Duplicate Paid Assets)
  const reusableAssetMatches = findReusableAssetsForPlan(db, plan);
  checks.push({
    id: 'reusable-assets',
    label: 'Smart Asset Reuse & Deduplication',
    status: reusableAssetMatches.length > 0 ? 'pass' : 'pass',
    detail:
      reusableAssetMatches.length > 0
        ? `Found ${reusableAssetMatches.length} reusable local/cached asset(s) (est. potential savings up to ₹${reusableAssetMatches.reduce((s, r) => s + r.savingsInr, 0).toFixed(2)}).`
        : 'Single non-duplicate generation request queued.',
  });

  const passed = blockingReasons.length === 0;
  const report: PreflightReport = {
    passed,
    blockingReasons: Array.from(new Set(blockingReasons)),
    warnings: Array.from(new Set(warnings)),
    autoRepairs,
    checks,
    reusableAssetMatches,
    canonicalStoreName,
    logoAvailable,
    checkedAt: new Date().toISOString(),
  };

  plan.preflightReport = report;
  return report;
}

/**
 * Applies deterministic local fixes to a Plan at ₹0 AI spend (headline, subheadline,
 * bodyCopy, ctaText, canonical store name normalization, scene duration/dialogue/text updates).
 */
export function applyLocalFixesToPlan(
  db: StudioDatabase,
  plan: CreativeDirectorPlan,
  patch: {
    campaignName?: string;
    storyline?: string;
    selectedStyleId?: string;
    storyboardApproved?: boolean;
    headline?: string;
    subheadline?: string;
    bodyCopy?: string;
    ctaText?: string;
    voiceoverScript?: string;
    normalizeBrand?: boolean;
    sceneUpdates?: Array<{
      sceneIndex: number;
      title?: string;
      durationSec?: number;
      onScreenText?: string;
      dialogueLine?: string;
      subtitleText?: string;
      visualDescription?: string;
      physicalActions?: string;
      cameraAngle?: string;
      cameraMovement?: string;
      lightingAndColor?: string;
      emotionalTone?: string;
      videoPrompt?: string;
      transition?: ReelProject['scenes'][number]['transition'];
    }>;
  }
): { plan: CreativeDirectorPlan; preflight: PreflightReport; changesApplied: string[] } {
  const changesApplied: string[] = [];
  if (typeof patch.campaignName === 'string' && patch.campaignName.trim()) {
    plan.campaignName = patch.campaignName.trim();
    changesApplied.push('Updated campaign name locally');
  }
  if (typeof patch.storyline === 'string' && patch.storyline.trim()) {
    plan.storyline = patch.storyline.trim();
    changesApplied.push('Updated story summary locally');
  }
  if (typeof patch.selectedStyleId === 'string' && patch.selectedStyleId.trim()) {
    plan.selectedStyleId = patch.selectedStyleId as CreativeDirectorPlan['selectedStyleId'];
    changesApplied.push(`Changed video/design style to ${patch.selectedStyleId}`);
  }
  if (typeof patch.storyboardApproved === 'boolean') {
    plan.storyboardApproved = patch.storyboardApproved;
    changesApplied.push(patch.storyboardApproved ? 'Storyboard approved by owner' : 'Storyboard unlocked for edits');
  }
  if (typeof patch.headline === 'string' && patch.headline.trim()) {
    plan.headline = patch.headline.trim();
    changesApplied.push('Updated headline locally');
  }
  if (typeof patch.subheadline === 'string' && patch.subheadline.trim()) {
    plan.subheadline = patch.subheadline.trim();
    changesApplied.push('Updated subheadline locally');
  }
  if (typeof patch.bodyCopy === 'string') {
    plan.bodyCopy = patch.bodyCopy.trim();
    changesApplied.push('Updated body copy locally');
  }
  if (typeof patch.ctaText === 'string' && patch.ctaText.trim()) {
    plan.ctaText = patch.ctaText.trim();
    changesApplied.push('Updated CTA locally');
  }
  if (typeof patch.voiceoverScript === 'string') {
    plan.voiceoverScript = patch.voiceoverScript.trim();
    changesApplied.push('Updated voice-over script locally');
  }

  if (patch.sceneUpdates && plan.scenes) {
    for (const u of patch.sceneUpdates) {
      const sc = plan.scenes[u.sceneIndex];
      if (!sc) continue;
      if (typeof u.title === 'string' && u.title.trim()) sc.title = u.title.trim();
      if (typeof u.durationSec === 'number' && u.durationSec >= 1) {
        sc.durationSec = Math.min(12, Math.max(1, Number(u.durationSec.toFixed(1))));
      }
      if (typeof u.onScreenText === 'string') sc.onScreenText = u.onScreenText;
      if (typeof u.dialogueLine === 'string') {
        sc.dialogueLine = u.dialogueLine;
        sc.subtitleText = u.subtitleText || u.dialogueLine;
      }
      if (typeof u.subtitleText === 'string') sc.subtitleText = u.subtitleText;
      if (typeof u.visualDescription === 'string') {
        sc.visualDescription = u.visualDescription;
        sc.shotDescription = u.visualDescription;
      }
      if (typeof u.physicalActions === 'string') sc.physicalActions = u.physicalActions;
      if (typeof u.cameraAngle === 'string') sc.cameraAngle = u.cameraAngle;
      if (typeof u.cameraMovement === 'string') sc.cameraMovement = u.cameraMovement;
      if (typeof u.lightingAndColor === 'string') sc.lightingAndColor = u.lightingAndColor;
      if (typeof u.emotionalTone === 'string') sc.emotionalTone = u.emotionalTone;
      if (typeof u.videoPrompt === 'string') {
        sc.videoPrompt = u.videoPrompt;
        sc.visualPrompt = u.videoPrompt;
      }
      if (u.transition) sc.transition = u.transition;
      changesApplied.push(`Updated Scene ${u.sceneIndex + 1} locally`);
    }
    plan.voiceoverScript = plan.scenes.map((s) => s.dialogueLine).filter(Boolean).join(' ');
    if (plan.tier !== 'realistic') {
      plan.durationSec = plan.scenes.reduce((s, sc) => s + sc.durationSec, 0);
    }
    if (plan.modelSpecificVideoPayload && plan.format === 'reel' && plan.tier === 'realistic') {
      plan.modelSpecificVideoPayload = {
        ...plan.modelSpecificVideoPayload,
        prompt: plan.scenes
          .map(
            (s) =>
              `Scene ${s.sceneNumber} (${s.durationSec}s, ${s.emotionalTone || 'warm'}): ${
                s.videoPrompt || s.visualDescription || s.shotDescription
              }`
          )
          .join(' ')
          .slice(0, 1400),
      };
    }
  }

  const preflight = runPreflightValidation(db, plan);
  return { plan, preflight, changesApplied };
}

/**
 * Deterministic ₹0 poster edits (headline, brand normalization, scrim/contrast, showLogo).
 * NEVER calls image/video generation APIs.
 */
export function applyLocalFixesToPoster(
  db: StudioDatabase,
  poster: PosterDesign,
  patch?: {
    headline?: string;
    subheadline?: string;
    bodyText?: string;
    ctaText?: string;
    offerLabel?: string;
    showLogo?: boolean;
    improveContrast?: boolean;
    normalizeBrand?: boolean;
  }
): { poster: PosterDesign; changesApplied: string[] } {
  const changesApplied: string[] = [];
  const storeName = db.brandSettings.storeName || 'Balaji Provision Store';

  if (patch?.headline !== undefined) {
    poster.headline = patch.headline.trim();
    changesApplied.push(`Headline updated to "${poster.headline}"`);
  }
  if (patch?.subheadline !== undefined) {
    poster.subheadline = patch.subheadline.trim();
    changesApplied.push('Subheadline updated locally');
  }
  if (patch?.bodyText !== undefined) {
    poster.bodyText = patch.bodyText.trim();
    changesApplied.push('Body copy updated locally');
  }
  if (patch?.ctaText !== undefined) {
    poster.ctaText = patch.ctaText.trim();
    changesApplied.push('CTA text updated locally');
  }
  if (patch?.offerLabel !== undefined) {
    poster.offerLabel = patch.offerLabel.trim();
    changesApplied.push('Offer label updated locally');
  }
  if (typeof patch?.showLogo === 'boolean') {
    poster.showLogo = patch.showLogo;
    changesApplied.push(`Logo visibility set to ${patch.showLogo}`);
  }

  if (patch?.normalizeBrand !== false) {
    for (const field of ['title', 'headline', 'subheadline', 'bodyText', 'ctaText'] as const) {
      const { normalized, repairedAliases } = normalizeBrandReferences(poster[field], storeName);
      if (repairedAliases.length > 0) {
        poster[field] = normalized;
        changesApplied.push(`Normalized brand name (${repairedAliases.join(', ')}) -> ${storeName}`);
      }
    }
  }

  if (patch?.improveContrast) {
    // Strengthen dark contrast scrim / foreground contrast locally at ₹0
    poster.backgroundColor = '#101114';
    poster.textColor = '#FFFFFF';
    changesApplied.push('Adjusted background contrast for sharper text readability');
  }

  const repaired = runQualityControlAndRepair(poster, db.brandSettings, db.products);
  Object.assign(poster, repaired.poster);
  if (repaired.report.repairsApplied.length > 0) {
    changesApplied.push(...repaired.report.repairsApplied);
  }
  poster.updatedAt = new Date().toISOString();
  poster.versionHash = computeVersionHash({
    title: poster.title,
    headline: poster.headline,
    subheadline: poster.subheadline,
    bodyText: poster.bodyText,
    ctaText: poster.ctaText,
    offerLabel: poster.offerLabel,
    backgroundColor: poster.backgroundColor,
    textColor: poster.textColor,
  });

  return { poster, changesApplied };
}

/**
 * Deterministic ₹0 Reel edits (scene durations, transitions, overlays, brand names, subtitles, end card).
 * Preserves all existing scene images and NEVER calls paid image/video APIs.
 */
export function applyLocalFixesToReel(
  db: StudioDatabase,
  reel: ReelProject,
  patch?: {
    title?: string;
    hookLine?: string;
    caption?: string;
    endCardHeadline?: string;
    endCardCta?: string;
    includeEndCard?: boolean;
    normalizeBrand?: boolean;
    sceneUpdates?: Array<{
      sceneIndex: number;
      overlayText?: string;
      subText?: string;
      subtitleText?: string;
      voiceoverSegment?: string;
      durationSec?: number;
      transition?: ReelProject['scenes'][number]['transition'];
    }>;
  }
): { reel: ReelProject; changesApplied: string[] } {
  const changesApplied: string[] = [];
  const storeName = db.brandSettings.storeName || 'Balaji Provision Store';

  if (patch?.title) {
    reel.title = patch.title.trim();
    changesApplied.push('Updated reel title');
  }
  if (patch?.hookLine) {
    reel.hookLine = patch.hookLine.trim();
    if (reel.scenes[0]) reel.scenes[0].overlayText = reel.hookLine;
    changesApplied.push('Updated opening hook line locally');
  }
  if (patch?.caption !== undefined) {
    reel.caption = patch.caption.trim();
    changesApplied.push('Updated caption locally');
  }
  if (patch?.endCardHeadline) {
    reel.endCardHeadline = patch.endCardHeadline.trim();
    changesApplied.push('Updated end card headline');
  }
  if (patch?.endCardCta) {
    reel.endCardCta = patch.endCardCta.trim();
    changesApplied.push('Updated end card CTA');
  }
  if (typeof patch?.includeEndCard === 'boolean') {
    reel.includeEndCard = patch.includeEndCard;
    changesApplied.push(`End card ${patch.includeEndCard ? 'enabled' : 'disabled'}`);
  }

  if (patch?.sceneUpdates) {
    for (const u of patch.sceneUpdates) {
      const sc = reel.scenes[u.sceneIndex];
      if (!sc) continue;
      if (typeof u.overlayText === 'string') sc.overlayText = u.overlayText.trim();
      if (typeof u.subText === 'string') sc.subText = u.subText.trim();
      if (typeof u.subtitleText === 'string') sc.subtitleText = u.subtitleText.trim();
      if (typeof u.voiceoverSegment === 'string') sc.voiceoverSegment = u.voiceoverSegment.trim();
      if (typeof u.durationSec === 'number' && u.durationSec >= 2) {
        sc.durationSec = Math.min(12, Math.round(u.durationSec));
      }
      if (u.transition) sc.transition = u.transition;
      changesApplied.push(`Applied deterministic edit to Scene ${u.sceneIndex + 1}`);
    }
  }

  if (patch?.normalizeBrand !== false) {
    for (const f of ['title', 'hookLine', 'caption', 'endCardHeadline', 'endCardCta', 'voiceoverScript'] as const) {
      if (typeof reel[f] === 'string') {
        const { normalized, repairedAliases } = normalizeBrandReferences(reel[f], storeName);
        if (repairedAliases.length > 0) {
          reel[f] = normalized;
          changesApplied.push(`Normalized brand name -> "${storeName}" in ${f}`);
        }
      }
    }
    reel.endCardHeadline = storeName;
    for (const sc of reel.scenes) {
      const r1 = normalizeBrandReferences(sc.overlayText, storeName);
      const r2 = normalizeBrandReferences(sc.subText, storeName);
      const r3 = normalizeBrandReferences(sc.voiceoverSegment, storeName);
      if (r1.repairedAliases.length || r2.repairedAliases.length || r3.repairedAliases.length) {
        sc.overlayText = r1.normalized;
        sc.subText = r2.normalized;
        sc.voiceoverSegment = r3.normalized;
        changesApplied.push(`Normalized brand reference in Scene ${sc.order}`);
      }
    }
  }

  reel.subtitleTimings = computeSubtitleTimeline(reel);
  reel.updatedAt = new Date().toISOString();
  changesApplied.push('Recomputed subtitle timings locally (₹0)');

  // Mark synced draft metadata id cleanly
  void crypto;
  void fs;

  return { reel, changesApplied };
}
