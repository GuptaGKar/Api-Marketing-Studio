import { canGuide } from './characters.ts';
import crypto from 'node:crypto';
import type { CatalogModel } from './modelCatalog.ts';
import { forgeSheetPrompt } from './storyboard.ts';
import type {
  KitContent, KitPrompt, KitScene, LanguageOption, MarketingKit, ModelStep, ProductItem,
  PromptLesson, StudioCharacter, StudioDatabase, VisualMode, VisualStyle,
} from './types.ts';

/*
 * Turns the studio's data into the text a model actually receives.
 *
 * Rules that protect quality and money, whichever model is chosen:
 *  1. Prices, Hindi words, logos and pack shots are never asked of an image or
 *     video model. The studio draws them itself, so they cannot be misspelt.
 *  2. A character is always described with the same words, and shown as a
 *     reference picture when the model accepts one.
 *  3. Every prompt stands on its own: no "as before" and no names the model
 *     cannot see.
 *  4. The owner's past verdicts on results are part of every later prompt.
 */

/** One storyboard picture for the whole film, instead of one picture per scene. */
/** Vaaya does not say which big sizes it can draw, so there every scene gets its own full-size picture. */
export const usesSheet = (kit: Pick<MarketingKit, 'visualMode' | 'frames' | 'formats'> & { models?: Partial<MarketingKit['models']> }) => kit.models?.image?.provider !== 'vaaya' && usesPictures(kit.visualMode) && kit.frames === 'sheet' && kit.formats.includes('reel');

/** Only these two kinds buy pictures. Everything else is drawn on this computer. */
export const usesPictures = (mode: VisualMode) => mode === 'ai-images' || mode === 'ai-video';

const NAMED_COLOURS: Array<[string, number, number, number]> = [
  ['white', 250, 250, 248], ['cream', 250, 240, 220], ['light grey', 205, 205, 205], ['silver-grey', 170, 168, 165], ['charcoal', 50, 55, 65],
  ['black', 25, 20, 18], ['dark brown', 70, 45, 30], ['brown', 125, 80, 50], ['maroon', 125, 20, 45], ['red', 200, 30, 40],
  ['pink', 235, 130, 165], ['orange', 249, 115, 22], ['mustard yellow', 225, 170, 40], ['bright yellow', 252, 205, 40], ['olive green', 110, 120, 50],
  ['green', 40, 150, 75], ['teal', 15, 118, 110], ['sky blue', 100, 180, 235], ['royal blue', 37, 99, 235], ['navy blue', 25, 40, 95],
  ['purple', 120, 60, 170], ['beige', 225, 205, 175],
];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export function colourName(hex: string): string {
  const [r, g, b] = rgb(hex);
  let best = NAMED_COLOURS[0];
  let bestDistance = Infinity;
  for (const c of NAMED_COLOURS) {
    const distance = (c[1] - r) ** 2 * 0.3 + (c[2] - g) ** 2 * 0.59 + (c[3] - b) ** 2 * 0.11;
    if (distance < bestDistance) [best, bestDistance] = [c, distance];
  }
  return best[0];
}

const skinName = (hex: string) => {
  const [r, g, b] = rgb(hex);
  const light = r * 0.3 + g * 0.59 + b * 0.11;
  return light > 175 ? 'light wheatish' : light > 145 ? 'warm wheatish' : light > 115 ? 'medium brown' : 'deep brown';
};

const AGE = { child: 'about 9 years old', young: 'about 23 years old', adult: 'about 38 years old', senior: 'about 68 years old' };
const HAIR: Record<StudioCharacter['look']['hairStyle'], string> = {
  short: 'neat short hair', bun: 'hair tied in a bun with a centre parting', long: 'long straight hair', bald: 'a bald head with hair at the sides',
  curly: 'curly hair', turban: 'a neatly tied turban', dupatta: 'hair under a dupatta draped over the head',
};
const OUTFIT: Record<StudioCharacter['look']['outfitStyle'], (main: string, accent: string) => string> = {
  shirt: (m) => `a plain ${m} buttoned shirt`,
  kurta: (m, a) => `a simple ${m} cotton kurta with ${a} buttons`,
  saree: (m, a) => `a ${m} cotton saree with a ${a} blouse`,
  apron: (m, a) => `a ${m} shirt under a plain ${a} shopkeeper's apron`,
  tshirt: (m) => `a plain ${m} t-shirt`,
  delivery: (m, a) => `a ${m} delivery t-shirt with ${a} backpack straps`,
};

/** The same words every time. This sentence is what keeps a character recognisable. */
export function describeCharacter(c: StudioCharacter): string {
  const person = c.ageGroup === 'child' ? (c.gender === 'female' ? 'girl' : 'boy') : c.gender === 'female' ? 'woman' : 'man';
  if (c.appearance) return `an Indian ${person}, ${AGE[c.ageGroup]}. ${c.appearance.replace(/[.\s]+$/, '')}`;
  const { look } = c;
  const hair = look.hairStyle === 'turban' ? `a neatly tied ${colourName(look.accent)} turban` : `${colourName(look.hair)} ${HAIR[look.hairStyle]}`;
  const extras = [
    look.glasses && 'round glasses', look.moustache && 'a tidy moustache', look.bindi && 'a small red bindi',
    look.cap && `a plain ${colourName(look.accent)} cap`, c.gender === 'female' && 'small gold earrings',
  ].filter(Boolean);
  return `an Indian ${person}, ${AGE[c.ageGroup]}, ${skinName(look.skin)} skin, ${hair}, wearing ${OUTFIT[look.outfitStyle](colourName(look.outfit), colourName(look.accent))}${extras.length ? `, with ${extras.join(', ')}` : ''}`;
}

export const STYLE: Record<VisualStyle, { image: string; video: string }> = {
  'real-photo': {
    image: 'Authentic documentary-style photograph taken on a 35mm lens at eye level, natural skin texture, real fabric folds, soft natural light, true-to-life colours.',
    video: 'Authentic, natural live-action footage on a 35mm lens, real skin and fabric, soft natural light, true-to-life colours.',
  },
  '3d-animated': {
    image: 'High-quality 3D animated film still, friendly rounded characters with expressive eyes, soft global illumination, rich but natural colours.',
    video: 'High-quality 3D animated film, friendly rounded characters with expressive eyes, soft global illumination, smooth natural movement.',
  },
  'flat-illustration': {
    image: 'Clean flat vector illustration, bold simple shapes, warm limited palette of cream, orange and brown, no outlines.',
    video: 'Clean flat 2D animation, bold simple shapes, warm limited palette of cream, orange and brown, smooth simple movement.',
  },
};

export const SHOT: Record<KitScene['direction']['shot'], string> = {
  'close-up': 'Close-up, head and shoulders',
  medium: 'Medium shot from the waist up',
  wide: 'Wide shot showing the whole person and the place',
  'over-the-shoulder': 'Over-the-shoulder shot',
  'top-down': 'Top-down view straight from above',
};

/** What a grocery item looks like with no brand on it, because models invent fake packaging. */
export function genericProduct(p: ProductItem): string {
  const n = p.name.toLowerCase();
  const kinds: Array<[RegExp, string]> = [
    [/atta|flour|maida|besan|suji/, 'a plain unprinted cloth sack of flour with a wooden scoop'],
    [/rice|chawal/, 'a plain jute bag and a steel bowl of rice'],
    [/dal|chana|rajma|moong|masoor|toor/, 'small steel bowls of colourful lentils'],
    [/oil|ghee|tel\b/, 'a clear glass bottle of golden cooking oil with no label'],
    [/pickle|achar/, 'a glass jar of mixed pickle with no label'],
    [/biscuit|cookie|rusk|namkeen|chips|bhujia/, 'a steel plate of tea-time snacks'],
    [/tea|chai|coffee/, 'a small glass of hot chai'],
    [/chocolate|cadbury|toffee|candy/, 'a few pieces of unwrapped chocolate on a plate'],
    [/soap|shampoo|detergent|dishwash|cleaner|toothpaste/, 'a tidy basket of home-care items with blank, unprinted packs'],
    [/milk|curd|dahi|paneer|butter/, 'a steel pot of fresh milk'],
    [/agarbatti|incense|dhoop/, 'a lit incense stick in a small brass holder'],
    [/masala|spice|haldi|mirch|jeera/, 'a round steel masala box with bright spices'],
    [/sugar|salt|gud|jaggery/, 'a glass jar and a wooden spoon on a kitchen counter'],
    [/date|cashew|almond|raisin|dry fruit/, 'a small bowl of dry fruits'],
    [/vegetable|sabzi|aloo|onion|tomato|fruit/, 'a cane basket of fresh vegetables'],
  ];
  return kinds.find(([re]) => re.test(n))?.[1] || 'a cloth shopping bag with everyday groceries, all packs blank and unprinted';
}

export const tidy = (t: string) => t.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
export const sentence = (t: string) => (/[.!?।]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);

export function lessonsFor(db: StudioDatabase, step: ModelStep, model: string): PromptLesson[] {
  return (db.promptLessons || []).filter((l) => l.step === step && (!l.model || l.model === model)).slice(0, 6);
}

export function lessonText(db: StudioDatabase, step: ModelStep, model: string): string {
  const lessons = lessonsFor(db, step, model);
  if (!lessons.length) return '';
  return `Learned from earlier results: ${lessons.map((l) => `${l.verdict === 'avoid' ? 'avoid' : 'keep'} ${l.text.replace(/[.\s]+$/, '')}`).join('; ')}.`;
}

export interface SceneContext {
  db: StudioDatabase;
  kit: Pick<MarketingKit, 'visualStyle' | 'language'>;
  content: KitContent;
  sceneIndex: number;
  character?: StudioCharacter;
  product?: ProductItem;
  model?: CatalogModel;
}

/** From the second scene on, the first picture is sent along so that every shot is in the same room. */
export const sendsPlaceReference = (sceneIndex: number, hasCharacter: boolean, slots: number) => sceneIndex > 0 && slots > (hasCharacter ? 1 : 0);

const NO_TEXT = 'No text, letters, numbers, captions, logos, brand names, printed packaging, price tags or watermarks anywhere.';

/** An AI model would invent an app screen. The shop's app is only ever shown with its real screenshots, so the glass stays out of view. */
export const phoneRule = (words: string) => (/\b(phones?|mobile|smartphone|app|screen)\b/i.test(words) ? ' The phone is seen only from its back or edge; its screen is never visible.' : '');

export function forgeImagePrompt(ctx: SceneContext): string {
  const { content, sceneIndex, character, product, model, kit, db } = ctx;
  const scene = content.scenes[sceneIndex];
  const { direction: d } = scene;
  const areas = db.brandSettings.serviceableAreas.slice(0, 2).join(' or ');
  /** Nobody has a portrait yet, so the first picture of the set is what this person looks like. */
  const samePerson = Boolean(character) && content.scenes[0].characterId === character!.id;
  const slots = model?.maxReferences || 0;
  const useReference = Boolean(character && slots > 0 && canGuide(character, kit.visualStyle));
  const usePlace = sendsPlaceReference(sceneIndex, useReference, slots);
  return tidy(`${STYLE[kit.visualStyle].image}

${SHOT[d.shot]}, vertical 9:16 frame. ${sentence(d.action)}

Place and light, the same in every picture of this set: ${sentence(content.world)} An ordinary small-town North Indian setting${areas ? `, like ${areas}` : ''}: lived-in and real, not a studio and not a stereotype.${usePlace ? ` The ${useReference ? 'second' : 'first'} reference image shows this place${samePerson && !useReference ? ' and this same person. Match its room, light and colours, and the face, hair and clothes, but not the pose.' : '. Match its room, light and colours, but ignore the person and the pose in it.'}` : ''}

${character ? `Person: ${describeCharacter(character)}. Expression: ${d.emotion}.${useReference ? ' The first reference image is this exact person. Keep the same face shape, hairstyle, clothes and colours, redrawn in the style described above.' : ''} Only this one person is in the picture. Natural hands with five fingers.` : 'No people in the picture.'}

${product ? `In the scene: ${genericProduct(product)}.` : ''}

Composition: keep the top third simple and uncluttered, because a headline is added there later.${product ? ' Place the person in the left half and leave the right side at mid-height calm, because a product card is added there later.' : ''} Keep the bottom fifth free of anything important.

${NO_TEXT}${phoneRule(`${d.action} ${content.world}`)}
${lessonText(db, 'image', model?.model || '')}`);
}

const CAMERA: Record<KitScene['direction']['camera'], string> = {
  locked: 'The camera is locked off and does not move.',
  'slow push in': 'The camera pushes in very slowly.',
  'slow pull back': 'The camera pulls back very slowly.',
  'gentle pan': 'The camera pans gently.',
  'handheld follow': 'Subtle handheld camera that follows the person.',
};

export function forgeVideoPrompt(ctx: SceneContext, seconds: number): string {
  const { content, sceneIndex, character, model, kit, db } = ctx;
  const { direction: d } = content.scenes[sceneIndex];
  return tidy(`${STYLE[kit.visualStyle].video}

One continuous ${seconds}-second vertical 9:16 shot with no cuts. It begins exactly on the given first frame. Keep the person, clothes, room and light identical to that frame from start to finish.

Action: ${sentence(d.action)}${character ? ` The person is ${describeCharacter(character)}. They speak naturally throughout, lips and jaw moving as in normal conversation, with small real gestures and blinking. Mood: ${d.emotion}.` : ''}

Camera: ${CAMERA[d.camera]} Movement is calm and physically believable.

Do not add new people or objects. Do not change the face. ${NO_TEXT}${phoneRule(d.action)}
${lessonText(db, 'video', model?.model || '')}`);
}

/** Delivery notes for voice models that accept instructions. */
export function forgeVoicePrompt(ctx: SceneContext): string {
  const { content, sceneIndex, character, kit, model, db } = ctx;
  const { direction: d } = content.scenes[sceneIndex];
  const tongue = { Hindi: 'everyday conversational Hindi', Hinglish: 'relaxed, everyday Hinglish as spoken in North Indian towns', English: 'clear Indian English' }[kit.language as LanguageOption];
  const who = character
    ? `${character.name}, ${character.role.toLowerCase()}, ${AGE[character.ageGroup]}, ${character.gender}. ${sentence(character.personality)}`
    : 'A friendly local shopkeeper.';
  return tidy(`Speak as ${who} Language: ${tongue}. Delivery: ${sentence(d.delivery)} Emotion: ${sentence(d.emotion)} Sound like a real person talking to a neighbour, never like an announcer. Say "Balaji" as बालाजी (baa-laa-jee). ${lessonText(db, 'voice', model?.model || '')}`);
}

/** Changes when anything that affects the result changes, so unchanged work is reused instead of bought again. */
export function resultKey(...parts: unknown[]): string {
  return crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 20);
}

export interface ForgeInput {
  db: StudioDatabase;
  kit: MarketingKit;
  content: KitContent;
  characters: StudioCharacter[];
  products: ProductItem[];
  models: Partial<Record<ModelStep, CatalogModel>>;
}

export function sceneContext(input: ForgeInput, sceneIndex: number, step: ModelStep): SceneContext {
  const scene = input.content.scenes[sceneIndex];
  return {
    db: input.db,
    kit: input.kit,
    content: input.content,
    sceneIndex,
    character: input.characters.find((c) => c.id === scene.characterId),
    product: input.products.find((p) => p.id === scene.productId),
    model: input.models[step],
  };
}

/** Rough length before the voice exists: about 13 characters a second in Hindi or Hinglish. */
export const guessSeconds = (spoken: string) => Math.max(2.6, spoken.length / 13 + 0.9);

export function pickClipSeconds(model: CatalogModel | undefined, needed: number): number {
  const options = [...(model?.video?.supportedDurations || [])].filter((d) => d > 0).sort((a, b) => a - b);
  if (!options.length) return Math.ceil(needed);
  return options.find((d) => d >= needed) ?? options[options.length - 1];
}

/** Compiles every prompt of a kit, keeping any the owner has edited by hand. */
export function forgeKitPrompts(input: ForgeInput): KitPrompt[] {
  const { kit, content, models } = input;
  if (kit.visualMode === 'own-film' || (!kit.formats.includes('reel') && !usesPictures(kit.visualMode))) return [];
  const edited = new Map(kit.prompts.filter((p) => p.edited).map((p) => [p.key, p]));
  const out: KitPrompt[] = [];
  const sheet = usesSheet(kit) && models.image?.sheet;
  const add = (key: string, step: KitPrompt['step'], label: string, sceneIndex: number, text: string) =>
    out.push(edited.get(key) || { key, step, label, sceneIndex, text, edited: false });

  // Without a reel only the first picture is needed, for the post and the story.
  const pictured = kit.formats.includes('reel') ? content.scenes.length : 1;
  if (sheet) add('sheet', 'image', 'Storyboard, all frames', -1, forgeSheetPrompt(input, sheet.layout));
  content.scenes.forEach((scene, i) => {
    if (usesPictures(kit.visualMode) && i < pictured && (!sheet || kit.assets.scenes[i]?.solo)) {
      add(`image-${i}`, 'image', `Scene ${i + 1} picture`, i, forgeImagePrompt(sceneContext(input, i, 'image')));
    }
    if (!kit.formats.includes('reel')) return;
    if (kit.visualMode === 'ai-video') {
      const seconds = pickClipSeconds(models.video, guessSeconds(scene.spoken));
      add(`video-${i}`, 'video', `Scene ${i + 1} movement`, i, forgeVideoPrompt(sceneContext(input, i, 'video'), seconds));
    }
    if (models.voice?.voice?.takesInstructions && !kit.assets.scenes[i]?.ownVoice) {
      add(`voice-${i}`, 'voice', `Scene ${i + 1} voice`, i, forgeVoicePrompt(sceneContext(input, i, 'voice')));
    }
  });
  return out;
}

