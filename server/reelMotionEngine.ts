import fs from 'node:fs';
import path from 'node:path';
import type {
  BrandSettings,
  ProductItem,
  ReelProject,
  ReelScene,
  ReelSubtitleCue,
  ReelTransitionType,
} from './types.ts';
import { resolveReelStyleSpec } from './reelDirector.ts';

export function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function wrapTextLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

export function parseResolution(res: string | undefined): { width: number; height: number } {
  if (res === '540x960') return { width: 540, height: 960 };
  if (res === '720x1280') return { width: 720, height: 1280 };
  return { width: 1080, height: 1920 };
}

export function mapTransitionToFfmpegXfade(t: ReelTransitionType | undefined): {
  xfade: string;
  duration: number;
} {
  switch (t) {
    case 'wipe-left':
      return { xfade: 'wipeleft', duration: 0.36 };
    case 'wipe-up':
      return { xfade: 'slideup', duration: 0.36 };
    case 'zoom-blur':
      return { xfade: 'radial', duration: 0.34 };
    case 'radial':
      return { xfade: 'circleopen', duration: 0.38 };
    case 'slide':
      return { xfade: 'smoothleft', duration: 0.36 };
    case 'zoom':
      return { xfade: 'smoothup', duration: 0.36 };
    case 'cut':
      return { xfade: 'fadefast', duration: 0.14 };
    case 'fade':
    default:
      return { xfade: 'fadefast', duration: 0.35 };
  }
}

export function getStyleColors(reel: ReelProject, scene: ReelScene): {
  bgPrimary: string;
  bgSecondary: string;
  accent: string;
  textColor: string;
  isLight: boolean;
} {
  const styleId =
    reel.resolvedVisualStyle ||
    (reel.visualStyle && reel.visualStyle !== 'auto' ? reel.visualStyle : 'vector-art');
  const spec = resolveReelStyleSpec(styleId);
  const bgPrimary = scene.bgColor || spec.bgPrimary;
  const isLight = /^#FFF/i.test(bgPrimary) || (spec.isLightBg && scene.sceneType !== 'hook');
  return {
    bgPrimary,
    bgSecondary: spec.bgSecondary,
    accent: scene.accentColor || spec.accentColor,
    textColor: isLight ? '#171717' : '#FFFFFF',
    isLight,
  };
}

export function buildBackgroundSvg(
  w: number,
  h: number,
  scene: ReelScene,
  reel: ReelProject
): string {
  const { bgPrimary, bgSecondary, accent, isLight } = getStyleColors(reel, scene);
  const bw = Math.round(w * 1.14);
  const bh = Math.round(h * 1.14);
  const spotColor = scene.sceneType === 'hook' ? '#FFB347' : accent;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${bw}" height="${bh}" viewBox="0 0 1232 2188">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${escapeXml(bgPrimary)}"/>
      <stop offset="55%" stop-color="${escapeXml(bgSecondary)}"/>
      <stop offset="100%" stop-color="${isLight ? '#FFEDD5' : '#0B0B0E'}"/>
    </linearGradient>
    <radialGradient id="spot1" cx="50%" cy="48%" r="55%">
      <stop offset="0%" stop-color="${escapeXml(spotColor)}" stop-opacity="${isLight ? '0.28' : '0.45'}"/>
      <stop offset="55%" stop-color="${escapeXml(spotColor)}" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="${escapeXml(bgPrimary)}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="spotTop" cx="85%" cy="12%" r="45%">
      <stop offset="0%" stop-color="#FF8A00" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#FF8A00" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1232" height="2188" fill="url(#bgGrad)"/>
  <rect width="1232" height="2188" fill="url(#spot1)"/>
  <rect width="1232" height="2188" fill="url(#spotTop)"/>
  <g opacity="${isLight ? '0.12' : '0.09'}" stroke="${isLight ? '#F97316' : '#FFFFFF'}" stroke-width="2" fill="none">
    <circle cx="616" cy="1120" r="340"/>
    <circle cx="616" cy="1120" r="510"/>
    <circle cx="616" cy="1120" r="680"/>
  </g>
</svg>`;
}

export function buildParticlesSvg(w: number, h: number, accent: string): string {
  const ph = Math.round(h * 1.4);
  const specs = [
    { cx: 140, cy: 360, r: 10, o: 0.65 },
    { cx: 920, cy: 480, r: 14, o: 0.5 },
    { cx: 260, cy: 760, r: 7, o: 0.75 },
    { cx: 810, cy: 920, r: 18, o: 0.35 },
    { cx: 180, cy: 1220, r: 12, o: 0.55 },
    { cx: 940, cy: 1380, r: 9, o: 0.7 },
    { cx: 420, cy: 1620, r: 16, o: 0.4 },
    { cx: 740, cy: 1880, r: 11, o: 0.65 },
    { cx: 210, cy: 2150, r: 15, o: 0.45 },
    { cx: 880, cy: 2350, r: 8, o: 0.72 },
    { cx: 560, cy: 620, r: 6, o: 0.8 },
    { cx: 640, cy: 1480, r: 7, o: 0.75 },
  ];

  const orbs = specs
    .map(
      (s) =>
        `<circle cx="${s.cx}" cy="${s.cy}" r="${s.r * 2.4}" fill="${escapeXml(accent)}" opacity="${(s.o * 0.32).toFixed(2)}"/>
         <circle cx="${s.cx}" cy="${s.cy}" r="${s.r}" fill="#FFF7ED" opacity="${s.o.toFixed(2)}"/>`
    )
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${ph}" viewBox="0 0 1080 2688">
  ${orbs}
</svg>`;
}

export function buildScenePropSvg(
  w: number,
  h: number,
  scene: ReelScene,
  brand: BrandSettings,
  products: ProductItem[],
  isEndCard = false
): string | null {
  if (isEndCard) {
    const logoInitial = escapeXml((brand.logoText || brand.storeName || 'B').slice(0, 1).toUpperCase());
    const hasCustomLogo = Boolean(brand.logoDataUrl && brand.logoDataUrl.startsWith('data:image/'));
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1080 1920">
      <defs>
        <radialGradient id="ringGlow" cx="50%" cy="38%" r="42%">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.35"/>
          <stop offset="100%" stop-color="#F97316" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="cardGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FFFFFF"/>
          <stop offset="100%" stop-color="#FFF7ED"/>
        </linearGradient>
      </defs>
      <circle cx="540" cy="680" r="420" fill="url(#ringGlow)"/>
      <circle cx="540" cy="680" r="245" fill="none" stroke="#FFFFFF" stroke-opacity="0.28" stroke-width="4"/>
      <rect x="405" y="545" width="270" height="270" rx="64" fill="url(#cardGrad)" stroke="#FFEDD5" stroke-width="6"/>
      ${
        hasCustomLogo
          ? `<image href="${escapeXml(brand.logoDataUrl!)}" x="435" y="575" width="210" height="210" preserveAspectRatio="xMidYMid meet"/>`
          : `<text x="540" y="728" text-anchor="middle" font-family="Plus Jakarta Sans, DejaVu Sans" font-weight="900" font-size="146" fill="#F97316">${logoInitial}</text>`
      }
    </svg>`;
  }

  const st = scene.sceneType || (scene.showPodium ? 'product-showcase' : 'hook');

  if (st === 'hook') {
    // Stylized 3D Balaji Orange Grocery Bag Prop
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1080 1920">
      <defs>
        <linearGradient id="bagBody" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FFFFFF"/>
          <stop offset="100%" stop-color="#FFF7ED"/>
        </linearGradient>
        <linearGradient id="bagSide" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FFEDD5"/>
          <stop offset="100%" stop-color="#FDBA74"/>
        </linearGradient>
        <radialGradient id="bagShadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#000000" stop-opacity="0.48"/>
          <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <ellipse cx="540" cy="1470" rx="285" ry="52" fill="url(#bagShadow)"/>
      <!-- Fresh greens peeking out of bag -->
      <ellipse cx="430" cy="960" rx="70" ry="120" transform="rotate(-18 430 960)" fill="#22C55E"/>
      <ellipse cx="550" cy="940" rx="85" ry="130" fill="#F59E0B"/>
      <ellipse cx="660" cy="965" rx="68" ry="115" transform="rotate(16 660 965)" fill="#16A34A"/>
      <!-- Handles -->
      <path d="M430 1010 C430 890, 650 890, 650 1010" fill="none" stroke="#FFFFFF" stroke-width="22" stroke-linecap="round"/>
      <!-- Front bag body -->
      <path d="M310 1005 L730 1005 L770 1435 C772 1455 756 1470 736 1470 L304 1470 C284 1470 268 1455 270 1435 Z" fill="url(#bagBody)"/>
      <!-- Side gusset fold -->
      <path d="M730 1005 L805 1030 L830 1410 L768 1455 Z" fill="url(#bagSide)"/>
      <!-- Orange Balaji crest on bag -->
      <rect x="375" y="1125" width="290" height="210" rx="28" fill="#F97316"/>
      <text x="520" y="1225" text-anchor="middle" font-family="Plus Jakarta Sans, DejaVu Sans" font-weight="900" font-size="68" fill="#FFFFFF">BALAJI</text>
      <text x="520" y="1282" text-anchor="middle" font-family="Noto Sans Devanagari, DejaVu Sans" font-weight="700" font-size="34" fill="#FFF7ED">FRESH KIRANA</text>
    </svg>`;
  }

  if (st === 'convenience') {
    // Warm Indian Home Doorstep Delivery Illustration
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1080 1920">
      <defs>
        <linearGradient id="doorWarm" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#FFF7ED"/>
          <stop offset="100%" stop-color="#FED7AA"/>
        </linearGradient>
        <linearGradient id="crateGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#FF8A00"/>
          <stop offset="100%" stop-color="#C2410C"/>
        </linearGradient>
      </defs>
      <!-- Archway doorway frame -->
      <rect x="190" y="690" width="700" height="790" rx="340" fill="#292524" stroke="#FF8A00" stroke-width="8" stroke-opacity="0.7"/>
      <rect x="235" y="735" width="610" height="745" rx="300" fill="url(#doorWarm)" fill-opacity="0.95"/>
      <!-- Warm wooden door panel -->
      <rect x="315" y="810" width="450" height="630" rx="22" fill="#7C2D12"/>
      <rect x="355" y="860" width="165" height="230" rx="12" fill="#9A3412"/>
      <rect x="560" y="860" width="165" height="230" rx="12" fill="#9A3412"/>
      <circle cx="725" cy="1135" r="14" fill="#FBBF24"/>
      <!-- Floor porch & welcome mat -->
      <rect x="140" y="1435" width="800" height="54" rx="27" fill="#171717"/>
      <ellipse cx="540" cy="1445" rx="260" ry="28" fill="#F97316" fill-opacity="0.85"/>
      <!-- Neat Balaji grocery delivery box at doorstep -->
      <rect x="370" y="1235" width="340" height="190" rx="24" fill="url(#crateGrad)" stroke="#FFF7ED" stroke-width="6"/>
      <text x="540" y="1325" text-anchor="middle" font-family="Plus Jakarta Sans, DejaVu Sans" font-weight="900" font-size="44" fill="#FFFFFF">BALAJI BASKET</text>
      <text x="540" y="1378" text-anchor="middle" font-family="Noto Sans Devanagari, DejaVu Sans" font-weight="700" font-size="28" fill="#FFF7ED">घर तक सुरक्षित डिलीवरी</text>
    </svg>`;
  }

  if (st === 'easy-ordering') {
    // Animated Smartphone Ordering UI Screen using ONLY verified catalog items & brand store details
    const items = products.filter((p) => p.inStock && p.active).slice(0, 3);
    const rows = items
      .map((p, idx) => {
        const ry = 900 + idx * 142;
        return `
        <rect x="295" y="${ry}" width="490" height="118" rx="22" fill="#FFF7ED" stroke="#FED7AA" stroke-width="3"/>
        <circle cx="348" cy="${ry + 59}" r="30" fill="#F97316" fill-opacity="0.18"/>
        <text x="348" y="${ry + 69}" text-anchor="middle" font-family="Plus Jakarta Sans, DejaVu Sans" font-weight="800" font-size="24" fill="#EA580C">${idx + 1}</text>
        <text x="396" y="${ry + 52}" font-family="Plus Jakarta Sans, Noto Sans Devanagari" font-weight="700" font-size="27" fill="#171717">${escapeXml(p.name.slice(0, 22))}</text>
        <text x="396" y="${ry + 88}" font-family="Plus Jakarta Sans, DejaVu Sans" font-weight="600" font-size="22" fill="#64748B">${escapeXml(p.unit)}</text>
        <rect x="660" y="${ry + 32}" width="104" height="52" rx="14" fill="#F97316"/>
        <text x="712" y="${ry + 67}" text-anchor="middle" font-family="Plus Jakarta Sans, DejaVu Sans" font-weight="800" font-size="25" fill="#FFFFFF">₹${p.price}</text>`;
      })
      .join('\n');

    const ctaLabel = brand.customerOrderingUrl ? 'ORDER ON BALAJI APP' : 'SEND LIST ON WHATSAPP';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1080 1920">
      <defs>
        <linearGradient id="phoneFrame" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#27272A"/>
          <stop offset="100%" stop-color="#09090B"/>
        </linearGradient>
      </defs>
      <rect x="242" y="655" width="596" height="870" rx="58" fill="url(#phoneFrame)" stroke="#FF8A00" stroke-width="6"/>
      <rect x="266" y="685" width="548" height="810" rx="42" fill="#FFFFFF"/>
      <!-- Top Phone Notch & App Header -->
      <rect x="266" y="685" width="548" height="175" rx="36" fill="#F97316"/>
      <rect x="445" y="704" width="190" height="22" rx="11" fill="#171717" fill-opacity="0.32"/>
      <text x="540" y="776" text-anchor="middle" font-family="Plus Jakarta Sans, Noto Sans Devanagari" font-weight="800" font-size="34" fill="#FFFFFF">${escapeXml(brand.storeName.slice(0, 26))}</text>
      <text x="540" y="820" text-anchor="middle" font-family="Plus Jakarta Sans, Noto Sans Devanagari" font-weight="600" font-size="22" fill="#FFF7ED">Verified Fresh Grocery Basket</text>
      ${rows}
      <!-- App Checkout CTA Bar -->
      <rect x="295" y="1352" width="490" height="92" rx="24" fill="#171717"/>
      <text x="540" y="1408" text-anchor="middle" font-family="Plus Jakarta Sans, DejaVu Sans" font-weight="800" font-size="28" fill="#FFFFFF">${escapeXml(ctaLabel)}</text>
      <circle cx="715" cy="1398" r="24" fill="#F97316" fill-opacity="0.35" stroke="#FF8A00" stroke-width="4"/>
    </svg>`;
  }

  if (scene.showPodium !== false) {
    // Multi-tier 3D Orange & Charcoal Glowing Stage Podium
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1080 1920">
      <defs>
        <radialGradient id="pedTop" cx="50%" cy="38%" r="55%">
          <stop offset="0%" stop-color="#FFE0B2"/>
          <stop offset="55%" stop-color="#FF8A00"/>
          <stop offset="100%" stop-color="#EA580C"/>
        </radialGradient>
        <linearGradient id="pedSide" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#9A3412"/>
          <stop offset="50%" stop-color="#F97316"/>
          <stop offset="100%" stop-color="#7C2D12"/>
        </linearGradient>
        <radialGradient id="floorGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#F97316" stop-opacity="0.52"/>
          <stop offset="100%" stop-color="#F97316" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <ellipse cx="540" cy="1450" rx="420" ry="95" fill="url(#floorGlow)"/>
      <!-- Base Tier -->
      <path d="M190 1355 L190 1425 A350 75 0 0 0 890 1425 L890 1355 Z" fill="#1F1916"/>
      <ellipse cx="540" cy="1355" rx="350" ry="75" fill="#3B2F2B"/>
      <!-- Upper Glowing Orange Tier -->
      <path d="M240 1245 L240 1320 A300 66 0 0 0 840 1320 L840 1245 Z" fill="url(#pedSide)"/>
      <ellipse cx="540" cy="1245" rx="300" ry="66" fill="url(#pedTop)" stroke="#FFF7ED" stroke-opacity="0.45" stroke-width="3"/>
    </svg>`;
  }

  return null;
}

export function buildSceneTypographySvg(
  w: number,
  h: number,
  scene: ReelScene,
  reel: ReelProject,
  brand: BrandSettings,
  isEndCard = false
): string {
  const { textColor, isLight } = getStyleColors(reel, scene);
  const storeName = escapeXml(brand.storeName);

  if (isEndCard) {
    const headlineLines = wrapTextLines(reel.endCardHeadline || brand.storeName, 20, 2);
    const ctaLines = wrapTextLines(reel.endCardCta || 'अब किराना मंगाइए घर बैठे!', 26, 2);
    const orderInfo = brand.customerOrderingUrl
      ? brand.customerOrderingUrl.replace(/^https?:\/\//i, '')
      : `WhatsApp: ${brand.whatsappNumber}`;
    const addressLine = brand.storeAddress ? brand.storeAddress.slice(0, 48) : '';

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1080 1920">
      <g>
        ${headlineLines
          .map(
            (ln, i) =>
              `<text x="540" y="${960 + i * 84}" text-anchor="middle" font-family="Noto Sans Devanagari, Plus Jakarta Sans, DejaVu Sans" font-weight="900" font-size="68" fill="#FFFFFF">${escapeXml(ln)}</text>`
          )
          .join('\n')}
        ${ctaLines
          .map(
            (ln, i) =>
              `<text x="540" y="${1145 + i * 62}" text-anchor="middle" font-family="Noto Sans Devanagari, Plus Jakarta Sans, DejaVu Sans" font-weight="800" font-size="48" fill="#FFF7ED">${escapeXml(ln)}</text>`
          )
          .join('\n')}
        <rect x="200" y="1310" width="680" height="106" rx="30" fill="#FFFFFF"/>
        <text x="540" y="1376" text-anchor="middle" font-family="Plus Jakarta Sans, DejaVu Sans" font-weight="900" font-size="36" fill="#EA580C">${escapeXml(orderInfo.slice(0, 34))}</text>
        ${
          addressLine
            ? `<text x="540" y="1475" text-anchor="middle" font-family="Noto Sans Devanagari, Plus Jakarta Sans" font-weight="600" font-size="27" fill="#FFEDD5">${escapeXml(addressLine)}</text>`
            : ''
        }
      </g>
    </svg>`;
  }

  const headlineLines = wrapTextLines(scene.overlayText, 19, 3);
  const subLines = wrapTextLines(scene.subText, 32, 2);
  const badgeText = escapeXml((scene.badgeText || 'BALAJI FRESH').slice(0, 24));
  const subColor = isLight ? '#C2410C' : '#FDE68A';
  const scrimFill = isLight ? '#FFFFFF' : '#000000';
  const headlineYStart = 325;
  const subYStart = headlineYStart + headlineLines.length * 82 + 24;

  const ctaLabel = brand.customerOrderingUrl ? 'Order on App' : `WhatsApp ${brand.whatsappNumber}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1080 1920">
    <!-- Top Brand Header Strip (Instagram Reel safe-zone below top 95px) -->
    <rect x="64" y="102" width="952" height="78" rx="22" fill="${scrimFill}" fill-opacity="${isLight ? '0.78' : '0.42'}" stroke="#F97316" stroke-opacity="0.4" stroke-width="2"/>
    <text x="102" y="152" font-family="Plus Jakarta Sans, Noto Sans Devanagari, DejaVu Sans" font-weight="800" font-size="30" fill="${textColor}">${storeName}</text>
    <rect x="688" y="116" width="308" height="50" rx="14" fill="#F97316"/>
    <text x="842" y="150" text-anchor="middle" font-family="Noto Sans Devanagari, Plus Jakarta Sans, DejaVu Sans" font-weight="800" font-size="23" fill="#FFFFFF">${badgeText}</text>

    <!-- Primary Kinetic Headline Block -->
    ${headlineLines
      .map(
        (ln, i) =>
          `<text x="540" y="${headlineYStart + i * 82}" text-anchor="middle" font-family="Noto Sans Devanagari, Plus Jakarta Sans, DejaVu Sans" font-weight="900" font-size="66" fill="${textColor}">${escapeXml(ln)}</text>`
      )
      .join('\n')}
    ${subLines
      .map(
        (ln, i) =>
          `<text x="540" y="${subYStart + i * 44}" text-anchor="middle" font-family="Noto Sans Devanagari, Plus Jakarta Sans, DejaVu Sans" font-weight="700" font-size="34" fill="${subColor}">${escapeXml(ln)}</text>`
      )
      .join('\n')}

    <!-- Bottom Verified Action Pill (Above Reel bottom safe zone) -->
    <rect x="210" y="1675" width="660" height="86" rx="24" fill="#F97316"/>
    <text x="540" y="1730" text-anchor="middle" font-family="Noto Sans Devanagari, Plus Jakarta Sans, DejaVu Sans" font-weight="800" font-size="32" fill="#FFFFFF">${escapeXml(ctaLabel.slice(0, 34))}</text>
  </svg>`;
}

export function buildProductFrameSvg(w: number, name: string, priceStr: string): string {
  const cardW = Math.round(w * 0.42);
  const cardH = Math.round(cardW * 1.14);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${cardW}" height="${cardH}" viewBox="0 0 420 480">
    <defs>
      <radialGradient id="sh" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#000000" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <ellipse cx="210" cy="445" rx="165" ry="26" fill="url(#sh)"/>
    <rect x="20" y="16" width="380" height="408" rx="44" fill="#FFFFFF" stroke="#FF8A00" stroke-width="5"/>
    <rect x="75" y="388" width="270" height="58" rx="18" fill="#171717" stroke="#F97316" stroke-width="3"/>
    <text x="210" y="427" text-anchor="middle" font-family="Plus Jakarta Sans, Noto Sans Devanagari, DejaVu Sans" font-weight="800" font-size="25" fill="#FFB347">${escapeXml(priceStr || name.slice(0, 18))}</text>
  </svg>`;
}

export function computeSubtitleTimeline(reel: ReelProject): ReelSubtitleCue[] {
  const cues: ReelSubtitleCue[] = [];
  let cursor = 0;
  for (let i = 0; i < reel.scenes.length; i++) {
    const sc = reel.scenes[i];
    const dur = Math.max(2, Number(sc.durationSec) || 3);
    const transOverlap = i > 0 ? mapTransitionToFfmpegXfade(sc.transition).duration : 0;
    const start = Math.max(0, cursor - (i > 0 ? transOverlap * 0.5 : 0));
    const end = Math.max(start + 1.2, start + dur - 0.25);
    const text = (sc.subtitleText || sc.voiceoverSegment || sc.overlayText || '').trim();
    if (text) {
      cues.push({
        startSec: Number(start.toFixed(2)),
        endSec: Number(end.toFixed(2)),
        text,
      });
    }
    cursor += dur - (i > 0 ? transOverlap : 0);
  }
  return cues;
}

function formatAssTime(sec: number): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const whole = Math.floor(rem);
  const cs = Math.floor((rem - whole) * 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function writeAssSubtitlesFile(
  destPath: string,
  cues: ReelSubtitleCue[],
  width: number,
  height: number
): void {
  const fontSize = Math.round(36 * (width / 1080));
  const marginV = Math.round(285 * (height / 1920));
  const marginLR = Math.round(70 * (width / 1080));

  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: BalajiSub,Noto Sans Devanagari,${fontSize},&H00FFFFFF,&H000088FF,&H90000000,&HB0101114,1,0,0,0,100,100,0,0,4,14,0,2,${marginLR},${marginLR},${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const lines = cues.map((c) => {
    const clean = c.text.replace(/[\r\n]+/g, ' ').replace(/[{}]/g, '');
    return `Dialogue: 0,${formatAssTime(c.startSec)},${formatAssTime(c.endSec)},BalajiSub,,0,0,0,,{\\fad(160,140)}${clean}`;
  });

  fs.writeFileSync(destPath, header + lines.join('\n') + '\n', 'utf-8');
}
