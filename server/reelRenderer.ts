import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { proxySupabaseImage } from './supabaseConnector.ts';
import { getArtByCharacterId } from './characters.ts';
import { buildKitBackground, buildKitEndCard, buildKitText } from './kitReelArt.ts';
import { getReelVoiceoverPath } from './geminiService.ts';
import {
  buildBackgroundSvg,
  buildParticlesSvg,
  buildProductFrameSvg,
  buildScenePropSvg,
  buildSceneTypographySvg,
  computeSubtitleTimeline,
  getStyleColors,
  mapTransitionToFfmpegXfade,
  parseResolution,
  writeAssSubtitlesFile,
} from './reelMotionEngine.ts';
import type {
  BrandSettings,
  ProductItem,
  ReelMusicTrackId,
  ReelProject,
  ReelRenderStage,
  ReelScene,
  SupabaseMappingConfig,
} from './types.ts';

const execFileAsync = promisify(execFile);
export const RENDER_DIR = path.resolve(process.cwd(), '.studio-data/renders');
export const MEDIA_DIR = path.resolve(process.cwd(), '.studio-data/media');
const LEGACY_TMP_RENDER_DIR = '/tmp/balaji-renders';

export type RenderProgressCallback = (
  stage: ReelRenderStage,
  progress: number,
  message: string
) => void;

export async function checkFfmpegStatus(): Promise<{ available: boolean; version?: string; error?: string }> {
  try {
    const { stdout } = await execFileAsync('ffmpeg', ['-version']);
    const firstLine = stdout.split('\n')[0]?.trim() || 'ffmpeg available';
    return { available: true, version: firstLine };
  } catch (err) {
    return {
      available: false,
      error: err instanceof Error ? err.message : 'ffmpeg binary not found on server PATH.',
    };
  }
}

export async function resolveSceneMediaFile(
  mediaUrl: string | undefined,
  workDir: string,
  tag: string,
  supabaseConfig?: SupabaseMappingConfig
): Promise<string | null> {
  if (!mediaUrl) return null;
  if (mediaUrl.startsWith('/src/')) {
    const localPath = path.resolve(process.cwd(), mediaUrl.slice(1));
    return fs.existsSync(localPath) ? localPath : null;
  }
  if (mediaUrl.startsWith('data:image/')) {
    const match = mediaUrl.match(/^data:image\/([^;]+);base64,(.+)$/);
    if (!match) return null;
    const ext = match[1].includes('png') ? 'png' : 'jpg';
    const dest = path.join(workDir, `media-${tag}.${ext}`);
    fs.writeFileSync(dest, Buffer.from(match[2], 'base64'));
    return dest;
  }
  if (mediaUrl.startsWith('/api/integrations/supabase/image-proxy')) {
    try {
      const urlObj = new URL(`http://127.0.0.1:${process.env.PORT || 3000}${mediaUrl}`);
      const rawTarget = urlObj.searchParams.get('url');
      if (rawTarget && supabaseConfig) {
        const proxied = await proxySupabaseImage(rawTarget, supabaseConfig);
        if (proxied.ok && proxied.buffer) {
          const ext = proxied.contentType?.includes('png') ? 'png' : 'jpg';
          const dest = path.join(workDir, `media-${tag}.${ext}`);
          fs.writeFileSync(dest, proxied.buffer);
          return dest;
        }
      }
      const res = await fetch(`http://127.0.0.1:${process.env.PORT || 3000}${mediaUrl}`);
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        const dest = path.join(workDir, `media-${tag}.img`);
        fs.writeFileSync(dest, buf);
        return dest;
      }
    } catch {
      return null;
    }
  }
  if (mediaUrl.startsWith('https://')) {
    try {
      if (supabaseConfig) {
        const proxied = await proxySupabaseImage(mediaUrl, supabaseConfig);
        if (proxied.ok && proxied.buffer) {
          const ext = proxied.contentType?.includes('png') ? 'png' : 'jpg';
          const dest = path.join(workDir, `media-${tag}.${ext}`);
          fs.writeFileSync(dest, proxied.buffer);
          return dest;
        }
      }
      const res = await fetch(mediaUrl);
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        const dest = path.join(workDir, `media-${tag}.jpg`);
        fs.writeFileSync(dest, buf);
        return dest;
      }
    } catch {
      return null;
    }
  }
  return null;
}

async function rasterizeSvg(svgContent: string, svgPath: string, pngPath: string): Promise<string> {
  fs.writeFileSync(svgPath, svgContent, 'utf-8');
  await execFileAsync('ffmpeg', ['-y', '-i', svgPath, pngPath]);
  return pngPath;
}

async function buildProductCardPng(
  rawImagePath: string,
  name: string,
  priceStr: string,
  targetW: number,
  workDir: string,
  tag: string
): Promise<string> {
  const frameSvgPath = path.join(workDir, `pframe-${tag}.svg`);
  const framePngPath = path.join(workDir, `pframe-${tag}.png`);
  const cardOutPath = path.join(workDir, `pcard-${tag}.png`);

  await rasterizeSvg(buildProductFrameSvg(targetW, name, priceStr), frameSvgPath, framePngPath);

  const cardW = Math.round(targetW * 0.42);
  const innerSize = Math.round(cardW * 0.72);
  const innerPadTop = Math.round(cardW * 0.1);

  await execFileAsync('ffmpeg', [
    '-y',
    '-i',
    framePngPath,
    '-i',
    rawImagePath,
    '-filter_complex',
    `[1:v]scale=${innerSize}:${innerSize}:force_original_aspect_ratio=decrease[prod];[0:v][prod]overlay=(W-w)/2:${innerPadTop}`,
    cardOutPath,
  ]);

  return cardOutPath;
}

function resolveProductPositions(
  count: number,
  w: number,
  h: number,
  sceneType: string | undefined
): Array<{ x: number; y: number; scaleFactor: number }> {
  const cardW = Math.round(w * 0.42);

  if (sceneType === 'hook') {
    // Tuck subtle hero product beside the grocery bag crest
    return [{ x: Math.round(w * 0.56), y: Math.round(h * 0.43), scaleFactor: 0.78 }];
  }
  if (sceneType === 'convenience' || sceneType === 'easy-ordering') {
    // Floating accent badge card in top-right stage corner without blocking the doorstep / app mockup
    return [{ x: Math.round(w * 0.57), y: Math.round(h * 0.27), scaleFactor: 0.68 }];
  }
  if (count >= 3) {
    return [
      { x: Math.round(w * 0.05), y: Math.round(h * 0.44), scaleFactor: 0.76 },
      { x: Math.round(w * 0.53), y: Math.round(h * 0.44), scaleFactor: 0.76 },
      { x: Math.round((w - cardW) / 2), y: Math.round(h * 0.36), scaleFactor: 0.94 },
    ];
  }
  if (count === 2) {
    return [
      { x: Math.round(w * 0.07), y: Math.round(h * 0.41), scaleFactor: 0.86 },
      { x: Math.round(w * 0.51), y: Math.round(h * 0.42), scaleFactor: 0.86 },
    ];
  }
  return [{ x: Math.round((w - cardW) / 2), y: Math.round(h * 0.37), scaleFactor: 1.0 }];
}

function buildProductOverlayExpr(
  baseX: number,
  baseY: number,
  h: number,
  dur: number,
  delay: number,
  index: number,
  motion: ReelScene['motionEffect']
): { xExpr: string; yExpr: string } {
  const phase = (index * 0.75).toFixed(2);
  const tEff = `(t-${delay.toFixed(2)})`;
  const hiddenY = h + 60;

  switch (motion) {
    case 'float-orbit':
      return {
        xExpr: `round(${baseX} + 14*cos(2*PI*(t+${phase})/2.8))`,
        yExpr: `if(lt(t\\,${delay.toFixed(2)})\\,${hiddenY}\\,round(${baseY} + 220*pow(max(0\\,1-${tEff}/0.45)\\,3) + 16*sin(2*PI*(t+${phase})/2.3)))`,
      };
    case 'parallax-pan':
      return {
        xExpr: `round(${baseX} + 26*sin(PI*t/${dur.toFixed(2)}))`,
        yExpr: `if(lt(t\\,${delay.toFixed(2)})\\,${hiddenY}\\,round(${baseY} + 180*pow(max(0\\,1-${tEff}/0.42)\\,3) + 10*sin(2*PI*(t+${phase})/2.6)))`,
      };
    case 'zoom-burst':
      return {
        xExpr: `round(${baseX} - 14*sin(t*2.6+${phase}))`,
        yExpr: `if(lt(t\\,${delay.toFixed(2)})\\,${hiddenY}\\,round(${baseY} + 240*pow(max(0\\,1-${tEff}/0.34)\\,3) + 12*sin(2*PI*t/1.9)))`,
      };
    case 'slide-reveal':
      return {
        xExpr: `round(${baseX} + 240*pow(max(0\\,1-max(0\\,${tEff})/0.42)\\,3))`,
        yExpr: `round(${baseY} + 9*sin(2*PI*(t+${phase})/2.5))`,
      };
    case 'pop-bounce':
    default:
      return {
        xExpr: `round(${baseX})`,
        yExpr: `if(lt(t\\,${delay.toFixed(2)})\\,${hiddenY}\\,round(${baseY} + 260*pow(max(0\\,1-${tEff}/0.44)\\,3) - 18*sin(min(1\\,max(0\\,${tEff}/0.52))*PI) + 11*sin(2*PI*${tEff}/2.2)))`,
      };
  }
}

/** Resolves a plate only inside the media folder, whatever the saved name says. */
function plateFile(name: string | undefined): string | null {
  if (!name) return null;
  const full = path.resolve(MEDIA_DIR, name);
  return full.startsWith(MEDIA_DIR + path.sep) && fs.existsSync(full) ? full : null;
}

/** By default ffmpeg starts a full set of threads per input, which needs twice the memory and is slower here. */
const LEAN = ['-filter_complex_threads', '2'];

const END_CARD_SECONDS = 3;

export const sceneSeconds = (scene: ReelScene) => Math.max(2, Number(scene.durationSec) || 3.5);

/** Overlap between a scene and the one before it, exactly as the encoder applies it. */
function transitionOverlap(scene: Pick<ReelScene, 'transition'>, seconds: number): number {
  return Math.min(0.42, mapTransitionToFfmpegXfade(scene.transition).duration, seconds - 0.5);
}

/** When each scene starts in the finished video. Voice and subtitles are placed with this. */
export function computeSceneStarts(scenes: ReelScene[]): number[] {
  const starts: number[] = [];
  let cursor = 0;
  scenes.forEach((scene, i) => {
    const seconds = sceneSeconds(scene);
    const start = i === 0 ? 0 : Math.max(0.5, Number((cursor - transitionOverlap(scene, seconds)).toFixed(3)));
    starts.push(start);
    cursor = start + seconds;
  });
  return starts;
}

async function renderSceneSegment(params: {
  scene: ReelScene;
  index: number;
  w: number;
  h: number;
  fps: number;
  reel: ReelProject;
  brand: BrandSettings;
  products: ProductItem[];
  supabaseConfig?: SupabaseMappingConfig;
  workDir: string;
  isEndCard?: boolean;
}): Promise<string> {
  const { scene, index, w, h, fps, reel, brand, products, supabaseConfig, workDir, isEndCard } = params;
  const dur = isEndCard ? END_CARD_SECONDS : sceneSeconds(scene);
  const clipPlate = isEndCard ? null : plateFile(scene.plate?.clip);
  const imagePlate = isEndCard || clipPlate ? null : plateFile(scene.plate?.image);
  const plate = clipPlate || imagePlate;
  const kitLook = reel.look === 'kit';
  const characterArt = (isEndCard && !kitLook) || plate ? null : await getArtByCharacterId(scene.characterId);
  const tag = isEndCard ? 'end' : `s${index}`;
  const segPath = path.join(workDir, `seg-${tag}.mp4`);

  const { accent } = getStyleColors(reel, scene);
  const bgPng = await rasterizeSvg(
    kitLook ? buildKitBackground(w, h, index, Boolean(isEndCard)) : buildBackgroundSvg(w, h, scene, reel),
    path.join(workDir, `bg-${tag}.svg`),
    path.join(workDir, `bg-${tag}.png`)
  );

  // Optional custom AI backdrop blended softly behind gradient stage if present
  const backdropFile = scene.backdropImageUrl && !plate
    ? await resolveSceneMediaFile(scene.backdropImageUrl, workDir, `backdrop-${tag}`, supabaseConfig)
    : null;

  const particlesPng =
    scene.particlesEnabled !== false && !plate && !kitLook
      ? await rasterizeSvg(
          buildParticlesSvg(w, h, accent),
          path.join(workDir, `part-${tag}.svg`),
          path.join(workDir, `part-${tag}.png`)
        )
      : null;

  const propSvg = characterArt || plate || kitLook ? null : buildScenePropSvg(w, h, scene, brand, products, isEndCard);
  const propPng = propSvg
    ? await rasterizeSvg(propSvg, path.join(workDir, `prop-${tag}.svg`), path.join(workDir, `prop-${tag}.png`))
    : null;

  const textPng = await rasterizeSvg(
    kitLook
      ? isEndCard
        ? buildKitEndCard(w, h, reel.endCardCta, brand)
        : buildKitText(w, h, scene, brand, index)
      : buildSceneTypographySvg(w, h, scene, reel, brand, isEndCard),
    path.join(workDir, `txt-${tag}.svg`),
    path.join(workDir, `txt-${tag}.png`)
  );

  // Prepare 1–3 product cards for this scene (skipped on end card)
  const productCardFiles: Array<{ path: string; x: number; y: number; scaleFactor: number }> = [];
  if (!isEndCard) {
    const candidateUrls: Array<{ url: string; pid?: string }> = [];
    if (scene.mediaUrl) candidateUrls.push({ url: scene.mediaUrl, pid: scene.productId });
    if (scene.sceneType === 'product-showcase' && Array.isArray(scene.extraMediaUrls)) {
      scene.extraMediaUrls.slice(0, 2).forEach((u, idx) => {
        if (u && u !== scene.mediaUrl) {
          candidateUrls.push({ url: u, pid: scene.extraProductIds?.[idx] });
        }
      });
    }

    // Beside a presenter there is room for one product, above their open hand.
    const positions = characterArt || plate
      ? [{ x: Math.round(w * 0.51), y: Math.round(h * 0.385), scaleFactor: 1.05 }]
      : resolveProductPositions(candidateUrls.length, w, h, scene.sceneType);
    for (let k = 0; k < Math.min(candidateUrls.length, positions.length); k++) {
      const item = candidateUrls[k];
      const matched = products.find((p) => p.id === item.pid) || products.find((p) => p.imageUrl === item.url);
      const mediaFile = await resolveSceneMediaFile(item.url, workDir, `${tag}-p${k}`, supabaseConfig);
      if (mediaFile && fs.existsSync(mediaFile)) {
        const priceStr = matched ? `₹${matched.price} / ${matched.unit}` : scene.badgeText || 'BALAJI';
        const cardPath = await buildProductCardPng(
          mediaFile,
          matched?.name || scene.title,
          priceStr,
          w,
          workDir,
          `${tag}-p${k}`
        );
        productCardFiles.push({
          path: cardPath,
          ...positions[k],
        });
      }
    }
  }

  // Assemble single-pass multi-layer FFmpeg command
  const inputArgs: string[] = [];
  let inputCount = 0;
  const addImageInput = (filePath: string) => {
    inputArgs.push('-threads', '1', '-i', filePath);
    return inputCount++;
  };

  const bgIdx = addImageInput(bgPng);
  let clipIdx = -1;
  if (clipPlate) {
    clipIdx = inputCount++;
    inputArgs.push('-threads', '1', '-i', clipPlate);
  }
  const stillIdx = imagePlate ? addImageInput(imagePlate) : -1;
  const backdropIdx = backdropFile ? addImageInput(backdropFile) : -1;
  const partIdx = particlesPng ? addImageInput(particlesPng) : -1;
  const propIdx = propPng ? addImageInput(propPng) : -1;
  const prodIndices = productCardFiles.map((pc) => ({
    idx: addImageInput(pc.path),
    ...pc,
  }));
  const closedIdx = characterArt ? addImageInput(characterArt.closed) : -1;
  const mouthTimes = scene.mouthOpen || [];
  const openIdx = characterArt?.open && mouthTimes.length ? addImageInput(characterArt.open) : -1;
  const textIdx = addImageInput(textPng);

  const filterChains: string[] = [];
  /** Reads and scales a still once, then repeats that frame. Reading it again for every frame is many times slower. */
  const still = (idx: number, prepare = '') => {
    filterChains.push(
      `[${idx}:v]${prepare ? `${prepare},` : ''}format=rgba,loop=loop=-1:size=1:start=0,setpts=N/(${fps}*TB),trim=duration=${dur.toFixed(2)}[still${idx}]`
    );
    return `still${idx}`;
  };

  // Camera pan/zoom across oversized background (1.14x -> exact w x h)
  const panDirX = index % 2 === 0 ? 1 : -1;
  filterChains.push(
    `[${still(bgIdx)}]crop=w=${w}:h=${h}:x='round((iw-${w})*(0.5+${panDirX}*0.42*sin(t*0.7)))':y='round((ih-${h})*(0.5+0.36*cos(t*0.55)))'[v0]`
  );
  let prev = 'v0';

  if (clipIdx >= 0) {
    // A clip that is a little short holds its last frame instead of going black.
    filterChains.push(
      `[${clipIdx}:v]fps=${fps},scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,tpad=stop_mode=clone:stop_duration=${Math.ceil(dur)},trim=duration=${dur.toFixed(2)},setpts=PTS-STARTPTS[plate]`
    );
    filterChains.push(`[${prev}][plate]overlay=0:0:shortest=1[vplate]`);
    prev = 'vplate';
  } else if (stillIdx >= 0) {
    const pw = Math.round((w * 1.12) / 2) * 2;
    const ph = Math.round((h * 1.12) / 2) * 2;
    const drift = index % 2 === 0 ? `t/${dur.toFixed(2)}` : `(1-t/${dur.toFixed(2)})`;
    filterChains.push(
      `[${still(stillIdx, `scale=${pw}:${ph}:force_original_aspect_ratio=increase,crop=${pw}:${ph},setsar=1`)}]crop=w=${w}:h=${h}:x='(iw-${w})*(0.25+0.5*${drift})':y='(ih-${h})*(0.2+0.6*${drift})'[plate]`
    );
    filterChains.push(`[${prev}][plate]overlay=0:0:shortest=1[vplate]`);
    prev = 'vplate';
  }

  if (backdropIdx >= 0) {
    filterChains.push(
      `[${still(backdropIdx, `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`)}]colorchannelmixer=aa=0.35[bd]`
    );
    filterChains.push(`[${prev}][bd]overlay=0:0:shortest=1[vbd]`);
    prev = 'vbd';
  }

  if (partIdx >= 0) {
    const nextLbl = 'vp';
    filterChains.push(
      `[${prev}][${still(partIdx)}]overlay=x='round(14*sin(t*1.2))':y='round(-h*0.26 + (h*0.22)*(t/${dur.toFixed(2)}))':shortest=1[${nextLbl}]`
    );
    prev = nextLbl;
  }

  if (propIdx >= 0) {
    const nextLbl = 'vprop';
    filterChains.push(
      `[${prev}][${still(propIdx)}]overlay=x='0':y='round(150*pow(max(0\\,1-t/0.46)\\,3) + 6*sin(2*PI*t/3.2))':shortest=1[${nextLbl}]`
    );
    prev = nextLbl;
  }

  prodIndices.forEach((p, k) => {
    const cardTargetW = Math.round(w * 0.42 * p.scaleFactor);
    const delay = k * 0.22;
    const { xExpr, yExpr } = buildProductOverlayExpr(
      p.x,
      p.y,
      h,
      dur,
      delay,
      k,
      scene.motionEffect || 'pop-bounce'
    );
    const card = still(p.idx, `scale=${cardTargetW}:-1`);
    const nextLbl = `vpr${k}`;
    filterChains.push(
      `[${prev}][${card}]overlay=x='${xExpr}':y='${yExpr}':shortest=1[${nextLbl}]`
    );
    prev = nextLbl;
  });

  if (closedIdx >= 0) {
    const beside = productCardFiles.length > 0;
    const charW = Math.round(w * (beside ? 0.7 : 0.8) / 2) * 2;
    const charX = beside ? -Math.round(w * 0.055) : Math.round((w - charW) / 2);
    // Anchored to the bottom edge with a little spare height, so the gentle bob never shows a gap.
    // The very first frame is the cover on Instagram and Facebook, so nobody is halfway in.
    const x = index === 0 ? String(charX) : `round(${charX} - ${Math.round(w * 0.5)}*pow(max(0\\,1-t/0.38)\\,3))`;
    const y = `round(H-h+${Math.round(h * 0.012)} + ${Math.round(h * 0.004)}*sin(2*PI*t/1.7))`;
    const closed = still(closedIdx, `scale=${charW}:-2`);
    filterChains.push(`[${prev}][${closed}]overlay=x='${x}':y='${y}':shortest=1[vch]`);
    prev = 'vch';
    if (openIdx >= 0) {
      const talking = mouthTimes.map(([a, b]) => `between(t\\,${a.toFixed(2)}\\,${b.toFixed(2)})`).join('+');
      const open = still(openIdx, `scale=${charW}:-2`);
      filterChains.push(`[${prev}][${open}]overlay=x='${x}':y='${y}':shortest=1:enable='${talking}'[vcho]`);
      prev = 'vcho';
    }
  }

  // Kinetic Typography slide-up reveal
  filterChains.push(
    `[${prev}][${still(textIdx)}]overlay=x='0':y='${index === 0 ? '0' : 'round(58*pow(max(0\\,1-t/0.36)\\,3))'}':shortest=1,format=yuv420p[vout]`
  );

  await execFileAsync('ffmpeg', [
    '-y',
    ...LEAN,
    ...inputArgs,
    '-filter_complex',
    filterChains.join(';'),
    '-map',
    '[vout]',
    '-r',
    String(fps),
    '-c:v',
    'libx264',
    // Encoded once more when the scenes are joined, so this copy favours speed and keeps quality high.
    '-preset',
    'ultrafast',
    '-crf',
    '16',
    '-threads',
    '3',
    '-pix_fmt',
    'yuv420p',
    segPath,
  ]);

  return segPath;
}

function buildMusicEvalExpression(trackId: ReelMusicTrackId): string | null {
  if (trackId === 'none') return null;

  if (trackId === 'festive-warm') {
    // 112 BPM joyful festive chime & warm fifth chord pattern
    return [
      '0.14*sin(2*PI*293.66*t)*(0.5+0.5*cos(2*PI*t*1.86))',
      '+0.10*sin(2*PI*440.00*t)*exp(-4.5*mod(t\\,0.5357))',
      '+0.08*sin(2*PI*587.33*t)*exp(-5.0*mod(t+0.2678\\,0.5357))',
      '+0.07*sin(2*PI*659.25*t)*exp(-6.0*mod(t+0.1339\\,0.5357))',
    ].join('');
  }

  if (trackId === 'minimal-groove') {
    // 104 BPM clean warm studio Rhodes groove
    return [
      '0.16*sin(2*PI*220.00*t)*exp(-2.8*mod(t\\,1.1538))',
      '+0.11*sin(2*PI*277.18*t)*exp(-3.2*mod(t\\,1.1538))',
      '+0.09*sin(2*PI*329.63*t)*exp(-3.5*mod(t+0.5769\\,1.1538))',
      '+0.07*sin(2*PI*110.00*t)*(0.6+0.4*sin(2*PI*t*1.733))',
    ].join('');
  }

  // Default: upbeat-quick-commerce (122 BPM warm major pentatonic commercial rhythm)
  return [
    '0.15*sin(2*PI*130.81*t)*exp(-4.0*mod(t\\,0.4918))',
    '+0.11*sin(2*PI*261.63*t)*exp(-3.0*mod(t\\,0.9836))',
    '+0.09*sin(2*PI*329.63*t)*exp(-4.5*mod(t+0.2459\\,0.4918))',
    '+0.08*sin(2*PI*392.00*t)*exp(-5.0*mod(t+0.4918\\,0.9836))',
    '+0.06*sin(2*PI*523.25*t)*exp(-6.5*mod(t+0.1229\\,0.4918))',
  ].join('');
}

async function buildMixedAudioTrack(params: {
  reel: ReelProject;
  totalDurationSec: number;
  transitionOffsetsSec: number[];
  workDir: string;
}): Promise<string> {
  const { reel, totalDurationSec, transitionOffsetsSec, workDir } = params;
  const outAudioPath = path.join(workDir, 'mixed-audio.wav');
  const fadeOutStart = Math.max(0.5, totalDurationSec - 0.65).toFixed(2);

  // 1. Resolve Voice-Over Audio (only if genuine file exists!)
  const voiceoverPath = getReelVoiceoverPath(reel.id);
  const hasVoiceover = Boolean(voiceoverPath && fs.existsSync(voiceoverPath));

  // 2. Resolve Custom Uploaded Track or Procedural Royalty-Free Groove
  let customAudioPath: string | null = null;
  if (reel.customAudioDataUrl && reel.customAudioDataUrl.startsWith('data:audio/')) {
    const m = reel.customAudioDataUrl.match(/^data:audio\/([^;]+);base64,(.+)$/);
    if (m) {
      const ext = m[1].includes('wav') ? 'wav' : m[1].includes('ogg') ? 'ogg' : 'mp3';
      customAudioPath = path.join(workDir, `custom-audio.${ext}`);
      fs.writeFileSync(customAudioPath, Buffer.from(m[2], 'base64'));
    }
  }

  const trackId: ReelMusicTrackId = customAudioPath
    ? 'custom'
    : reel.musicTrackId || 'upbeat-quick-commerce';

  const musicRawPath = path.join(workDir, 'music-bed.wav');
  if (customAudioPath) {
    await execFileAsync('ffmpeg', [
      '-y',
      '-stream_loop',
      '-1',
      '-t',
      totalDurationSec.toFixed(2),
      '-i',
      customAudioPath,
      '-af',
      `aformat=sample_rates=44100:channel_layouts=stereo,volume=0.45,afade=t=in:st=0:d=0.4,afade=t=out:st=${fadeOutStart}:d=0.6`,
      musicRawPath,
    ]);
  } else {
    const expr = buildMusicEvalExpression(trackId);
    if (expr) {
      await execFileAsync('ffmpeg', [
        '-y',
        '-f',
        'lavfi',
        '-i',
        `aevalsrc=${expr}|${expr}:s=44100:d=${totalDurationSec.toFixed(2)}`,
        '-af',
        `lowpass=f=2400,aecho=0.8:0.75:65:0.22,volume=0.55,afade=t=in:st=0:d=0.4,afade=t=out:st=${fadeOutStart}:d=0.6`,
        musicRawPath,
      ]);
    } else {
      // Quiet ambient bed if trackId === 'none'
      await execFileAsync('ffmpeg', [
        '-y',
        '-f',
        'lavfi',
        '-i',
        `anullsrc=r=44100:cl=stereo:d=${totalDurationSec.toFixed(2)}`,
        musicRawPath,
      ]);
    }
  }

  // 3. Generate Transition Swoosh SFX track if enabled (default ON)
  let sfxTrackPath: string | null = null;
  if (reel.enableSfx !== false && transitionOffsetsSec.length > 0) {
    sfxTrackPath = path.join(workDir, 'sfx-track.wav');
    const whooshOnePath = path.join(workDir, 'whoosh.wav');
    await execFileAsync('ffmpeg', [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'anoisesrc=color=pink:r=44100:d=0.28',
      '-af',
      'aformat=sample_rates=44100:channel_layouts=stereo,bandpass=f=850:width_type=h:w=650,afade=t=in:st=0:d=0.06,afade=t=out:st=0.14:d=0.14,volume=0.35',
      whooshOnePath,
    ]);

    const sfxInputs: string[] = ['-f', 'lavfi', '-i', `anullsrc=r=44100:cl=stereo:d=${totalDurationSec.toFixed(2)}`];
    const sfxFilters: string[] = [];
    const mixTags = ['[0:a]'];
    transitionOffsetsSec.slice(0, 6).forEach((sec, idx) => {
      const inputIdx = idx + 1;
      sfxInputs.push('-i', whooshOnePath);
      const ms = Math.max(50, Math.round(sec * 1000));
      sfxFilters.push(`[${inputIdx}:a]adelay=${ms}|${ms}[sf${idx}]`);
      mixTags.push(`[sf${idx}]`);
    });
    sfxFilters.push(`${mixTags.join('')}amix=inputs=${mixTags.length}:duration=first:normalize=0[sfxout]`);

    await execFileAsync('ffmpeg', [
      '-y',
      ...sfxInputs,
      '-filter_complex',
      sfxFilters.join(';'),
      '-map',
      '[sfxout]',
      '-t',
      totalDurationSec.toFixed(2),
      sfxTrackPath,
    ]);
  }

  // 4. Final Audio Mix: Music + SFX + Optional Voiceover with Sidechain Ducking
  const mixInputs: string[] = ['-i', musicRawPath];
  let currentBed = '[0:a]';
  const filters: string[] = [];
  let nextIdx = 1;

  if (sfxTrackPath) {
    mixInputs.push('-i', sfxTrackPath);
    filters.push(`${currentBed}[${nextIdx}:a]amix=inputs=2:duration=first:normalize=0[m_sfx]`);
    currentBed = '[m_sfx]';
    nextIdx++;
  }

  if (hasVoiceover && voiceoverPath) {
    mixInputs.push('-i', voiceoverPath);
    const voIdx = nextIdx;
    // Pad voiceover to totalDurationSec cleanly and split for sidechain ducking + vocal mix
    filters.push(
      `[${voIdx}:a]aformat=sample_rates=44100:channel_layouts=stereo,apad=whole_dur=${totalDurationSec.toFixed(2)},volume=1.35,asplit=2[vo_sc][vo_mix]`
    );
    filters.push(
      `${currentBed}[vo_sc]sidechaincompress=threshold=0.025:ratio=6:attack=45:release=350[ducked]`
    );
    filters.push(`[ducked][vo_mix]amix=inputs=2:duration=first:normalize=0[final_a]`);
    currentBed = '[final_a]';
  }

  if (filters.length === 0) {
    fs.copyFileSync(musicRawPath, outAudioPath);
  } else {
    await execFileAsync('ffmpeg', [
      '-y',
      ...mixInputs,
      '-filter_complex',
      filters.join(';'),
      '-map',
      currentBed,
      '-t',
      totalDurationSec.toFixed(2),
      outAudioPath,
    ]);
  }

  return outAudioPath;
}

export async function renderReelToMp4(
  reel: ReelProject,
  brand: BrandSettings,
  _unusedSceneFrames?: string[],
  supabaseConfig?: SupabaseMappingConfig,
  products: ProductItem[] = [],
  onProgress?: RenderProgressCallback
): Promise<{
  ok: boolean;
  filePath?: string;
  publicUrl?: string;
  fileSizeBytes?: number;
  durationActualSec?: number;
  error?: string;
}> {
  const status = await checkFfmpegStatus();
  if (!status.available) {
    return {
      ok: false,
      error: 'FFmpeg is not installed on this server. Install ffmpeg to enable MP4 rendering.',
    };
  }

  if (!fs.existsSync(RENDER_DIR)) {
    fs.mkdirSync(RENDER_DIR, { recursive: true });
  }

  const { width, height } = parseResolution(reel.resolution);
  const fps = Math.min(30, Math.max(24, Number(reel.fps) || 30));
  const workDir = path.join(RENDER_DIR, `work-${reel.id}-${Date.now()}`);
  fs.mkdirSync(workDir, { recursive: true });

  try {
    onProgress?.('assets', 15, 'Resolving Supabase product photos & motion layers...');

    const scenesToRender: Array<{ scene: ReelScene; isEndCard: boolean }> = reel.scenes.map((s) => ({
      scene: s,
      isEndCard: false,
    }));
    if (reel.includeEndCard) {
      scenesToRender.push({
        isEndCard: true,
        scene: {
          id: 'sc-end',
          order: reel.scenes.length + 1,
          title: 'Brand Closing Card',
          sceneType: 'brand-endcard',
          overlayText: reel.endCardHeadline || brand.storeName,
          subText: reel.endCardCta || 'अब किराना मंगाइए घर बैठे!',
          durationSec: 3,
          transition: 'radial',
          motionEffect: 'pop-bounce',
          particlesEnabled: true,
          bgColor: '#F97316',
          accentColor: '#C2410C',
          showPodium: false,
          characterId: reel.look === 'kit' ? reel.scenes[reel.scenes.length - 1]?.characterId : undefined,
        },
      });
    }

    const segmentFiles: string[] = [];
    const segmentDurations: number[] = [];
    const transitions: Array<{ xfade: string; duration: number }> = [];

    for (let i = 0; i < scenesToRender.length; i++) {
      const item = scenesToRender[i];
      const pct = 20 + Math.round(((i + 1) / scenesToRender.length) * 52);
      onProgress?.(
        'compositing',
        pct,
        `Animating Scene ${i + 1}/${scenesToRender.length}: ${item.scene.title} (${width}×${height} @ ${fps} FPS)...`
      );

      const segPath = await renderSceneSegment({
        scene: item.scene,
        index: i,
        w: width,
        h: height,
        fps,
        reel,
        brand,
        products,
        supabaseConfig,
        workDir,
        isEndCard: item.isEndCard,
      });

      const segDur = item.isEndCard ? END_CARD_SECONDS : sceneSeconds(item.scene);
      segmentFiles.push(segPath);
      segmentDurations.push(segDur);
      transitions.push(mapTransitionToFfmpegXfade(item.scene.transition));
    }

    // Chain scenes via FFmpeg xfade transitions (fast 0.35s polished wipes/zooms)
    onProgress?.('encoding', 78, 'Applying motion transitions, subtitles & audio mix...');
    const videoMergedPath = path.join(workDir, 'merged-video.mp4');
    const transitionOffsetsSec: number[] = [];

    if (segmentFiles.length === 1) {
      fs.copyFileSync(segmentFiles[0], videoMergedPath);
    } else {
      const inputs: string[] = [];
      segmentFiles.forEach((f) => inputs.push('-threads', '1', '-i', f));

      const xfadeChains: string[] = [];
      let prevStream = '[0:v]';
      let timelineCursor = segmentDurations[0];

      for (let i = 1; i < segmentFiles.length; i++) {
        const trans = transitions[i];
        const tDur = Math.min(0.42, trans.duration, segmentDurations[i] - 0.5);
        const offset = Math.max(0.5, Number((timelineCursor - tDur).toFixed(3)));
        transitionOffsetsSec.push(offset);

        const outLabel = i === segmentFiles.length - 1 ? '[vxf]' : `[vx${i}]`;
        xfadeChains.push(
          `${prevStream}[${i}:v]xfade=transition=${trans.xfade}:duration=${tDur.toFixed(2)}:offset=${offset.toFixed(3)}${outLabel}`
        );
        prevStream = outLabel;
        timelineCursor = offset + segmentDurations[i];
      }

      // Burn synchronized ASS Devanagari subtitles cleanly onto final transition stream
      const cues = reel.subtitleTimings?.length ? reel.subtitleTimings : computeSubtitleTimeline(reel);
      const assPath = path.join(workDir, 'subtitles.ass');
      writeAssSubtitlesFile(assPath, cues, width, height, reel.look === 'kit');
      const escapedAssPath = assPath.replace(/\\/g, '/').replace(/:/g, '\\:');

      await execFileAsync('ffmpeg', [
        '-y',
        ...LEAN,
        ...inputs,
        '-filter_complex',
        `${xfadeChains.join(';')};${prevStream}ass='${escapedAssPath}',format=yuv420p[vsub]`,
        '-map',
        '[vsub]',
        '-r',
        String(fps),
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-threads',
        '3',
        '-crf',
        '20',
        '-pix_fmt',
        'yuv420p',
        videoMergedPath,
      ]);
    }

    const totalActualDuration = Math.max(
      3,
      segmentDurations.reduce((a, b) => a + b, 0) -
        transitions.slice(1).reduce((a, t) => a + Math.min(0.42, t.duration), 0)
    );

    onProgress?.('encoding', 90, 'Mixing music, transition SFX, ducking & final H.264/AAC MP4...');
    const mixedAudioPath = await buildMixedAudioTrack({
      reel,
      totalDurationSec: totalActualDuration,
      transitionOffsetsSec,
      workDir,
    });

    const outFileName = `balaji-reel-${reel.id}.mp4`;
    const finalPath = path.join(RENDER_DIR, outFileName);

    await execFileAsync('ffmpeg', [
      '-y',
      '-i',
      videoMergedPath,
      '-i',
      mixedAudioPath,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-shortest',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      '-ar',
      '44100',
      '-movflags',
      '+faststart',
      finalPath,
    ]);

    const stat = fs.statSync(finalPath);
    let probedDur = Number(totalActualDuration.toFixed(2));
    try {
      const { stdout } = await execFileAsync('ffprobe', [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        finalPath,
      ]);
      const parsed = parseFloat(stdout.trim());
      if (Number.isFinite(parsed) && parsed > 0) probedDur = Number(parsed.toFixed(2));
    } catch {
      // keep computed duration
    }

    onProgress?.('completed', 100, `Rendered ${width}×${height} H.264 MP4 (${Math.round(stat.size / 1024)} KB)`);

    return {
      ok: true,
      filePath: finalPath,
      publicUrl: `/api/reels/${reel.id}/download`,
      fileSizeBytes: stat.size,
      durationActualSec: probedDur,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'FFmpeg render pipeline failed.';
    onProgress?.('failed', 0, errMsg);
    return {
      ok: false,
      error: errMsg,
    };
  } finally {
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup
    }
  }
}

export function getRenderedReelPath(reelId: string): string | null {
  const safeId = reelId.replace(/[^a-zA-Z0-9_-]/g, '');
  const persistentPath = path.join(RENDER_DIR, `balaji-reel-${safeId}.mp4`);
  if (fs.existsSync(persistentPath)) return persistentPath;
  const legacyPath = path.join(LEGACY_TMP_RENDER_DIR, `balaji-reel-${safeId}.mp4`);
  if (fs.existsSync(legacyPath)) {
    try {
      if (!fs.existsSync(RENDER_DIR)) fs.mkdirSync(RENDER_DIR, { recursive: true });
      fs.copyFileSync(legacyPath, persistentPath);
      return persistentPath;
    } catch {
      return legacyPath;
    }
  }
  return null;
}
