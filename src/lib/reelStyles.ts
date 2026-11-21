import type { ReelVisualStyleId, UniversalDesignStyleId } from '../types/studio';
import { UNIVERSAL_STYLE_LIST } from './designSystemData';

export type ConcreteReelVisualStyleId = Exclude<ReelVisualStyleId, 'auto'>;

export interface ReelVisualStyleMeta {
  id: ConcreteReelVisualStyleId;
  name: string;
  shortName: string;
  description: string;
  bgPrimary: string;
  bgSecondary: string;
  accentColor: string;
  textColor: string;
  defaultTransition: 'wipe-left' | 'wipe-up' | 'zoom-blur' | 'radial' | 'slide' | 'fade' | 'cut';
  defaultMotion: 'pop-bounce' | 'zoom-burst' | 'parallax-pan' | 'float-orbit' | 'slide-reveal';
  defaultMusicTrackId: 'upbeat-quick-commerce' | 'festive-warm' | 'minimal-groove';
  showPodium: boolean;
}

const ANIM_MAP: Record<UniversalDesignStyleId, Pick<ReelVisualStyleMeta, 'defaultTransition' | 'defaultMotion' | 'defaultMusicTrackId'>> = {
  minimalism: { defaultTransition: 'fade', defaultMotion: 'float-orbit', defaultMusicTrackId: 'minimal-groove' },
  maximalism: { defaultTransition: 'radial', defaultMotion: 'pop-bounce', defaultMusicTrackId: 'festive-warm' },
  surrealism: { defaultTransition: 'radial', defaultMotion: 'float-orbit', defaultMusicTrackId: 'minimal-groove' },
  'swiss-design': { defaultTransition: 'slide', defaultMotion: 'slide-reveal', defaultMusicTrackId: 'upbeat-quick-commerce' },
  'editorial-design': { defaultTransition: 'wipe-up', defaultMotion: 'parallax-pan', defaultMusicTrackId: 'minimal-groove' },
  'pixel-art': { defaultTransition: 'cut', defaultMotion: 'zoom-burst', defaultMusicTrackId: 'upbeat-quick-commerce' },
  'clay-style': { defaultTransition: 'wipe-left', defaultMotion: 'pop-bounce', defaultMusicTrackId: 'upbeat-quick-commerce' },
  'pop-art': { defaultTransition: 'zoom-blur', defaultMotion: 'zoom-burst', defaultMusicTrackId: 'upbeat-quick-commerce' },
  'retro-design': { defaultTransition: 'wipe-left', defaultMotion: 'parallax-pan', defaultMusicTrackId: 'festive-warm' },
  'vector-art': { defaultTransition: 'wipe-left', defaultMotion: 'slide-reveal', defaultMusicTrackId: 'upbeat-quick-commerce' },
  'handwritten-design': { defaultTransition: 'fade', defaultMotion: 'float-orbit', defaultMusicTrackId: 'minimal-groove' },
  'victorian-style': { defaultTransition: 'radial', defaultMotion: 'parallax-pan', defaultMusicTrackId: 'festive-warm' },
};

const UNIVERSAL_REEL_STYLES: ReelVisualStyleMeta[] = UNIVERSAL_STYLE_LIST.map((ds) => ({
  id: ds.id,
  name: `${ds.indexLabel}. ${ds.name}`,
  shortName: ds.shortName,
  description: ds.description,
  bgPrimary: ds.backgroundColor,
  bgSecondary: ds.secondaryColor,
  accentColor: ds.accentColor,
  textColor: ds.textColor,
  ...ANIM_MAP[ds.id],
  showPodium: ds.showPodium,
}));

export const REEL_STYLE_LIST: ReelVisualStyleMeta[] = UNIVERSAL_REEL_STYLES;

const LEGACY_REEL_STYLES: Record<string, ReelVisualStyleMeta> = {
  'premium-orange-quick-commerce': {
    id: 'premium-orange-quick-commerce',
    name: 'Premium Orange Quick-Commerce',
    shortName: 'Orange Quick-Commerce',
    description: 'Vibrant Balaji orange & dark slate studio aesthetic with snappy pop-in cards and rapid wipes.',
    bgPrimary: '#171717',
    bgSecondary: '#7C2D12',
    accentColor: '#F97316',
    textColor: '#FFFFFF',
    defaultTransition: 'wipe-left',
    defaultMotion: 'pop-bounce',
    defaultMusicTrackId: 'upbeat-quick-commerce',
    showPodium: true,
  },
  'cinematic-product-showcase': {
    id: 'cinematic-product-showcase',
    name: 'Cinematic Product Showcase',
    shortName: 'Cinematic Showcase',
    description: 'Dramatic obsidian lighting with warm amber radial spotlight, slow zoom-parallax, and levitation.',
    bgPrimary: '#101114',
    bgSecondary: '#291D14',
    accentColor: '#FF8A00',
    textColor: '#FFF7ED',
    defaultTransition: 'radial',
    defaultMotion: 'parallax-pan',
    defaultMusicTrackId: 'minimal-groove',
    showPodium: true,
  },
  '3d-grocery-podium': {
    id: '3d-grocery-podium',
    name: '3D Grocery Podium',
    shortName: '3D Podium',
    description: 'Multi-tier illuminated 3D orange pedestal stage with staggered grocery item bounces.',
    bgPrimary: '#1A1412',
    bgSecondary: '#431407',
    accentColor: '#F97316',
    textColor: '#FFFFFF',
    defaultTransition: 'wipe-up',
    defaultMotion: 'pop-bounce',
    defaultMusicTrackId: 'upbeat-quick-commerce',
    showPodium: true,
  },
  'bold-typography-ad': {
    id: 'bold-typography-ad',
    name: 'Bold Typography Advertisement',
    shortName: 'Bold Typography',
    description: 'High-impact oversized Hindi/English headlines paired with punchy framed product cutaways.',
    bgPrimary: '#FF8A00',
    bgSecondary: '#C2410C',
    accentColor: '#171717',
    textColor: '#FFFFFF',
    defaultTransition: 'slide',
    defaultMotion: 'slide-reveal',
    defaultMusicTrackId: 'upbeat-quick-commerce',
    showPodium: false,
  },
  'modern-minimal-grocery': {
    id: 'modern-minimal-grocery',
    name: 'Modern Minimal Grocery',
    shortName: 'Modern Minimal',
    description: 'Clean warm cream #FFF7ED & pure white studio backdrop with subtle shadow depth.',
    bgPrimary: '#FFF7ED',
    bgSecondary: '#FFEDD5',
    accentColor: '#F97316',
    textColor: '#171717',
    defaultTransition: 'wipe-left',
    defaultMotion: 'float-orbit',
    defaultMusicTrackId: 'minimal-groove',
    showPodium: false,
  },
  'festival-special': {
    id: 'festival-special',
    name: 'Festival Special',
    shortName: 'Festival Special',
    description: 'Rich celebratory marigold & vermilion lighting with golden bokeh particle highlights.',
    bgPrimary: '#5B1A08',
    bgSecondary: '#9A3412',
    accentColor: '#FF8A00',
    textColor: '#FFF7ED',
    defaultTransition: 'radial',
    defaultMotion: 'float-orbit',
    defaultMusicTrackId: 'festive-warm',
    showPodium: true,
  },
  'high-energy-promo': {
    id: 'high-energy-promo',
    name: 'High-Energy Promotional Reel',
    shortName: 'High-Energy Promo',
    description: 'Fast kinetic zooms, burst transitions, animated highlights, and energetic price callouts.',
    bgPrimary: '#171717',
    bgSecondary: '#EA580C',
    accentColor: '#FF8A00',
    textColor: '#FFFFFF',
    defaultTransition: 'zoom-blur',
    defaultMotion: 'zoom-burst',
    defaultMusicTrackId: 'upbeat-quick-commerce',
    showPodium: true,
  },
};

export const REEL_STYLE_MAP: Record<string, ReelVisualStyleMeta> = {
  ...LEGACY_REEL_STYLES,
  ...Object.fromEntries(UNIVERSAL_REEL_STYLES.map((s) => [s.id, s])),
};

export const REEL_MUSIC_TRACKS = [
  { id: 'upbeat-quick-commerce', label: 'Upbeat Quick-Commerce Groove (122 BPM · Royalty-Free)' },
  { id: 'festive-warm', label: 'Festive Marigold Chime Pulse (112 BPM · Royalty-Free)' },
  { id: 'minimal-groove', label: 'Modern Minimal Acoustic Chord (104 BPM · Royalty-Free)' },
  { id: 'none', label: 'No Background Music (Voice-Over / SFX Only)' },
] as const;
