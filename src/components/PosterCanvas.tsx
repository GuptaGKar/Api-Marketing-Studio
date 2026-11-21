import React from 'react';
import { normalizeDesignStyleId } from '../lib/posterStyles';
import type {
  BrandSettings,
  PosterDesign,
  PosterElement,
  PosterSize,
  PosterSlide,
} from '../types/studio';

interface PosterCanvasProps {
  poster: PosterDesign;
  brandSettings: BrandSettings;
  interactive?: boolean;
  selectedElId?: string;
  onSelectElement?: (id: string) => void;
  onStartDrag?: (el: PosterElement, e: React.PointerEvent) => void;
  onPointerMove?: (e: React.PointerEvent) => void;
  onStopDrag?: () => void;
  canvasRef?: React.RefObject<HTMLDivElement | null>;
  scale?: number;
  className?: string;
  slideOverride?: PosterSlide | null;
}

const SIZE_RATIO_CLASS: Record<PosterSize, string> = {
  '1080x1080': 'aspect-square',
  '1080x1350': 'aspect-[4/5]',
  '1080x1920': 'aspect-[9/16]',
  '1200x628': 'aspect-[1200/628]',
  '1920x1080': 'aspect-video',
};

function isLightHex(hex: string): boolean {
  const clean = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 145;
}

function parsePriceDisplay(priceText: string): { main: string; mrp?: string; unit?: string } {
  const mrpMatch = priceText.match(/\(MRP\s*(₹[^)]+)\)/i);
  const mrp = mrpMatch?.[1]?.trim();
  const stripped = priceText.replace(/\(MRP\s*₹[^)]+\)/i, '').trim();
  const parts = stripped.split('/').map((s) => s.trim());
  return {
    main: parts[0] || stripped,
    mrp,
    unit: parts[1],
  };
}

export function PosterCanvas({
  poster,
  brandSettings,
  interactive = false,
  selectedElId,
  onStartDrag,
  onPointerMove,
  onStopDrag,
  canvasRef,
  scale = 1,
  className = '',
  slideOverride,
}: PosterCanvasProps) {
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const spotGradId = `spot-${uid}`;
  const halftoneId = `halftone-${uid}`;
  const ratioClass = SIZE_RATIO_CLASS[poster.size] || 'aspect-square';
  const styleId = normalizeDesignStyleId(poster.artDirection);
  const isLightSurface = isLightHex(poster.backgroundColor);
  const frameMode = poster.productFrameMode || (poster.showPodium ? 'pedestal-hero' : 'studio-card');
  const knockout = Boolean(poster.knockoutWhiteBg) && isLightSurface;

  const activeHeadline = slideOverride ? slideOverride.headline : poster.headline;
  const activeSubheadline = slideOverride ? slideOverride.subheadline : poster.subheadline;
  const activeBodyText = slideOverride ? slideOverride.bodyText : poster.bodyText;
  const activeOfferLabel = slideOverride ? slideOverride.offerLabel || poster.offerLabel : poster.offerLabel;
  const activePriceText = slideOverride ? slideOverride.priceText || '' : poster.priceText;
  const activeCtaText = slideOverride ? slideOverride.ctaText : poster.ctaText;
  const activeBgUrl = slideOverride?.backgroundImageUrl || poster.backgroundImageUrl;
  const activeProducts = slideOverride ? slideOverride.productImages : poster.productImages;

  const priceParsed = parsePriceDisplay(activePriceText || '');
  const isCondensed = poster.fontFamily === 'Barlow Condensed';
  const isSerif =
    poster.fontFamily === 'Playfair Display' ||
    poster.fontFamily === 'Cormorant Garamond' ||
    poster.fontFamily === 'Noto Serif Devanagari';
  const isPixel = poster.fontFamily === 'Silkscreen' || styleId === 'pixel-art';
  const isHandwritten = poster.fontFamily === 'Kalam' || styleId === 'handwritten-design';
  const isPopArt = styleId === 'pop-art';
  const isHindiText =
    poster.fontFamily === 'Noto Sans Devanagari' ||
    poster.fontFamily === 'Noto Serif Devanagari' ||
    /[\u0900-\u097F]/.test(activeHeadline);

  const outerStyleClass =
    isPopArt
      ? 'border-[3px] border-[#171717] shadow-[6px_6px_0px_#171717] rounded-none'
      : isPixel
        ? 'border-[4px] border-[#171717] rounded-none shadow-[5px_5px_0px_#EA580C]'
        : styleId === 'swiss-design'
          ? 'rounded-sm shadow-xl border border-black/15'
          : 'rounded-lg shadow-xl';

  return (
    <div
      ref={canvasRef}
      onPointerMove={interactive ? onPointerMove : undefined}
      onPointerUp={interactive ? onStopDrag : undefined}
      onPointerLeave={interactive ? onStopDrag : undefined}
      style={{
        backgroundColor: poster.backgroundColor,
        backgroundImage: poster.gradientCss || undefined,
        color: poster.textColor,
        fontFamily: `'${poster.fontFamily}', 'Noto Sans Devanagari', 'Noto Serif Devanagari', 'Kalam', 'Plus Jakarta Sans', sans-serif`,
        imageRendering: isPixel ? 'pixelated' : undefined,
      }}
      className={`relative w-full overflow-hidden select-none ${ratioClass} ${outerStyleClass} ${className}`}
    >
      {/* Layer 1: Optional Photo/AI Backdrop */}
      {activeBgUrl && (
        <img
          src={activeBgUrl}
          alt="Poster backdrop"
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-85"
        />
      )}

      {/* Layer 2: Protective Editorial Scrim when backdrop photo is active */}
      {activeBgUrl && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: isLightSurface
              ? 'linear-gradient(180deg, rgba(255,247,237,0.82) 0%, rgba(255,247,237,0.22) 52%, rgba(255,247,237,0.86) 100%)'
              : 'linear-gradient(180deg, rgba(16,17,20,0.74) 0%, rgba(16,17,20,0.24) 52%, rgba(16,17,20,0.84) 100%)',
          }}
        />
      )}

      {/* Layer 3: Universal 12-Style Architectural & Ornamental Vector Layer */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 400 400"
        preserveAspectRatio="none"
      >
        <defs>
          <radialGradient id={spotGradId} cx="50%" cy="54%" r="54%">
            <stop offset="0%" stopColor={poster.accentColor} stopOpacity="0.24" />
            <stop offset="65%" stopColor={poster.accentColor} stopOpacity="0.06" />
            <stop offset="100%" stopColor={poster.accentColor} stopOpacity="0" />
          </radialGradient>
          <pattern id={halftoneId} x="0" y="0" width="14" height="14" patternUnits="userSpaceOnUse">
            <circle cx="4" cy="4" r="2.1" fill={poster.accentColor} fillOpacity="0.18" />
          </pattern>
        </defs>

        {!isPixel && !isPopArt && (
          <rect x="0" y="0" width="400" height="400" fill={`url(#${spotGradId})`} />
        )}

        {/* Style 01: MINIMALISM */}
        {styleId === 'minimalism' && (
          <g>
            <rect
              x="16"
              y="16"
              width="368"
              height="368"
              rx="10"
              fill="none"
              stroke={poster.accentColor}
              strokeOpacity="0.22"
              strokeWidth="1"
            />
            <line x1="28" y1="364" x2="110" y2="364" stroke={poster.accentColor} strokeOpacity="0.45" strokeWidth="1.5" />
          </g>
        )}

        {/* Style 02: MAXIMALISM */}
        {styleId === 'maximalism' && (
          <g>
            <circle cx="200" cy="230" r="145" fill="none" stroke="#FBBF24" strokeOpacity="0.22" strokeWidth="2" strokeDasharray="8 6" />
            <circle cx="200" cy="230" r="182" fill="none" stroke="#FF8A00" strokeOpacity="0.2" strokeWidth="1.5" strokeDasharray="3 5" />
            <path d="M0 0 Q40 28 80 0 Q120 28 160 0 Q200 28 240 0 Q280 28 320 0 Q360 28 400 0" fill="none" stroke="#FBBF24" strokeWidth="2.5" opacity="0.55" />
            <polygon points="345,48 351,62 365,64 353,73 356,87 345,79 334,87 337,73 325,64 339,62" fill="#FBBF24" opacity="0.32" />
            <polygon points="48,318 53,328 64,330 55,337 58,348 48,342 38,348 41,337 32,330 43,328" fill="#FF8A00" opacity="0.32" />
          </g>
        )}

        {/* Style 03: SURREALISM */}
        {styleId === 'surrealism' && (
          <g>
            <circle cx="310" cy="96" r="56" fill={poster.accentColor} fillOpacity="0.22" />
            <circle cx="310" cy="96" r="76" fill="none" stroke="#FFEDD5" strokeOpacity="0.25" strokeWidth="1" />
            <path d="M0 325 Q200 245 400 325 L400 400 L0 400 Z" fill={poster.secondaryColor} fillOpacity="0.55" />
            <ellipse cx="200" cy="235" rx="150" ry="42" fill="none" stroke="#FF8A00" strokeOpacity="0.28" strokeWidth="1.5" />
          </g>
        )}

        {/* Style 04: SWISS DESIGN */}
        {styleId === 'swiss-design' && (
          <g>
            <line x1="133" y1="0" x2="133" y2="400" stroke="#171717" strokeOpacity="0.14" strokeWidth="1" />
            <line x1="266" y1="0" x2="266" y2="400" stroke="#171717" strokeOpacity="0.14" strokeWidth="1" />
            <line x1="0" y1="150" x2="400" y2="150" stroke="#171717" strokeOpacity="0.14" strokeWidth="1" />
            <rect x="0" y="0" width="12" height="400" fill="#F97316" />
            <rect x="280" y="295" width="120" height="105" fill="#171717" fillOpacity="0.08" />
            <circle cx="350" cy="64" r="32" fill="#F97316" fillOpacity="0.2" />
          </g>
        )}

        {/* Style 05: EDITORIAL DESIGN */}
        {styleId === 'editorial-design' && (
          <g>
            <rect x="18" y="18" width="364" height="364" fill="none" stroke="#FFF7ED" strokeOpacity="0.22" strokeWidth="1" />
            <line x1="24" y1="54" x2="376" y2="54" stroke="#FFF7ED" strokeOpacity="0.18" strokeWidth="1" />
            <line x1="24" y1="348" x2="376" y2="348" stroke="#FFF7ED" strokeOpacity="0.18" strokeWidth="1" />
            <line x1="200" y1="175" x2="200" y2="335" stroke={poster.accentColor} strokeOpacity="0.2" strokeWidth="1" />
          </g>
        )}

        {/* Style 06: PIXEL ART */}
        {styleId === 'pixel-art' && (
          <g shapeRendering="crispEdges">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => (
              <rect
                key={i}
                x={i * 34}
                y={i % 2 === 0 ? 0 : 12}
                width="18"
                height="12"
                fill={poster.accentColor}
                fillOpacity="0.22"
              />
            ))}
            <rect x="16" y="340" width="368" height="8" fill="#22C55E" fillOpacity="0.35" />
            <rect x="332" y="42" width="24" height="24" fill="#FBBF24" fillOpacity="0.4" />
            <rect x="340" y="50" width="8" height="8" fill="#171717" />
          </g>
        )}

        {/* Style 07: CLAY STYLE */}
        {styleId === 'clay-style' && (
          <g>
            <rect x="220" y="-20" width="210" height="210" rx="85" fill="#F97316" fillOpacity="0.14" />
            <rect x="-40" y="210" width="180" height="180" rx="75" fill="#FB7185" fillOpacity="0.14" />
            <circle cx="325" cy="315" r="54" fill="#FDBA74" fillOpacity="0.28" />
          </g>
        )}

        {/* Style 08: POP ART */}
        {styleId === 'pop-art' && (
          <g>
            <rect x="0" y="0" width="400" height="400" fill={`url(#${halftoneId})`} />
            <polygon points="335,28 349,54 378,44 362,69 385,88 355,89 354,118 334,96 308,108 320,81 298,64 326,60" fill="#F97316" stroke="#171717" strokeWidth="2" />
            <line x1="0" y1="322" x2="400" y2="275" stroke="#171717" strokeWidth="2.5" strokeOpacity="0.22" />
          </g>
        )}

        {/* Style 09: RETRO DESIGN */}
        {styleId === 'retro-design' && (
          <g>
            <path d="M0 320 Q180 230 400 280 L400 302 Q180 252 0 342 Z" fill="#EA580C" fillOpacity="0.28" />
            <path d="M0 344 Q180 254 400 304 L400 324 Q180 274 0 364 Z" fill="#F59E0B" fillOpacity="0.28" />
            <path d="M0 366 Q180 276 400 326 L400 344 Q180 294 0 384 Z" fill="#0F766E" fillOpacity="0.22" />
            <rect x="12" y="12" width="376" height="376" rx="14" fill="none" stroke="#9A3412" strokeOpacity="0.24" strokeWidth="2" />
          </g>
        )}

        {/* Style 10: VECTOR ART */}
        {styleId === 'vector-art' && (
          <g>
            <path d="M0 245 Q120 190 250 235 T400 210 L400 400 L0 400 Z" fill={poster.secondaryColor} fillOpacity="0.58" />
            <polygon points="240,0 400,0 400,150" fill={poster.accentColor} fillOpacity="0.16" />
            <circle cx="315" cy="235" r="88" fill="none" stroke="#FFEDD5" strokeOpacity="0.16" strokeWidth="1.5" />
          </g>
        )}

        {/* Style 11: HANDWRITTEN DESIGN */}
        {styleId === 'handwritten-design' && (
          <g>
            <rect x="14" y="14" width="372" height="372" rx="12" fill="none" stroke="#9A3412" strokeOpacity="0.22" strokeWidth="1.5" strokeDasharray="7 5" />
            <path d="M36 142 Q90 132 145 142 Q200 152 255 140" fill="none" stroke="#F97316" strokeWidth="3" strokeLinecap="round" strokeOpacity="0.45" />
            <path d="M335 72 L343 82 M348 70 L340 84" stroke="#B45309" strokeWidth="2" strokeLinecap="round" opacity="0.4" />
            <path d="M38 308 Q50 296 62 308" fill="none" stroke="#B45309" strokeWidth="2" strokeLinecap="round" opacity="0.4" />
          </g>
        )}

        {/* Style 12: VICTORIAN STYLE */}
        {styleId === 'victorian-style' && (
          <g>
            <rect x="12" y="12" width="376" height="376" fill="none" stroke="#D97706" strokeOpacity="0.5" strokeWidth="2" />
            <rect x="20" y="20" width="360" height="360" fill="none" stroke="#FDE68A" strokeOpacity="0.35" strokeWidth="1" />
            {/* Corner Flourishes */}
            <path d="M20 48 Q20 20 48 20 M352 20 Q380 20 380 48 M20 352 Q20 380 48 380 M352 380 Q380 380 380 352" fill="none" stroke="#FBBF24" strokeOpacity="0.65" strokeWidth="2" />
            <polygon points="200,152 212,160 200,168 188,160" fill="#D97706" fillOpacity="0.45" />
            <line x1="70" y1="160" x2="180" y2="160" stroke="#D97706" strokeOpacity="0.35" strokeWidth="1" />
            <line x1="220" y1="160" x2="330" y2="160" stroke="#D97706" strokeOpacity="0.35" strokeWidth="1" />
          </g>
        )}
      </svg>

      {/* Layer 4: Draggable / Editable Composition Layers */}
      {poster.elements.map((el) => {
        if (!el.visible) return null;
        if (el.type === 'podium' && !poster.showPodium) return null;
        if (el.type === 'logo' && !poster.showLogo) return null;
        const isSelected = interactive && selectedElId === el.id;

        const alignClass =
          el.align === 'center' ? 'text-center items-center' : el.align === 'right' ? 'text-right items-end' : 'text-left items-start';

        return (
          <div
            key={el.id}
            onPointerDown={interactive && onStartDrag ? (e) => onStartDrag(el, e) : undefined}
            style={{
              left: `${el.x}%`,
              top: `${el.y}%`,
              width: `${el.width}%`,
              height: el.type === 'podium' || el.type === 'product' ? `${el.height}%` : undefined,
            }}
            className={`absolute ${interactive ? 'cursor-move' : 'pointer-events-none'} ${
              isSelected ? 'z-30 ring-2 ring-orange-400 ring-offset-1 ring-offset-transparent' : 'z-10'
            }`}
          >
            {/* Store Logo Lockup (clear-space preserved) */}
            {el.type === 'logo' && (
              <div className="flex items-center gap-2 p-0.5">
                {brandSettings.logoDataUrl ? (
                  <img
                    src={brandSettings.logoDataUrl}
                    alt={brandSettings.storeName}
                    style={{ height: `${Math.round(28 * scale)}px`, width: `${Math.round(28 * scale)}px` }}
                    className="rounded-lg border border-white/30 bg-white object-contain p-0.5 shadow-sm"
                  />
                ) : (
                  <div
                    className={`flex shrink-0 items-center justify-center font-extrabold text-white shadow-sm ${
                      isPixel || isPopArt ? 'rounded-none border-2 border-[#171717]' : 'rounded-lg'
                    }`}
                    style={{
                      backgroundColor: '#F97316',
                      height: `${Math.round(28 * scale)}px`,
                      width: `${Math.round(28 * scale)}px`,
                      fontSize: `${Math.round(12 * scale)}px`,
                    }}
                  >
                    {brandSettings.logoText.slice(0, 1) || 'B'}
                  </div>
                )}
                <div className="min-w-0 leading-tight">
                  <div
                    className="truncate font-extrabold tracking-tight"
                    style={{ fontSize: `${Math.round(11 * scale)}px` }}
                  >
                    {brandSettings.storeName}
                  </div>
                  {poster.storePhone && (
                    <div
                      className="truncate font-mono opacity-80"
                      style={{ fontSize: `${Math.round(8.5 * scale)}px` }}
                    >
                      {poster.storePhone}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Delivery Badge */}
            {el.type === 'delivery' && poster.deliveryBadge && (
              <div
                className={`flex items-center justify-center px-2 py-1 text-center font-extrabold uppercase tracking-wider text-white shadow-sm ${
                  isPixel || isPopArt
                    ? 'rounded-none border-2 border-[#171717] shadow-[2px_2px_0px_#171717]'
                    : styleId === 'clay-style'
                      ? 'rounded-full'
                      : 'rounded-md'
                }`}
                style={{
                  backgroundColor: poster.accentColor === poster.backgroundColor ? '#171717' : poster.accentColor,
                  fontSize: `${Math.round(8.5 * scale)}px`,
                }}
              >
                {poster.deliveryBadge}
              </div>
            )}

            {/* Commercial Display Headline */}
            {el.type === 'headline' && (
              <div
                style={{
                  fontSize: `${Math.round((el.fontSize || 36) * 0.54 * scale)}px`,
                  lineHeight: isHindiText ? 1.24 : isPixel ? 1.18 : 1.06,
                  letterSpacing: isCondensed ? '0.015em' : isSerif ? '-0.01em' : '-0.02em',
                  textShadow: isPopArt ? '2px 2px 0px #F97316' : undefined,
                }}
                className={`w-full ${isSerif ? 'font-bold' : 'font-extrabold'} ${
                  isCondensed ? 'uppercase' : ''
                } ${isHandwritten ? 'italic' : ''} ${alignClass}`}
              >
                {activeHeadline}
              </div>
            )}

            {/* Subheadline */}
            {el.type === 'subheadline' && activeSubheadline && (
              <div
                style={{ fontSize: `${Math.round((el.fontSize || 15) * 0.64 * scale)}px` }}
                className={`w-full font-semibold opacity-85 ${alignClass}`}
              >
                {activeSubheadline}
              </div>
            )}

            {/* Offer Ribbon */}
            {el.type === 'offer' && activeOfferLabel && (
              <div
                style={{
                  backgroundColor: isLightSurface ? '#171717' : poster.accentColor,
                  color: '#FFFFFF',
                  fontSize: `${Math.round((el.fontSize || 13) * 0.66 * scale)}px`,
                }}
                className={`inline-block px-2.5 py-1 font-extrabold uppercase tracking-wide shadow-sm ${
                  isPopArt || isPixel ? 'rounded-none border-2 border-[#171717]' : 'rounded-md'
                }`}
              >
                {activeOfferLabel}
              </div>
            )}

            {/* 3D Extruded Orange Pedestal */}
            {el.type === 'podium' && (
              <div className="relative h-full w-full">
                <div
                  className="absolute inset-x-[6%] -bottom-[18%] h-[55%] rounded-[50%] blur-md"
                  style={{ backgroundColor: 'rgba(0,0,0,0.45)' }}
                />
                <div
                  className="absolute inset-x-[2%] top-[28%] bottom-0 rounded-[50%]"
                  style={{
                    background: 'linear-gradient(180deg, #C2410C 0%, #9A3412 55%, #7C2D12 100%)',
                    boxShadow: '0 8px 20px rgba(249,115,22,0.35)',
                  }}
                />
                <div
                  className="absolute inset-x-[2%] top-0 h-[72%] rounded-[50%] border border-[#FFEDD5]/45"
                  style={{
                    background: 'radial-gradient(ellipse at 50% 35%, #FFB347 0%, #FF8A00 48%, #F97316 86%, #EA580C 100%)',
                  }}
                />
              </div>
            )}

            {/* Multi-SKU Product Showcase OR AI Conceptual Artwork Stage */}
            {el.type === 'product' && (
              <div className="flex h-full w-full items-end justify-center gap-2 px-1">
                {activeProducts.length > 0 ? (
                  activeProducts.slice(0, 3).map((prod, idx) => {
                    const count = Math.min(3, activeProducts.length);
                    const isCenterHero = count === 3 && idx === 1;
                    const maxWidthPct = count === 1 ? '88%' : count === 2 ? '48%' : isCenterHero ? '40%' : '30%';
                    const offsetClass =
                      frameMode === 'floating-cutout'
                        ? idx % 2 === 0
                          ? '-translate-y-1.5 rotate-[-2deg]'
                          : 'translate-y-1 rotate-[2deg]'
                        : isCenterHero
                          ? '-translate-y-1.5 scale-105'
                          : '';

                    const cardClasses =
                      isPopArt || isPixel
                        ? 'rounded-none border-[3px] border-[#171717] bg-white p-1.5 shadow-[4px_4px_0px_#171717]'
                        : frameMode === 'studio-card'
                          ? 'rounded-xl border border-white/75 bg-white/95 p-1.5 shadow-xl'
                          : frameMode === 'pedestal-hero'
                            ? 'rounded-xl bg-white/92 p-1.5 shadow-2xl ring-1 ring-white/40'
                            : 'rounded-xl p-0.5';

                    return (
                      <div
                        key={prod.productId}
                        style={{ maxWidth: maxWidthPct }}
                        className={`relative flex h-full flex-1 flex-col items-center justify-end transition-transform ${offsetClass}`}
                      >
                        <div className={`flex h-full w-full items-center justify-center overflow-hidden ${cardClasses}`}>
                          <img
                            src={prod.imageUrl}
                            alt={prod.name}
                            referrerPolicy="no-referrer"
                            style={knockout ? { mixBlendMode: 'multiply' } : undefined}
                            className="max-h-full max-w-full object-contain drop-shadow-[0_10px_14px_rgba(0,0,0,0.28)]"
                          />
                        </div>
                        {frameMode === 'floating-cutout' && !isPixel && !isPopArt && (
                          <div className="mt-1 h-1.5 w-3/4 rounded-[50%] bg-black/25 blur-[2px]" />
                        )}
                      </div>
                    );
                  })
                ) : activeBgUrl ? (
                  <div className="h-full w-full" />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center rounded-xl border border-dashed border-current/25 px-3 text-center opacity-80">
                    <span className="font-bold uppercase tracking-wider" style={{ fontSize: `${Math.round(9 * scale)}px` }}>
                      {poster.imageSourceMode === 'ai-generated' ? 'AI Conceptual Stage' : 'Visual Stage'}
                    </span>
                    <span className="mt-0.5 opacity-75" style={{ fontSize: `${Math.round(8.5 * scale)}px` }}>
                      {poster.imageSourceMode === 'ai-generated'
                        ? 'Generate Qwen/Gemini visual or pick SKU'
                        : 'Select Supabase catalog photo'}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Structured Selling Price & MRP Comparison Badge */}
            {el.type === 'price' && activePriceText && (
              <div
                className={`px-2.5 py-1.5 text-center shadow-lg ${
                  isPopArt || isPixel
                    ? 'rounded-none border-2 border-white shadow-[3px_3px_0px_#F97316]'
                    : 'rounded-xl ring-1 ring-white/25'
                }`}
                style={{
                  backgroundColor: '#171717',
                  color: '#FFFFFF',
                }}
              >
                <div className="flex items-baseline justify-center gap-1.5">
                  {priceParsed.mrp && (
                    <span
                      className="font-mono text-white/55 line-through tabular-nums"
                      style={{ fontSize: `${Math.round(9.5 * scale)}px` }}
                    >
                      {priceParsed.mrp}
                    </span>
                  )}
                  <span
                    className="font-mono font-extrabold text-[#FF8A00] tabular-nums"
                    style={{ fontSize: `${Math.round(14.5 * scale)}px` }}
                  >
                    {priceParsed.main}
                  </span>
                </div>
                {priceParsed.unit && (
                  <div
                    className="truncate font-medium text-white/80"
                    style={{ fontSize: `${Math.round(8.5 * scale)}px` }}
                  >
                    {priceParsed.unit}
                  </div>
                )}
              </div>
            )}

            {/* Body Description */}
            {el.type === 'body' && activeBodyText && (
              <div
                style={{ fontSize: `${Math.round((el.fontSize || 13) * 0.72 * scale)}px` }}
                className={`w-full leading-snug opacity-90 ${alignClass}`}
              >
                {activeBodyText}
              </div>
            )}

            {/* High-Contrast CTA Action Button */}
            {el.type === 'cta' && activeCtaText && (
              <div
                style={{
                  backgroundColor: isLightSurface ? '#F97316' : '#FFFFFF',
                  color: isLightSurface ? '#FFFFFF' : '#171717',
                  fontSize: `${Math.round(10.5 * scale)}px`,
                }}
                className={`w-full px-3 py-2 text-center font-extrabold tracking-tight shadow-md ${
                  isPopArt || isPixel
                    ? 'rounded-none border-2 border-[#171717] shadow-[3px_3px_0px_#171717]'
                    : styleId === 'clay-style'
                      ? 'rounded-full'
                      : 'rounded-lg'
                }`}
              >
                {activeCtaText}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
