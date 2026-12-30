import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { findBrowser } from '../films/tools.mjs';
import { probeSeconds } from './mediaModels.ts';
import type { CartoonLook, KitContent, KitScene, ProductItem, SceneStage, StudioCharacter } from './types.ts';

/*
 * The studio's own 3D cartoon. Nothing is bought: the script, the characters and the recorded
 * voices are handed to the film code in films/, which draws every frame on this computer.
 */

const execFileAsync = promisify(execFile);
const RENDERER = path.resolve(import.meta.dirname, '../films/render-job.mjs');
const FPS = 30;

export const PLACES: SceneStage['place'][] = ['kitchen', 'lane', 'shop', 'courtyard', 'road', 'market'];
export const MOODS: SceneStage['mood'][] = ['joy', 'happy', 'worry', 'shock', 'angry', 'deadpan', 'sly'];
export const PROPS: SceneStage['holds'][] = ['none', 'phone', 'parchi', 'bag', 'two bags', 'bag and stick', 'atta sack', 'cup', 'thali', 'stick', 'belan', 'empty box'];

/** The app's shopping list, step by step, from Dadi's paper slip to using the list again. */
export const DEMOS: NonNullable<SceneStage['demo']>[] = ['parchi', 'list-open', 'list-write', 'list-found', 'list-add', 'list-again'];

const first = <T extends string>(words: string, rules: Array<[RegExp, T]>, fallback: T): T => rules.find(([re]) => re.test(words))?.[1] ?? fallback;

/** Reads a sensible set, face and prop out of the written directions when the script does not name them. */
export function guessStage(scene: Pick<KitScene, 'direction' | 'spoken' | 'subtitle'>, world = ''): SceneStage {
  const action = `${scene.direction.action} ${scene.subtitle}`.toLowerCase();
  return {
    place: first(`${action} ${world.toLowerCase()}`, [
      [/market|bazaar|bazar|mandi|traffic|\bjam\b|queue|crowd/, 'market'],
      [/scooter|scooty|bike|riding|rides|driving/, 'road'],
      [/doorstep|front door|main door|gate|lane\b|street|gali/, 'lane'],
      [/courtyard|aangan|dining|sits? (down )?to eat|verandah/, 'courtyard'],
      [/kitchen|stove|rasoi|cooking/, 'kitchen'],
      [/shop|store|counter|dukaan|dukan|shelves/, 'shop'],
    ], 'kitchen'),
    mood: first(scene.direction.emotion.toLowerCase(), [
      [/shock|surpris|stunn|alarm|panic|gasp/, 'shock'],
      [/worr|anxi|tens|sad|upset|stress|concern|embarrass/, 'worry'],
      [/angr|annoy|irritat|furious/, 'angry'],
      [/sly|teas|cheek|mischie|smug|wink/, 'sly'],
      [/deadpan|blank|bored|tired|unimpress/, 'deadpan'],
      [/joy|excit|delight|thrill|overjoy|celebrat|proud|laugh/, 'joy'],
    ], 'happy'),
    holds: first(action, [
      [/parchi|\bslip\b|handwritten list/, 'parchi'],
      [/empty (steel |flour |atta )?(container|box|tin|jar|dabba)|khaali|khali/, 'empty box'],
      [/phone|mobile|app\b/, 'phone'],
      [/rolling pin|belan/, 'belan'],
      [/\btea\b|chai|\bcup\b/, 'cup'],
      [/plate|thali/, 'thali'],
      [/walking stick|cane\b/, 'stick'],
      [/(two|heavy|both).{0,20}bags/, 'two bags'],
      [/sack|10 ?kg|ten kilo/, 'atta sack'],
      [/\bbag|parcel|groceries|order\b/, 'bag'],
    ], 'none'),
    app: /\bapp\b|ऐप|एप/i.test(`${scene.spoken} ${action}`),
  };
}

export function normaliseStage(raw: Partial<SceneStage> | undefined, scene: Pick<KitScene, 'direction' | 'spoken' | 'subtitle'>, world: string): SceneStage {
  const guess = guessStage(scene, world);
  return {
    place: PLACES.includes(raw?.place as never) ? raw!.place! : guess.place,
    mood: MOODS.includes(raw?.mood as never) ? raw!.mood! : guess.mood,
    holds: PROPS.includes(raw?.holds as never) ? raw!.holds! : guess.holds,
    app: typeof raw?.app === 'boolean' ? raw.app : guess.app,
    ...(['jam', 'line', 'busy'].includes(raw?.spot as never) ? { spot: raw!.spot } : {}),
    ...(raw?.onScreen ? { onScreen: String(raw.onScreen).slice(0, 60) } : {}),
    ...(raw?.walk ? { walk: true } : {}),
    ...(DEMOS.includes(raw?.demo as never) ? { demo: raw!.demo } : {}),
  };
}

const HEIGHT = { child: 1.16, young: 1.62, adult: 1.62, senior: 1.56 };

/** Gives the film the same person the owner designed under Characters. */
export function toActor(c: StudioCharacter): Record<string, unknown> {
  const { look } = c;
  const man = c.gender === 'male';
  const child = c.ageGroup === 'child';
  const style = look.cap ? 'cap' : look.hairStyle;
  return {
    gender: c.gender, skin: look.skin, hair: look.hair, style,
    outfit: child && ['shirt', 'tshirt'].includes(look.outfitStyle) ? 'kid' : look.outfitStyle === 'tshirt' ? 'shirt' : look.outfitStyle,
    main: look.outfit, accent: look.accent, legs: look.outfitStyle === 'delivery' ? '#3f6ea5' : '#6b5a4a',
    glasses: look.glasses, moustache: look.moustache, bindi: look.bindi, beard: false,
    height: HEIGHT[c.ageGroup] + (man && !child ? 0.12 : 0),
  };
}

/** How loud each film frame is, from 0 to 1. This moves the lips. */
async function loudness(file: string): Promise<number[]> {
  const { stdout } = await execFileAsync('ffmpeg', ['-loglevel', 'error', '-i', file, '-f', 's16le', '-ac', '1', '-ar', '24000', '-'], {
    encoding: 'buffer', maxBuffer: 256 * 1024 * 1024,
  });
  const samples = Math.floor(stdout.length / 2);
  const step = 24000 / FPS;
  const levels: number[] = [];
  for (let f = 0; f * step < samples; f++) {
    const end = Math.min(samples, Math.floor((f + 1) * step));
    let sum = 0;
    for (let i = f * step; i < end; i++) sum += stdout.readInt16LE(i * 2) ** 2;
    levels.push(Math.sqrt(sum / Math.max(1, end - f * step)));
  }
  const top = Math.max(...levels, 1);
  return levels.map((l) => Number(Math.min(1, l / top).toFixed(2)));
}

export interface CartoonInput {
  id: string;
  content: KitContent;
  characters: StudioCharacter[];
  products: ProductItem[];
  /** One finished recording per scene. Empty when only a picture is needed. */
  voices: string[];
  photos: Map<string, string>;
  areas: string[];
  folder: string;
  look?: CartoonLook;
}

/** Writes everything the film needs into one folder. */
export async function buildCartoonJob(input: CartoonInput): Promise<Record<string, unknown>> {
  const { content, characters, products, voices, photos, folder } = input;
  fs.rmSync(folder, { recursive: true, force: true });
  fs.mkdirSync(folder, { recursive: true });
  const cast = characters.slice(0, 3);
  const key = (id: string | undefined) => {
    const at = cast.findIndex((c) => c.id === id);
    return at < 0 ? null : `c${at}`;
  };
  const stages = content.scenes.map((s) => s.stage || guessStage(s, content.world));
  /** Whoever speaks just before or after in the same place is standing there too. */
  const listener = (i: number) => {
    const who = key(content.scenes[i].characterId);
    for (const j of [i + 1, i - 1]) {
      const other = content.scenes[j] && stages[j].place === stages[i].place ? key(content.scenes[j].characterId) : null;
      if (other && other !== who) return other;
    }
    return null;
  };
  const scenes: unknown[] = [];
  const voice: unknown[] = [];
  for (let i = 0; i < content.scenes.length; i++) {
    const s = content.scenes[i];
    const wav = `s${i}.wav`;
    if (voices[i]) fs.copyFileSync(voices[i], path.join(folder, wav));
    const product = products.find((p) => p.id === s.productId);
    const photo = product && photos.get(product.id);
    let file: string | undefined;
    if (photo) {
      // Whatever format the shop's photo has, the film gets a plain picture it can always open.
      file = `photo-${i}.png`;
      await execFileAsync('ffmpeg', ['-y', '-loglevel', 'error', '-i', photo, '-frames:v', '1', '-vf', "scale='min(700,iw)':-2", path.join(folder, file)]).catch(() => { file = undefined; });
    }
    scenes.push({
      id: `s${i}`, who: key(s.characterId), other: stages[i].place === 'market' ? null : listener(i), ...stages[i], on: stages[i].onScreen === 'nobody' ? 'nobody' : key(stages[i].onScreen),
      // The empty tin says what has run out, when it is flour.
      label: /atta|आटा|आटे/i.test(`${s.subtitle} ${s.spoken}`) ? 'आटा' : '',
      shot: ['close-up', 'wide'].includes(s.direction.shot) ? s.direction.shot : 'medium', camera: s.direction.camera,
      title: s.onScreenText, sub: s.subText, wav,
      ...(product && file ? { product: { name: product.name.trim(), unit: product.unit, price: product.price, mrp: product.mrp, file } } : {}),
    });
    voice.push({ id: `s${i}`, who: key(s.characterId), caption: s.subtitle, dur: voices[i] ? await probeSeconds(voices[i]) : 1, env: voices[i] ? await loudness(voices[i]) : [] });
  }
  const job = {
    id: input.id,
    look: input.look,
    cast: Object.fromEntries(cast.map((c, i) => [`c${i}`, toActor(c)])),
    scenes, voice,
    end: { line: content.story.cta || content.post.cta || 'App se order karo', areas: input.areas.slice(0, 3).join(' • ') },
  };
  fs.writeFileSync(path.join(folder, 'job.json'), JSON.stringify(job));
  return job;
}

export function cartoonProblem(): string | null {
  return findBrowser() ? null : 'The 3D cartoon needs Google Chrome or Chromium on this computer. Install it, then try again.';
}

/** The picture without words that the film code leaves for the post and the story. */
export const posterFile = (folder: string) => path.join(folder, 'poster.jpg');

/** Draws one quick picture per scene, so the story can be checked in seconds before the film takes minutes. */
export async function drawPreviews(input: CartoonInput, outFiles: string[]): Promise<void> {
  await buildCartoonJob(input);
  await renderCartoon(input.folder, null, () => undefined, 'frames');
  outFiles.forEach((out, i) => fs.copyFileSync(path.join(input.folder, `frame-s${i}.jpg`), out));
}

/** Draws the film, or with no outFile only its poster. It runs as its own program, so the studio stays quick while it works. */
export function renderCartoon(folder: string, outFile: string | null, onProgress: (pct: number, text: string) => void, only: 'poster' | 'frames' = 'poster'): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [RENDERER, folder, outFile || 'none', ...(outFile ? [] : [`--${only}`])], { stdio: ['ignore', 'pipe', 'pipe'] });
    let problem = '';
    const limit = setTimeout(() => {
      problem = 'Drawing took longer than 30 minutes, so it was stopped.';
      child.kill('SIGKILL');
    }, 30 * 60_000);
    child.stdout.setEncoding('utf-8').on('data', (text: string) => {
      for (const [, pct, what] of text.matchAll(/^progress (\d+) (.+)$/gm)) onProgress(Number(pct), what);
    });
    child.stderr.setEncoding('utf-8').on('data', (text: string) => {
      problem = (problem + text).slice(-4000);
    });
    child.on('error', (err) => { clearTimeout(limit); reject(err); });
    child.on('close', (code) => {
      clearTimeout(limit);
      if (code === 0 && fs.existsSync(outFile || (only === 'frames' ? path.join(folder, 'frame-s0.jpg') : posterFile(folder)))) return resolve();
      const reason = /^(?:\w*Error: )(.+)$/m.exec(problem)?.[1] || problem.trim().split('\n').pop() || 'no reason given';
      reject(new Error(`The 3D cartoon could not be drawn: ${reason}`));
    });
  });
}
