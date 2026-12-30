import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { buildCharacterSvg } from './characterArt.ts';
import { createSeedCharacters } from './characterSeeds.ts';
import { loadDatabase } from './store.ts';
import type { StudioCharacter, StudioDatabase, VisualStyle } from './types.ts';
import { LOCAL_VOICES } from './voiceLocal.ts';

const execFileAsync = promisify(execFile);
const ART_DIR = path.resolve(process.cwd(), '.studio-data/characters');

export function getCharacters(db: StudioDatabase): StudioCharacter[] {
  db.characters ??= createSeedCharacters();
  return db.characters;
}

const artFile = (c: StudioCharacter, frame: 'closed' | 'open' | 'image') =>
  path.join(ART_DIR, `${c.id.replace(/[^a-zA-Z0-9_-]/g, '')}-v${c.artVersion}-${frame}.png`);

/** Realistic and 3D people are photographs or film stills. The studio's drawing is never shown, or sent to a model, in their place. */
export const needsPicture = (c: Pick<StudioCharacter, 'kind' | 'artType'>) => (c.kind === 'realistic' || c.kind === '3d') && c.artType !== 'image';

/** Whether this person's picture may guide an AI model. A drawing would make a realistic film look like a cartoon. */
export const canGuide = (c: StudioCharacter, style: VisualStyle) => c.artType === 'image' || (style !== 'real-photo' && !needsPicture(c));

/** PNG frames for one character. Uploaded or AI portraits have a single frame. */
export async function ensureCharacterArt(c: StudioCharacter): Promise<{ closed: string; open?: string }> {
  if (c.artType === 'image') {
    const file = artFile(c, 'image');
    if (fs.existsSync(file)) return { closed: file };
  }
  const closed = artFile(c, 'closed');
  const open = artFile(c, 'open');
  fs.mkdirSync(ART_DIR, { recursive: true });
  for (const [file, mouth] of [[closed, 'closed'], [open, 'open']] as const) {
    if (fs.existsSync(file)) continue;
    const svg = file.replace(/\.png$/, '.svg');
    fs.writeFileSync(svg, buildCharacterSvg(c, mouth).replace('width="600" height="800"', 'width="1080" height="1440"'), 'utf-8');
    await execFileAsync('ffmpeg', ['-y', '-loglevel', 'error', '-i', svg, file]);
    fs.rmSync(svg, { force: true });
  }
  return { closed, open };
}

export async function getArtByCharacterId(id: string | undefined): Promise<{ closed: string; open?: string } | null> {
  const character = id ? getCharacters(loadDatabase()).find((c) => c.id === id) : undefined;
  return character ? ensureCharacterArt(character) : null;
}

const HEX = /^#[0-9a-f]{6}$/i;
const pick = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;
const text = (value: unknown, fallback: string, max: number) => String(value ?? fallback).trim().slice(0, max) || fallback;

export const HAIR_STYLES = ['short', 'bun', 'long', 'bald', 'curly', 'turban', 'dupatta'] as const;
export const KINDS = ['cartoon', '3d', 'realistic', 'illustration'] as const;
/** The look a portrait of each kind is made in. */
export const KIND_STYLE = { cartoon: '3d-animated', '3d': '3d-animated', realistic: 'real-photo', illustration: 'flat-illustration' } as const;
export const OUTFIT_STYLES = ['shirt', 'kurta', 'saree', 'apron', 'tshirt', 'delivery'] as const;

/** Accepts anything from the browser or the AI and returns a character that is safe to draw and voice. */
export function normaliseCharacter(input: Partial<StudioCharacter>, base?: StudioCharacter): StudioCharacter {
  const now = new Date().toISOString();
  const look = { ...base?.look, ...input.look } as Partial<StudioCharacter['look']>;
  const colour = (v: unknown, fallback: string) => (HEX.test(String(v)) ? String(v) : fallback);
  const gender = pick(input.gender ?? base?.gender, ['female', 'male'] as const, 'female');
  const voiceId = input.voiceId ?? base?.voiceId ?? '';
  const next: StudioCharacter = {
    id: base?.id || `char-${crypto.randomUUID().slice(0, 8)}`,
    name: text(input.name ?? base?.name, 'New character', 40),
    role: text(input.role ?? base?.role, 'Customer', 60),
    personality: text(input.personality ?? base?.personality, 'Friendly and natural.', 600),
    gender,
    ageGroup: pick(input.ageGroup ?? base?.ageGroup, ['child', 'young', 'adult', 'senior'] as const, 'adult'),
    look: {
      skin: colour(look.skin, '#C98D5E'),
      hair: colour(look.hair, '#231815'),
      hairStyle: pick(look.hairStyle, HAIR_STYLES, gender === 'female' ? 'long' : 'short'),
      outfit: colour(look.outfit, '#0F766E'),
      outfitStyle: pick(look.outfitStyle, OUTFIT_STYLES, 'kurta'),
      accent: colour(look.accent, '#F97316'),
      glasses: Boolean(look.glasses),
      moustache: Boolean(look.moustache),
      bindi: Boolean(look.bindi),
      cap: Boolean(look.cap),
    },
    voiceId: LOCAL_VOICES.some((v) => v.id === voiceId) ? voiceId : gender === 'female' ? 'kokoro:hf_alpha' : 'kokoro:hm_omega',
    modelVoices: { ...base?.modelVoices, ...input.modelVoices },
    voiceSpeed: Math.min(1.3, Math.max(0.8, Number(input.voiceSpeed ?? base?.voiceSpeed) || 1)),
    ...(String(input.appearance ?? base?.appearance ?? '').trim() ? { appearance: String(input.appearance ?? base?.appearance).trim().slice(0, 900) } : {}),
    kind: pick(input.kind ?? base?.kind, KINDS, 'cartoon'),
    artType: pick(input.artType ?? base?.artType, ['illustrated', 'image'] as const, 'illustrated'),
    artVersion: base?.artVersion ?? 1,
    createdAt: base?.createdAt || now,
    updatedAt: now,
  };
  const drawingChanged = !base || JSON.stringify([base.look, base.gender, base.ageGroup]) !== JSON.stringify([next.look, next.gender, next.ageGroup]);
  if (base && drawingChanged) next.artVersion += 1;
  return next;
}

/** Saves an uploaded or AI-made portrait. Re-encoded by ffmpeg, so only real images get through. */
export async function saveCharacterImage(c: StudioCharacter, dataUrl: string): Promise<void> {
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw new Error('Please use a PNG, JPG or WebP picture.');
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 12 * 1024 * 1024) throw new Error('That picture is larger than 12 MB.');
  fs.mkdirSync(ART_DIR, { recursive: true });
  const tmp = path.join(ART_DIR, `upload-${crypto.randomUUID()}.${match[1] === 'png' ? 'png' : match[1] === 'webp' ? 'webp' : 'jpg'}`);
  fs.writeFileSync(tmp, buffer);
  try {
    const updated = { ...c, artVersion: c.artVersion + 1 };
    await execFileAsync('ffmpeg', [
      '-y', '-loglevel', 'error', '-i', tmp, '-frames:v', '1',
      '-vf', "scale='min(1080,iw)':-2", artFile(updated, 'image'),
    ]);
    c.artVersion = updated.artVersion;
    c.artType = 'image';
    c.updatedAt = new Date().toISOString();
  } catch {
    throw new Error('That file could not be read as a picture.');
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
