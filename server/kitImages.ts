import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { fitText as fitLines, textLines as textBlock } from './kitReelArt.ts';
import { escapeXml } from './reelMotionEngine.ts';
import type { BrandSettings, ProductItem } from './types.ts';

const execFileAsync = promisify(execFile);
const FONT = 'Mukta, Noto Sans Devanagari, DejaVu Sans';
const HEAD_FONT = "'Baloo 2', Mukta, Noto Sans Devanagari, DejaVu Sans";

export interface StillDesign {
  kind: 'post' | 'story';
  headline: string;
  subheadline: string;
  body: string;
  cta: string;
  product?: ProductItem;
  productImageFile?: string;
  characterImageFile?: string;
  /** AI-generated scene used as a full background instead of the drawn stage. */
  sceneImageFile?: string;
  brand: BrandSettings;
}

function embed(file: string): string {
  const head = fs.readFileSync(file);
  const mime = head[0] === 0x89 ? 'image/png' : 'image/jpeg';
  return `data:${mime};base64,${head.toString('base64')}`;
}

/** librsvg reads PNG and JPEG only, and catalogue photos come in every format and size. */
async function toPng(file: string, dest: string): Promise<string> {
  await execFileAsync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-frames:v', '1', '-vf', "scale='min(900,iw)':-2", dest]);
  return dest;
}

export function buildStillSvg(d: StillDesign, productPng?: string): string {
  const W = 1080;
  const H = d.kind === 'post' ? 1350 : 1920;
  const primary = d.brand.primaryColor || '#F97316';
  const top = d.kind === 'post' ? 64 : 230; // Stories: keep clear of the account bar.
  const left = 72;

  const head = fitLines(d.headline, W - left * 2, [112, 98, 86, 74, 64], 3);
  const headTop = top + 178 + head.size * 0.35;
  const sub = fitLines(d.subheadline, W - left * 2, d.kind === 'story' ? [50, 46, 42] : [46, 40, 36], d.kind === 'story' ? 4 : 2);
  const subTop = headTop + (head.lines.length - 1) * head.size * 1.02 + 34 + sub.size;

  const ctaH = 148;
  const ctaY = d.kind === 'post' ? H - ctaH : H - 340; // Stories: keep clear of the reply box.
  const stageTop = subTop + (sub.lines.length - 1) * sub.size * 1.2 + 40;
  const stageH = ctaY - stageTop;

  const charH = Math.min(stageH + (d.kind === 'post' ? 20 : 10), d.kind === 'post' ? 800 : 1000);
  const charW = charH * 0.75;
  const photo = d.sceneImageFile;
  const hasChar = Boolean(d.characterImageFile || photo);
  const ink = photo
    ? { head: '#FFFFFF', sub: '#FFE3B8', body: '#FFFFFF', name: '#FFFFFF' }
    : { head: '#7C2D12', sub: '#9A4A16', body: '#5B2A10', name: '#3B2417' };
  const cardW = hasChar ? 440 : 560;
  const cardH = Math.min(cardW * 1.02, stageH - 110);
  const cardX = hasChar ? W - cardW - 64 : (W - cardW) / 2;
  const cardY = stageTop + Math.max(0, (stageH - cardH - 100) * 0.35);

  const body = productPng ? { lines: [] as string[], size: 0 } : fitLines(d.body, hasChar ? 470 : 900, [44, 38, 34], 6);
  const saving = d.product && d.product.mrp > d.product.price ? d.product.mrp - d.product.price : 0;
  const areas = d.brand.serviceableAreas.slice(0, 3).join(' · ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="#FFF9F0"/><stop offset="1" stop-color="#FFE3BF"/></linearGradient>
    <radialGradient id="sun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${primary}" stop-opacity=".42"/><stop offset="1" stop-color="${primary}" stop-opacity="0"/></radialGradient>
    <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1A0D06" stop-opacity=".84"/><stop offset="${((stageTop - 40) / (stageTop + 90)).toFixed(3)}" stop-color="#1A0D06" stop-opacity=".62"/><stop offset="1" stop-color="#1A0D06" stop-opacity="0"/></linearGradient>
  </defs>
  ${
    photo
      ? `<image x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice" href="${embed(photo)}"/><rect width="${W}" height="${stageTop + 90}" fill="url(#shade)"/>`
      : `<rect width="${W}" height="${H}" fill="url(#bg)"/>
  <circle cx="${hasChar ? 330 : 540}" cy="${ctaY - 260}" r="560" fill="url(#sun)"/>
  <circle cx="${W - 60}" cy="${top - 30}" r="190" fill="${primary}" opacity=".12"/>`
  }
  <rect x="${left}" y="${top}" width="64" height="64" rx="18" fill="${primary}"/>
  <text x="${left + 32}" y="${top + 47}" text-anchor="middle" font-family="${HEAD_FONT}" font-weight="800" font-size="42" fill="#fff">${escapeXml((d.brand.logoText || d.brand.storeName).slice(0, 1))}</text>
  <text x="${left + 84}" y="${top + 44}" font-family="${FONT}" font-weight="700" font-size="35" fill="${ink.name}">${escapeXml(d.brand.storeName)}</text>
  ${textBlock(head.lines, left, headTop, head.size, 1.02, `font-family="${HEAD_FONT}" font-weight="800" fill="${ink.head}"`)}
  ${textBlock(sub.lines, left, subTop, sub.size, 1.2, `font-family="${FONT}" font-weight="600" fill="${ink.sub}"`)}
  ${d.characterImageFile && !photo ? `<image x="${productPng || body.lines.length ? -34 : (W - charW) / 2}" y="${ctaY - charH + 8}" width="${charW}" height="${charH}" preserveAspectRatio="xMidYMax meet" href="${embed(d.characterImageFile)}"/>` : ''}
  ${
    productPng && d.product
      ? `<rect x="${cardX + 8}" y="${cardY + 14}" width="${cardW}" height="${cardH}" rx="44" fill="#7C2D12" opacity=".14"/>
  <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="44" fill="#fff"/>
  <image x="${cardX + 34}" y="${cardY + 34}" width="${cardW - 68}" height="${cardH - 68}" preserveAspectRatio="xMidYMid meet" href="${embed(productPng)}"/>
  <rect x="${cardX + 24}" y="${cardY + cardH - 34}" width="${cardW - 48}" height="104" rx="30" fill="#7C2D12"/>
  <text x="${cardX + cardW / 2}" y="${cardY + cardH + 40}" text-anchor="middle" font-family="${HEAD_FONT}" font-weight="800" font-size="64" fill="#fff">₹${d.product.price}<tspan font-family="${FONT}" font-weight="600" font-size="30" fill="#FFD9AE"> / ${escapeXml(d.product.unit.trim().slice(0, 12))}</tspan></text>
  ${saving > 0 ? `<g transform="translate(${cardX + cardW - 40} ${cardY + 24}) rotate(9)"><circle r="78" fill="${primary}"/><text y="-8" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="29" fill="#fff">Save</text><text y="38" text-anchor="middle" font-family="${HEAD_FONT}" font-weight="800" font-size="50" fill="#fff">₹${Math.round(saving)}</text></g>` : ''}`
      : (photo && body.lines.length ? `<rect x="${(hasChar ? 552 : 90) - 34}" y="${stageTop + stageH * 0.3 - body.size - 30}" width="${W - (hasChar ? 552 : 90) - 22}" height="${body.lines.length * body.size * 1.35 + 62}" rx="30" fill="#1A0D06" opacity=".72"/>` : '') + textBlock(body.lines, hasChar ? 552 : 90, stageTop + stageH * 0.3, body.size, 1.35, `font-family="${FONT}" font-weight="600" fill="${ink.body}"`)
  }
  <rect x="0" y="${ctaY}" width="${W}" height="${d.kind === 'post' ? ctaH : H - ctaY}" fill="${primary}"/>
  <text x="${left}" y="${ctaY + (areas ? 68 : 94)}" font-family="${HEAD_FONT}" font-weight="800" font-size="54" fill="#fff">${escapeXml(fitLines(d.cta, 936, [54], 1).lines[0] || '')}</text>
  ${areas ? `<text x="${left}" y="${ctaY + 116}" font-family="${FONT}" font-weight="600" font-size="32" fill="#FFF1DE">${escapeXml(areas)}</text>` : ''}
</svg>`;
}

/** Renders to JPEG, the only still format Instagram accepts. */
export async function renderStill(d: StillDesign, outFile: string): Promise<void> {
  const base = outFile.replace(/\.jpg$/, '');
  const temp = [`${base}.svg`, `${base}-product.png`];
  try {
    const productPng = d.productImageFile ? await toPng(d.productImageFile, temp[1]).catch(() => undefined) : undefined;
    fs.writeFileSync(temp[0], buildStillSvg(d, productPng), 'utf-8');
    await execFileAsync('ffmpeg', ['-y', '-loglevel', 'error', '-i', temp[0], '-frames:v', '1', '-vf', 'format=yuvj420p', '-q:v', '2', outFile]);
  } finally {
    temp.forEach((f) => fs.rmSync(path.resolve(f), { force: true }));
  }
}
