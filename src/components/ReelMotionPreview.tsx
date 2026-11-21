import React from 'react';
import { REEL_STYLE_MAP, type ConcreteReelVisualStyleId } from '../lib/reelStyles';
import type { BrandSettings, ProductItem, ReelProject, ReelScene } from '../types/studio';

interface ReelMotionPreviewProps {
  reel: ReelProject;
  brand: BrandSettings;
  products: ProductItem[];
  activeSceneIdx: number;
  isPlaying: boolean;
}

const MOTION_ANIM_MAP: Record<string, string> = {
  'pop-bounce': 'balaji-pop-bounce 0.65s cubic-bezier(0.16, 1, 0.3, 1) forwards, balaji-float-orbit 3.2s ease-in-out 0.65s infinite',
  'float-orbit': 'balaji-pop-bounce 0.55s ease-out forwards, balaji-float-orbit 3s ease-in-out 0.55s infinite',
  'parallax-pan': 'balaji-parallax-pan 4.5s ease-in-out infinite',
  'zoom-burst': 'balaji-zoom-burst 1.4s cubic-bezier(0.16, 1, 0.3, 1) forwards',
  'slide-reveal': 'balaji-slide-reveal 0.55s cubic-bezier(0.16, 1, 0.3, 1) forwards',
};

export function ReelMotionPreview({
  reel,
  brand,
  products,
  activeSceneIdx,
}: ReelMotionPreviewProps) {
  const isEndCardActive = reel.includeEndCard && activeSceneIdx === reel.scenes.length;
  const scene: ReelScene | undefined = reel.scenes[activeSceneIdx];

  const styleId = (reel.resolvedVisualStyle ||
    (reel.visualStyle && reel.visualStyle !== 'auto'
      ? reel.visualStyle
      : 'premium-orange-quick-commerce')) as ConcreteReelVisualStyleId;
  const spec = REEL_STYLE_MAP[styleId] || REEL_STYLE_MAP['premium-orange-quick-commerce'];

  const bgPrimary = scene?.bgColor || spec.bgPrimary;
  const isLight = /^#FFF/i.test(bgPrimary) && !isEndCardActive && scene?.sceneType !== 'hook';
  const sceneKey = isEndCardActive ? 'endcard' : `${scene?.id || 'empty'}-${activeSceneIdx}`;

  // Collect 1-3 authentic product items for showcase scenes
  const sceneProducts: Array<{ url: string; name: string; priceLabel: string }> = [];
  if (scene?.mediaUrl) {
    const matched = products.find((p) => p.id === scene.productId);
    sceneProducts.push({
      url: scene.mediaUrl,
      name: matched?.name || scene.title,
      priceLabel: matched ? `₹${matched.price} / ${matched.unit}` : scene.badgeText || 'Fresh',
    });
  }
  if (scene?.sceneType === 'product-showcase' && Array.isArray(scene.extraMediaUrls)) {
    scene.extraMediaUrls.slice(0, 2).forEach((u, idx) => {
      if (u && u !== scene.mediaUrl) {
        const matched = products.find((p) => p.id === scene.extraProductIds?.[idx]);
        sceneProducts.push({
          url: u,
          name: matched?.name || 'Essential',
          priceLabel: matched ? `₹${matched.price}` : 'In Stock',
        });
      }
    });
  }

  const orderItems = products.filter((p) => p.inStock && p.active).slice(0, 3);

  return (
    <div className="mx-auto w-full max-w-[300px] overflow-hidden rounded-[26px] border-4 border-slate-900 shadow-2xl dark:border-slate-700">
      <div
        key={sceneKey}
        className="relative flex aspect-[9/16] flex-col justify-between overflow-hidden p-4 transition-colors duration-300"
        style={{
          color: isLight ? '#171717' : '#FFFFFF',
          backgroundColor: isEndCardActive ? '#F97316' : bgPrimary,
          backgroundImage: isEndCardActive
            ? 'linear-gradient(155deg, #FF8A00 0%, #F97316 55%, #C2410C 100%)'
            : isLight
              ? `radial-gradient(circle at 50% 45%, rgba(249,115,22,0.16) 0%, #FFF7ED 55%, #FFFFFF 100%)`
              : `radial-gradient(circle at 50% 52%, ${scene?.accentColor || spec.accentColor}44 0%, ${bgPrimary} 66%, #09090B 100%)`,
          fontFamily: "'Plus Jakarta Sans', 'Noto Sans Devanagari', sans-serif",
        }}
      >
        {/* Optional scene AI backdrop */}
        {!isEndCardActive && scene?.backdropImageUrl && (
          <img
            src={scene.backdropImageUrl}
            alt=""
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
            style={{ animation: 'balaji-parallax-pan 6s ease-in-out infinite' }}
          />
        )}

        {/* Ambient particles */}
        {(isEndCardActive || scene?.particlesEnabled !== false) && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {[
              { left: '14%', top: '76%', size: 8, delay: '0s' },
              { left: '82%', top: '68%', size: 10, delay: '0.4s' },
              { left: '28%', top: '88%', size: 6, delay: '0.8s' },
              { left: '68%', top: '82%', size: 9, delay: '0.2s' },
              { left: '48%', top: '72%', size: 7, delay: '0.6s' },
            ].map((pt, idx) => (
              <span
                key={idx}
                className="absolute rounded-full bg-[#FF8A00]/70"
                style={{
                  left: pt.left,
                  top: pt.top,
                  width: pt.size,
                  height: pt.size,
                  boxShadow: '0 0 12px rgba(255,138,0,0.85)',
                  animation: `balaji-particle-rise 3.4s linear ${pt.delay} infinite`,
                }}
              />
            ))}
          </div>
        )}

        {isEndCardActive ? (
          <div
            className="relative z-10 my-auto space-y-3.5 text-center"
            style={{ animation: 'balaji-pop-bounce 0.65s cubic-bezier(0.16, 1, 0.3, 1) forwards' }}
          >
            {brand.logoDataUrl ? (
              <img
                src={brand.logoDataUrl}
                alt={brand.storeName}
                className="mx-auto h-16 w-16 rounded-2xl bg-white object-contain p-1.5 shadow-lg"
              />
            ) : (
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-white text-3xl font-extrabold text-[#F97316] shadow-lg">
                {brand.logoText.slice(0, 1) || 'B'}
              </div>
            )}
            <h4 className="font-display text-2xl font-extrabold leading-tight text-white">
              {reel.endCardHeadline}
            </h4>
            <p className="text-sm font-bold text-[#FFF7ED]">{reel.endCardCta}</p>
            <div className="mx-auto rounded-xl bg-white px-3 py-2 text-xs font-extrabold text-[#EA580C] shadow">
              {brand.customerOrderingUrl
                ? brand.customerOrderingUrl.replace(/^https?:\/\//i, '')
                : `WhatsApp: ${brand.whatsappNumber}`}
            </div>
            {brand.storeAddress && (
              <p className="px-2 text-[10px] text-orange-100">{brand.storeAddress}</p>
            )}
          </div>
        ) : (
          <>
            {/* Top Brand Bar */}
            <div
              className={`relative z-10 flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[10px] font-bold ${
                isLight ? 'bg-white/85 text-slate-900 shadow-xs' : 'bg-black/45 text-white'
              }`}
              style={{ animation: 'balaji-kinetic-text 0.35s ease-out forwards' }}
            >
              <span className="truncate">{brand.storeName}</span>
              <span className="shrink-0 rounded bg-[#F97316] px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-white">
                {scene?.badgeText || `${scene?.durationSec || 3}s`}
              </span>
            </div>

            {/* Kinetic Headline & Subtext */}
            <div
              className="relative z-10 space-y-1.5 text-center"
              style={{ animation: 'balaji-kinetic-text 0.45s cubic-bezier(0.16, 1, 0.3, 1) forwards' }}
            >
              <h4 className="font-display text-lg font-extrabold leading-[1.18] text-balance">
                {scene?.overlayText}
              </h4>
              <p className={`text-[11px] font-semibold ${isLight ? 'text-[#C2410C]' : 'text-amber-200'}`}>
                {scene?.subText}
              </p>
            </div>

            {/* Scene-Archetype Animated Stage */}
            <div className="relative z-10 flex min-h-[210px] flex-col items-center justify-center">
              {scene?.sceneType === 'easy-ordering' ? (
                <div
                  className="w-[86%] rounded-2xl border-2 border-[#FF8A00] bg-white p-2.5 text-slate-900 shadow-2xl"
                  style={{ animation: MOTION_ANIM_MAP[scene.motionEffect || 'slide-reveal'] }}
                >
                  <div className="mb-2 rounded-lg bg-[#F97316] px-2.5 py-1.5 text-center text-white">
                    <div className="truncate text-[10px] font-extrabold">{brand.storeName}</div>
                    <div className="text-[9px] text-orange-100">Verified Fresh Basket</div>
                  </div>
                  <div className="space-y-1.5">
                    {orderItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between rounded-lg bg-[#FFF7ED] px-2 py-1 text-[10px]"
                      >
                        <span className="truncate font-semibold text-slate-900">{item.name}</span>
                        <span className="ml-1 shrink-0 rounded bg-[#F97316] px-1.5 py-0.5 font-mono text-[9px] font-bold text-white">
                          ₹{item.price}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 rounded-lg bg-[#171717] py-1.5 text-center text-[10px] font-bold text-white">
                    {brand.customerOrderingUrl ? 'Order on App' : 'Send on WhatsApp'}
                  </div>
                </div>
              ) : scene?.sceneType === 'convenience' ? (
                <div
                  className="relative flex flex-col items-center"
                  style={{ animation: MOTION_ANIM_MAP[scene.motionEffect || 'parallax-pan'] }}
                >
                  <div className="flex h-32 w-40 flex-col items-center justify-end rounded-t-full border-2 border-[#FF8A00]/70 bg-gradient-to-b from-[#FFF7ED] to-[#FED7AA] p-2 shadow-xl">
                    <div className="w-full rounded-lg bg-[#F97316] px-2 py-2 text-center text-white shadow">
                      <div className="text-[10px] font-extrabold tracking-wide">BALAJI BASKET</div>
                      <div className="text-[9px] text-orange-100">Doorstep Arrival</div>
                    </div>
                  </div>
                  {sceneProducts[0] && (
                    <div className="absolute -right-5 -top-3 h-16 w-16 rounded-xl border-2 border-[#F97316] bg-white p-1 shadow-lg">
                      <img
                        src={sceneProducts[0].url}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-contain"
                      />
                    </div>
                  )}
                </div>
              ) : scene?.sceneType === 'hook' ? (
                <div
                  className="relative flex items-end justify-center gap-2"
                  style={{ animation: MOTION_ANIM_MAP[scene.motionEffect || 'zoom-burst'] }}
                >
                  <div className="flex h-32 w-28 flex-col items-center justify-center rounded-2xl border-2 border-white bg-[#FFF7ED] p-2 text-center shadow-2xl">
                    <div className="rounded-lg bg-[#F97316] px-2 py-1 text-[10px] font-extrabold text-white">
                      BALAJI
                    </div>
                    <span className="mt-1 text-[9px] font-bold text-[#9A3412]">FRESH KIRANA</span>
                  </div>
                  {sceneProducts[0] && (
                    <div className="h-24 w-24 rounded-xl border-2 border-[#FF8A00] bg-white p-1.5 shadow-xl">
                      <img
                        src={sceneProducts[0].url}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-contain"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="relative flex flex-col items-center">
                  <div className="z-10 flex items-center justify-center gap-2">
                    {sceneProducts.slice(0, 3).map((sp, pIdx) => (
                      <div
                        key={pIdx}
                        className={`flex flex-col items-center overflow-hidden rounded-2xl border-2 border-[#FF8A00] bg-white p-1.5 shadow-xl ${
                          sceneProducts.length >= 2 ? 'h-28 w-24' : 'h-40 w-40'
                        }`}
                        style={{
                          animation: MOTION_ANIM_MAP[scene?.motionEffect || 'pop-bounce'],
                          animationDelay: `${pIdx * 180}ms`,
                        }}
                      >
                        <img
                          src={sp.url}
                          alt={sp.name}
                          referrerPolicy="no-referrer"
                          className="h-[78%] w-full object-contain"
                        />
                        <span className="mt-0.5 rounded bg-[#171717] px-1.5 py-0.5 font-mono text-[8px] font-bold text-[#FFB347]">
                          {sp.priceLabel}
                        </span>
                      </div>
                    ))}
                  </div>
                  {scene?.showPodium !== false && (
                    <div
                      className="-mt-3 h-7 w-52 rounded-[50%]"
                      style={{
                        background: 'radial-gradient(ellipse at 50% 35%, #FFB347 0%, #FF8A00 55%, #C2410C 100%)',
                        boxShadow: '0 8px 22px rgba(249,115,22,0.5)',
                      }}
                    />
                  )}
                </div>
              )}
            </div>

            {/* Subtitle & Verified Bottom Action */}
            <div className="relative z-10 space-y-1.5">
              {scene?.subtitleText && (
                <div className="rounded-md bg-black/70 px-2.5 py-1 text-center text-[10px] font-medium leading-tight text-white">
                  {scene.subtitleText}
                </div>
              )}
              <div className="rounded-lg bg-[#F97316] py-1.5 text-center text-[11px] font-extrabold text-white shadow-md">
                {brand.customerOrderingUrl ? 'Order on App' : `WhatsApp ${brand.whatsappNumber}`}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
