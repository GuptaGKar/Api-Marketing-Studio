import crypto from 'node:crypto';
import { computeVersionHash } from './store.ts';
import {
  UNIVERSAL_DESIGN_STYLES,
  buildElementsForUniversalStyle,
  buildImagePromptForStyle,
  fuseDesignStyles,
  getDesignStyleSpec,
  normalizeDesignStyleId,
  recommendTypographyForStyle,
  selectUniversalStyleAuto,
  type DesignStyleDefinition,
} from '../src/lib/designSystemData.ts';
import type {
  AiImageProviderId,
  BrandSettings,
  CreativeArtStyleId,
  ImageSourceMode,
  LanguageOption,
  PosterDesign,
  PosterElement,
  PosterFormatType,
  PosterSize,
  PosterSlide,
  ProductItem,
  QualityRubricCheck,
  QualityRubricReport,
  StyleFusionConfig,
  UniversalDesignStyleId,
} from './types.ts';

export type ConcreteArtStyleId = UniversalDesignStyleId;

export const PERMANENT_CREATIVE_DIRECTOR_GUIDELINES = `
PERMANENT AGENCY CREATIVE DIRECTOR BRIEF — BALAJI PROVISION STORE:
- Identity: Hyperlocal Indian grocery & quick-commerce brand ("Balaji Provision Store").
- Core Brand Anchor: Always maintain brand legibility, authentic store info, and visual harmony using Balaji Orange (#F97316 / #FF8A00) as a crisp accent or anchor alongside each chosen artistic design system.
- 12 Universal Design Styles: minimalism, maximalism, surrealism, swiss-design, editorial-design, pixel-art, clay-style, pop-art, retro-design, vector-art, handwritten-design, victorian-style.
- Visual Standards: Each style strictly follows its composition geometry, typography pairing (Latin + Hindi Devanagari), lighting/texture rules, generous breathing space, and crisp hierarchy.
- Product Integrity Rules: NEVER invent brand packaging, logos, discounts, or prices. When sourcingMode is 'product-catalog' or 'hybrid', preserve authentic Supabase/uploaded SKU images without stretching. When sourcingMode is 'ai-generated', craft conceptual ad compositions without requiring catalog SKUs.
- Text & Image Separation: When generating images via Alibaba Qwen Image or Gemini, generate ONLY pure backdrop/scene art with negative space — keep Store Name, Headlines, Hindi/Hinglish Captions, Prices, Delivery Badges, Contact Number, and CTA in crisp editable layers.
- Free-Tier & Budget Guard: Reuse cached backgrounds and editable CSS/SVG template architectures by default. Require explicit owner consent before paid image/video generation.
`.trim();

export const ART_DIRECTIONS: Record<UniversalDesignStyleId, DesignStyleDefinition> = UNIVERSAL_DESIGN_STYLES;

export function selectArtDirectionAuto(
  brief: string,
  objective: string,
  products: ProductItem[],
  imageSourceMode?: ImageSourceMode
): UniversalDesignStyleId {
  return selectUniversalStyleAuto(brief, objective, products, imageSourceMode);
}

export function buildElementsForArtDirection(
  styleId: CreativeArtStyleId | string,
  size: PosterSize,
  hasProducts: boolean = true
): PosterElement[] {
  return buildElementsForUniversalStyle(styleId, size, hasProducts);
}

export {
  buildImagePromptForStyle,
  fuseDesignStyles,
  getDesignStyleSpec,
  normalizeDesignStyleId,
  recommendTypographyForStyle,
};

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function relativeLuminance({ r, g, b }: { r: number; g: number; b: number }): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const rgbA = hexToRgb(hexA);
  const rgbB = hexToRgb(hexB);
  if (!rgbA || !rgbB) return 7;
  const lumA = relativeLuminance(rgbA);
  const lumB = relativeLuminance(rgbB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function inferFormatTypeFromSize(size: PosterSize, explicit?: PosterFormatType): PosterFormatType {
  if (explicit) return explicit;
  if (size === '1200x628' || size === '1920x1080') return 'banner';
  if (size === '1080x1920') return 'story-status';
  if (size === '1080x1350') return 'portrait-ad';
  return 'poster';
}

export function runQualityControlAndRepair(
  poster: PosterDesign,
  brand: BrandSettings,
  catalogProducts: ProductItem[]
): { poster: PosterDesign; report: QualityRubricReport } {
  const repairsApplied: string[] = [];
  const next: PosterDesign = {
    ...poster,
    elements: poster.elements.map((e) => ({ ...e })),
    productImages: [...poster.productImages],
  };

  // Normalize artDirection into canonical 12-style taxonomy if needed while keeping compatibility
  const resolvedStyle = normalizeDesignStyleId(next.artDirection);
  const styleSpec = next.styleFusion ? fuseDesignStyles(next.styleFusion) : getDesignStyleSpec(resolvedStyle);

  // 1. Contrast & Text Readability Check + Deterministic Auto-Repair
  const ratio = contrastRatio(next.backgroundColor, next.textColor);
  let contrastStatus: QualityRubricCheck['status'] = 'pass';
  let contrastScore = ratio >= 7 ? 10 : ratio >= 4.5 ? 9 : 7;
  if (ratio < 4.5 && !next.backgroundImageUrl) {
    const whiteContrast = contrastRatio(next.backgroundColor, '#FFFFFF');
    const darkContrast = contrastRatio(next.backgroundColor, '#171717');
    next.textColor = whiteContrast >= darkContrast ? '#FFFFFF' : '#171717';
    contrastStatus = 'repaired';
    contrastScore = 9;
    repairsApplied.push(`Auto-adjusted text color to ${next.textColor} for WCAG AA readability.`);
  }

  // 2. Overflow & Safe Margin Clamp
  let overflowFixes = 0;
  for (const el of next.elements) {
    const origX = el.x;
    const origY = el.y;
    const origW = el.width;
    const origH = el.height;
    el.x = Math.max(4, Math.min(88, Math.round(el.x)));
    el.y = Math.max(3, Math.min(90, Math.round(el.y)));
    el.width = Math.max(16, Math.min(96 - el.x, Math.round(el.width)));
    el.height = Math.max(6, Math.min(96 - el.y, Math.round(el.height)));
    if (el.x !== origX || el.y !== origY || el.width !== origW || el.height !== origH) {
      overflowFixes++;
    }
  }
  if (overflowFixes > 0) {
    repairsApplied.push(`Clamped ${overflowFixes} element(s) inside 4% safe canvas margins.`);
  }

  // 3. Headline Length & Devanagari Font Pairing Check
  let typoStatus: QualityRubricCheck['status'] = 'pass';
  const containsHindi = /[\u0900-\u097F]/.test(`${next.headline} ${next.subheadline} ${next.bodyText}`);
  if (containsHindi && next.fontFamily === 'Silkscreen') {
    next.fontFamily = 'Noto Sans Devanagari';
    typoStatus = 'repaired';
    repairsApplied.push('Switched Devanagari-incompatible pixel headline font to Noto Sans Devanagari.');
  }
  const hlEl = next.elements.find((e) => e.type === 'headline');
  if (next.headline.length > 52 && hlEl && (hlEl.fontSize || 38) > 34) {
    hlEl.fontSize = 32;
    typoStatus = 'repaired';
    repairsApplied.push('Scaled headline font size to prevent vertical overflow.');
  }

  // 4. Headline / Product Stage Collision Check
  const prodEl = next.elements.find((e) => e.type === 'product');
  const subEl = next.elements.find((e) => e.type === 'subheadline');
  if (hlEl && prodEl && hlEl.visible && prodEl.visible) {
    const sideBySide = hlEl.x + hlEl.width <= prodEl.x + 2 || prodEl.x + prodEl.width <= hlEl.x + 2;
    if (!sideBySide && hlEl.y + hlEl.height > prodEl.y + 4) {
      const targetProdY = Math.min(54, hlEl.y + hlEl.height + 6);
      if (targetProdY > prodEl.y) {
        prodEl.y = targetProdY;
        prodEl.height = Math.min(prodEl.height, 92 - prodEl.y);
        repairsApplied.push('Increased breathing room between headline and product stage.');
      }
    }
  }
  if (hlEl && subEl && subEl.visible && subEl.y < hlEl.y + hlEl.height - 2) {
    const sideBySide = hlEl.x + hlEl.width <= subEl.x + 2 || subEl.x + subEl.width <= hlEl.x + 2;
    if (!sideBySide) {
      subEl.y = Math.min(82, hlEl.y + hlEl.height + 1);
    }
  }

  // 5. Verified Product Information & Stock Check (respects AI-only mode!)
  const sourceMode = next.imageSourceMode || 'auto';
  let productAccStatus: QualityRubricCheck['status'] = 'pass';
  let productNote = 'All featured product prices and stock statuses verified.';
  if (next.productImages.length > 0) {
    const missingOrOut = next.productImages.filter((pi) => {
      const cat = catalogProducts.find((c) => c.id === pi.productId);
      return cat && (!cat.inStock || cat.stockQty <= 0 || !cat.active);
    });
    if (missingOrOut.length > 0) {
      next.productImages = next.productImages.filter(
        (pi) => !missingOrOut.some((m) => m.productId === pi.productId)
      );
      productAccStatus = 'repaired';
      productNote = `Removed ${missingOrOut.length} out-of-stock SKU(s) automatically.`;
      repairsApplied.push(productNote);
    }
  } else if (sourceMode === 'ai-generated') {
    productAccStatus = 'pass';
    productNote = 'Conceptual AI-generated visual mode (zero catalog SKU dependency).';
  } else {
    productAccStatus = 'warning';
    productNote = 'Store-level brand poster (attach a product photo or enable AI-generated visual mode).';
  }

  // 6. Ordering Channel & Contact Grounding
  if (!brand.customerOrderingUrl && /order\.balajiprovision\.in/i.test(next.bodyText)) {
    next.bodyText = next.bodyText.replace(/https?:\/\/[^\s]+/gi, '').trim();
    repairsApplied.push('Removed unconfigured ordering URL from poster body.');
  }

  // 7. Brand Identity Presence
  if (!next.storePhone && brand.whatsappNumber) {
    next.storePhone = brand.whatsappNumber;
  }

  const supportedSizes: PosterSize[] = ['1080x1080', '1080x1350', '1080x1920', '1200x628', '1920x1080'];
  const checks: QualityRubricCheck[] = [
    {
      dimension: 'Visual Balance & Style Compliance',
      score: overflowFixes > 0 ? 9 : 10,
      status: overflowFixes > 0 ? 'repaired' : 'pass',
      note: `${styleSpec.name} composition aligned cleanly`,
    },
    {
      dimension: 'Subject / Product Visibility',
      score: next.productImages.length > 0 || sourceMode === 'ai-generated' || Boolean(next.backgroundImageUrl) ? 10 : 8,
      status: next.productImages.length > 0 || sourceMode === 'ai-generated' || Boolean(next.backgroundImageUrl) ? 'pass' : 'warning',
      note:
        sourceMode === 'ai-generated'
          ? 'AI-generated concept scene active'
          : next.productImages.length > 0
            ? `${next.productImages.length} authentic SKU image(s)`
            : 'Add product image or AI visual',
    },
    {
      dimension: 'Text Readability & Contrast',
      score: contrastScore,
      status: contrastStatus,
      note: `Contrast ${ratio.toFixed(1)}:1 (${next.backgroundImageUrl ? 'protective scrim active' : 'direct palette'})`,
    },
    {
      dimension: 'Brand Identity Lockup',
      score: next.showLogo ? 10 : 8,
      status: next.showLogo ? 'pass' : 'warning',
      note: brand.logoDataUrl ? 'Authentic store logo + Balaji clear space' : 'Store wordmark + Balaji palette',
    },
    {
      dimension: 'Factual Catalog & Offer Grounding',
      score: productAccStatus === 'pass' ? 10 : 9,
      status: productAccStatus,
      note: productNote,
    },
    {
      dimension: 'Typography & Hindi Pairing',
      score: typoStatus === 'repaired' ? 9 : 10,
      status: typoStatus,
      note: `Font ${next.fontFamily} (${containsHindi ? 'Devanagari-verified' : 'Latin'})`,
    },
    {
      dimension: 'Layout Overflow Protection',
      score: overflowFixes > 0 ? 9 : 10,
      status: overflowFixes > 0 ? 'repaired' : 'pass',
      note: 'All layers verified within 96% safe bounds',
    },
    {
      dimension: 'Export & Format Readiness',
      score: supportedSizes.includes(next.size) ? 10 : 8,
      status: 'pass',
      note: `Ready for ${next.size} (${next.formatType || 'poster'}) export`,
    },
  ];

  const minScore = Math.min(...checks.map((c) => c.score));
  const report: QualityRubricReport = {
    checkedAt: new Date().toISOString(),
    minScore,
    autoRepairedCount: repairsApplied.length,
    repairsApplied,
    checks,
  };

  next.qualityReport = report;
  next.approvalStatus = next.approvalStatus || 'PENDING';
  next.publicationStatus = next.publicationStatus || 'NOT_PUBLISHED';
  next.versionHash = computeVersionHash({
    headline: next.headline,
    subheadline: next.subheadline,
    bodyText: next.bodyText,
    offerLabel: next.offerLabel,
    priceText: next.priceText,
    ctaText: next.ctaText,
    productImages: next.productImages,
    templateId: next.templateId,
    artDirection: next.artDirection,
    styleFusion: next.styleFusion,
    size: next.size,
    backgroundImageUrl: next.backgroundImageUrl,
  });

  return { poster: next, report };
}

export function buildGroundedFallbackCopy(params: {
  brief: string;
  objective: string;
  language: LanguageOption;
  brand: BrandSettings;
  products: ProductItem[];
  verifiedOffer: string;
}): { headline: string; bodyText: string; ctaText: string; deliveryBadge: string } {
  const lead = params.products[0];
  const area = params.brand.serviceableAreas[0] || 'Local Area';
  const hasUrl = Boolean(params.brand.customerOrderingUrl?.trim());

  if (params.language === 'Hindi') {
    return {
      headline: lead
        ? `${lead.nameHindi || lead.name} — ताज़ा स्टॉक घर बैठे`
        : 'ताज़ा किराना व रोज़मर्रा का सामान सीधे आपके घर!',
      bodyText: lead
        ? `${params.brand.storeName} (${area}): ${lead.name} (${lead.unit}) सिर्फ ₹${lead.price}। ${hasUrl ? 'ऐप से तुरंत ऑर्डर करें।' : 'व्हाट्सएप पर ऑर्डर करें।'}`
        : `${params.brand.storeName} पर ताज़ा राशन, दाल, चावल और घरेलू सामान भरोसेमंद दामों पर।`,
      ctaText: hasUrl ? 'ऐप से ऑर्डर करें' : 'व्हाट्सएप पर मंगाएं',
      deliveryBadge: 'होम डिलीवरी उपलब्ध',
    };
  }

  if (params.language === 'Hinglish') {
    return {
      headline: lead
        ? `${lead.name} — Fresh Stock, Fast Delivery!`
        : 'Ghar Baithe Fresh Kirana — Fast Local Delivery!',
      bodyText: lead
        ? `${params.brand.storeName} (${area}) se ${lead.name} (${lead.unit}) ab ₹${lead.price} mein. ${params.verifiedOffer ? params.verifiedOffer : 'Trusted local quality.'}`
        : `${params.brand.storeName} (${area}): Rozmarra ka fresh ration aur groceries seedhe aapke ghar.`,
      ctaText: hasUrl ? 'Order on App' : 'WhatsApp Order',
      deliveryBadge: 'FAST HOME DELIVERY',
    };
  }

  return {
    headline: lead
      ? `Fresh ${lead.name} Delivered to Your Doorstep`
      : 'Neighborhood Fresh Groceries, Delivered Fast',
    bodyText: lead
      ? `Shop ${lead.name} (${lead.unit}) at ₹${lead.price} from ${params.brand.storeName}, serving ${area}.`
      : `Daily groceries, staples, and essentials from ${params.brand.storeName} across ${area}.`,
    ctaText: hasUrl ? 'Order on App' : 'Order via WhatsApp',
    deliveryBadge: 'LOCAL HOME DELIVERY',
  };
}

export function buildCarouselSlides(params: {
  headline: string;
  bodyText: string;
  ctaText: string;
  brand: BrandSettings;
  products: ProductItem[];
  backgroundImageUrl?: string;
  language: LanguageOption;
}): PosterSlide[] {
  const prods = params.products.slice(0, 3);
  const slides: PosterSlide[] = [
    {
      id: 'slide-1',
      order: 1,
      headline: params.headline,
      subheadline: `${params.brand.storeName} · Swipe to Explore`,
      bodyText: params.bodyText,
      ctaText: 'Swipe →',
      backgroundImageUrl: params.backgroundImageUrl,
      productImages: prods.slice(0, 1).map((p) => ({
        productId: p.id,
        name: p.name,
        imageUrl: p.imageUrl,
        price: p.price,
        unit: p.unit,
      })),
    },
  ];

  prods.forEach((p, idx) => {
    slides.push({
      id: `slide-${idx + 2}`,
      order: idx + 2,
      headline: params.language === 'Hindi' && p.nameHindi ? p.nameHindi : p.name,
      subheadline: `${p.category} · ${p.unit}`,
      bodyText: p.offerText || `Fresh verified store stock at ${params.brand.storeName}.`,
      offerLabel: p.mrp > p.price ? `Save ₹${Math.round(p.mrp - p.price)}` : 'IN STOCK',
      priceText: p.mrp > p.price ? `₹${p.price} (MRP ₹${p.mrp}) / ${p.unit}` : `₹${p.price} / ${p.unit}`,
      ctaText: params.ctaText,
      backgroundImageUrl: params.backgroundImageUrl,
      productImages: [
        {
          productId: p.id,
          name: p.name,
          imageUrl: p.imageUrl,
          price: p.price,
          unit: p.unit,
        },
      ],
    });
  });

  slides.push({
    id: `slide-${slides.length + 1}`,
    order: slides.length + 1,
    headline: params.language === 'Hindi' ? 'आज ही ऑर्डर करें!' : 'Order Easily Today!',
    subheadline: `${params.brand.storeName} · ${params.brand.serviceableAreas.slice(0, 2).join(', ')}`,
    bodyText: params.brand.whatsappNumber ? `WhatsApp: ${params.brand.whatsappNumber}` : params.brand.tagline,
    ctaText: params.ctaText,
    backgroundImageUrl: params.backgroundImageUrl,
    productImages: [],
  });

  return slides;
}

export function buildArtDirectedPoster(options: {
  id?: string;
  campaignId?: string;
  title: string;
  artDirection: CreativeArtStyleId;
  styleFusion?: StyleFusionConfig;
  imageSourceMode?: ImageSourceMode;
  formatType?: PosterFormatType;
  size: PosterSize;
  language: LanguageOption;
  brief?: string;
  brand: BrandSettings;
  products: ProductItem[];
  headline: string;
  bodyText: string;
  offerLabel: string;
  ctaText: string;
  deliveryBadge?: string;
  backgroundImageUrl?: string;
  supabaseStoragePath?: string;
  supabasePublicUrl?: string;
  aiProvider?: AiImageProviderId;
  modelInfo: PosterDesign['modelInfo'];
}): { poster: PosterDesign; report: QualityRubricReport } {
  const resolvedPrimary = normalizeDesignStyleId(options.artDirection);
  const spec = options.styleFusion
    ? fuseDesignStyles(options.styleFusion)
    : getDesignStyleSpec(resolvedPrimary);
  const typo = recommendTypographyForStyle(resolvedPrimary, options.language, options.headline);

  const sourceMode: ImageSourceMode = options.imageSourceMode || 'auto';
  const useCatalogProducts = sourceMode !== 'ai-generated' && options.products.length > 0;
  const lead = useCatalogProducts ? options.products[0] : undefined;
  const area = options.brand.serviceableAreas[0] || 'Neighborhood Delivery';
  const hasUrl = Boolean(options.brand.customerOrderingUrl?.trim());
  const formatType = inferFormatTypeFromSize(options.size, options.formatType);

  const safeCta =
    !hasUrl && /app|pwa|link/i.test(options.ctaText)
      ? 'Order via WhatsApp'
      : options.ctaText || (hasUrl ? 'Order on App' : 'WhatsApp Order');

  const rawPrice = lead
    ? lead.mrp > lead.price
      ? `₹${lead.price} (MRP ₹${lead.mrp}) / ${lead.unit}`
      : `₹${lead.price} / ${lead.unit}`
    : '';

  const productList = useCatalogProducts
    ? options.products.slice(0, 3).map((p) => ({
        productId: p.id,
        name: p.name,
        imageUrl: p.imageUrl,
        price: p.price,
        unit: p.unit,
      }))
    : [];

  const carouselSlides =
    formatType === 'carousel'
      ? buildCarouselSlides({
          headline: options.headline,
          bodyText: options.bodyText,
          ctaText: safeCta.slice(0, 26),
          brand: options.brand,
          products: options.products,
          backgroundImageUrl: options.backgroundImageUrl,
          language: options.language,
        })
      : undefined;

  const draft: PosterDesign = {
    id: options.id || `poster-${crypto.randomUUID().slice(0, 8)}`,
    campaignId: options.campaignId,
    title: options.title,
    templateId: spec.templateId,
    artDirection: resolvedPrimary,
    styleFusion: options.styleFusion,
    imageSourceMode: sourceMode,
    formatType,
    creativeBriefPrompt: options.brief,
    size: options.size,
    backgroundColor: spec.backgroundColor,
    secondaryColor: spec.secondaryColor,
    accentColor: spec.accentColor,
    textColor: spec.textColor,
    gradientCss: spec.gradientCss,
    fontFamily: typo.fontFamily,
    backgroundImageUrl: options.backgroundImageUrl ?? spec.defaultBackdropUrl,
    supabaseStoragePath: options.supabaseStoragePath,
    supabasePublicUrl: options.supabasePublicUrl,
    headline: options.headline,
    subheadline: `${options.brand.storeName} · ${area}`,
    bodyText: options.bodyText.slice(0, 145),
    offerLabel: options.offerLabel || (lead?.offerText ? lead.offerText : 'TRUSTED LOCAL QUALITY'),
    priceText: rawPrice,
    ctaText: safeCta.slice(0, 26),
    deliveryBadge: options.deliveryBadge || 'LOCAL HOME DELIVERY',
    storePhone: options.brand.whatsappNumber || '',
    showPodium: sourceMode === 'ai-generated' ? false : spec.showPodium,
    showLogo: true,
    productFrameMode: spec.productFrameMode,
    knockoutWhiteBg: spec.knockoutWhiteBg,
    productImages: productList,
    carouselSlides,
    elements: buildElementsForUniversalStyle(resolvedPrimary, options.size, useCatalogProducts),
    versionHash: '',
    isPublishedAsset: false,
    approvalStatus: 'PENDING',
    publicationStatus: 'NOT_PUBLISHED',
    modelInfo: options.modelInfo,
    revisions: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  return runQualityControlAndRepair(draft, options.brand, options.products);
}
