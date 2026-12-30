import { describeBrand } from './brandBrain.ts';
import { cartoonProblem } from './cartoonReel.ts';
import { estimateReel } from './estimate.ts';
import { cleanLength } from './filmLength.ts';
import { estimateClipInr, videoQualities, videoQuality } from './mediaModels.ts';
import { choiceForTask, listModels, type CatalogModel } from './modelCatalog.ts';
import { modelsForStyle, type StyledModel } from './styleGuide.ts';
import { writeJson } from './textEngine.ts';
import type { ModelChoice, StudioDatabase, VisualStyle } from './types.ts';

/*
 * Suggests models for one particular story. The facts come from the live model list: what the maker says a
 * model is for, its qualities, clip lengths and prices. The owner's script model reads the story against
 * those facts. Prices are always added up by the studio, never by the model that gives the advice.
 */

export interface ModelAdvice {
  label: 'Best match' | 'Best value' | 'Lowest cost' | 'Free';
  title: string;
  why: string;
  mode: 'ai-video' | 'cartoon-3d';
  style: VisualStyle;
  video?: ModelChoice;
  image?: ModelChoice;
  totalInr: number;
  /** True when a part has no published price, so the total is a minimum. */
  open: boolean;
  overLimit: boolean;
  connected: boolean;
}

export interface AdviceRequest {
  story: string;
  /** How the owner wants it to look and feel, in their own words. */
  wish?: string;
  /** Set when the owner has already decided. */
  style?: VisualStyle;
  lengthSec?: number;
  characters?: number;
}

const STYLES: VisualStyle[] = ['3d-animated', 'real-photo'];
/** An amount in the reason could differ from the real total beside it, so such a sentence is left out. */
const withoutPrices = (t: string) => t.split(/(?<=[.!?])\s+/).filter((x) => !/₹|\brs\.?\s*\d|rupee/i.test(x)).join(' ');
const short = (t: string | undefined, max = 170) => String(t || '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim().slice(0, max);

function videoFact(m: StyledModel): string {
  const longest = Math.max(0, ...(m.video?.supportedDurations || []));
  const prices = m.qualities.filter((q) => q.perSecondInr !== null).map((q) => `${q.quality} ₹${q.perSecondInr}/s`).join(', ');
  return `- ${m.model} | ${prices || 'price not published'} | clips up to ${longest || '?'} s | ${m.style.level === 'best' ? `studio note: ${m.style.why}` : ''} | maker: ${short(m.video?.description)}`;
}
const imageFact = (m: StyledModel) =>
  `- ${m.model} | ${m.unitInr === null ? 'price not published' : `₹${m.unitInr.toFixed(2)} each`} | looks at up to ${m.maxReferences} pictures | ${m.style.level === 'best' ? `studio note: ${m.style.why}` : ''} | maker: ${short(m.about)}`;

interface Answer {
  style: VisualStyle;
  cartoonFits: boolean;
  cartoonWhy: string;
  best: { video: string; quality: string; image: string; why: string };
  value: { video: string; quality: string; image: string; why: string };
}

export async function adviseModels(db: StudioDatabase, request: AdviceRequest): Promise<ModelAdvice[]> {
  const [videos, images] = await Promise.all([listModels(db, 'video'), listModels(db, 'image')]);
  const fit = (style: VisualStyle) => ({
    video: modelsForStyle(db, 'video', style, videos, estimateClipInr, videoQualities).filter((m) => m.qualities.some((q) => q.perSecondInr !== null)),
    image: modelsForStyle(db, 'image', style, images, estimateClipInr),
  });
  const styles = request.style ? [request.style] : STYLES;
  const lists = Object.fromEntries(styles.map((s) => [s, fit(s)])) as Record<VisualStyle, ReturnType<typeof fit>>;
  const limit = Number(db.brandSettings.maxCostPerAdInr) || 50;
  const lengthSec = cleanLength(request.lengthSec) || 30;

  const pick = { type: 'object', properties: { video: { type: 'string' }, quality: { type: 'string' }, image: { type: 'string' }, why: { type: 'string', description: 'Under 25 words, in simple English: what in THIS story makes this model right. No prices, no amounts, no seconds: the owner sees the exact cost next to it' } }, required: ['video', 'quality', 'image', 'why'], additionalProperties: false };
  const answer = await writeJson<Answer>(db, choiceForTask(db, 'advice'), {
    system: `You help a small shop owner choose AI models for one short vertical film. You are careful with their money and you never praise a model for something the facts below do not say.\n\n${describeBrand(db)}`,
    prompt: `# The story
${request.story.trim().slice(0, 2500)}

# How the owner wants it
${request.wish?.trim().slice(0, 600) || 'Not said.'}
Length: ${lengthSec} seconds. Characters: ${request.characters ?? 'not chosen yet'}. Spending limit for one film: ₹${limit}.
Every scene is a clip of 3 to 8 seconds that starts from a finished picture. The studio adds voices, words, prices and music itself, so sound and text skills do not matter.

${styles.map((s) => `# Video models for ${s === 'real-photo' ? 'realistic films (style "real-photo")' : s === '3d-animated' ? '3D animated films (style "3d-animated")' : 'drawn films'}\n${lists[s].video.slice(0, 24).map(videoFact).join('\n')}`).join('\n\n')}

# Picture models (draw the storyboard the clips start from)
${lists[styles[0]].image.slice(0, 22).map(imageFact).join('\n')}

# Decide
- "style": ${request.style ? `always "${request.style}"` : 'the look that suits this story and the owner\'s wish'}.
- "best": the pair that suits this story most, whatever it costs within reason. Think about what the story needs: the same faces in many scenes, big movement, small feelings on a face, crowds, long takes.
- "value": a different video model that does nearly the same for clearly less money.
- Use model ids exactly as written, and only a quality listed for that model. 1080p is the most a reel ever shows, so never pick 2K or 4K.
- Never write a price or a rupee amount in any answer.
- "cartoonFits": true when the studio's own free 3D cartoon would also tell this story well. It is good at comedy, everyday scenes, a crowded market, and showing the shop's real app. It cannot look realistic.`,
    schema: {
      type: 'object', additionalProperties: false, required: ['style', 'cartoonFits', 'cartoonWhy', 'best', 'value'],
      properties: { style: { type: 'string', enum: styles }, cartoonFits: { type: 'boolean' }, cartoonWhy: { type: 'string', description: 'Under 20 words' }, best: pick, value: pick },
    },
  }).then((r) => r.data, () => null);

  const style = answer && styles.includes(answer.style) ? answer.style : styles[0];
  const list = lists[style];
  const images1 = list.image;
  const out: ModelAdvice[] = [];

  const add = async (label: ModelAdvice['label'], video: StyledModel | undefined, quality: string | undefined, image: CatalogModel | undefined, why: string) => {
    if (!video || !image || out.some((o) => o.video?.model === video.model)) return;
    const offered = video.qualities.filter((q) => q.perSecondInr !== null).map((q) => q.quality);
    const useful = quality && offered.includes(quality) && !/k$/i.test(quality) ? quality : videoQuality(video);
    const choice = { video: { provider: video.provider, model: video.model, quality: useful }, image: { provider: image.provider, model: image.model } };
    const cost = await estimateReel(db, { visualMode: 'ai-video', visualStyle: style, formats: ['reel'], models: choice, lengthSec, frames: 'sheet' });
    out.push({
      label, title: `${video.name} in ${useful}, pictures by ${image.name}`, why: short(withoutPrices(why), 220) || video.style.why, mode: 'ai-video', style, ...choice,
      totalInr: cost.totalInr, open: cost.open, overLimit: cost.over.length > 0, connected: video.connected && image.connected,
    });
  };
  const videoOf = (id: string | undefined) => list.video.find((m) => m.model === id);
  const imageOf = (id: string | undefined) => images1.find((m) => m.model === id) || images1.find((m) => m.style.level === 'best' && m.unitInr !== null) || images1[0];

  // Without an answer the studio's own notes still give a sensible first choice.
  await add('Best match', videoOf(answer?.best.video) || list.video[0], answer?.best.quality, imageOf(answer?.best.image), answer && videoOf(answer.best.video) ? answer.best.why : '');
  if (answer) await add('Best value', videoOf(answer.value.video), answer.value.quality, imageOf(answer.value.image), answer.value.why);
  // The lowest price is arithmetic, not opinion. It is taken in the usual quality, so the comparison is fair.
  const perSecond = (m: StyledModel) => m.qualities.find((q) => q.quality === videoQuality(m))?.perSecondInr ?? Infinity;
  const cheapest = [...list.video].sort((a, b) => perSecond(a) - perSecond(b))[0];
  const cheapImage = [...images1].filter((m) => m.style.level === 'best' && m.unitInr !== null).sort((a, b) => a.unitInr! - b.unitInr!)[0];
  await add('Lowest cost', cheapest, undefined, cheapImage || imageOf(undefined), cheapest ? `The lowest price per second of all ${list.video.length} models that can do this. ${cheapest.style.why}` : '');

  // It is only worth a card of its own when it really is the cheapest of the three.
  const last = out.at(-1);
  if (last?.label === 'Lowest cost' && out.some((o) => o !== last && o.totalInr <= last.totalInr)) out.pop();

  if (!cartoonProblem() && (!answer || answer.cartoonFits || style === '3d-animated')) {
    out.push({
      label: 'Free', title: '3D cartoon, drawn on your computer', why: short(answer?.cartoonWhy, 180) || 'Good for comedy and everyday scenes, and it shows your real app.', mode: 'cartoon-3d', style: '3d-animated',
      totalInr: 0, open: false, overLimit: false, connected: true,
    });
  }
  return out;
}
