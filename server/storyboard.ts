import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { canGuide } from './characters.ts';
import type { CatalogModel } from './modelCatalog.ts';
import { fetchOpenRouterEndpointDetails, imageCostUsd } from './openrouterProvider.ts';
import { STYLE, SHOT, describeCharacter, genericProduct, lessonText, phoneRule, sentence, tidy, type ForgeInput } from './promptForge.ts';
import type { StudioDatabase } from './types.ts';

/*
 * All frames of a film in one picture. One order instead of five or ten makes it cheap, and because the
 * model draws every frame at once, the people, clothes, room and light stay the same from frame to frame.
 * The studio cuts the picture into frames, and each frame starts its own video clip.
 */

const execFileAsync = promisify(execFile);

export const MAX_FRAMES = 12;

export interface SheetLayout {
  cols: number;
  rows: number;
  /** The sheet's own shape, chosen so that every panel comes out tall, like a phone screen. */
  aspect: string;
}

export function sheetLayout(frames: number): SheetLayout {
  if (frames <= 4) return { cols: 2, rows: 2, aspect: '9:16' };
  if (frames <= 6) return { cols: 3, rows: 2, aspect: '4:5' };
  if (frames <= 9) return { cols: 3, rows: 3, aspect: '9:16' };
  return { cols: 4, rows: 3, aspect: '3:4' };
}

/** Big enough that a single panel is still sharp. Only sizes the model offers are used. */
export function sheetSize(model: Pick<CatalogModel, 'sizes'>, frames: number): string | undefined {
  const wanted = frames <= 6 ? ['2K', '2.5K', '4K', '1.5K', '1K'] : ['4K', '3.5K', '2.5K', '2K', '1.5K', '1K'];
  return wanted.find((s) => model.sizes?.includes(s));
}

export interface SheetPlan {
  layout: SheetLayout;
  size?: string;
  /** null = the provider does not publish a price for this size. */
  inr: number | null;
}

export async function planSheet(db: StudioDatabase, model: CatalogModel, frames: number, references = 3): Promise<SheetPlan> {
  const layout = sheetLayout(frames);
  const details = model.provider === 'openrouter' ? await fetchOpenRouterEndpointDetails(model.model) : null;
  const size = sheetSize({ sizes: details?.supportedResolutions || model.sizes }, frames);
  const usd = details ? imageCostUsd(details, size) : null;
  const rate = Number(db.brandSettings.usdToInrRate) || 85;
  return { layout, size, inr: usd === null ? null : Number(((usd + (details?.costUsdPerReference || 0) * references) * rate).toFixed(2)) };
}

const ORDER = ['first', 'second', 'third', 'fourth'];

/** One prompt for the whole sheet. Every panel is described on its own, because the model never sees the script. */
export function forgeSheetPrompt(input: ForgeInput, layout: SheetLayout): string {
  const { db, kit, content, characters, products, models } = input;
  const cast = characters.filter((c) => content.scenes.some((s) => s.characterId === c.id));
  // The same people, in the same order, whose pictures production sends along.
  const guides = cast.filter((c) => canGuide(c, kit.visualStyle)).slice(0, models.image?.maxReferences || 0);
  const n = content.scenes.length;
  const spare = layout.cols * layout.rows - n;
  const areas = db.brandSettings.serviceableAreas.slice(0, 2).join(' or ');
  const letter = (id: string | undefined) => {
    const at = cast.findIndex((c) => c.id === id);
    return at < 0 ? '' : `Person ${String.fromCharCode(65 + at)}`;
  };
  const panels = content.scenes.map((s, i) => {
    const product = products.find((p) => p.id === s.productId);
    const who = letter(s.characterId);
    return `Panel ${i + 1}: ${SHOT[s.direction.shot]}. ${sentence(s.direction.action)}${who ? ` ${who}, looking ${s.direction.emotion}. Only this person is in the panel.` : ' Nobody is in the panel.'}${product ? ` Also visible: ${genericProduct(product)}.` : ''}`;
  });
  return tidy(`${STYLE[kit.visualStyle].image}

One storyboard sheet: a strict grid of ${layout.cols} columns and ${layout.rows} rows with ${layout.cols * layout.rows} panels of exactly equal size, separated by thin straight plain white lines. Every panel is a finished, full-bleed, vertical 9:16 film frame. All panels come from the same film, in reading order: left to right, then top to bottom.${spare ? ` The last ${spare === 1 ? 'panel is' : `${spare} panels are`} plain light grey and empty.` : ''}

Place and light, the same in every panel unless the panel says otherwise: ${sentence(content.world)} An ordinary small-town North Indian setting${areas ? `, like ${areas}` : ''}: lived-in and real, not a studio and not a stereotype.

${cast.map((c) => `${letter(c.id)} is ${describeCharacter(c)}.${guides.includes(c) ? ` The ${ORDER[guides.indexOf(c)]} reference image shows exactly this person: same face, hair, clothes and colours in every panel, redrawn in the style described above.` : ' Exactly the same face, hair, clothes and colours in every panel.'}`).join('\n')}

${panels.join('\n')}

In every panel keep the top third simple and uncluttered, because words are added there later. Natural hands with five fingers. No panel numbers, captions, speech bubbles, text, letters, logos, brand names, printed packaging, price tags or watermarks anywhere.${phoneRule(`${content.scenes.map((s) => s.direction.action).join(' ')} ${content.world}`)}
${lessonText(db, 'image', models.image?.model || '')}`);
}

export interface Rect { x: number; y: number; w: number; h: number }

/** Average and spread of the brightness along one line of the picture. */
function flatness(read: (i: number) => number, length: number): number {
  let sum = 0;
  let squares = 0;
  for (let i = 0; i < length; i++) {
    const v = read(i);
    sum += v;
    squares += v * v;
  }
  return Math.sqrt(Math.max(0, squares / length - (sum / length) ** 2));
}

/**
 * Finds the real lines between the panels. Models place them close to, but not exactly on, the ideal grid.
 * A line counts when it is one plain colour from end to end; where there is none, the ideal position is used.
 */
export function findPanels(gray: Uint8Array, width: number, height: number, cols: number, rows: number): Rect[] {
  const PLAIN = 16;
  const cuts = (parts: number, size: number, spread: (at: number) => number): Array<[number, number]> => {
    const reach = Math.round((size / parts) * 0.13);
    const plain = (i: number) => i >= 0 && i < size && spread(i) < PLAIN;
    const out: Array<[number, number]> = [];
    let edge = 0;
    while (edge < reach && plain(edge)) edge++;
    out.push([0, edge]);
    for (let k = 1; k < parts; k++) {
      const ideal = Math.round((size * k) / parts);
      let hit = -1;
      for (let d = 0; d <= reach && hit < 0; d++) hit = plain(ideal - d) ? ideal - d : plain(ideal + d) ? ideal + d : -1;
      if (hit < 0) {
        out.push([ideal, ideal]);
        continue;
      }
      let a = hit;
      let b = hit;
      while (hit - a < reach && plain(a - 1)) a--;
      while (b - hit < reach && plain(b + 1)) b++;
      out.push([a, b + 1]);
    }
    let last = size;
    while (size - last < reach && plain(last - 1)) last--;
    out.push([last, size]);
    return out;
  };
  const xs = cuts(cols, width, (x) => flatness((y) => gray[y * width + x], height));
  const ys = cuts(rows, height, (y) => flatness((x) => gray[y * width + x], width));
  const trim = 0.004;
  return Array.from({ length: cols * rows }, (_, i) => {
    const [c, r] = [i % cols, Math.floor(i / cols)];
    const x0 = xs[c][1] / width + trim;
    const x1 = xs[c + 1][0] / width - trim;
    const y0 = ys[r][1] / height + trim;
    const y1 = ys[r + 1][0] / height - trim;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  });
}

/** Cuts a finished sheet into frames of 1080x1920, in reading order. */
export async function cutSheet(sheet: string, layout: SheetLayout, outFiles: string[]): Promise<void> {
  const { stdout: size } = await execFileAsync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', sheet]);
  const [w, h] = size.trim().split(',').map(Number);
  if (!w || !h) throw new Error('The storyboard picture could not be read.');
  const small = 600;
  const tall = Math.round((h / w) * small);
  const { stdout } = await execFileAsync('ffmpeg', ['-loglevel', 'error', '-i', sheet, '-frames:v', '1', '-vf', `scale=${small}:${tall},format=gray`, '-f', 'rawvideo', '-'], {
    encoding: 'buffer', maxBuffer: 16 * 1024 * 1024,
  });
  const panels = findPanels(stdout, small, tall, layout.cols, layout.rows);
  for (let i = 0; i < outFiles.length; i++) {
    const p = panels[i];
    await execFileAsync('ffmpeg', [
      '-y', '-loglevel', 'error', '-i', sheet, '-frames:v', '1', '-vf',
      `crop=${Math.floor(p.w * w)}:${Math.floor(p.h * h)}:${Math.round(p.x * w)}:${Math.round(p.y * h)},scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920,unsharp=5:5:0.5,setsar=1,format=yuvj420p`,
      '-q:v', '2', outFiles[i],
    ]);
  }
}
