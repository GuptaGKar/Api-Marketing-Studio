import { describeBrand, getBrain } from './brandBrain.ts';
import { DEMOS, MOODS, PLACES, PROPS, normaliseStage } from './cartoonReel.ts';
import { checkClaims } from './claimCheck.ts';
import { lengthProblem, scenesFor, wordsPerLine } from './filmLength.ts';
import { CAPTION_PLAYBOOK, HONESTY_RULES, LANGUAGE_RULES, REEL_PLAYBOOK } from './playbook.ts';
import { describeCharacter, lessonsFor } from './promptForge.ts';
import { writeJson } from './textEngine.ts';
import type { KitContent, KitScene, MarketingKit, ProductItem, StudioCharacter, StudioDatabase, VisualMode } from './types.ts';

const SHOTS = ['close-up', 'medium', 'wide', 'over-the-shoulder', 'top-down'] as const;
const CAMERAS = ['locked', 'slow push in', 'slow pull back', 'gentle pan', 'handheld follow'] as const;

function contentSchema(products: ProductItem[], characters: StudioCharacter[], cartoon: boolean): Record<string, unknown> {
  const str = (description: string) => ({ type: 'string', description });
  const obj = (properties: Record<string, unknown>) => ({
    type: 'object', properties, required: Object.keys(properties), additionalProperties: false,
  });
  const idOrNone = (ids: string[], description: string) => ({ type: 'string', enum: [...ids, 'none'], description });
  const productId = idOrNone(products.map((p) => p.id), 'The product shown, or none');
  return obj({
    title: str('Short internal name for this piece'),
    hook: str('The opening line that stops the scroll'),
    world: str('One sentence in English: the single place, time of day and light shared by every shot'),
    scenes: {
      type: 'array',
      items: obj({
        characterId: idOrNone(characters.map((c) => c.id), 'Who speaks and is on screen'),
        productId,
        onScreenText: str('2 to 5 words shown big'),
        subText: str('Up to 7 words shown smaller, or empty'),
        subtitle: str('The spoken line as a subtitle, in the subtitle script'),
        spoken: str('The line as the voice must read it'),
        direction: obj({
          action: str('In English: one visible action, understandable without the script. No names, no brands, no dialogue'),
          shot: { type: 'string', enum: [...SHOTS] },
          camera: { type: 'string', enum: [...CAMERAS] },
          emotion: str('In English: the feeling on the face, 2 to 6 words'),
          delivery: str('In English: how the line is said, such as pace, energy and pauses'),
        }),
        ...(cartoon ? {
          stage: obj({
            place: { type: 'string', enum: PLACES, description: 'kitchen, lane (at the house door), shop (inside, at the counter), courtyard (family sits together), road (riding the delivery scooter), market (a crowded bazaar with a jam, a queue and heavy bags)' },
            mood: { type: 'string', enum: MOODS, description: 'The face the cartoon character makes' },
            holds: { type: 'string', enum: PROPS, description: 'What is in the hand' },
            app: { type: 'boolean', description: 'true in the one scene where someone orders in the app' },
            demo: { type: 'string', enum: ['none', ...DEMOS], description: 'none, unless this film explains the shopping list of the app. Then one scene each, in this order, with app false: parchi (the handwritten slip), list-open (home screen, tap Shopping list), list-write (type the list or speak it), list-found (every item appears with photo and price), list-add (one button puts all in the basket), and later list-again (use the same list next month). The words of the scene must match what is shown' },
          }),
        } : {}),
      }),
    },
    caption: str('Instagram and Facebook caption without hashtags'),
    hashtags: { type: 'array', items: str('One hashtag starting with #') },
    post: obj({
      headline: str('Up to 6 words'), subheadline: str('Up to 9 words'), body: str('Up to 18 words'), cta: str('Up to 5 words'), productId,
    }),
    story: obj({ headline: str('Up to 6 words'), body: str('Up to 16 words'), cta: str('Up to 5 words') }),
    whatsappMessage: str('A friendly WhatsApp message of 25 to 50 words, ready to send'),
  });
}

const money = (n: number) => `₹${n}`;

function describeProducts(products: ProductItem[]): string {
  if (!products.length) return 'No product was chosen. Talk about the shop or the app, and mention no prices.';
  return products
    .map((p) => `- id ${p.id}: ${p.name.trim()} (${p.unit.trim()}). Price ${money(p.price)}${p.mrp > p.price ? `, MRP ${money(p.mrp)}, saving ${money(Math.round((p.mrp - p.price) * 100) / 100)}` : ''}`)
    .join('\n');
}

function describeCast(characters: StudioCharacter[]): string {
  if (!characters.length) return 'No characters. Use "none" as characterId; the lines are a warm voice-over.';
  return characters.map((c) => `- id ${c.id}: ${c.name}, ${c.role}. ${c.personality} Looks like ${describeCharacter(c)}.`).join('\n');
}

/** The owner's favourites teach the model this shop's taste better than any rule. */
function favourites(db: StudioDatabase, skipId: string): string {
  const liked = (db.kits || []).filter((k) => k.id !== skipId && k.rating?.verdict === 'keep' && k.content).slice(0, 2);
  if (!liked.length) return '';
  return `\n\n# Pieces the owner loved (match this taste, do not copy the words)\n${liked
    .map((k) => `Hook: ${k.content!.hook}\nLines: ${k.content!.scenes.map((s) => s.subtitle).join(' / ')}\nCaption: ${k.content!.caption}`)
    .join('\n\n')}`;
}

const CARTOON_RULES = `
- This reel becomes a 3D cartoon, like a short scene from a children's film for the whole family. Think in set pieces: a small problem, a funny exaggerated reaction, the app or the shop solves it, a warm last joke.
- The story may move between places. "stage" picks the set, the face and the prop for each scene. Use at least two different places and let the faces change from scene to scene.
- Set "app" to true in one scene only, where the order is made. The studio then shows the real app screen by itself, so nobody needs to describe the screen.
- "market" is where going out to shop becomes a problem: crowd, traffic, queue, heavy bags. Never make fun of a real shop or of poor people there.
- "road" is only for the character who delivers. Keep each spoken line under 12 words, so the acting stays lively.`;

const GAME_RULES = `
- It is played as a video game. The studio adds the hearts, levels, damage numbers and sounds by itself, from the faces: worry, angry, shock and deadpan cost hearts, and joy after the app wins them back.
- Use this order, leaving out levels if there are fewer scenes: a hook that calls the problem a game; two or three levels that get harder (jam, line, a heavy bag); one scene whose onScreenText is exactly "Game over"; the app as the cheat code (stage.app true); home delivery as the power-up; a warm win.
- onScreenText is the level's name: 1 to 3 short words in Roman letters, without quotes, emoji or numbers of the level.`;

function reelSize(kit: MarketingKit): string {
  if (kit.lengthSec) {
    const [least, most] = wordsPerLine(kit.lengthSec, kit.visualMode);
    return `the finished film must be ${kit.lengthSec} seconds long. Write exactly ${scenesFor(kit.lengthSec, kit.visualMode)} scenes. Each spoken line has ${least} to ${most} words; count them.`;
  }
  return kit.look === 'game' ? '7 or 8 short scenes, 28 to 36 seconds in total.' : '4 or 5 scenes, 16 to 24 seconds in total.';
}

export function buildScriptRequest(
  db: StudioDatabase, kit: MarketingKit, products: ProductItem[], characters: StudioCharacter[], extra = ''
) {
  const lessons = lessonsFor(db, 'script', kit.models.script.model);
  const system = `You are the head writer of a small, much-loved local shop's social media. You write short films, posts and messages that feel true to the people who live nearby.

${describeBrand(db)}

${REEL_PLAYBOOK}

${CAPTION_PLAYBOOK}

${HONESTY_RULES}

# Language
${LANGUAGE_RULES[kit.language]}
Keep store name spelling: "${db.brandSettings.storeName}" in Roman letters, "बालाजी प्रोविज़न स्टोर" in Devanagari. Write prices with ₹ and digits on screen; in spoken lines write the digits followed by रुपये.
${lessons.length ? `\n# Lessons from earlier work\n${lessons.map((l) => `- ${l.verdict === 'avoid' ? 'Avoid' : 'Keep'}: ${l.text}`).join('\n')}` : ''}${favourites(db, kit.id)}`;

  const prompt = `# The owner's idea
${kit.idea.trim()}

# Products you may show
${describeProducts(products)}

# Characters you may use
${describeCast(characters)}

# What to make
One set that works together: a vertical reel, a feed post, a story and a WhatsApp message.
- Reel: ${reelSize(kit)}
- "world" and every "direction" are read by a camera crew (or an image and video model) that never sees the script. Keep the place, clothes and light the same throughout. Describe only what is visible. Never put text, prices or brand packaging in an action.
- Give each scene a different shot so the reel has rhythm, starting with a close-up or medium shot.
- Show a product only in scenes that are about it.${kit.visualMode === 'cartoon-3d' ? CARTOON_RULES : ''}${kit.look === 'game' ? GAME_RULES : ''}${extra ? `\n\n# Important for this version\n${extra}` : ''}`;

  return { system, prompt, schema: contentSchema(products, characters, kit.visualMode === 'cartoon-3d') };
}

const clip = (v: unknown, max: number) => String(v ?? '').replace(/\s+\n/g, '\n').trim().slice(0, max);

/** Accepts the model's or the owner's version and returns content the studio can safely use. */
export function normaliseContent(raw: Partial<KitContent>, products: ProductItem[], characters: StudioCharacter[], mode?: VisualMode): KitContent {
  const world = clip(raw.world, 400) || 'A bright, lived-in family kitchen in the morning';
  const productId = (id: unknown) => (products.some((p) => p.id === id) ? String(id) : undefined);
  const scenes = (Array.isArray(raw.scenes) ? raw.scenes : []).slice(0, 12).map((s: Partial<KitScene>): KitScene => {
    const d: Partial<KitScene['direction']> = s.direction || {};
    const scene: KitScene = {
      characterId: characters.some((c) => c.id === s.characterId) ? s.characterId : undefined,
      productId: productId(s.productId),
      onScreenText: clip(s.onScreenText, 60),
      subText: clip(s.subText, 80),
      subtitle: clip(s.subtitle || s.spoken, 180),
      spoken: clip(s.spoken || s.subtitle, 220),
      direction: {
        action: clip(d.action, 400),
        shot: SHOTS.includes(d.shot as never) ? d.shot! : 'medium',
        camera: CAMERAS.includes(d.camera as never) ? d.camera! : 'slow push in',
        emotion: clip(d.emotion, 80) || 'warm and natural',
        delivery: clip(d.delivery, 200) || 'natural and friendly',
      },
    };
    if (mode === 'cartoon-3d') scene.stage = normaliseStage(s.stage, scene, world);
    return scene;
  }).filter((s) => s.spoken);
  if (!scenes.length && mode !== 'own-film') throw new Error('The script came back without any scenes. Please try again.');
  const hashtags = (Array.isArray(raw.hashtags) ? raw.hashtags : [])
    .map((h) => `#${String(h).replace(/[^\p{L}\p{M}\p{N}_]/gu, '')}`)
    .filter((h) => h.length > 2);
  const post: Partial<KitContent['post']> = raw.post || {};
  const story: Partial<KitContent['story']> = raw.story || {};
  return {
    title: clip(raw.title, 90) || 'Untitled',
    hook: clip(raw.hook, 160) || scenes[0]?.subtitle || '',
    world,
    scenes,
    caption: clip(raw.caption, 1900),
    hashtags: [...new Set(hashtags)].slice(0, 5),
    post: {
      headline: clip(post.headline, 80), subheadline: clip(post.subheadline, 110), body: clip(post.body, 220), cta: clip(post.cta, 48),
      productId: productId(post.productId),
    },
    story: { headline: clip(story.headline, 80), body: clip(story.body, 200), cta: clip(story.cta, 48) },
    whatsappMessage: clip(raw.whatsappMessage, 900),
  };
}

export function findProblems(db: StudioDatabase, kit: MarketingKit, content: KitContent, products: ProductItem[]): string[] {
  const brain = getBrain(db);
  const approved = [
    db.brandSettings.storeName, brain.about, ...brain.sellingPoints, ...brain.appFeatures, ...brain.offers, ...brain.always,
    kit.idea, ...kit.feedback.map((f) => f.text),
  ].join('\n');
  return checkClaims(content, products, approved);
}

/** Writes the script, then lets the model correct its own unproven claims once. */
export async function writeKitContent(
  db: StudioDatabase, kit: MarketingKit, products: ProductItem[], characters: StudioCharacter[], extra = ''
): Promise<{ content: KitContent; issues: string[]; engine: string; costInr: number }> {
  const first = await writeJson<Partial<KitContent>>(db, kit.models.script, buildScriptRequest(db, kit, products, characters, extra));
  let content = normaliseContent(first.data, products, characters, kit.visualMode);
  let issues = findProblems(db, kit, content, products);
  let costInr = first.costInr;
  // A film of the wrong length is corrected in the same single extra round as unproven claims.
  const size = lengthProblem(content, kit.formats.includes('reel') ? kit.lengthSec : undefined, kit.visualMode);
  if (issues.length || size) {
    const problems = [...issues, ...(size ? [size] : [])];
    const fix = `${extra ? `${extra}\n\n` : ''}Your last version is below. Keep everything that works and fix only these problems, removing any claim that is not a confirmed fact:\n${problems.map((i) => `- ${i}`).join('\n')}\n\n${JSON.stringify(content)}`;
    const second = await writeJson<Partial<KitContent>>(db, kit.models.script, buildScriptRequest(db, kit, products, characters, fix));
    costInr += second.costInr;
    content = normaliseContent(second.data, products, characters, kit.visualMode);
    issues = findProblems(db, kit, content, products);
  }
  return { content, issues, engine: first.model, costInr };
}
