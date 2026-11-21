import crypto from 'node:crypto';
import {
  buildArtDirectedPoster,
  inferFormatTypeFromSize,
  normalizeDesignStyleId,
  runQualityControlAndRepair,
} from './creativeDirector.ts';
import { appendAuditLog } from './store.ts';
import { saveCreativeToSupabase } from './supabaseConnector.ts';
import type {
  PosterDesign,
  PosterFormatType,
  PosterSize,
  ProductItem,
  ReelProject,
  RepurposeTargetPreset,
  StudioDatabase,
} from './types.ts';

export interface RepurposePresetConfig {
  id: Exclude<RepurposeTargetPreset, 'all'>;
  label: string;
  size: PosterSize;
  formatType: PosterFormatType;
  aspectNote: string;
}

export const REPURPOSE_FORMAT_SPECS: Record<Exclude<RepurposeTargetPreset, 'all'>, RepurposePresetConfig> = {
  'instagram-post': {
    id: 'instagram-post',
    label: 'Instagram Post',
    size: '1080x1080',
    formatType: 'poster',
    aspectNote: '1:1 Square Feed',
  },
  'instagram-story': {
    id: 'instagram-story',
    label: 'Instagram Story',
    size: '1080x1920',
    formatType: 'story-status',
    aspectNote: '9:16 Vertical Fullscreen',
  },
  'facebook-post': {
    id: 'facebook-post',
    label: 'Facebook Post',
    size: '1080x1350',
    formatType: 'portrait-ad',
    aspectNote: '4:5 Portrait Feed',
  },
  'facebook-story': {
    id: 'facebook-story',
    label: 'Facebook Story',
    size: '1080x1920',
    formatType: 'story-status',
    aspectNote: '9:16 Vertical Story',
  },
  'whatsapp-status': {
    id: 'whatsapp-status',
    label: 'WhatsApp Status',
    size: '1080x1920',
    formatType: 'story-status',
    aspectNote: '9:16 Shareable Status',
  },
  'app-banner': {
    id: 'app-banner',
    label: 'App Banner',
    size: '1200x628',
    formatType: 'banner',
    aspectNote: '16:9 Wide Storefront Banner',
  },
};

function isPortraitSize(size: PosterSize): boolean {
  return size === '1080x1920' || size === '1080x1350';
}

function isWideSize(size: PosterSize): boolean {
  return size === '1200x628' || size === '1920x1080';
}

export function repurposePosterAsset(
  db: StudioDatabase,
  posterId: string,
  target: RepurposeTargetPreset,
  actor: { name: string; role: string }
): {
  sourcePoster: PosterDesign;
  createdPosters: PosterDesign[];
  aiCostInr: number;
  visualNotice?: string;
} {
  const source = db.posters.find((p) => p.id === posterId);
  if (!source) {
    const err = new Error('Source creative not found.') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  const targets: Array<Exclude<RepurposeTargetPreset, 'all'>> =
    target === 'all'
      ? ['instagram-post', 'instagram-story', 'facebook-post', 'facebook-story', 'whatsapp-status', 'app-banner']
      : [target];

  const linkedProducts: ProductItem[] = source.productImages
    .map((pi) => db.products.find((p) => p.id === pi.productId))
    .filter((p): p is ProductItem => Boolean(p));

  const language = /[\u0900-\u097F]/.test(source.headline) ? 'Hindi' : 'Hinglish';
  const styleId = normalizeDesignStyleId(source.artDirection || 'minimalism');

  const createdPosters: PosterDesign[] = [];
  let hasExtremeAspectShift = false;

  for (const presetKey of targets) {
    const spec = REPURPOSE_FORMAT_SPECS[presetKey];
    // If single target matches exact existing size AND formatType, still create a cleanly labeled variant for the platform without overwriting original!
    const extremeShift =
      (isPortraitSize(source.size) && isWideSize(spec.size)) ||
      (isWideSize(source.size) && isPortraitSize(spec.size));
    if (extremeShift && source.backgroundImageUrl) {
      hasExtremeAspectShift = true;
    }

    const baseTitle = source.title.replace(/\s*·\s*(Instagram Post|Instagram Story|Facebook Post|Facebook Story|WhatsApp Status|App Banner).*$/i, '').trim();

    const { poster } = buildArtDirectedPoster({
      id: `poster-${crypto.randomUUID().slice(0, 8)}`,
      campaignId: undefined, // Always save as separate asset copy so original is untouched
      title: `${baseTitle} · ${spec.label}`,
      artDirection: styleId,
      styleFusion: source.styleFusion,
      imageSourceMode: source.imageSourceMode || 'auto',
      formatType: inferFormatTypeFromSize(spec.size, spec.formatType),
      size: spec.size,
      language,
      brief: source.creativeBriefPrompt || source.title,
      brand: db.brandSettings,
      products: linkedProducts,
      headline: source.headline,
      bodyText: source.bodyText,
      offerLabel: source.offerLabel,
      ctaText: source.ctaText,
      deliveryBadge: source.deliveryBadge,
      backgroundImageUrl: source.backgroundImageUrl,
      supabasePublicUrl: source.supabasePublicUrl,
      supabaseStoragePath: source.supabaseStoragePath,
      aiProvider: source.modelInfo?.aiProvider,
      modelInfo: {
        mode: source.backgroundImageUrl ? 'ai-assisted' : 'template-free',
        aiProvider: source.modelInfo?.aiProvider,
        textModel: source.modelInfo?.textModel,
        imageModel: source.modelInfo?.imageModel ? `${source.modelInfo.imageModel} (Repurposed ₹0)` : undefined,
        imagePrompt: source.modelInfo?.imagePrompt,
        estimatedCostInr: 0,
        cacheHit: true,
        generationStatus: 'COMPLETED',
      },
    });

    // Preserve explicit custom colors & fonts if owner tweaked them on source
    poster.backgroundColor = source.backgroundColor;
    poster.secondaryColor = source.secondaryColor;
    poster.accentColor = source.accentColor;
    poster.textColor = source.textColor;
    poster.fontFamily = source.fontFamily;
    poster.gradientCss = source.gradientCss;
    poster.productImages = [...source.productImages];
    poster.productFrameMode = source.productFrameMode;
    poster.knockoutWhiteBg = source.knockoutWhiteBg;
    poster.showPodium = source.showPodium;
    poster.showLogo = source.showLogo;
    poster.approvalStatus = 'PENDING';
    poster.publicationStatus = 'NOT_PUBLISHED';
    poster.isPublishedAsset = false;

    const { poster: qcPoster } = runQualityControlAndRepair(poster, db.brandSettings, db.products);
    db.posters.unshift(qcPoster);
    createdPosters.push(qcPoster);

    if (db.supabaseConfig.connectionStatus === 'CONNECTED') {
      void saveCreativeToSupabase(db.supabaseConfig, qcPoster);
    }
  }

  appendAuditLog(db, {
    actor: actor.name,
    role: actor.role,
    action: 'AD_REPURPOSED_ZERO_COST',
    details: `Repurposed "${source.title}" into ${createdPosters.length} format(s) (${targets.join(', ')}) reusing existing assets at ₹0.00 AI cost.`,
  });

  const visualNotice = hasExtremeAspectShift
    ? 'Converted at ₹0 using smart crop & responsive typography. For wide/tall aspect shifts, you can optionally regenerate background framing in Poster Editor if desired.'
    : undefined;

  return {
    sourcePoster: source,
    createdPosters,
    aiCostInr: 0,
    visualNotice,
  };
}

export function repurposeReelAsset(
  db: StudioDatabase,
  reelId: string,
  target: RepurposeTargetPreset,
  actor: { name: string; role: string }
): {
  sourceReel: ReelProject;
  createdPosters: PosterDesign[];
  aiCostInr: number;
  visualNotice?: string;
} {
  const reel = db.reels.find((r) => r.id === reelId);
  if (!reel) {
    const err = new Error('Source reel not found.') as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  const targets: Array<Exclude<RepurposeTargetPreset, 'all'>> =
    target === 'all'
      ? ['instagram-post', 'instagram-story', 'facebook-post', 'facebook-story', 'whatsapp-status', 'app-banner']
      : [target];

  const heroScene = reel.scenes[1] || reel.scenes[0];
  const existingBackdrop = reel.scenes.map((s) => s.backdropImageUrl).find(Boolean);
  const linkedProductIds = Array.from(
    new Set(reel.scenes.map((s) => s.productId).filter((id): id is string => Boolean(id)))
  );
  const linkedProducts = db.products.filter((p) => linkedProductIds.includes(p.id));
  const styleId = normalizeDesignStyleId(reel.resolvedVisualStyle || reel.visualStyle || 'vector-art');

  const createdPosters: PosterDesign[] = [];
  for (const presetKey of targets) {
    const spec = REPURPOSE_FORMAT_SPECS[presetKey];
    const { poster } = buildArtDirectedPoster({
      id: `poster-${crypto.randomUUID().slice(0, 8)}`,
      title: `${reel.title} · ${spec.label}`,
      artDirection: styleId,
      imageSourceMode: existingBackdrop ? 'hybrid' : 'product-catalog',
      formatType: inferFormatTypeFromSize(spec.size, spec.formatType),
      size: spec.size,
      language: reel.language,
      brief: reel.briefPrompt || reel.title,
      brand: db.brandSettings,
      products: linkedProducts,
      headline: reel.hookLine || heroScene?.overlayText || reel.title,
      bodyText: reel.caption || heroScene?.subText || db.brandSettings.tagline,
      offerLabel: '',
      ctaText: reel.endCardCta || 'Order Now',
      backgroundImageUrl: existingBackdrop,
      modelInfo: {
        mode: existingBackdrop ? 'ai-assisted' : 'template-free',
        imageModel: existingBackdrop ? 'reused-reel-backdrop (₹0)' : undefined,
        estimatedCostInr: 0,
        cacheHit: true,
        generationStatus: 'COMPLETED',
      },
    });
    const { poster: qcPoster } = runQualityControlAndRepair(poster, db.brandSettings, db.products);
    db.posters.unshift(qcPoster);
    createdPosters.push(qcPoster);
  }

  appendAuditLog(db, {
    actor: actor.name,
    role: actor.role,
    action: 'REEL_REPURPOSED_TO_POSTERS',
    details: `Repurposed Reel "${reel.title}" into ${createdPosters.length} static ad format(s) at ₹0.00 AI cost.`,
  });

  return {
    sourceReel: reel,
    createdPosters,
    aiCostInr: 0,
    visualNotice: 'Extracted hook copy, products, and backdrop from reel into responsive ad formats at ₹0 AI spend.',
  };
}
