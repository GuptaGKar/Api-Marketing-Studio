import type { QualityPrice } from './mediaModels.ts';
import type { CatalogModel } from './modelCatalog.ts';
import type { StudioDatabase, VisualStyle } from './types.ts';

/*
 * Which models can make which kind of video.
 *
 * A model is "capable" when it can do the job at all: tall 9:16 clips that start from a finished scene
 * picture, which is what keeps the characters and the style the same. That is checked against the live
 * model list. "Best" is a judgement, based on what the makers and independent comparisons say. Each one
 * carries its reason, so the owner can see why it is recommended. Checked in December 2026.
 */

export interface StyleFit {
  level: 'best' | 'capable' | 'unable';
  why: string;
}

type Rule = [match: RegExp, why: string];

const FOLLOWS_PICTURE: Record<VisualStyle, string> = {
  '3d-animated': 'General model. It follows the look of your 3D scene picture.',
  'real-photo': 'General model. It follows the look of your realistic scene picture.',
  'flat-illustration': 'General model. It follows the look of your drawn scene picture.',
};

/** The order is the order shown. */
const BEST_VIDEO: Record<VisualStyle, Rule[]> = {
  '3d-animated': [
    [/^bytedance\/seedance-2\.6$/, 'Keeps the same character from scene to scene, in animated styles too.'],
    [/^bytedance\/seedance-2\.6-flash$/, 'The cheaper Seedance 2.6. Good at keeping the same character.'],
    [/^bytedance\/seedance-2\.(0|5)(-mini|-fast|-flash)?$/, 'Known for keeping characters the same.'],
    [/^x-ai\/grok-imagine-video-1\.5(-lite)?$/, 'Did well in comparisons of 3D film-style characters.'],
    [/^alibaba\/wan-3\.0(-prime)?$/, 'Stays close to an animated first picture.'],
  ],
  'real-photo': [
    [/^google\/veo-3\.1$/, 'Built by Google for the most lifelike picture.'],
    [/^google\/veo-3\.1-(fast|lite)$/, 'Faster and cheaper than the full Veo 3.1.'],
    [/^runway\/gen-4\.5$/, 'Made for film-like scenes with strong movement.'],
    [/^bytedance\/seedance-2\.6$/, 'Strong at keeping the same face from scene to scene.'],
    [/^bytedance\/seedance-2\.6-flash$/, 'The cheaper Seedance 2.6, with steady faces.'],
    [/^bytedance\/seedance-2\.(0|5)(-mini|-fast|-flash)?$/, 'Known for keeping faces steady.'],
  ],
  'flat-illustration': [
    [/^alibaba\/wan-3\.0(-prime)?$/, 'Stays close to a drawn first picture.'],
    [/^bytedance\/seedance-2\.[06](-flash|-mini|-fast)?$/, 'Keeps the same character across drawing styles.'],
  ],
};

const NANO_BANANA = /^google\/(gemini-(nano-banana|3-pro-image$)|nano-banana-pro$)/;
const GPT_IMAGE = /^openai\/gpt-image-2\.[56]/;
const FLUX = /^black-forest-labs\/flux-3(-1)?-image$/;
const BEST_IMAGE: Record<VisualStyle, Rule[]> = {
  '3d-animated': [
    [NANO_BANANA, 'Good at keeping your character the same while the style changes to 3D.'],
    [GPT_IMAGE, 'Keeps details the same from one picture to the next.'],
    [FLUX, 'Keeps characters the same, using several reference pictures.'],
  ],
  'real-photo': [
    [/^bytedance(-seed)?\/seedream-5[-.]0-pro/, 'Made for lifelike scenes with natural light.'],
    [FLUX, 'Steady light and sharp, natural textures.'],
    [NANO_BANANA, 'Good at keeping your character the same in photo-like scenes.'],
  ],
  'flat-illustration': [
    [GPT_IMAGE, 'Keeps details the same from one picture to the next.'],
    [NANO_BANANA, 'Good at keeping your character the same in a drawn style.'],
  ],
};

/** Upscalers, editors and talking-head tools need a finished video or a studio portrait, so they cannot film a scene. */
const NOT_A_FILM_MAKER = /upscal|-edit\b|aleph|avatar|lip-?sync|recraft-v4-styles/i;

function unableReason(step: 'image' | 'video', m: CatalogModel): string | undefined {
  if (NOT_A_FILM_MAKER.test(m.model)) return 'Only changes work that is already finished.';
  if (step === 'video') {
    const ratios = m.video?.supportedAspectRatios || [];
    if (ratios.length && !ratios.includes('9:16')) return 'Cannot make tall videos for reels.';
    if (!m.video?.supportedFrameImages.includes('first_frame')) return 'Cannot start from your scene picture, so the characters and the style would change.';
    return undefined;
  }
  return m.maxReferences ? undefined : 'Cannot look at your character picture, so the person would change from scene to scene.';
}

export function styleFit(step: 'image' | 'video', style: VisualStyle, m: CatalogModel): StyleFit & { order: number } {
  const unable = unableReason(step, m);
  if (unable) return { level: 'unable', why: unable, order: 9999 };
  const rules = (step === 'video' ? BEST_VIDEO : BEST_IMAGE)[style];
  const at = rules.findIndex(([re]) => re.test(m.model));
  return at >= 0 ? { level: 'best', why: `${rules[at][1]}${m.provider === 'vaaya' && style === 'real-photo' && m.notes[0] ? ` ${m.notes[0]}` : ''}`, order: at } : { level: 'capable', why: FOLLOWS_PICTURE[style], order: 100 };
}

export type StyledModel = CatalogModel & { style: StyleFit; reelInr: number | null; qualities: QualityPrice[] };

/** A normal reel: five scenes, about 23 seconds. Clips are bought whole, so this is a guide and not a quote. */
export const TYPICAL_REEL = { scenes: 5, sceneSeconds: 4.6 };

/** What is selected before the owner has chosen: a recommended model that fits the spending limit, or else the cheapest recommended one. */
export function suggestedModel(models: StyledModel[], maxReelInr: number): StyledModel | undefined {
  const best = models.filter((m) => m.style.level === 'best');
  const priced = best.filter((m) => m.reelInr !== null).sort((a, b) => a.reelInr! - b.reelInr!);
  return best.find((m) => m.reelInr !== null && m.reelInr <= maxReelInr) || priced[0] || best[0] || models[0];
}

/** Only the models that can do this kind of video, the recommended ones first. */
export function modelsForStyle(
  db: StudioDatabase, step: 'image' | 'video', style: VisualStyle, models: CatalogModel[],
  priceOfClip: (db: StudioDatabase, m: CatalogModel, seconds: number) => number | null,
  qualitiesOf: (db: StudioDatabase, m: CatalogModel) => QualityPrice[] = () => []
): StyledModel[] {
  return models
    .map((m) => ({ m, fit: styleFit(step, style, m) }))
    .filter(({ fit }) => fit.level !== 'unable')
    .sort((a, b) => a.fit.order - b.fit.order || (a.m.unitInr ?? 1e9) - (b.m.unitInr ?? 1e9))
    .map(({ m, fit }) => {
      const one = step === 'video' ? priceOfClip(db, m, TYPICAL_REEL.sceneSeconds) : m.unitInr;
      return { ...m, style: { level: fit.level, why: fit.why }, reelInr: one === null ? null : Number((one * TYPICAL_REEL.scenes).toFixed(2)), qualities: step === 'video' ? qualitiesOf(db, m) : [] };
    });
}
