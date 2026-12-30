import type { NewKit } from './autopilot.ts';
import { cleanLength, scenesFor, silentSeconds } from './filmLength.ts';
import { estimateClipInr, videoQualities, videoQuality } from './mediaModels.ts';
import { choicesFor, findModel, speechInr } from './modelCatalog.ts';
import { pickClipSeconds, usesPictures } from './promptForge.ts';
import { planSheet } from './storyboard.ts';
import { TYPICAL_REEL } from './styleGuide.ts';
import type { StudioDatabase } from './types.ts';

export interface EstimateLine {
  label: string;
  detail: string;
  /** null = the provider does not publish a price in advance. */
  inr: number | null;
}

export interface ReelEstimate {
  lines: EstimateLine[];
  totalInr: number;
  scenes: number;
  /** True when at least one line has no published price, so the total is a minimum. */
  open: boolean;
  /** The owner's limits this would go over, in words. Such a reel is stopped before anything is bought. */
  over: string[];
}

const LETTERS_PER_SCENE = 55;
const money = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: n < 100 ? 2 : 0 })}`;

/** Prices a reel of the wanted length, or a normal one of five scenes, with the chosen models. The exact price follows when the script is written. */
export async function estimateReel(db: StudioDatabase, input: Pick<NewKit, 'visualMode' | 'visualStyle' | 'formats' | 'models' | 'lengthSec' | 'frames'>): Promise<ReelEstimate> {
  const mode = input.visualMode || 'animated';
  const choices = { ...choicesFor(db, mode, input.visualStyle || 'real-photo'), ...input.models };
  const reel = !input.formats || input.formats.includes('reel');
  const length = cleanLength(input.lengthSec);
  const scenes = length ? scenesFor(length, mode) : TYPICAL_REEL.scenes;
  const sceneSeconds = length ? (length - silentSeconds(mode)) / scenes : TYPICAL_REEL.sceneSeconds;
  const lines: EstimateLine[] = [];
  const add = (label: string, detail: string, inr: number | null) => lines.push({ label, detail, inr: inr === null ? null : Number(inr.toFixed(2)) });

  const script = await findModel(db, 'script', choices.script).catch(() => undefined);
  if (script) add('Script', script.name, script.unitInr);
  let dearest = 0;
  if (usesPictures(mode)) {
    const image = await findModel(db, 'image', choices.image);
    const count = reel ? scenes : 1;
    if (image && reel && input.frames === 'sheet' && image.provider !== 'vaaya') {
      const sheet = await planSheet(db, image, scenes, 2);
      add('Storyboard', `${scenes} frames in one picture${sheet.size ? `, ${sheet.size}` : ''}`, sheet.inr);
    } else if (image) {
      add('Pictures', image.unitInr === null ? `${count} with ${image.name}` : `${count} × ${money(image.unitInr)}`, image.unitInr === null ? null : image.unitInr * count);
      dearest = image.unitInr || 0;
    }
  }
  if (reel && mode === 'ai-video') {
    const video = await findModel(db, 'video', choices.video);
    if (video) {
      const each = pickClipSeconds(video, sceneSeconds);
      const clip = estimateClipInr(db, video, each);
      const seconds = each * scenes;
      const quality = videoQuality(video);
      const rate = videoQualities(db, video).find((q) => q.quality === quality)?.perSecondInr ?? null;
      // The same per-second price as in the model list. A few models also charge a little for the picture each clip starts from.
      const fee = clip === null || rate === null ? 0 : clip * scenes - rate * seconds;
      add('Video', `${seconds} seconds in ${quality}${rate === null ? '' : ` × ${money(rate)}`}${fee > 0.2 ? ` + ${money(fee)} for starting pictures` : ''}`, clip === null ? null : clip * scenes);
      dearest = Math.max(dearest, clip || 0);
    }
  } else if (reel && !usesPictures(mode)) add('Video', 'Drawn on your computer', 0);
  if (reel) {
    const voice = await findModel(db, 'voice', choices.voice).catch(() => undefined);
    if (voice) add('Voice', voice.name, voice.unitInr === null ? null : speechInr(voice, Array(scenes).fill(LETTERS_PER_SCENE)));
  }
  const totalInr = Number(lines.reduce((sum, l) => sum + (l.inr || 0), 0).toFixed(2));
  const perPiece = Number(db.brandSettings.maxCostPerAdInr) || 50;
  const perScene = Number(db.brandSettings.maxCostPerSceneInr) || 15;
  return {
    lines, scenes, totalInr, open: lines.some((l) => l.inr === null),
    over: [...(totalInr > perPiece ? [`${money(perPiece)} for one piece`] : []), ...(dearest > perScene ? [`${money(perScene)} for one scene`] : [])],
  };
}
