import { escapeXml, wrapTextLines } from './reelMotionEngine.ts';
import type { BrandSettings, ReelScene } from './types.ts';

/** The bright look shared by Autopilot reels, posts and stories. */
const FONT = 'Mukta, Noto Sans Devanagari, DejaVu Sans';
const HEAD_FONT = "'Baloo 2', Mukta, Noto Sans Devanagari, DejaVu Sans";

const PALETTES = [
  { from: '#FFF9F0', to: '#FFD6A3', glow: '#F97316', head: '#7C2D12', sub: '#A34A12' },
  { from: '#F2FAF7', to: '#B9E2D6', glow: '#0F766E', head: '#0F4A44', sub: '#1C6B62' },
  { from: '#FFF6DC', to: '#FFD166', glow: '#F59E0B', head: '#6B3410', sub: '#8A4B12' },
];
const palette = (index: number) => PALETTES[index % PALETTES.length];

/** Splits on words and shrinks the type until everything fits. Nothing is cut off. */
export function fitText(text: string, widthPx: number, sizes: number[], maxLines: number): { lines: string[]; size: number } {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return { lines: [], size: sizes[0] };
  for (const size of sizes) {
    const perLine = Math.floor(widthPx / (size * 0.53));
    const lines: string[] = [];
    for (const word of clean.split(' ')) {
      const last = lines[lines.length - 1];
      if (last !== undefined && `${last} ${word}`.length <= perLine) lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    if (lines.length <= maxLines && lines.every((l) => l.length <= perLine)) return { lines, size };
  }
  const size = sizes[sizes.length - 1];
  return { lines: wrapTextLines(clean, Math.floor(widthPx / (size * 0.53)), maxLines), size };
}

export const textLines = (lines: string[], x: number, y: number, size: number, gap: number, attrs: string) =>
  lines.map((l, i) => `<text x="${x}" y="${(y + i * size * gap).toFixed(1)}" font-size="${size}" ${attrs}>${escapeXml(l)}</text>`).join('');

export function buildKitBackground(w: number, h: number, index: number, isEndCard: boolean): string {
  const p = palette(index);
  const [from, to] = isEndCard ? ['#FB8B32', '#EA580C'] : [p.from, p.to];
  // Drawn a little larger than the frame, so the slow camera drift never shows an edge.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(w * 1.14)}" height="${Math.round(h * 1.14)}" viewBox="0 0 1232 2188">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>
    <radialGradient id="s" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${isEndCard ? '#FFD9A0' : p.glow}" stop-opacity=".5"/><stop offset="1" stop-color="${isEndCard ? '#FFD9A0' : p.glow}" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="1232" height="2188" fill="url(#g)"/>
  <circle cx="616" cy="1520" r="820" fill="url(#s)"/>
  <circle cx="1130" cy="210" r="250" fill="${isEndCard ? '#fff' : p.glow}" opacity=".13"/>
  <circle cx="70" cy="980" r="150" fill="${isEndCard ? '#fff' : p.glow}" opacity=".09"/>
</svg>`;
}

export function buildKitText(w: number, h: number, scene: ReelScene, brand: BrandSettings, index: number): string {
  const onPlate = Boolean(scene.plate?.image || scene.plate?.clip);
  const p = onPlate ? { head: '#FFFFFF', sub: '#FFE3B8' } : palette(index);
  const head = fitText(scene.overlayText, 936, [138, 122, 108, 94, 82], 2);
  const sub = fitText(scene.subText, 936, [56, 50, 44], 2);
  const headY = 330 + head.size * 0.3;
  const subY = headY + (head.lines.length - 1) * head.size * 1.0 + sub.size + 34;
  const shadow = onPlate ? 'stroke="#1A0D06" stroke-opacity=".35" stroke-width="6" paint-order="stroke"' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1080 1920">
  ${
    onPlate
      ? `<defs><linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1A0D06" stop-opacity=".8"/><stop offset=".62" stop-color="#1A0D06" stop-opacity=".48"/><stop offset="1" stop-color="#1A0D06" stop-opacity="0"/></linearGradient><linearGradient id="b" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#1A0D06" stop-opacity=".6"/><stop offset="1" stop-color="#1A0D06" stop-opacity="0"/></linearGradient></defs><rect width="1080" height="820" fill="url(#t)"/><rect y="1380" width="1080" height="540" fill="url(#b)"/>`
      : ''
  }
  <rect x="72" y="120" width="68" height="68" rx="19" fill="${brand.primaryColor || '#F97316'}"/>
  <text x="106" y="170" text-anchor="middle" font-family="${HEAD_FONT}" font-weight="800" font-size="44" fill="#fff">${escapeXml((brand.logoText || brand.storeName).slice(0, 1))}</text>
  <text x="162" y="167" font-family="${FONT}" font-weight="700" font-size="38" fill="${onPlate ? '#fff' : '#3B2417'}">${escapeXml(brand.storeName)}</text>
  ${textLines(head.lines, 72, headY, head.size, 1.0, `font-family="${HEAD_FONT}" font-weight="800" fill="${p.head}" ${shadow}`)}
  ${textLines(sub.lines, 72, subY, sub.size, 1.2, `font-family="${FONT}" font-weight="700" fill="${p.sub}" ${shadow}`)}
</svg>`;
}

export function buildKitEndCard(w: number, h: number, cta: string, brand: BrandSettings): string {
  const head = fitText(cta, 900, [142, 124, 108, 94], 2);
  const contact = brand.customerOrderingUrl ? brand.customerOrderingUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')
    : brand.whatsappNumber ? `WhatsApp ${brand.whatsappNumber}` : '';
  const areas = brand.serviceableAreas.slice(0, 4).join('  ·  ');
  const headY = 420;
  const nameY = headY + (head.lines.length - 1) * head.size + 100;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 1080 1920">
  <rect x="478" y="150" width="124" height="124" rx="36" fill="#fff"/>
  <text x="540" y="242" text-anchor="middle" font-family="${HEAD_FONT}" font-weight="800" font-size="84" fill="#EA580C">${escapeXml((brand.logoText || brand.storeName).slice(0, 1))}</text>
  ${textLines(head.lines, 540, headY, head.size, 1.0, `text-anchor="middle" font-family="${HEAD_FONT}" font-weight="800" fill="#fff"`)}
  <text x="540" y="${nameY}" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="50" fill="#FFF3E2">${escapeXml(brand.storeName)}</text>
  ${areas ? `<text x="540" y="${nameY + 62}" text-anchor="middle" font-family="${FONT}" font-weight="600" font-size="38" fill="#FFE6C7">${escapeXml(areas)}</text>` : ''}
  ${contact ? `<rect x="190" y="${nameY + 100}" width="700" height="88" rx="28" fill="#fff"/><text x="540" y="${nameY + 158}" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="42" fill="#C2410C">${escapeXml(contact.slice(0, 34))}</text>` : ''}
</svg>`;
}
