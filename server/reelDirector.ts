import crypto from 'node:crypto';
import { getDesignStyleSpec, normalizeDesignStyleId } from '../src/lib/designSystemData.ts';
import type {
  BrandSettings,
  LanguageOption,
  ProductItem,
  ReelMotionEffect,
  ReelMusicTrackId,
  ReelScene,
  ReelSceneType,
  ReelTransitionType,
  ReelVisualStyleId,
  UniversalDesignStyleId,
} from './types.ts';

export type ConcreteReelVisualStyleId = Exclude<ReelVisualStyleId, 'auto'>;

export interface ReelStyleSpec {
  id: ConcreteReelVisualStyleId;
  name: string;
  description: string;
  bgPrimary: string;
  bgSecondary: string;
  accentColor: string;
  textColor: string;
  isLightBg: boolean;
  defaultTransition: ReelTransitionType;
  defaultMotion: ReelMotionEffect;
  defaultMusicTrackId: ReelMusicTrackId;
  showPodium: boolean;
  particlesEnabled: boolean;
}

const UNIVERSAL_REEL_TRANSITION_MAP: Record<UniversalDesignStyleId, { transition: ReelTransitionType; motion: ReelMotionEffect; music: ReelMusicTrackId; particles: boolean }> = {
  minimalism: { transition: 'fade', motion: 'float-orbit', music: 'minimal-groove', particles: false },
  maximalism: { transition: 'radial', motion: 'pop-bounce', music: 'festive-warm', particles: true },
  surrealism: { transition: 'radial', motion: 'float-orbit', music: 'minimal-groove', particles: true },
  'swiss-design': { transition: 'slide', motion: 'slide-reveal', music: 'upbeat-quick-commerce', particles: false },
  'editorial-design': { transition: 'wipe-up', motion: 'parallax-pan', music: 'minimal-groove', particles: false },
  'pixel-art': { transition: 'cut', motion: 'zoom-burst', music: 'upbeat-quick-commerce', particles: true },
  'clay-style': { transition: 'wipe-left', motion: 'pop-bounce', music: 'upbeat-quick-commerce', particles: true },
  'pop-art': { transition: 'zoom-blur', motion: 'zoom-burst', music: 'upbeat-quick-commerce', particles: true },
  'retro-design': { transition: 'wipe-left', motion: 'parallax-pan', music: 'festive-warm', particles: false },
  'vector-art': { transition: 'wipe-left', motion: 'slide-reveal', music: 'upbeat-quick-commerce', particles: true },
  'handwritten-design': { transition: 'fade', motion: 'float-orbit', music: 'minimal-groove', particles: false },
  'victorian-style': { transition: 'radial', motion: 'parallax-pan', music: 'festive-warm', particles: true },
};

const UNIVERSAL_REEL_SPECS: Record<string, ReelStyleSpec> = Object.fromEntries(
  (Object.keys(UNIVERSAL_REEL_TRANSITION_MAP) as UniversalDesignStyleId[]).map((id) => {
    const ds = getDesignStyleSpec(id);
    const anim = UNIVERSAL_REEL_TRANSITION_MAP[id];
    return [
      id,
      {
        id,
        name: ds.name,
        description: ds.description,
        bgPrimary: ds.backgroundColor,
        bgSecondary: ds.secondaryColor,
        accentColor: ds.accentColor,
        textColor: ds.textColor,
        isLightBg: ds.isLight,
        defaultTransition: anim.transition,
        defaultMotion: anim.motion,
        defaultMusicTrackId: anim.music,
        showPodium: ds.showPodium,
        particlesEnabled: anim.particles,
      } satisfies ReelStyleSpec,
    ];
  })
);

export const REEL_VISUAL_STYLES: Record<string, ReelStyleSpec> = {
  ...UNIVERSAL_REEL_SPECS,
  'premium-orange-quick-commerce': {
    id: 'premium-orange-quick-commerce',
    name: 'Premium Orange Quick-Commerce',
    description: 'Vibrant Balaji orange & dark charcoal quick-commerce aesthetic with fast wipes and 3D product pop-ins.',
    bgPrimary: '#171717',
    bgSecondary: '#7C2D12',
    accentColor: '#F97316',
    textColor: '#FFFFFF',
    isLightBg: false,
    defaultTransition: 'wipe-left',
    defaultMotion: 'pop-bounce',
    defaultMusicTrackId: 'upbeat-quick-commerce',
    showPodium: true,
    particlesEnabled: true,
  },
  'cinematic-product-showcase': {
    id: 'cinematic-product-showcase',
    name: 'Cinematic Product Showcase',
    description: 'Moody dark obsidian studio with warm amber rim spotlights, parallax camera pans, and floating grocery SKUs.',
    bgPrimary: '#101114',
    bgSecondary: '#291D14',
    accentColor: '#FF8A00',
    textColor: '#FFF7ED',
    isLightBg: false,
    defaultTransition: 'radial',
    defaultMotion: 'parallax-pan',
    defaultMusicTrackId: 'minimal-groove',
    showPodium: true,
    particlesEnabled: true,
  },
  '3d-grocery-podium': {
    id: '3d-grocery-podium',
    name: '3D Grocery Podium',
    description: 'Multi-tier glowing 3D orange pedestal stage with staggered grocery item bounces.',
    bgPrimary: '#1A1412',
    bgSecondary: '#431407',
    accentColor: '#F97316',
    textColor: '#FFFFFF',
    isLightBg: false,
    defaultTransition: 'wipe-up',
    defaultMotion: 'pop-bounce',
    defaultMusicTrackId: 'upbeat-quick-commerce',
    showPodium: true,
    particlesEnabled: true,
  },
  'bold-typography-ad': {
    id: 'bold-typography-ad',
    name: 'Bold Typography Advertisement',
    description: 'Oversized bold Hindi & English headline compositions with contrasting orange backdrops.',
    bgPrimary: '#EA580C',
    bgSecondary: '#9A3412',
    accentColor: '#171717',
    textColor: '#FFFFFF',
    isLightBg: false,
    defaultTransition: 'slide',
    defaultMotion: 'slide-reveal',
    defaultMusicTrackId: 'upbeat-quick-commerce',
    showPodium: false,
    particlesEnabled: true,
  },
  'modern-minimal-grocery': {
    id: 'modern-minimal-grocery',
    name: 'Modern Minimal Grocery',
    description: 'Soft warm cream #FFF7ED & white studio palette with crisp charcoal type and clean floating cards.',
    bgPrimary: '#FFF7ED',
    bgSecondary: '#FFEDD5',
    accentColor: '#F97316',
    textColor: '#171717',
    isLightBg: true,
    defaultTransition: 'wipe-left',
    defaultMotion: 'float-orbit',
    defaultMusicTrackId: 'minimal-groove',
    showPodium: false,
    particlesEnabled: false,
  },
  'festival-special': {
    id: 'festival-special',
    name: 'Festival Special',
    description: 'Warm festive marigold & vermilion gradient with golden floating bokeh lights.',
    bgPrimary: '#5B1A08',
    bgSecondary: '#9A3412',
    accentColor: '#FF8A00',
    textColor: '#FFF7ED',
    isLightBg: false,
    defaultTransition: 'radial',
    defaultMotion: 'float-orbit',
    defaultMusicTrackId: 'festive-warm',
    showPodium: true,
    particlesEnabled: true,
  },
  'high-energy-promo': {
    id: 'high-energy-promo',
    name: 'High-Energy Promotional Reel',
    description: 'Fast energetic zoom bursts, kinetic reveals, bold pricing chips, and high-tempo rhythm.',
    bgPrimary: '#171717',
    bgSecondary: '#EA580C',
    accentColor: '#FF8A00',
    textColor: '#FFFFFF',
    isLightBg: false,
    defaultTransition: 'zoom-blur',
    defaultMotion: 'zoom-burst',
    defaultMusicTrackId: 'upbeat-quick-commerce',
    showPodium: true,
    particlesEnabled: true,
  },
};

export function resolveReelStyleSpec(id?: string): ReelStyleSpec {
  if (id && id in REEL_VISUAL_STYLES) return REEL_VISUAL_STYLES[id];
  const normalized = normalizeDesignStyleId(id);
  return REEL_VISUAL_STYLES[normalized] || REEL_VISUAL_STYLES['vector-art'];
}

export function selectReelVisualStyleAuto(
  brief: string,
  campaignType: string,
  products: ProductItem[]
): ConcreteReelVisualStyleId {
  const combined = `${brief} ${campaignType} ${products.map((p) => `${p.name} ${p.category}`).join(' ')}`.toLowerCase();

  if (/pixel|8-bit|arcade/.test(combined)) return 'pixel-art';
  if (/victorian|heritage|ornate/.test(combined)) return 'victorian-style';
  if (/handwritten|craft|doodle/.test(combined)) return 'handwritten-design';
  if (/clay|3d/.test(combined)) return 'clay-style';
  if (/surreal|dream/.test(combined)) return 'surrealism';
  if (/swiss|grid/.test(combined)) return 'swiss-design';
  if (/pop art|comic/.test(combined)) return 'pop-art';
  if (/retro|vintage/.test(combined)) return 'retro-design';
  if (/diwali|holi|navratri|festiv|puja|rakhi|tyohar|त्योहार|दीवाली/.test(combined)) return 'maximalism';
  if (/minimal|clean|simple|pure|organic|natural|morning/.test(combined)) return 'minimalism';
  if (/editorial|cinematic|ghee|basmati|luxury/.test(combined)) return 'editorial-design';
  return 'vector-art';
}

export function buildGroundedReelFallback(params: {
  topic: string;
  campaignType: string;
  language: LanguageOption;
  visualStyle: ConcreteReelVisualStyleId;
  brand: BrandSettings;
  products: ProductItem[];
  durationTargetSec: number;
}): {
  title: string;
  hookLine: string;
  voiceoverScript: string;
  caption: string;
  hashtags: string[];
  scenes: ReelScene[];
  endCardHeadline: string;
  endCardCta: string;
} {
  const spec = resolveReelStyleSpec(params.visualStyle);
  const prods = params.products.filter((p) => p.inStock && p.active);
  const p0 = prods[0];
  const p1 = prods[1] || p0;
  const p2 = prods[2] || p1;
  const area = params.brand.serviceableAreas[0] || 'आपके नज़दीकी क्षेत्र';
  const hasUrl = Boolean(params.brand.customerOrderingUrl?.trim());
  const isHindi = params.language === 'Hindi';
  const isHinglish = params.language === 'Hinglish';

  const scenes: ReelScene[] = [
    {
      id: `sc-1-${crypto.randomUUID().slice(0, 4)}`,
      order: 1,
      title: 'Hook (0–2.5s)',
      sceneType: 'hook',
      overlayText: isHindi
        ? 'किराने के लिए बाहर क्यों जाना?'
        : isHinglish
          ? 'Kirana ke liye bahar kyun jaana?'
          : 'Why Step Out for Daily Groceries?',
      subText: isHindi
        ? `${params.brand.storeName} से ताज़ा सामान घर बैठे`
        : `${params.brand.storeName} · Fresh Local Groceries`,
      subtitleText: isHindi
        ? 'किराने के लिए बाहर क्यों जाना?'
        : isHinglish
          ? 'Ab kirana lene bahar jaane ki zaroorat nahi!'
          : 'Skip the store trip with trusted neighborhood delivery.',
      voiceoverSegment: isHindi
        ? 'किराने के लिए बाहर क्यों जाना?'
        : isHinglish
          ? 'Kirane ke liye bahar kyun jaana?'
          : 'Why step out for daily groceries?',
      badgeText: isHindi ? 'होम डिलीवरी' : 'HOME DELIVERY',
      durationSec: 2.5,
      transition: 'zoom-blur',
      motionEffect: 'zoom-burst',
      particlesEnabled: true,
      bgColor: '#EA580C',
      accentColor: '#171717',
      showPodium: false,
      productId: p0?.id,
      mediaUrl: p0?.imageUrl,
    },
    {
      id: `sc-2-${crypto.randomUUID().slice(0, 4)}`,
      order: 2,
      title: 'Daily Essentials Showcase',
      sceneType: 'product-showcase',
      overlayText: isHindi
        ? 'ताज़ा आटा, चावल, दालें और रोज़ का राशन'
        : isHinglish
          ? 'Taaza Atta, Dal, Chawal aur Daily Essentials'
          : 'Fresh Rice, Flour, Pulses & Daily Essentials',
      subText: p0 ? `${p0.name} · ₹${p0.price} / ${p0.unit}` : 'Verified Store Prices & Fresh Stock',
      subtitleText: p0
        ? `${p0.name} (₹${p0.price}) aur rozmarra ke saare items stock mein`
        : 'Fresh everyday staples packed with care',
      voiceoverSegment: isHindi
        ? 'चावल, आटा, दालें, तेल और रोज़मर्रा का सारा ताज़ा सामान सीधे आपके घर।'
        : isHinglish
          ? 'Chawal, atta, daal, tel aur rozmarra ka saara taaza ration ek jagah.'
          : 'Quality rice, flour, pulses, cooking oil, and pantry staples.',
      badgeText: p0 ? `₹${p0.price} / ${p0.unit}` : 'FRESH STOCK',
      durationSec: 4,
      transition: spec.defaultTransition,
      motionEffect: 'pop-bounce',
      particlesEnabled: spec.particlesEnabled,
      bgColor: spec.bgPrimary,
      accentColor: spec.accentColor,
      showPodium: true,
      productId: p0?.id,
      mediaUrl: p0?.imageUrl,
      extraProductIds: [p1?.id, p2?.id].filter((x): x is string => Boolean(x)),
      extraMediaUrls: [p1?.imageUrl, p2?.imageUrl].filter((x): x is string => Boolean(x)),
    },
    {
      id: `sc-3-${crypto.randomUUID().slice(0, 4)}`,
      order: 3,
      title: 'Home Delivery Convenience',
      sceneType: 'convenience',
      overlayText: isHindi
        ? 'आपके घर के दरवाज़े तक सुरक्षित डिलीवरी'
        : isHinglish
          ? 'Seedhe Aapke Ghar Ke Darwaze Tak Delivery'
          : 'Convenient Doorstep Neighborhood Delivery',
      subText: `${area}`,
      subtitleText: isHindi
        ? `${area} में भरोसेमंद होम डिलीवरी`
        : `Trusted local delivery across ${area}`,
      voiceoverSegment: isHindi
        ? 'भरोसेमंद पैकिंग के साथ आपके घर के दरवाज़े तक आसान होम डिलीवरी।'
        : isHinglish
          ? 'Bharosemand packing ke saath seedhe aapke darwaze tak delivery.'
          : 'Cleanly packed groceries brought straight to your doorstep.',
      badgeText: isHindi ? 'आसान डिलीवरी' : 'DOORSTEP SERVICE',
      durationSec: 3.5,
      transition: 'wipe-left',
      motionEffect: 'parallax-pan',
      particlesEnabled: spec.particlesEnabled,
      bgColor: spec.bgSecondary,
      accentColor: '#FF8A00',
      showPodium: false,
      productId: p1?.id,
      mediaUrl: p1?.imageUrl,
    },
    {
      id: `sc-4-${crypto.randomUUID().slice(0, 4)}`,
      order: 4,
      title: 'Easy Ordering Experience',
      sceneType: 'easy-ordering',
      overlayText: isHindi
        ? 'मोबाइल से चुटकियों में ऑर्डर करें'
        : isHinglish
          ? 'App Ya WhatsApp Se Asaan Ordering'
          : 'Order Easily in Seconds',
      subText: hasUrl ? 'Balaji Customer App' : `WhatsApp: ${params.brand.whatsappNumber}`,
      subtitleText: hasUrl
        ? 'App se apni list chunein aur turant order karein'
        : 'WhatsApp par apni list bhejein aur asaani se mangayein',
      voiceoverSegment: isHindi
        ? 'बस अपने फोन से अपनी किराना लिस्ट चुनें और आसानी से ऑर्डर करें।'
        : isHinglish
          ? 'Bas phone se apni list chunein aur asaani se order place karein.'
          : 'Browse verified items and place your grocery order in seconds.',
      badgeText: hasUrl ? 'EASY APP ORDER' : 'WHATSAPP ORDER',
      durationSec: 4,
      transition: 'wipe-up',
      motionEffect: 'slide-reveal',
      particlesEnabled: false,
      bgColor: '#171717',
      accentColor: '#F97316',
      showPodium: false,
      productId: p2?.id,
      mediaUrl: p2?.imageUrl,
    },
    {
      id: `sc-5-${crypto.randomUUID().slice(0, 4)}`,
      order: 5,
      title: 'Verified Best Picks',
      sceneType: 'offer-highlight',
      overlayText: p1
        ? `${p1.name} — ₹${p1.price}`
        : isHindi
          ? 'ताज़गी और सही दाम की गारंटी'
          : 'Quality & Verified Store Prices',
      subText: p1 && p1.mrp > p1.price ? `MRP ₹${p1.mrp} · ${p1.unit}` : params.brand.storeName,
      subtitleText: isHindi
        ? 'ताज़ा स्टॉक और सही दाम हर दिन'
        : 'Fresh daily stock at transparent store prices',
      voiceoverSegment: isHindi
        ? 'हर रोज़ ताज़ा स्टॉक और भरोसेमंद दाम।'
        : isHinglish
          ? 'Har roz taaza stock aur bharosemand daam.'
          : 'Fresh stock every day at honest neighborhood prices.',
      badgeText: isHindi ? 'ताज़ा स्टॉक' : 'VERIFIED VALUE',
      durationSec: 2,
      transition: 'radial',
      motionEffect: 'float-orbit',
      particlesEnabled: true,
      bgColor: spec.bgPrimary,
      accentColor: '#F97316',
      showPodium: true,
      productId: p1?.id,
      mediaUrl: p1?.imageUrl,
    },
  ];

  const endCardHeadline = params.brand.storeName;
  const endCardCta = isHindi
    ? 'अब किराना मंगाइए घर बैठे!'
    : isHinglish
      ? 'Ab Kirana Mangaiye Ghar Baithe!'
      : 'Order Fresh Groceries From Home!';

  const voiceoverScript = `${scenes.map((s) => s.voiceoverSegment).join(' ')} ${params.brand.storeName} — ${endCardCta}`;
  const caption = isHindi
    ? `${scenes[0].overlayText} 🛒 ${params.brand.storeName} से ताज़ा किराना और रोज़मर्रा का सामान सीधे घर पर मंगाएं। ${hasUrl ? 'ऐप से ऑर्डर करें' : `WhatsApp: ${params.brand.whatsappNumber}`}`
    : `${scenes[0].overlayText} 🛒 Order fresh staples and daily groceries from ${params.brand.storeName} (${area}).`;

  return {
    title: `${params.topic.slice(0, 46)} (${spec.name.split(' ')[0]})`,
    hookLine: scenes[0].overlayText,
    voiceoverScript,
    caption,
    hashtags: ['#BalajiProvisionStore', '#KiranaHomeDelivery', '#FreshGroceries', '#IndianHousehold', '#LocalKirana'],
    scenes,
    endCardHeadline,
    endCardCta,
  };
}
