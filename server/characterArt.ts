import type { CharacterLook, StudioCharacter } from './types.ts';

/** Drawn on a 600x800 canvas, waist-up. No ids or gradients, so it can be nested in any SVG. */
export const CHARACTER_VIEWBOX = { width: 600, height: 800 };

function shade(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const mix = (c: number) => Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount);
  const parts = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => mix(c).toString(16).padStart(2, '0'));
  return `#${parts.join('')}`;
}

function hairBack(look: CharacterLook): string {
  const h = look.hair;
  switch (look.hairStyle) {
    case 'long':
      return `<path d="M186 250 Q176 90 300 84 Q424 90 414 250 Q420 380 436 470 Q398 500 372 470 L228 470 Q202 500 164 470 Q180 380 186 250Z" fill="${h}"/>`;
    case 'bun':
      return `<circle cx="300" cy="92" r="50" fill="${h}"/><circle cx="300" cy="92" r="50" fill="${shade(h, 0.12)}" opacity=".35"/>
        <path d="M190 268 Q176 112 300 108 Q424 112 410 268 Q404 330 392 344 L208 344 Q196 330 190 268Z" fill="${h}"/>`;
    case 'dupatta':
      return `<path d="M158 520 Q146 92 300 74 Q454 92 442 520 L496 640 L104 640Z" fill="${shade(look.accent, -0.12)}"/>`;
    case 'curly':
      return [
        [206, 190, 46], [232, 134, 50], [292, 108, 54], [356, 128, 50], [394, 184, 46], [404, 244, 34], [196, 246, 34],
      ]
        .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${h}"/>`)
        .join('');
    default:
      return '';
  }
}

function hairFront(look: CharacterLook): string {
  const h = look.hair;
  const hi = shade(h, 0.18);
  switch (look.hairStyle) {
    case 'bald':
      return `<path d="M196 262 Q190 226 202 204 Q212 236 212 268Z M404 262 Q410 226 398 204 Q388 236 388 268Z" fill="${h}"/>`;
    case 'turban':
      return `<path d="M178 214 Q168 84 300 76 Q432 84 422 214 Q362 164 300 164 Q238 164 178 214Z" fill="${look.accent}"/>
        <path d="M180 206 Q250 116 412 134 M184 168 Q264 92 388 104 M236 188 Q316 134 420 178" fill="none" stroke="${shade(look.accent, -0.22)}" stroke-width="7" stroke-linecap="round"/>
        <path d="M284 118 L300 86 L316 118 L300 140Z" fill="${shade(look.accent, 0.55)}"/>`;
    case 'long':
    case 'bun':
      return `<path d="M194 254 Q190 122 300 118 Q410 122 406 254 Q392 186 302 160 Q212 186 194 254Z" fill="${h}"/>
        <path d="M300 122 L300 162" stroke="${hi}" stroke-width="5" stroke-linecap="round"/>`;
    case 'dupatta':
      return `<path d="M198 250 Q200 140 300 134 Q400 140 402 250 Q382 186 300 166 Q218 186 198 250Z" fill="${h}"/>
        <path d="M176 330 Q160 100 300 86 Q440 100 424 330 Q416 150 300 124 Q184 150 176 330Z" fill="${look.accent}"/>
        <path d="M184 318 Q176 122 300 106 Q424 122 416 318" fill="none" stroke="${shade(look.accent, 0.5)}" stroke-width="6"/>`;
    case 'curly':
      return `<path d="M194 246 Q184 116 300 112 Q416 116 406 246 Q386 190 344 200 Q306 172 266 198 Q216 190 194 246Z" fill="${h}"/>`;
    default:
      return `<path d="M192 250 Q180 110 306 102 Q424 104 408 250 Q400 204 380 184 Q318 196 252 170 Q214 196 192 250Z" fill="${h}"/>
        <path d="M242 138 Q306 108 372 142" fill="none" stroke="${hi}" stroke-width="7" stroke-linecap="round" opacity=".7"/>`;
  }
}

function outfit(look: CharacterLook): string {
  const o = look.outfit;
  const dark = shade(o, -0.18);
  const light = shade(o, 0.22);
  const a = look.accent;
  // Shoulders and torso, shared by every outfit.
  const body = `<path d="M92 800 Q86 610 146 556 Q196 520 254 508 L346 508 Q404 520 454 556 Q514 610 508 800Z" fill="${o}"/>`;
  const sleeves = `<path d="M150 640 Q142 720 148 800 M450 640 Q458 720 452 800" fill="none" stroke="${dark}" stroke-width="7" stroke-linecap="round"/>`;
  switch (look.outfitStyle) {
    case 'saree':
      return `<path d="M92 800 Q86 610 146 556 Q196 520 254 508 L346 508 Q404 520 454 556 Q514 610 508 800Z" fill="${a}"/>
        <path d="M236 512 Q300 580 364 512" fill="none" stroke="${shade(a, -0.25)}" stroke-width="6"/>
        <path d="M128 572 Q190 526 246 514 Q352 640 508 760 L508 800 L92 800 Q88 640 128 572Z" fill="${o}"/>
        <path d="M246 514 Q352 640 508 760" fill="none" stroke="${shade(o, 0.55)}" stroke-width="16"/>
        <path d="M170 566 Q250 700 384 800 M128 640 Q180 730 258 800" fill="none" stroke="${dark}" stroke-width="6" stroke-linecap="round"/>`;
    case 'apron':
      return `${body}${sleeves}
        <path d="M250 508 L300 556 L350 508 L336 502 L264 502Z" fill="${light}"/>
        <path d="M206 604 L394 604 L418 800 L182 800Z" fill="${a}"/>
        <path d="M212 606 L246 512 M388 606 L354 512" stroke="${a}" stroke-width="17" stroke-linecap="round"/>
        <rect x="246" y="690" width="108" height="74" rx="14" fill="${shade(a, -0.14)}"/>
        <path d="M246 710 L354 710" stroke="${shade(a, 0.4)}" stroke-width="5"/>`;
    case 'kurta':
      return `${body}${sleeves}
        <path d="M262 504 L300 540 L338 504 L346 512 L316 552 L316 700 L284 700 L284 552 L254 512Z" fill="${light}"/>
        <circle cx="300" cy="582" r="6" fill="${a}"/><circle cx="300" cy="622" r="6" fill="${a}"/><circle cx="300" cy="662" r="6" fill="${a}"/>`;
    case 'delivery':
      return `${body}${sleeves}
        <path d="M252 508 Q300 552 348 508 L354 520 Q300 574 246 520Z" fill="${dark}"/>
        <path d="M172 548 L214 800 M428 548 L386 800" stroke="${shade(a, -0.1)}" stroke-width="26"/>
        <path d="M108 690 L492 690" stroke="${shade(a, 0.35)}" stroke-width="20" opacity=".9"/>`;
    case 'tshirt':
      return `${body}${sleeves}<path d="M250 508 Q300 556 350 508 L358 518 Q300 578 242 518Z" fill="${light}"/>
        <circle cx="300" cy="678" r="42" fill="${a}"/><path d="M282 678 l12 14 l24 -28" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`;
    default:
      return `${body}${sleeves}
        <path d="M250 508 L300 566 L350 508 L380 526 L330 596 L300 566 L270 596 L220 526Z" fill="${light}"/>
        <path d="M300 566 L300 800" stroke="${dark}" stroke-width="5"/>
        <circle cx="300" cy="640" r="5" fill="${dark}"/><circle cx="300" cy="700" r="5" fill="${dark}"/>`;
  }
}

/** One raised, open hand: reads as "look at this" next to a product. */
function gestureArm(look: CharacterLook): string {
  const sleeve = look.outfitStyle === 'saree' ? look.accent : look.outfit;
  const s = look.skin;
  return `<path d="M450 584 Q520 640 512 706" fill="none" stroke="${shade(sleeve, -0.08)}" stroke-width="74" stroke-linecap="round"/>
    <path d="M512 700 Q536 640 528 580" fill="none" stroke="${s}" stroke-width="42" stroke-linecap="round"/>
    <path d="M500 566 Q496 512 512 500 Q524 496 526 520 Q528 478 542 478 Q556 480 552 522 Q562 492 574 498 Q584 506 572 546 Q566 590 536 598 Q508 598 500 566Z" fill="${s}"/>`;
}

export function buildCharacterSvg(
  character: Pick<StudioCharacter, 'look' | 'ageGroup' | 'gender'>,
  mouth: 'closed' | 'open'
): string {
  const { look, ageGroup, gender } = character;
  const skin = look.skin;
  const blush = shade(skin, -0.12);
  const line = shade(skin, -0.42);
  const child = ageGroup === 'child';
  const senior = ageGroup === 'senior';
  const eyeR = child ? 17 : 13;
  const lip = gender === 'female' ? '#C2414B' : shade(skin, -0.38);

  const mouthSvg =
    mouth === 'open'
      ? `<path d="M262 350 Q300 344 338 350 Q334 396 300 398 Q266 396 262 350Z" fill="#6B1F2A"/>
         <path d="M270 352 Q300 347 330 352 L326 363 Q300 359 274 363Z" fill="#fff"/>
         <path d="M278 386 Q300 372 322 386 Q312 397 300 397 Q288 397 278 386Z" fill="#E4717A"/>`
      : `<path d="M260 350 Q300 388 340 350" fill="none" stroke="${lip}" stroke-width="9" stroke-linecap="round"/>`;

  const eye = (cx: number) =>
    `<ellipse cx="${cx}" cy="262" rx="${eyeR + 9}" ry="${eyeR + 6}" fill="#fff"/><circle cx="${cx}" cy="264" r="${eyeR}" fill="#2B1B14"/><circle cx="${cx + 5}" cy="258" r="${child ? 6 : 4.5}" fill="#fff"/>
     ${gender === 'female' ? `<path d="M${cx - 24} 254 Q${cx} 232 ${cx + 24} 254" fill="none" stroke="#2B1B14" stroke-width="6" stroke-linecap="round"/>` : ''}`;

  const brow = senior ? shade(look.hair, -0.1) : shade(look.hair, 0.05);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800">
  <g transform="translate(0 34)">${hairBack(look)}</g>
  ${gestureArm(look)}
  <path d="M258 400 L342 400 L348 520 Q300 566 252 520Z" fill="${shade(skin, -0.1)}"/>
  ${outfit(look)}
  <g transform="translate(0 34)">
  <ellipse cx="190" cy="274" rx="21" ry="31" fill="${blush}"/><ellipse cx="410" cy="274" rx="21" ry="31" fill="${blush}"/>
  <path d="M194 246 Q194 134 300 132 Q406 134 406 246 Q408 344 370 396 Q336 436 300 436 Q264 436 230 396 Q192 344 194 246Z" fill="${skin}"/>
  <ellipse cx="230" cy="322" rx="25" ry="16" fill="#E8695F" opacity=".22"/><ellipse cx="370" cy="322" rx="25" ry="16" fill="#E8695F" opacity=".22"/>
  ${eye(250)}${eye(350)}
  <path d="M222 226 Q250 208 278 224 M322 224 Q350 208 378 226" fill="none" stroke="${brow}" stroke-width="${gender === 'male' ? 11 : 7}" stroke-linecap="round"/>
  <path d="M300 272 Q288 312 304 316" fill="none" stroke="${line}" stroke-width="6" stroke-linecap="round" opacity=".55"/>
  ${mouthSvg}
  ${look.moustache ? `<path d="M300 330 Q274 316 244 342 Q272 352 300 341 Q328 352 356 342 Q326 316 300 330Z" fill="${look.hair}"/>` : ''}
  ${senior ? `<path d="M218 306 q-8 14 0 26 M382 306 q8 14 0 26" fill="none" stroke="${line}" stroke-width="4" opacity=".4" stroke-linecap="round"/>` : ''}
  ${hairFront(look)}
  ${look.bindi ? '<circle cx="300" cy="206" r="9" fill="#C81E3A"/>' : ''}
  ${
    look.glasses
      ? `<g fill="#fff" fill-opacity=".16" stroke="#3B2A22" stroke-width="7"><circle cx="250" cy="264" r="38"/><circle cx="350" cy="264" r="38"/></g><path d="M288 260 Q300 252 312 260 M212 258 L194 252 M388 258 L406 252" fill="none" stroke="#3B2A22" stroke-width="7" stroke-linecap="round"/>`
      : ''
  }
  ${
    look.cap
      ? `<path d="M186 204 Q186 92 300 90 Q414 92 414 204Z" fill="${look.accent}"/><path d="M180 206 Q300 164 440 212 Q452 226 430 228 Q300 190 182 226 Q172 216 180 206Z" fill="${shade(look.accent, -0.2)}"/><circle cx="300" cy="142" r="24" fill="#fff"/><text x="300" y="154" text-anchor="middle" font-family="Mukta, DejaVu Sans" font-weight="800" font-size="34" fill="${look.accent}">B</text>`
      : ''
  }
  ${gender === 'female' ? `<circle cx="190" cy="312" r="9" fill="#F5C542"/><circle cx="410" cy="312" r="9" fill="#F5C542"/>` : ''}
  </g>
</svg>`;
}
