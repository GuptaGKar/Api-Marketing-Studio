import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { generateAdImageUnified } from './aiProviders.ts';
import { checkBudgetAndLimits } from './geminiService.ts';
import { speechInr, type CatalogModel } from './modelCatalog.ts';
import { checkVaayaClip, saveVaayaClip, startVaayaClip, vaayaPicture, vaayaSpeech } from './vaaya.ts';
import {
  buildOpenRouterHeaders,
  estimateOpenRouterVideoCost,
  fetchWithTimeout,
  generateOpenRouterImage,
  getOpenRouterApiKey,
  pollOpenRouterVideoJob,
  resolveOpenRouterBaseUrl,
  submitOpenRouterVideoJob,
} from './openrouterProvider.ts';
import { getRenderedReelPath } from './reelRenderer.ts';
import type { SheetPlan } from './storyboard.ts';
import type { KitSceneAssets, ReelProject, StudioCharacter, StudioDatabase } from './types.ts';
import { isLocalVoiceReady, polishVoice, speakLocally } from './voiceLocal.ts';

const execFileAsync = promisify(execFile);
const inrRate = (db: StudioDatabase) => Number(db.brandSettings.usdToInrRate) || 85;

export function fileToDataUrl(file: string): string {
  const data = fs.readFileSync(file);
  return `data:${data[0] === 0x89 ? 'image/png' : 'image/jpeg'};base64,${data.toString('base64')}`;
}

/** Budget settings are the owner's hard limits; they apply on top of the amount approved for the kit. */
function assertWithinBudget(db: StudioDatabase, estimateInr: number): void {
  const guard = checkBudgetAndLimits(db, { estimatedAdCostInr: estimateInr, estimatedSceneCostInr: estimateInr, isPaidRequest: true });
  if (!guard.allowed) throw new Error(guard.reason || 'The spending limit was reached.');
}

/** Makes one 1080x1920 picture and returns what it cost. */
export async function makeSceneImage(
  db: StudioDatabase, model: CatalogModel, prompt: string, references: string[], outFile: string, kitId: string
): Promise<number> {
  assertWithinBudget(db, model.unitInr ?? 0);
  let dataUrl: string;
  let costInr: number;
  if (model.provider === 'vaaya') {
    const res = await vaayaPicture(db, model, prompt, '9:16', references.map(fileToDataUrl));
    dataUrl = res.dataUrl;
    costInr = res.usage.estimatedCostInr;
  } else if (model.provider === 'openrouter') {
    const res = await generateOpenRouterImage(db, {
      prompt,
      exactPrompt: true,
      aspectOrSize: '9:16',
      modelOverride: model.model,
      referenceImageUrls: references.map(fileToDataUrl),
      confirmPaidUsage: true,
      skipCache: true,
      campaignId: kitId,
    });
    dataUrl = res.dataUrl;
    costInr = res.usage?.estimatedCostInr ?? model.unitInr ?? 0;
  } else {
    const res = await generateAdImageUnified(db, {
      prompt, aspectRatio: '9:16', provider: model.provider as 'gemini' | 'qwen', model: model.model,
      confirmPaidUsage: true, skipCache: true, campaignId: kitId,
    });
    dataUrl = res.dataUrl;
    costInr = res.usage?.estimatedCostInr ?? 0;
  }
  // The picture is kept as a file; a second copy inside the database would slow every save.
  db.cachedBackgrounds = (db.cachedBackgrounds || []).filter((b) => b.dataUrl !== dataUrl);

  const match = /^data:image\/[^;]+;base64,(.+)$/s.exec(dataUrl);
  if (!match) throw new Error('The image model returned something that is not a picture.');
  const raw = `${outFile}.raw`;
  fs.writeFileSync(raw, Buffer.from(match[1], 'base64'));
  try {
    await execFileAsync('ffmpeg', [
      '-y', '-loglevel', 'error', '-i', raw, '-frames:v', '1',
      '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,format=yuvj420p', '-q:v', '2', outFile,
    ]);
  } finally {
    fs.rmSync(raw, { force: true });
  }
  return costInr;
}

/** The quality that will be bought: the owner's choice, or else 720p, which is sharp on a phone and far cheaper than 1080p. */
export function videoQuality(model: CatalogModel): string {
  const offered = model.video?.supportedResolutions || [];
  if (model.quality && offered.includes(model.quality)) return model.quality;
  return ['720p', '768p', '1080p'].find((r) => offered.includes(r)) || offered[0] || '720p';
}

/** Orders the storyboard: one bigger picture with every frame in it. It counts as one picture, spread over its scenes. */
export async function makeSheetImage(
  db: StudioDatabase, model: CatalogModel, plan: SheetPlan, prompt: string, references: string[], outFile: string, kitId: string, scenes: number
): Promise<number> {
  const estimate = plan.inr ?? 0;
  const guard = checkBudgetAndLimits(db, { estimatedAdCostInr: estimate, estimatedSceneCostInr: estimate / Math.max(1, scenes), isPaidRequest: true });
  if (!guard.allowed) throw new Error(guard.reason || 'The spending limit was reached.');
  const res = await generateOpenRouterImage(db, {
    prompt, exactPrompt: true, aspectOrSize: plan.layout.aspect, size: plan.size, modelOverride: model.model,
    referenceImageUrls: references.map(fileToDataUrl), confirmPaidUsage: true, skipCache: true, campaignId: kitId,
  });
  db.cachedBackgrounds = (db.cachedBackgrounds || []).filter((b) => b.dataUrl !== res.dataUrl);
  const match = /^data:image\/[^;]+;base64,(.+)$/s.exec(res.dataUrl);
  if (!match) throw new Error('The picture model returned something that is not a picture.');
  const raw = `${outFile}.raw`;
  fs.writeFileSync(raw, Buffer.from(match[1], 'base64'));
  try {
    await execFileAsync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-frames:v', '1', '-vf', 'format=yuvj420p', '-q:v', '1', outFile]);
  } finally {
    fs.rmSync(raw, { force: true });
  }
  return res.usage?.estimatedCostInr ?? estimate;
}

/** Clips are bought without sound, because the studio adds its own. A few models only sell clips with sound; there it is simply not used. */
function videoSettings(model: CatalogModel) {
  const base = { resolution: videoQuality(model), aspectRatio: '9:16' };
  const silent = estimateOpenRouterVideoCost(model.video || null, { ...base, generateAudio: false, durationSec: 5, hasReferenceImage: true });
  return { ...base, generateAudio: !silent.pricingAvailable };
}

/** How many lines a quality has, so they can be put in order: 480p, 720p, 1080p, 2K, 4K. */
const linesOf = (quality: string) => (/^(\d+(?:\.\d+)?)k$/i.test(quality) ? { 2: 1440, 4: 2160, 8: 4320 }[parseFloat(quality)] || parseFloat(quality) * 540 : parseInt(quality, 10) || 0);

export interface QualityPrice {
  quality: string;
  /** null = the provider does not publish a price for it. */
  perSecondInr: number | null;
}

/** Every quality this model can make, smallest first, with what one second costs. */
export function videoQualities(db: StudioDatabase, model: CatalogModel): QualityPrice[] {
  if (!model.video) return [];
  const lengths = [...model.video.supportedDurations].filter((d) => d > 0).sort((a, b) => a - b);
  const [short, long] = [lengths[0] || 5, lengths[lengths.length - 1] || 10];
  return [...model.video.supportedResolutions].sort((a, b) => linesOf(a) - linesOf(b)).map((quality) => {
    const one = estimateClipInr(db, { ...model, quality }, short);
    const two = estimateClipInr(db, { ...model, quality }, long);
    // Some models add a small fee per clip for the first picture; the difference between two lengths leaves it out.
    if (model.provider === 'vaaya') return { quality, perSecondInr: model.unitInr };
    const perSecondInr = one === null || two === null ? null : long > short ? (two - one) / (long - short) : one / short;
    return { quality, perSecondInr: perSecondInr === null ? null : Number(perSecondInr.toFixed(2)) };
  });
}

export function estimateClipInr(db: StudioDatabase, model: CatalogModel, seconds: number): number | null {
  if (!model.video) return null;
  // Vaaya lists a price per second, and rounds each order up to a whole rupee.
  if (model.provider === 'vaaya') return Math.ceil(Number(((model.unitInr || 0) * seconds).toFixed(4)));
  return estimateOpenRouterVideoCost(
    model.video, { ...videoSettings(model), durationSec: seconds, hasReferenceImage: true }, inrRate(db)
  ).costInr;
}

/**
 * Makes one clip from its first frame. The job id is saved before waiting, so a
 * paid clip is collected after a restart instead of being ordered twice.
 */
export async function makeSceneClip(
  db: StudioDatabase, model: CatalogModel, prompt: string, firstFrame: string, seconds: number, outFile: string,
  assets: KitSceneAssets, key: string, kitId: string, save: () => void
): Promise<number> {
  if (model.provider === 'vaaya') return makeVaayaClip(db, model, prompt, firstFrame, seconds, outFile, assets, key, save);
  if (assets.clipJob?.key !== key) {
    const job = await submitOpenRouterVideoJob(db, {
      modelId: model.model,
      prompt,
      durationSec: seconds,
      ...videoSettings(model),
      referenceImageUrls: [fileToDataUrl(firstFrame)],
      confirmPaidUsage: true,
      campaignId: kitId,
      idempotencyKey: key,
    });
    assets.clipJob = { id: job.jobId, url: job.pollingUrl, key, model: job.modelUsed, usd: job.estimatedCostUsd };
    save();
  }
  const job = assets.clipJob;
  const now = new Date().toISOString();
  const holder = {
    id: `clip-${key}`, title: 'Scene clip', videoJobId: job.id, videoPollingUrl: job.url, videoModel: job.model,
    videoEstimatedCostUsd: job.usd, createdAt: now, updatedAt: now,
  } as ReelProject;

  const deadline = Date.now() + 15 * 60_000;
  while (Date.now() < deadline) {
    const res = await pollOpenRouterVideoJob(db, holder);
    if (res.status === 'completed') {
      const made = getRenderedReelPath(holder.id);
      if (!made) throw new Error('The finished clip could not be found.');
      fs.renameSync(made, outFile);
      delete assets.clipJob;
      return res.actualCostInr ?? 0;
    }
    if (res.status === 'failed') {
      // The clip exists and is paid for; only the download failed. The job is kept, so it is collected next time and not bought again.
      if (/download failed/i.test(res.error || '')) throw new Error('Your paid clip is ready, but it could not be downloaded. Check the internet and press "Make" again. It is not bought twice.');
      delete assets.clipJob;
      throw new Error(`The video model could not make this clip: ${res.error || 'no reason given'}`);
    }
    await new Promise((r) => setTimeout(r, 8000));
  }
  throw new Error('The video model is taking unusually long. Your paid clip is not lost: press "Make" again later to collect it.');
}

async function makeVaayaClip(
  db: StudioDatabase, model: CatalogModel, prompt: string, firstFrame: string, seconds: number, outFile: string, assets: KitSceneAssets, key: string, save: () => void
): Promise<number> {
  const inr = estimateClipInr(db, model, seconds) ?? 0;
  if (assets.clipJob?.key !== key) {
    assertWithinBudget(db, inr);
    assets.clipJob = { id: await startVaayaClip(model, prompt, fileToDataUrl(firstFrame), seconds, inr), url: '', key, model: model.model, usd: inr / 100 };
    save();
  }
  const deadline = Date.now() + 15 * 60_000;
  while (Date.now() < deadline) {
    const state = await checkVaayaClip(assets.clipJob.id);
    if (state && 'failed' in state) {
      delete assets.clipJob;
      throw new Error(`The video model could not make this clip, and Vaaya does not charge for it: ${state.failed}`);
    }
    if (state) {
      // The order is kept until the file is here, so a broken download never means paying twice.
      await saveVaayaClip(db, model.model, state.url, outFile, inr).catch(() => { throw new Error('Your paid clip is ready, but it could not be downloaded. Check the internet and press "Make" again within a day. It is not bought twice.'); });
      delete assets.clipJob;
      return inr;
    }
    await new Promise((r) => setTimeout(r, 8000));
  }
  throw new Error('The video model is taking unusually long. Your paid clip is not lost: press "Make" again later to collect it.');
}

export interface SpeechLine {
  text: string;
  character?: StudioCharacter;
  instructions?: string;
  out: string;
}

/** The voice a character uses on a given paid model. Without a choice, each character gets a different one. */
export function voiceFor(model: CatalogModel, character: StudioCharacter | undefined, position: number): string | undefined {
  const voices = model.voice?.voices || [];
  const chosen = character?.modelVoices?.[model.model];
  if (chosen && (!voices.length || voices.includes(chosen))) return chosen;
  return voices.length ? voices[position % voices.length] : undefined;
}

async function speakViaOpenRouter(db: StudioDatabase, model: CatalogModel, line: SpeechLine, voice: string | undefined): Promise<number> {
  if (model.provider === 'vaaya') {
    const inr = speechInr(model, [line.text.length]);
    assertWithinBudget(db, inr);
    const { bytes, format } = await vaayaSpeech(db, model, line.text, voice, inr);
    const file = `${line.out}.${format}`;
    fs.writeFileSync(file, bytes);
    await polishVoice(file, line.out).finally(() => fs.rmSync(file, { force: true }));
    return inr;
  }
  const formats = model.voice?.formats || [];
  const format = ['wav', 'mp3', 'pcm'].find((f) => formats.includes(f)) || 'mp3';
  const estimate = model.unitInr === null ? 0 : (line.text.length / 100) * model.unitInr;
  assertWithinBudget(db, estimate);
  const res = await fetchWithTimeout(
    `${resolveOpenRouterBaseUrl()}/audio/speech`,
    {
      method: 'POST',
      headers: buildOpenRouterHeaders(getOpenRouterApiKey()),
      body: JSON.stringify({
        model: model.model,
        input: line.text,
        response_format: format,
        ...(voice ? { voice } : {}),
        ...(line.instructions && model.voice?.takesInstructions ? { instructions: line.instructions } : {}),
      }),
    },
    90_000
  );
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(`Voice model: ${body.error?.message || `request failed (HTTP ${res.status}).`}`);
  }
  const raw = `${line.out}.${format}`;
  fs.writeFileSync(raw, Buffer.from(await res.arrayBuffer()));
  try {
    if (format === 'pcm') {
      const wav = `${line.out}.pcm.wav`;
      await execFileAsync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', raw, wav]);
      fs.renameSync(wav, raw);
    }
    await polishVoice(raw, line.out);
  } finally {
    fs.rmSync(raw, { force: true });
  }
  db.aiUsage.unshift({
    id: `aiu-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    provider: 'openrouter',
    model: model.model,
    operation: 'tts_audio',
    status: 'SUCCESS',
    inputTokens: line.text.length,
    outputTokens: 0,
    estimatedCostUsd: Number((estimate / inrRate(db)).toFixed(6)),
    estimatedCostInr: Number(estimate.toFixed(4)),
  });
  return estimate;
}

/** Speaks every line with the chosen model and returns what it cost. */
export async function speakLines(db: StudioDatabase, model: CatalogModel, lines: SpeechLine[], english: boolean): Promise<number> {
  if (model.provider === 'local') {
    if (!isLocalVoiceReady()) throw new Error('The free Hindi voices are not installed yet. Run "npm run setup:voice" once.');
    await speakLocally(
      lines.map((l) => ({ text: l.text, voiceId: l.character?.voiceId || 'kokoro:hm_omega', speed: l.character?.voiceSpeed || 1, out: l.out })),
      english ? 'en-us' : 'hi'
    );
    return 0;
  }
  const cast = [...new Set(lines.map((l) => l.character?.id))];
  let spent = 0;
  for (const line of lines) {
    spent += await speakViaOpenRouter(db, model, line, voiceFor(model, line.character, cast.indexOf(line.character?.id)));
  }
  return spent;
}

export async function probeSeconds(file: string): Promise<number> {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file,
  ]);
  return Number(parseFloat(stdout).toFixed(3));
}

/** When the mouth should be open, taken from the loudness of the recording itself. */
export async function mouthTimes(file: string, offset: number): Promise<Array<[number, number]>> {
  const { stdout } = await execFileAsync('ffmpeg', ['-loglevel', 'error', '-i', file, '-f', 's16le', '-ac', '1', '-ar', '8000', '-'], {
    encoding: 'buffer', maxBuffer: 64 * 1024 * 1024,
  });
  const step = 560; // 70 ms at 8 kHz
  const levels: number[] = [];
  for (let i = 0; i + step * 2 <= stdout.length; i += step * 2) {
    let sum = 0;
    for (let j = 0; j < step; j++) sum += stdout.readInt16LE(i + j * 2) ** 2;
    levels.push(Math.sqrt(sum / step));
  }
  const loud = Math.max(...levels, 1) * 0.22;
  const out: Array<[number, number]> = [];
  let run = 0;
  levels.forEach((level, i) => {
    // During long sounds the mouth still closes briefly, as it does in real speech.
    const open = level > loud && run % 4 !== 3;
    run = level > loud ? run + 1 : 0;
    if (!open) return;
    const start = offset + i * 0.07;
    const last = out[out.length - 1];
    if (last && start - last[1] < 0.01) last[1] = start + 0.07;
    else out.push([start, start + 0.07]);
  });
  return out.map(([a, b]) => [Number(a.toFixed(2)), Number(b.toFixed(2))]);
}

/** Lays each line at its moment on one track, ready for the reel mixer. */
export async function joinVoice(lines: Array<{ file: string; at: number }>, outFile: string): Promise<void> {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const inputs = lines.flatMap((l) => ['-i', l.file]);
  const delays = lines.map((l, i) => `[${i}:a]adelay=${Math.round(l.at * 1000)}:all=1[a${i}]`).join(';');
  const mix = lines.map((_, i) => `[a${i}]`).join('');
  await execFileAsync('ffmpeg', [
    '-y', '-loglevel', 'error', ...inputs, '-filter_complex',
    `${delays};${mix}amix=inputs=${lines.length}:duration=longest:normalize=0[out]`, '-map', '[out]', '-ar', '24000', '-ac', '1', outFile,
  ]);
}

