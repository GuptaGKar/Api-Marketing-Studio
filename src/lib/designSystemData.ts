import type {
  AiImageProviderId,
  CreativeArtStyleId,
  ImageSourceMode,
  LanguageOption,
  PosterDesign,
  PosterElement,
  PosterSize,
  PosterTemplateId,
  ProductFrameMode,
  ProductItem,
  StyleFusionConfig,
  UniversalDesignStyleId,
} from '../../server/types.ts';

export interface DesignStyleDefinition {
  id: UniversalDesignStyleId;
  indexLabel: string;
  name: string;
  shortName: string;
  tagline: string;
  description: string;
  templateId: PosterTemplateId;
  backgroundColor: string;
  secondaryColor: string;
  accentColor: string;
  textColor: string;
  gradientCss: string;
  isLight: boolean;
  fontFamily: PosterDesign['fontFamily'];
  hindiFontFamily: 'Noto Sans Devanagari' | 'Noto Serif Devanagari' | 'Kalam';
  headlineWeight: number;
  headlineUppercase: boolean;
  headlineLetterSpacing: string;
  showPodium: boolean;
  productFrameMode: ProductFrameMode;
  knockoutWhiteBg: boolean;
  compositionPrinciples: string;
  illustrationApproach: string;
  animationLanguage: string;
  compatibleFusionStyles: UniversalDesignStyleId[];
  imagePromptDirectives: string;
  negativePromptDirectives: string;
  defaultBackdropUrl?: string;
}

export const UNIVERSAL_DESIGN_STYLES: Record<UniversalDesignStyleId, DesignStyleDefinition> = {
  minimalism: {
    id: 'minimalism',
    indexLabel: '01',
    name: 'Minimalism',
    shortName: 'Minimalism',
    tagline: 'Gallery whitespace · Studio stillness',
    description: 'Extremely clean composition, generous negative space, simple centered product arrangement, restrained palette, subtle contact shadows.',
    templateId: 'customer-appreciation',
    backgroundColor: '#FAF9F6',
    secondaryColor: '#FFF7ED',
    accentColor: '#F97316',
    textColor: '#171717',
    gradientCss: 'linear-gradient(180deg, #FFFFFF 0%, #FAF7F2 65%, #FFF7ED 100%)',
    isLight: true,
    fontFamily: 'DM Sans',
    hindiFontFamily: 'Noto Sans Devanagari',
    headlineWeight: 700,
    headlineUppercase: false,
    headlineLetterSpacing: '-0.03em',
    showPodium: false,
    productFrameMode: 'minimal-clean',
    knockoutWhiteBg: true,
    compositionPrinciples: 'Centered clean focal hierarchy with >40% open negative space and hairline visual anchors.',
    illustrationApproach: 'Minimalist studio lighting on warm stone/ivory cyclorama with gentle directional contact shadow.',
    animationLanguage: 'Slow serene glide-in, ultra-gentle 3% scale breath, clean dissolve transition.',
    compatibleFusionStyles: ['swiss-design', 'editorial-design', 'vector-art'],
    imagePromptDirectives: 'Minimalist architectural studio scene in warm ivory and alabaster tones, single soft directional natural morning shadow, subtle stone plinth surface, uncluttered open negative space for typography, high-fashion art direction',
    negativePromptDirectives: 'clutter, busy patterns, neon, harsh outlines, crowded collage, text, words, logos',
  },
  maximalism: {
    id: 'maximalism',
    indexLabel: '02',
    name: 'Maximalism',
    shortName: 'Maximalism',
    tagline: 'Rich expressive layers · Festival energy',
    description: 'Rich visually expressive compositions with layered graphic motifs, bold contrasting Balaji colors, creative depth, and organized visual abundance.',
    templateId: 'festival-shopping',
    backgroundColor: '#431407',
    secondaryColor: '#9A3412',
    accentColor: '#FF8A00',
    textColor: '#FFF7ED',
    gradientCss: 'radial-gradient(circle at 50% 45%, #EA580C 0%, #9A3412 45%, #431407 100%)',
    isLight: false,
    fontFamily: 'Bricolage Grotesque',
    hindiFontFamily: 'Noto Sans Devanagari',
    headlineWeight: 800,
    headlineUppercase: false,
    headlineLetterSpacing: '-0.02em',
    showPodium: true,
    productFrameMode: 'pedestal-hero',
    knockoutWhiteBg: false,
    compositionPrinciples: 'Multi-layered radiant stage combining ornamental geometry, glowing podium, and disciplined focal hierarchy.',
    illustrationApproach: 'Rich marigold, vermilion, emerald, and warm gold decorative sunburst rays with depth bokeh.',
    animationLanguage: 'Energetic pop-bounce entrances, radiant radial wipe, festive sparkle particles.',
    compatibleFusionStyles: ['pop-art', 'retro-design', 'victorian-style'],
    imagePromptDirectives: 'Rich maximalist Indian festive abundance backdrop, vibrant marigold orange, deep saffron crimson, jewel emerald botanical flourishes, warm golden bokeh depth, ornate radial geometric sunburst texture, central illuminated pedestal zone',
    negativePromptDirectives: 'plain white background, dull gray, empty, messy unreadable noise, text, letters, logos',
  },
  surrealism: {
    id: 'surrealism',
    indexLabel: '03',
    name: 'Surrealism',
    shortName: 'Surrealism',
    tagline: 'Dreamlike scale · Levitating horizon',
    description: 'Imaginative, dreamlike advertising with floating scale contrasts, impossible horizons, surreal studio metaphors, and crisp realism.',
    templateId: 'new-arrival',
    backgroundColor: '#131624',
    secondaryColor: '#2E1F47',
    accentColor: '#FF8A00',
    textColor: '#FFF7ED',
    gradientCss: 'radial-gradient(circle at 65% 32%, #7C2D12 0%, #271E3E 48%, #0E101A 100%)',
    isLight: false,
    fontFamily: 'Playfair Display',
    hindiFontFamily: 'Noto Serif Devanagari',
    headlineWeight: 700,
    headlineUppercase: false,
    headlineLetterSpacing: '-0.02em',
    showPodium: true,
    productFrameMode: 'floating-cutout',
    knockoutWhiteBg: false,
    compositionPrinciples: 'Floating horizon planes, levitating geometric rings, and theatrical chiaroscuro lighting.',
    illustrationApproach: 'Soft pastel-amber clouds merging with sculptural arches and suspended spheres in deep indigo sky.',
    animationLanguage: 'Zero-gravity float-orbit suspension with radial iris transitions.',
    compatibleFusionStyles: ['clay-style', 'minimalism', 'editorial-design'],
    imagePromptDirectives: 'Dreamlike surrealist advertising scene, levitating terracotta arches and weightless amber cloud horizon above mirrored dark obsidian desert floor, dramatic rim spotlight, impossible poetic geometry, studio surrealism',
    negativePromptDirectives: 'flat stock photo, mundane supermarket shelf, muddy colors, text, watermark, labels',
  },
  'swiss-design': {
    id: 'swiss-design',
    indexLabel: '04',
    name: 'Swiss Design',
    shortName: 'Swiss Grid',
    tagline: 'Strict modular grid · Bold objective clarity',
    description: 'International Typographic Style: mathematical grid, clean geometric blocks, asymmetric balance, stark objective typography, high visual clarity.',
    templateId: 'home-delivery',
    backgroundColor: '#F5F4F0',
    secondaryColor: '#E5E2DC',
    accentColor: '#F97316',
    textColor: '#111111',
    gradientCss: 'linear-gradient(180deg, #F5F4F0 0%, #ECE9E2 100%)',
    isLight: true,
    fontFamily: 'Plus Jakarta Sans',
    hindiFontFamily: 'Noto Sans Devanagari',
    headlineWeight: 800,
    headlineUppercase: true,
    headlineLetterSpacing: '-0.03em',
    showPodium: false,
    productFrameMode: 'studio-card',
    knockoutWhiteBg: false,
    compositionPrinciples: 'Strict 12-column exposed hairline grid, stark asymmetric orange & charcoal blocks, razor-sharp alignment.',
    illustrationApproach: 'Precision modernist geometric circles, rules, and high-key studio product isolation.',
    animationLanguage: 'Crisp orthogonal slide-reveals locked to horizontal/vertical grid axes.',
    compatibleFusionStyles: ['minimalism', 'vector-art', 'editorial-design'],
    imagePromptDirectives: 'Swiss International Typographic Style architectural background, clean matte off-white paper texture with bold minimalist terracotta orange and matte black Bauhaus geometric blocks arranged on strict mathematical grid',
    negativePromptDirectives: 'ornaments, calligraphy, blurry gradients, grunge, Victorian curls, text, numbers, letters',
  },
  'editorial-design': {
    id: 'editorial-design',
    indexLabel: '05',
    name: 'Editorial Design',
    shortName: 'Editorial',
    tagline: 'Magazine masthead · Refined serif contrast',
    description: 'Magazine-inspired layouts pairing dramatic serif headlines, structured split columns, refined negative space, and aspirational photography.',
    templateId: 'weekly-essentials',
    backgroundColor: '#191411',
    secondaryColor: '#2E221A',
    accentColor: '#FF8A00',
    textColor: '#FFF8F0',
    gradientCss: 'linear-gradient(135deg, #171310 0%, #2B1F17 55%, #120F0D 100%)',
    isLight: false,
    fontFamily: 'Playfair Display',
    hindiFontFamily: 'Noto Serif Devanagari',
    headlineWeight: 700,
    headlineUppercase: false,
    headlineLetterSpacing: '-0.015em',
    showPodium: false,
    productFrameMode: 'studio-card',
    knockoutWhiteBg: false,
    compositionPrinciples: 'Split editorial story layout: refined serif headline left column paired with tall dramatic right imagery.',
    illustrationApproach: 'Warm sunlit travertine kitchen shadows, linen textures, shallow depth-of-field editorial lighting.',
    animationLanguage: 'Smooth parallax camera pan and dignified editorial wipe-up.',
    compatibleFusionStyles: ['minimalism', 'retro-design', 'victorian-style'],
    imagePromptDirectives: 'Luxury culinary magazine editorial still-life backdrop, dark walnut marble table surface, soft golden hour window shadow stripes, warm espresso and amber rim light, shallow depth of field, clean left space for editorial text',
    negativePromptDirectives: 'cartoonish, cheap clip art, neon colors, crowded discount stickers, text, logos',
  },
  'pixel-art': {
    id: 'pixel-art',
    indexLabel: '06',
    name: 'Pixel Art',
    shortName: 'Pixel Art',
    tagline: 'Crisp 16-bit grid · Retro game charm',
    description: 'Authentic crisp 8-bit/16-bit pixel art visuals with stepped pixel frames, clean bitmap palettes, and zero blurry anti-aliasing.',
    templateId: 'weekend-offers',
    backgroundColor: '#181425',
    secondaryColor: '#262B44',
    accentColor: '#FF8A00',
    textColor: '#FFF7ED',
    gradientCss: 'linear-gradient(180deg, #181425 0%, #262B44 65%, #3A2618 100%)',
    isLight: false,
    fontFamily: 'Silkscreen',
    hindiFontFamily: 'Noto Sans Devanagari',
    headlineWeight: 700,
    headlineUppercase: true,
    headlineLetterSpacing: '0.02em',
    showPodium: true,
    productFrameMode: 'studio-card',
    knockoutWhiteBg: false,
    compositionPrinciples: 'Hard stepped pixel borders, chunky pixel drop shadows, crisp arcade-card framing.',
    illustrationApproach: 'Sharp 16-bit pixel-art Indian market stall sky, pixel clouds, dithering gradients.',
    animationLanguage: 'Punchy stepped zoom-burst and crisp hard cut/wipe transitions.',
    compatibleFusionStyles: ['pop-art', 'retro-design', 'vector-art'],
    imagePromptDirectives: 'Authentic 16-bit retro video game pixel art illustration, crisp blocky pixels, sharp pixel-grid dithering sky in twilight indigo and warm Balaji sunset orange horizon, cozy pixel neighborhood shop awning silhouette at bottom, zero blur',
    negativePromptDirectives: 'photorealistic, smooth 3D blur, painterly brush strokes, messy noise, text, UI health bars, letters',
  },
  'clay-style': {
    id: 'clay-style',
    indexLabel: '07',
    name: 'Clay Style',
    shortName: 'Clay 3D',
    tagline: 'Tactile matte plasticine · Friendly warmth',
    description: 'Tactile matte 3D clay-style sculptural aesthetics with rounded proportions, soft diffuse studio lighting, and friendly playful warmth.',
    templateId: 'home-delivery',
    backgroundColor: '#FFF1E6',
    secondaryColor: '#FFD8BE',
    accentColor: '#F97316',
    textColor: '#1E1B18',
    gradientCss: 'radial-gradient(circle at 70% 30%, #FFE4CC 0%, #FFF1E6 55%, #FFFFFF 100%)',
    isLight: true,
    fontFamily: 'Fredoka',
    hindiFontFamily: 'Noto Sans Devanagari',
    headlineWeight: 600,
    headlineUppercase: false,
    headlineLetterSpacing: '-0.01em',
    showPodium: true,
    productFrameMode: 'floating-cutout',
    knockoutWhiteBg: true,
    compositionPrinciples: 'Soft rounded pill geometry, sculpted tactile podium clouds, floating clay spheres.',
    illustrationApproach: 'Hand-molded matte polymer clay diorama with soft fingerprint-free ambient occlusion shadows.',
    animationLanguage: 'Playful squash-and-stretch pop-bounce with gentle float-orbit.',
    compatibleFusionStyles: ['surrealism', 'maximalism', 'vector-art'],
    imagePromptDirectives: 'Cute matte 3D polymer claymorphism studio diorama, soft rounded pastel cream and warm tangerine clay hills, fluffy sculpted clay clouds and smooth spherical podium stage, soft diffused global illumination lighting, toy-like tactile warmth',
    negativePromptDirectives: 'glossy chrome, sharp metallic edges, dark horror, flat 2D wireframe, text, words, brand labels',
  },
  'pop-art': {
    id: 'pop-art',
    indexLabel: '08',
    name: 'Pop Art',
    shortName: 'Pop Art',
    tagline: 'Halftone dots · Bold comic contrast',
    description: 'Vibrant comic-inspired Pop Art with Ben-Day halftone dots, crisp black ink borders, starburst accents, and punchy commercial headlines.',
    templateId: 'weekend-offers',
    backgroundColor: '#FF8A00',
    secondaryColor: '#FFF7ED',
    accentColor: '#171717',
    textColor: '#171717',
    gradientCss: 'linear-gradient(155deg, #FFB347 0%, #FF8A00 50%, #F97316 100%)',
    isLight: true,
    fontFamily: 'Barlow Condensed',
    hindiFontFamily: 'Noto Sans Devanagari',
    headlineWeight: 800,
    headlineUppercase: true,
    headlineLetterSpacing: '0.01em',
    showPodium: false,
    productFrameMode: 'studio-card',
    knockoutWhiteBg: false,
    compositionPrinciples: 'Thick 3px ink panel outlines, offset hard black comic shadows, Ben-Day halftone dot fields.',
    illustrationApproach: 'Retro comic book screenprint halftone pattern in vivid tangerine, cream, cyan-teal, and ink black.',
    animationLanguage: 'Fast comic zoom-burst, snappy slide cuts, high-tempo bounce.',
    compatibleFusionStyles: ['maximalism', 'retro-design', 'pixel-art'],
    imagePromptDirectives: 'Vibrant modern Pop Art screenprint illustration background, bold Ben-Day halftone dot gradient texture in bright tangerine orange, warm cream yellow, and deep ink black comic action starburst rays cleanly framed around empty center stage',
    negativePromptDirectives: 'copyrighted superhero logos, photo noise, muddy brown, blurry, text bubbles with words, speech text',
  },
  'retro-design': {
    id: 'retro-design',
    indexLabel: '09',
    name: 'Retro Design',
    shortName: 'Retro Print',
    tagline: '1970s–80s nostalgia · Textured analog grain',
    description: 'Nostalgic 1970s/1980s vintage advertising with sunset stripe ribbons, muted warm cream & burnt orange palettes, and authentic print grain.',
    templateId: 'family-convenience' as PosterTemplateId,
    backgroundColor: '#F6E8D5',
    secondaryColor: '#E8C59B',
    accentColor: '#D9531E',
    textColor: '#2A1A10',
    gradientCss: 'linear-gradient(180deg, #FBF2E6 0%, #F3DEC4 68%, #E7C39A 100%)',
    isLight: true,
    fontFamily: 'Playfair Display',
    hindiFontFamily: 'Noto Serif Devanagari',
    headlineWeight: 800,
    headlineUppercase: false,
    headlineLetterSpacing: '-0.01em',
    showPodium: false,
    productFrameMode: 'studio-card',
    knockoutWhiteBg: false,
    compositionPrinciples: 'Curved 70s rainbow ribbon stripes, double badge framing, warm sepia-charcoal ink contrast.',
    illustrationApproach: 'Subtle tactile halftone paper grain, muted mustard-ochre, burnt sienna, and avocado-sage bands.',
    animationLanguage: 'Smooth analog slide-reveal and warm tape-like fade transitions.',
    compatibleFusionStyles: ['editorial-design', 'handwritten-design', 'pop-art'],
    imagePromptDirectives: '1970s vintage Indian print advertisement paper texture background, warm aged cream cardstock with curved retro burnt-orange, mustard gold, and teal sunset stripes along bottom edge, subtle tactile print paper grain, open upper center',
    negativePromptDirectives: 'modern neon cyberpunk, cold blue steel, plastic 3D gloss, distorted faces, text, prices',
  },
  'vector-art': {
    id: 'vector-art',
    indexLabel: '10',
    name: 'Vector Art',
    shortName: 'Vector Art',
    tagline: 'Crisp flat geometry · Scalable graphic depth',
    description: 'Clean flat/layered geometric vector artwork with smooth Bezier curves, razor-sharp gradients, and structured commercial clarity.',
    templateId: 'home-delivery',
    backgroundColor: '#0F172A',
    secondaryColor: '#1E293B',
    accentColor: '#F97316',
    textColor: '#FFFFFF',
    gradientCss: 'linear-gradient(135deg, #0F172A 0%, #1E293B 55%, #331B0E 100%)',
    isLight: false,
    fontFamily: 'Plus Jakarta Sans',
    hindiFontFamily: 'Noto Sans Devanagari',
    headlineWeight: 800,
    headlineUppercase: false,
    headlineLetterSpacing: '-0.025em',
    showPodium: true,
    productFrameMode: 'pedestal-hero',
    knockoutWhiteBg: false,
    compositionPrinciples: 'Layered diagonal Bezier waves, crisp isometric curves, vibrant orange-over-slate vector focus.',
    illustrationApproach: 'Modern flat-vector illustration with crisp gradient meshes and subtle geometric foliage.',
    animationLanguage: 'Fluid wipe-left transitions and crisp slide-reveal vector staging.',
    compatibleFusionStyles: ['swiss-design', 'minimalism', 'clay-style'],
    imagePromptDirectives: 'Clean modern flat vector illustration background, smooth layered curved waves and isometric geometric ribbons in deep midnight navy slate transitioning to vibrant warm Balaji orange glow, razor-sharp vector edges, clean studio space',
    negativePromptDirectives: 'photographic noise, watercolor bleed, vintage grunge, distorted hands, text, letters',
  },
  'handwritten-design': {
    id: 'handwritten-design',
    indexLabel: '11',
    name: 'Handwritten Design',
    shortName: 'Handwritten',
    tagline: 'Organic brush warmth · Neighborhood craft',
    description: 'Organic hand-drawn accents, kraft/chalk studio paper textures, and friendly Kalam script pairing legible across English and Hindi.',
    templateId: 'customer-appreciation',
    backgroundColor: '#FFFDF7',
    secondaryColor: '#FEF3C7',
    accentColor: '#EA580C',
    textColor: '#1F1A17',
    gradientCss: 'linear-gradient(180deg, #FFFDF7 0%, #FFF7E6 100%)',
    isLight: true,
    fontFamily: 'Kalam',
    hindiFontFamily: 'Kalam',
    headlineWeight: 700,
    headlineUppercase: false,
    headlineLetterSpacing: '0em',
    showPodium: false,
    productFrameMode: 'minimal-clean',
    knockoutWhiteBg: true,
    compositionPrinciples: 'Hand-sketched underline accents, tape-corners on product cards, warm personal neighborhood tone.',
    illustrationApproach: 'Natural cotton paper texture with subtle terracotta crayon & ink doodle sparkles around edges.',
    animationLanguage: 'Warm organic float-orbit and gentle wipe transitions.',
    compatibleFusionStyles: ['retro-design', 'minimalism', 'victorian-style'],
    imagePromptDirectives: 'Warm artisanal cream cotton paper background with delicate terracotta orange watercolor wash in corners, subtle hand-drawn botanical pencil leaf sketches along borders, airy open white center for handwritten poster copy',
    negativePromptDirectives: 'digital sci-fi grid, harsh black neon, shiny chrome, illegible scribble text, gibberish handwriting',
  },
  'victorian-style': {
    id: 'victorian-style',
    indexLabel: '12',
    name: 'Victorian Style',
    shortName: 'Victorian Heritage',
    tagline: 'Ornamental filigree · Classical symmetry',
    description: 'Ornate classical frames, engraved botanical line-art motifs, balanced symmetry, and heritage serif elegance for pure & festive staples.',
    templateId: 'festival-shopping',
    backgroundColor: '#1E1512',
    secondaryColor: '#3A2618',
    accentColor: '#E5A93C',
    textColor: '#FDF6E3',
    gradientCss: 'radial-gradient(circle at 50% 50%, #3A2518 0%, #211611 62%, #130C09 100%)',
    isLight: false,
    fontFamily: 'Cormorant Garamond',
    hindiFontFamily: 'Noto Serif Devanagari',
    headlineWeight: 700,
    headlineUppercase: false,
    headlineLetterSpacing: '0.01em',
    showPodium: true,
    productFrameMode: 'pedestal-hero',
    knockoutWhiteBg: false,
    compositionPrinciples: 'Strict classical central symmetry framed inside double antique-gold filigree corner borders.',
    illustrationApproach: 'Engraved etching filigree line art in warm burnished brass gold over deep espresso-mahogany velvet.',
    animationLanguage: 'Dignified radial reveal and slow balanced subtle scale glow.',
    compatibleFusionStyles: ['editorial-design', 'maximalism', 'retro-design'],
    imagePromptDirectives: 'Ornate Victorian heritage engraved backdrop, deep espresso dark mahogany parchment center surrounded by delicate symmetrical antique brass-gold botanical filigree scrollwork and classical etching border, warm regal studio spotlight',
    negativePromptDirectives: 'modern neon cyberpunk, comic halftone, pixel blocks, flat plain white, text, fake crest letters',
  },
};

export const UNIVERSAL_STYLE_LIST: DesignStyleDefinition[] = Object.values(UNIVERSAL_DESIGN_STYLES);

export const LEGACY_STYLE_TO_UNIVERSAL: Record<string, UniversalDesignStyleId> = {
  'premium-orange-podium': 'vector-art',
  'cinematic-grocery-photo': 'editorial-design',
  'modern-minimalist-ad': 'minimalism',
  'floating-product-showcase': 'surrealism',
  'premium-festival-campaign': 'maximalism',
  'clean-lifestyle-ad': 'minimalism',
  'grocery-basket-hero': 'pop-art',
  'bold-typography-ad': 'swiss-design',
  'luxury-dark-orange': 'victorian-style',
  'family-convenience': 'handwritten-design',
  'weekend-promo': 'retro-design',
  'modern-3d-ecommerce': 'clay-style',
};

export function normalizeDesignStyleId(input?: string): UniversalDesignStyleId {
  if (!input || input === 'auto') return 'minimalism';
  if (input in UNIVERSAL_DESIGN_STYLES) return input as UniversalDesignStyleId;
  if (input in LEGACY_STYLE_TO_UNIVERSAL) return LEGACY_STYLE_TO_UNIVERSAL[input];
  return 'minimalism';
}

export function getDesignStyleSpec(input?: CreativeArtStyleId | string): DesignStyleDefinition {
  return UNIVERSAL_DESIGN_STYLES[normalizeDesignStyleId(input)];
}

export function selectUniversalStyleAuto(
  brief: string,
  objective: string,
  products: ProductItem[],
  imageSourceMode?: ImageSourceMode
): UniversalDesignStyleId {
  const combined = `${brief} ${objective} ${products.map((p) => `${p.name} ${p.category}`).join(' ')}`.toLowerCase();

  if (/pixel|8-bit|16-bit|arcade|retro game|gaming/.test(combined)) return 'pixel-art';
  if (/victorian|royal|heritage|engraved|ornate|brass|traditional/.test(combined)) return 'victorian-style';
  if (/handwritten|sketch|doodle|craft|personal|neighborhood|thanks|appreciation/.test(combined)) return 'handwritten-design';
  if (/clay|plasticine|3d|cute|playful|kids|snack/.test(combined)) return 'clay-style';
  if (/surreal|dream|float|orbit|magical|wonder/.test(combined)) return 'surrealism';
  if (/swiss|grid|bauhaus|modernist|clean info|schedule/.test(combined)) return 'swiss-design';
  if (/pop art|comic|flash|weekend|offer|sale|discount|बचत|छूट/.test(combined)) return 'pop-art';
  if (/retro|vintage|70s|80s|classic|nostalg/.test(combined)) return 'retro-design';
  if (/diwali|holi|navratri|festiv|puja|rakhi|tyohar|maximal|त्योहार|दीवाली/.test(combined)) return 'maximalism';
  if (/editorial|magazine|ghee|basmati|organic|story|lifestyle|morning/.test(combined)) return 'editorial-design';
  if (/vector|app|pwa|digital|delivery|home delivery|express/.test(combined)) return 'vector-art';
  if (imageSourceMode === 'ai-generated') return 'editorial-design';
  return 'minimalism';
}

export function fuseDesignStyles(fusion: StyleFusionConfig): DesignStyleDefinition {
  const primary = getDesignStyleSpec(fusion.primaryStyle);
  const secondaries = (fusion.secondaryStyles || [])
    .filter((s) => s !== primary.id)
    .slice(0, 2)
    .map((s) => getDesignStyleSpec(s));

  if (secondaries.length === 0) {
    return primary;
  }

  const accentSource = secondaries[0];
  const textureSource = secondaries[1] || secondaries[0];

  return {
    ...primary,
    name: `${primary.shortName} + ${secondaries.map((s) => s.shortName).join(' + ')}`,
    shortName: `${primary.shortName}×${secondaries.map((s) => s.shortName.split(' ')[0]).join('×')}`,
    accentColor: accentSource.accentColor,
    secondaryColor: textureSource.secondaryColor,
    showPodium: primary.showPodium || accentSource.showPodium,
    illustrationApproach: `${primary.illustrationApproach} Blended with ${secondaries.map((s) => s.shortName).join(' & ')} accents.`,
    imagePromptDirectives: `${primary.imagePromptDirectives}. Art-directed fusion subtle influence from ${secondaries.map((s) => `${s.shortName} (${s.tagline})`).join(' and ')}, maintaining crisp focal balance.`,
    negativePromptDirectives: `${primary.negativePromptDirectives}, chaotic clash`,
  };
}

export function recommendTypographyForStyle(
  styleId: CreativeArtStyleId | string,
  language: LanguageOption,
  headlineText?: string
): {
  fontFamily: PosterDesign['fontFamily'];
  cssFontStack: string;
  rationale: string;
} {
  const spec = getDesignStyleSpec(styleId);
  const containsDevanagari = Boolean(headlineText && /[\u0900-\u097F]/.test(headlineText));
  const needsDevanagari = language === 'Hindi' || containsDevanagari;

  if (needsDevanagari) {
    if (spec.hindiFontFamily === 'Kalam') {
      return {
        fontFamily: 'Kalam',
        cssFontStack: `'Kalam', 'Noto Sans Devanagari', sans-serif`,
        rationale: 'Kalam natively renders Devanagari script with authentic organic handwritten brush strokes.',
      };
    }
    if (spec.hindiFontFamily === 'Noto Serif Devanagari') {
      return {
        fontFamily: 'Noto Serif Devanagari',
        cssFontStack: `'Noto Serif Devanagari', '${spec.fontFamily}', serif`,
        rationale: `Pairs high-contrast ${spec.hindiFontFamily} editorial Devanagari strokes with ${spec.fontFamily} numerals.`,
      };
    }
    return {
      fontFamily: 'Noto Sans Devanagari',
      cssFontStack: `'Noto Sans Devanagari', '${spec.fontFamily}', sans-serif`,
      rationale: `Guarantees crisp Devanagari matra legibility harmonized with ${spec.shortName} proportions.`,
    };
  }

  return {
    fontFamily: spec.fontFamily,
    cssFontStack: `'${spec.fontFamily}', '${spec.hindiFontFamily}', 'Noto Sans Devanagari', sans-serif`,
    rationale: `${spec.fontFamily} pairs geometric weight (${spec.headlineWeight}) with clear ${spec.shortName} hierarchy.`,
  };
}

export const FORMAT_DIMENSIONS: Record<
  PosterSize,
  {
    label: string;
    shortLabel: string;
    w: number;
    h: number;
    aspectRatio: '1:1' | '3:4' | '9:16' | '16:9';
    qwenSize: string;
    isLandscape: boolean;
  }
> = {
  '1080x1080': {
    label: 'Square Poster / Feed (1080×1080)',
    shortLabel: '1:1 Square',
    w: 1080,
    h: 1080,
    aspectRatio: '1:1',
    qwenSize: '1024*1024',
    isLandscape: false,
  },
  '1080x1350': {
    label: 'Portrait Instagram Ad (1080×1350)',
    shortLabel: '4:5 Portrait',
    w: 1080,
    h: 1350,
    aspectRatio: '3:4',
    qwenSize: '960*1280',
    isLandscape: false,
  },
  '1080x1920': {
    label: 'Story / WhatsApp Status / Reel Cover (1080×1920)',
    shortLabel: '9:16 Story',
    w: 1080,
    h: 1920,
    aspectRatio: '9:16',
    qwenSize: '720*1280',
    isLandscape: false,
  },
  '1200x628': {
    label: 'Facebook / Web Banner Ad (1200×628)',
    shortLabel: '1.91:1 Banner',
    w: 1200,
    h: 628,
    aspectRatio: '16:9',
    qwenSize: '1280*720',
    isLandscape: true,
  },
  '1920x1080': {
    label: 'Widescreen Hero / Display Banner (1920×1080)',
    shortLabel: '16:9 Widescreen',
    w: 1920,
    h: 1080,
    aspectRatio: '16:9',
    qwenSize: '1280*720',
    isLandscape: true,
  },
};

export function buildElementsForUniversalStyle(
  styleInput: CreativeArtStyleId | string,
  size: PosterSize,
  hasProducts: boolean = true
): PosterElement[] {
  const styleId = normalizeDesignStyleId(styleInput);
  const dimInfo = FORMAT_DIMENSIONS[size] || FORMAT_DIMENSIONS['1080x1080'];
  const isStory = size === '1080x1920';
  const yShift = isStory ? 4 : 0;

  // Landscape Banner Architecture (1200x628 & 1920x1080)
  if (dimInfo.isLandscape) {
    return [
      { id: 'el-logo', type: 'logo', label: 'Store Logo', x: 5, y: 7, width: 34, height: 14, visible: true },
      { id: 'el-delivery', type: 'delivery', label: 'Delivery Badge', x: 70, y: 7, width: 25, height: 11, visible: true },
      {
        id: 'el-headline',
        type: 'headline',
        label: 'Headline',
        x: 5,
        y: 24,
        width: hasProducts ? 48 : 86,
        height: 28,
        fontSize: 34,
        align: 'left',
        visible: true,
      },
      {
        id: 'el-subheadline',
        type: 'subheadline',
        label: 'Subheadline',
        x: 5,
        y: 53,
        width: hasProducts ? 48 : 82,
        height: 11,
        fontSize: 15,
        align: 'left',
        visible: true,
      },
      { id: 'el-offer', type: 'offer', label: 'Offer Tag', x: 5, y: 65, width: 36, height: 11, fontSize: 13, visible: true },
      { id: 'el-body', type: 'body', label: 'Body Details', x: 5, y: 77, width: 42, height: 15, fontSize: 12, align: 'left', visible: true },
      { id: 'el-podium', type: 'podium', label: 'Stage Podium', x: 56, y: 68, width: 38, height: 18, visible: true },
      { id: 'el-product', type: 'product', label: 'Product / Hero Stage', x: 56, y: 20, width: 38, height: 56, visible: hasProducts },
      { id: 'el-price', type: 'price', label: 'Price Badge', x: 73, y: 60, width: 22, height: 17, fontSize: 18, visible: true },
      { id: 'el-cta', type: 'cta', label: 'Order CTA', x: 50, y: 80, width: 24, height: 13, fontSize: 14, visible: true },
    ];
  }

  switch (styleId) {
    case 'swiss-design':
      return [
        { id: 'el-logo', type: 'logo', label: 'Store Logo', x: 6, y: 5, width: 44, height: 9, visible: true },
        { id: 'el-delivery', type: 'delivery', label: 'Delivery Badge', x: 58, y: 5, width: 36, height: 7, visible: true },
        { id: 'el-headline', type: 'headline', label: 'Headline', x: 6, y: 16, width: 88, height: 22, fontSize: 44, align: 'left', visible: true },
        { id: 'el-subheadline', type: 'subheadline', label: 'Subheadline', x: 6, y: 39, width: 46, height: 8, fontSize: 16, align: 'left', visible: true },
        { id: 'el-offer', type: 'offer', label: 'Offer Tag', x: 6, y: 49, width: 42, height: 8, fontSize: 14, visible: true },
        { id: 'el-price', type: 'price', label: 'Price Badge', x: 6, y: 60, width: 38, height: 11, fontSize: 22, visible: true },
        { id: 'el-body', type: 'body', label: 'Body Details', x: 6, y: 73, width: 42, height: 10, fontSize: 13, align: 'left', visible: true },
        { id: 'el-cta', type: 'cta', label: 'Order CTA', x: 6, y: 85, width: 40, height: 9, fontSize: 15, visible: true },
        { id: 'el-podium', type: 'podium', label: 'Stage Podium', x: 52, y: 78, width: 42, height: 10, visible: false },
        { id: 'el-product', type: 'product', label: 'Product Stage', x: 52, y: 44, width: 42, height: 48, visible: hasProducts },
      ];

    case 'editorial-design':
      return [
        { id: 'el-logo', type: 'logo', label: 'Store Logo', x: 6, y: 5, width: 44, height: 9, visible: true },
        { id: 'el-delivery', type: 'delivery', label: 'Delivery Badge', x: 58, y: 5, width: 36, height: 7, visible: true },
        { id: 'el-headline', type: 'headline', label: 'Headline', x: 6, y: 17 + yShift, width: hasProducts ? 46 : 86, height: 24, fontSize: 38, align: 'left', visible: true },
        { id: 'el-subheadline', type: 'subheadline', label: 'Subheadline', x: 6, y: 42 + yShift, width: hasProducts ? 45 : 78, height: 8, fontSize: 15, align: 'left', visible: true },
        { id: 'el-offer', type: 'offer', label: 'Offer Tag', x: 6, y: 52 + yShift, width: 40, height: 7, fontSize: 13, visible: true },
        { id: 'el-body', type: 'body', label: 'Body Details', x: 6, y: 62 + yShift, width: hasProducts ? 44 : 74, height: 14, fontSize: 13, align: 'left', visible: true },
        { id: 'el-podium', type: 'podium', label: 'Stage Podium', x: 53, y: 70, width: 41, height: 11, visible: false },
        { id: 'el-product', type: 'product', label: 'Product Stage', x: 52, y: 18 + yShift, width: 42, height: 55, visible: hasProducts },
        { id: 'el-price', type: 'price', label: 'Price Badge', x: 58, y: 74, width: 34, height: 11, fontSize: 20, visible: true },
        { id: 'el-cta', type: 'cta', label: 'Order CTA', x: 6, y: 84, width: 40, height: 9, fontSize: 14, visible: true },
      ];

    case 'minimalism':
    case 'victorian-style':
      return [
        { id: 'el-logo', type: 'logo', label: 'Store Logo', x: 7, y: 6, width: 46, height: 9, visible: true },
        { id: 'el-delivery', type: 'delivery', label: 'Delivery Badge', x: 61, y: 6, width: 32, height: 7, visible: true },
        { id: 'el-headline', type: 'headline', label: 'Headline', x: 9, y: 17, width: 82, height: 17, fontSize: 36, align: 'center', visible: true },
        { id: 'el-subheadline', type: 'subheadline', label: 'Subheadline', x: 12, y: 34, width: 76, height: 7, fontSize: 15, align: 'center', visible: true },
        { id: 'el-podium', type: 'podium', label: 'Stage Podium', x: 20, y: 69, width: 60, height: 11, visible: styleId === 'victorian-style' },
        { id: 'el-product', type: 'product', label: 'Product Stage', x: 22, y: 42, width: 56, height: 34, visible: hasProducts },
        { id: 'el-offer', type: 'offer', label: 'Offer Tag', x: 9, y: 77, width: 44, height: 7, fontSize: 13, visible: true },
        { id: 'el-price', type: 'price', label: 'Price Badge', x: 62, y: 43, width: 30, height: 11, fontSize: 19, visible: true },
        { id: 'el-body', type: 'body', label: 'Body Details', x: 9, y: 85, width: 50, height: 9, fontSize: 13, align: 'left', visible: true },
        { id: 'el-cta', type: 'cta', label: 'Order CTA', x: 62, y: 84, width: 30, height: 9, fontSize: 14, visible: true },
      ];

    case 'surrealism':
    case 'clay-style':
      return [
        { id: 'el-logo', type: 'logo', label: 'Store Logo', x: 6, y: 5, width: 46, height: 9, visible: true },
        { id: 'el-delivery', type: 'delivery', label: 'Delivery Badge', x: 60, y: 5, width: 34, height: 7, visible: true },
        { id: 'el-offer', type: 'offer', label: 'Offer Tag', x: 6, y: 15, width: 48, height: 7, fontSize: 14, visible: true },
        { id: 'el-headline', type: 'headline', label: 'Headline', x: 6, y: 23, width: 88, height: 17, fontSize: 38, align: 'left', visible: true },
        { id: 'el-podium', type: 'podium', label: 'Stage Podium', x: 16, y: 69, width: 68, height: 10, visible: true },
        { id: 'el-product', type: 'product', label: 'Product Stage', x: 10, y: 41, width: 80, height: 33, visible: hasProducts },
        { id: 'el-price', type: 'price', label: 'Price Badge', x: 64, y: 42, width: 30, height: 11, fontSize: 21, visible: true },
        { id: 'el-subheadline', type: 'subheadline', label: 'Subheadline', x: 6, y: 76, width: 54, height: 7, fontSize: 15, align: 'left', visible: true },
        { id: 'el-body', type: 'body', label: 'Body Details', x: 6, y: 83, width: 54, height: 10, fontSize: 13, align: 'left', visible: true },
        { id: 'el-cta', type: 'cta', label: 'Order CTA', x: 62, y: 83, width: 32, height: 9, fontSize: 15, visible: true },
      ];

    default:
      return [
        { id: 'el-logo', type: 'logo', label: 'Store Logo', x: 6, y: 5, width: 48, height: 9, visible: true },
        { id: 'el-delivery', type: 'delivery', label: 'Delivery Badge', x: 60, y: 5, width: 34, height: 7, visible: true },
        { id: 'el-headline', type: 'headline', label: 'Headline', x: 6, y: 16 + yShift, width: 88, height: 18, fontSize: 40, align: 'left', visible: true },
        { id: 'el-subheadline', type: 'subheadline', label: 'Subheadline', x: 6, y: 35 + yShift, width: 84, height: 7, fontSize: 16, align: 'left', visible: true },
        { id: 'el-offer', type: 'offer', label: 'Offer Tag', x: 6, y: 43 + yShift, width: 48, height: 7, fontSize: 14, visible: true },
        { id: 'el-podium', type: 'podium', label: 'Stage Podium', x: 14, y: 70, width: 72, height: 12, visible: true },
        { id: 'el-product', type: 'product', label: 'Product Stage', x: 18, y: 49, width: 64, height: 30, visible: hasProducts },
        { id: 'el-price', type: 'price', label: 'Price Badge', x: 64, y: 50, width: 30, height: 12, fontSize: 21, visible: true },
        { id: 'el-body', type: 'body', label: 'Body Details', x: 6, y: 82, width: 55, height: 11, fontSize: 13, align: 'left', visible: true },
        { id: 'el-cta', type: 'cta', label: 'Order CTA', x: 63, y: 83, width: 31, height: 9, fontSize: 15, visible: true },
      ];
  }
}

export function buildImagePromptForStyle(params: {
  styleId: UniversalDesignStyleId;
  fusion?: StyleFusionConfig;
  brief: string;
  imageSourceMode: ImageSourceMode;
  products: ProductItem[];
}): { positivePrompt: string; negativePrompt: string } {
  const spec = params.fusion ? fuseDesignStyles(params.fusion) : getDesignStyleSpec(params.styleId);
  const subjectHint =
    params.imageSourceMode === 'ai-generated'
      ? `Conceptual editorial grocery & neighborhood freshness scene inspired by: "${params.brief}". Zero real brand packaging logos.`
      : params.products.length > 0
        ? `Harmonized studio stage supporting grocery items (${params.products.map((p) => p.category).join(', ')}) with generous clean negative space.`
        : `Warm Indian quick-commerce grocery studio atmosphere inspired by "${params.brief}".`;

  const positivePrompt = `${spec.imagePromptDirectives}. ${subjectHint} Clean negative space zones preserved for overlay typography. Strictly NO embedded text, NO letters, NO numbers, NO watermarks, NO fake prices.`;
  const negativePrompt = `${spec.negativePromptDirectives}, watermark, gibberish text, blurry face, distorted objects`;
  return { positivePrompt, negativePrompt };
}

export const AI_PROVIDER_OPTIONS: Array<{
  id: AiImageProviderId;
  label: string;
  defaultModel: string;
  description: string;
}> = [
  {
    id: 'auto',
    label: 'Auto Smart Router (OpenRouter Qwen First, Gemini Backup)',
    defaultModel: 'qwen/qwen-image-2.1-turbo',
    description: 'Uses low-cost OpenRouter Qwen Image (qwen/qwen-image-2.1-turbo · $0.0184/img) when configured, then DashScope or Gemini.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter — Qwen Image Turbo ($0.0184/img)',
    defaultModel: 'qwen/qwen-image-2.1-turbo',
    description: 'Official OpenRouter /api/v1/images endpoint for Qwen Image 2.1 Turbo, Qwen Image 3, & Pro.',
  },
  {
    id: 'qwen',
    label: 'Alibaba Cloud DashScope Direct (qwen-image-2.1-turbo)',
    defaultModel: 'qwen-image-2.1-turbo',
    description: 'Direct Alibaba Cloud Model Studio DashScope endpoint fallback.',
  },
  {
    id: 'gemini',
    label: 'Google Gemini Image (Nano Banana 2 Lite / Pro)',
    defaultModel: 'gemini-3.1-flash-lite-image',
    description: 'Existing Google Gemini native image generation provider.',
  },
];
