// Explains a feature of the app inside a cartoon: the real screens fill the picture, a finger does the taps,
// and the person who tells the story stays visible in a small round window. One demo is one scene of the film.
// The screens are real pictures from films/app-screens. Positions are pixels on a screen of 1080 x 2280.
import { back, clamp, glide, lerp } from '../engine/stage.js';

const W = 1080, H = 2280, INK = '#26161c', TOP = 456, LOW = 1424, glass = document.createElement('canvas');
/*
 * A demo: screens [seconds or part, name, how it arrives], view [when, middle x, middle y, zoom], taps [when, x, y].
 * Times from 0 to 1 are parts of the scene, so they follow the voice however long it is. stay: seconds to read after the last word.
 */
export const DEMOS = {
  'list-open': { stay: 0.75, shows: 'Home, then tap "Shopping list"', enter: true, screens: [[0, 'list-home'], [0.6, 'list-empty', 'push']], taps: [[0.55, 285, 1366]], view: [[0, 540, 1560, 0.8], [0.3, 420, 1400, 1.02], [0.58, 420, 1400, 1.02], [0.7, 540, 690, 0.88]] },
  'list-write': { stay: 1.5, shows: 'Type the list, or speak it', screens: [[0, 'list-empty'], [0.04, 'list-typed', 'type'], [0.5, 'list-speak', 'sheet']], taps: [[0.44, 942, 410]], view: [[0, 540, 690, 0.88], [0.2, 540, 640, 0.96], [0.48, 540, 640, 0.96], [0.62, 540, 1210, 0.82], [1, 540, 1420, 0.84]] },
  'list-found': { stay: 1.15, shows: 'Every item with photo and price', screens: [[0, 'list-found', 'rows']], taps: [], view: [[0, 540, 980, 0.92], [0.25, 540, 1000, 0.92], [0.9, 540, 1500, 0.95]], note: true },
  'list-add': { stay: 1.15, shows: 'One button to the basket', screens: [[0, 'list-found'], [0.46, 'list-added', 'cut']], taps: [[0.4, 430, 2128]], view: [[0, 540, 1500, 0.95], [0.3, 500, 1830, 1.0], [0.5, 500, 1830, 1.0], [0.74, 540, 1700, 0.86]], note: true },
  'list-again': { stay: 0.9, shows: 'Use the same list again', enter: true, screens: [[0, 'list-added'], [0.62, 'list-found', 'cut']], taps: [[0.55, 430, 2128]], view: [[0, 540, 1620, 0.86], [0.36, 500, 1850, 1.02], [0.66, 500, 1850, 1.02], [0.95, 540, 1500, 0.9]], note: true },
  parchi: { stay: 0.7, shows: 'A handwritten shopping slip', screens: [], taps: [], view: [] },
};
const NOTE = 'Daam badal sakte hain. Aaj ka daam app mein dekhein.', ROWS = [790, 1067, 1344, 1621, 1898], SPOKEN = [[1336, 1500], [1516, 1684], [1696, 1866], [1876, 2050]], SLIP = ['तूर दाल  1 किलो', 'जीरा  100 ग्राम', 'बादाम  250 ग्राम', 'आटा  5 किलो', 'गुड़  500 ग्राम'];
const HAND = new Path2D('M108 40 Q108 14 130 14 Q152 14 152 40 L152 120 Q170 104 186 118 Q206 104 216 128 Q238 122 236 150 L230 210 Q222 250 180 250 L140 250 Q112 248 96 216 L58 156 Q48 134 70 130 Q88 130 108 158Z');

export async function loadDemos(kinds) {
  const names = new Set(kinds.flatMap((k) => DEMOS[k].screens.map((s) => s[1])));
  return Object.fromEntries(await Promise.all([...names].map(async (n) => { const p = new Image(); p.src = `../app-screens/${n}.png`; await p.decode(); return [n, p]; })));
}
/** When the taps of a scene are heard, in seconds from its start. */
export const tapTimes = (kind, D) => DEMOS[kind].taps.map(([at]) => at * D);

/** Draws one moment. o: { kind, u: seconds since the scene began, D: its length, head: where the speaker's head is in the picture, picture: the 3D picture } */
export function drawDemo(c, pics, o, w, h) {
  const demo = DEMOS[o.kind], k = o.u / o.D, q = w / 1080, face = document.createElement('canvas'); face.width = face.height = 300;
  { const r = 215 * q, f = face.getContext('2d'); f.drawImage(o.picture, o.head[0] - r, o.head[1] - r * 0.9, r * 2, r * 2, 0, 0, 300, 300); }
  c.save(); c.filter = `blur(${16 * q}px) brightness(.8) saturate(1.1)`; c.drawImage(o.picture, -40 * q, -70 * q, w + 80 * q, h + 140 * q); c.restore();
  c.save(); c.scale(q, q);
  if (o.kind === 'parchi') slip(c, o.u, k);
  else { // The phone is seen through a soft window, so the title above it and the spoken words below stay easy to read.
    if (glass.width !== w || glass.height !== h) { glass.width = w; glass.height = h; } const g = glass.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.setTransform(q, 0, 0, q, 0, 0); phone(g, pics, demo, o.u, k, o.D);
    g.globalCompositeOperation = 'destination-in'; const m = g.createLinearGradient(0, TOP, 0, LOW); m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(0.045, '#000'); m.addColorStop(0.93, '#000'); m.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = m; g.fillRect(0, 0, W, 1920); g.globalCompositeOperation = 'source-over';
    c.drawImage(glass, 0, 0, W, 1920); c.save(); aim(c, demo, o.u, k, o.D, (z) => demo.taps.forEach(([t, x, y]) => tap(c, o.u - t * o.D, x, y, 1 / z))); c.restore(); // the hand is in front of the window
  }
  if (demo.note) { c.font = "600 34px 'Mukta','Baloo 2'"; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = 9; c.strokeStyle = INK; c.strokeText(NOTE, W / 2, 1590); c.fillStyle = '#fff4e2'; c.fillText(NOTE, W / 2, 1590); }
  // The person who is talking.
  const r = 118, x = 150, y = 1300, pop = demo.enter || o.kind === 'parchi' ? back((o.u - 0.12) / 0.32) : 1; c.translate(x, y); c.scale(pop, pop); c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 26; c.shadowOffsetY = 8; c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, r + 9, 0, 7); c.fill(); c.shadowColor = 'transparent'; c.save(); c.beginPath(); c.arc(0, 0, r, 0, 7); c.clip(); c.drawImage(face, -r, -r, r * 2, r * 2); c.restore(); c.strokeStyle = '#ea580c'; c.lineWidth = 7; c.beginPath(); c.arc(0, 0, r + 5, 0, 7); c.stroke();
  c.restore();
}

/** Moves the picture to the part of the screen that matters now. */
function aim(c, demo, u, k, D, draw) {
  let a = demo.view[0], b = a; for (const v of demo.view) if (v[0] <= k) a = v; else { b = v; break; } if (b[0] <= a[0]) b = a; const e = b === a ? 0 : glide((k - a[0]) / (b[0] - a[0])), cx = lerp(a[1], b[1], e), cy = lerp(a[2], b[2], e), z = lerp(a[3], b[3], e);
  const rise = demo.enter ? 1 - back(u / 0.45) : 0, press = demo.taps.reduce((m, [t]) => Math.max(m, Math.sin(clamp((u - t * D) / 0.22) * Math.PI)), 0);
  c.translate(W / 2, 935 + rise * 1500); c.rotate(Math.sin(u * 0.9) * 0.007 + rise * 0.12); c.scale(z * (1 - press * 0.012), z * (1 - press * 0.012)); c.translate(-cx, -cy); draw(z);
}

function phone(c, pics, demo, u, k, D) { c.save(); aim(c, demo, u, k, D, () => {
  c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = 70; c.shadowOffsetY = 26; c.fillStyle = '#17171d'; c.beginPath(); c.roundRect(-34, -34, W + 68, H + 68, 124); c.fill(); c.shadowColor = 'transparent'; c.beginPath(); c.roundRect(0, 0, W, H, 92); c.clip();
  demo.screens.forEach(([t, name, how], i) => { const v = (k - t) * D; if (v < 0 && i) return; const next = demo.screens[i + 1]; if (next && (k - next[0]) * D > 0.4) return; arrive(c, pics[name], how, v, (k - t) / ((next ? next[0] : 1) - t)); });
}); c.restore(); }

/** Puts one screen on the glass the way the app itself does it. */
function arrive(c, p, how, v, part) {
  const full = () => c.drawImage(p, 0, 0, W, H);
  if (how === 'push') { const s = glide(v / 0.3); c.save(); c.translate((1 - s) * W, 0); full(); c.restore(); }
  else if (how === 'type') { // the words appear as they are typed
    full(); const n = clamp(part * 1.35), [x0, x1] = [112, 846]; c.fillStyle = '#fff'; const now = lerp(x0, x1, clamp(n / 0.9)); if (n < 0.9) { c.fillRect(now, 350, x1 - now + 6, 76); c.fillRect(x0 - 4, 403, 120, 78); c.fillStyle = '#ff6b00'; c.fillRect(now + 4, 362, 4, 52); }
  } else if (how === 'sheet') { // the sheet slides up, and each spoken item is added below the others
    const s = glide(v / 0.32), sh = p.height * (590 / 2340), hh = p.height; c.save(); c.globalAlpha = s; c.drawImage(p, 0, 0, p.width, sh, 0, 0, W, 590); c.restore(); c.save(); c.translate(0, (1 - s) * 1700); c.drawImage(p, 0, sh, p.width, hh - sh, 0, 590, W, 1750);
    c.fillStyle = '#fff4eb'; SPOKEN.forEach(([y0, y1], i) => { const at = 0.2 + i * 0.17; if (part < at) c.fillRect(30, y0 - 6, W - 60, y1 - y0 + 6); });
    for (let i = 0; i < 2; i++) { const a = (v * 0.9 + i * 0.5) % 1; c.strokeStyle = `rgba(255,107,0,${0.5 * (1 - a)})`; c.lineWidth = 8; c.beginPath(); c.arc(540, 903, 118 + a * 90, 0, 7); c.stroke(); } c.restore();
  } else if (how === 'rows') { // each line finds its product
    full(); ROWS.forEach((y, i) => { const at = 0.06 + i * 0.15, a = clamp((part - at) / 0.1); if (a < 1) { c.fillStyle = `rgba(255,243,233,${1 - a})`; c.fillRect(20, y - 138, W - 40, 268); } const on = clamp(1 - Math.abs(part - at - 0.12) / 0.11); if (on > 0) { c.strokeStyle = `rgba(234,88,12,${on})`; c.lineWidth = 10; c.beginPath(); c.roundRect(38, y - 126, W - 76, 246, 44); c.stroke(); } });
  } else full();
}

/** The same hand as in the other films: it comes in, touches the glass and leaves. */
function tap(c, v, x, y, unit) {
  if (v < -0.55 || v > 0.7) return; const near = glide((v + 0.55) / 0.5), away = glide((v - 0.22) / 0.4), a = clamp((v + 0.03) / 0.5);
  if (v > -0.03 && a < 1) { c.fillStyle = `rgba(96,46,14,${0.28 * (1 - a)})`; c.strokeStyle = `rgba(255,107,0,${1 - a})`; c.lineWidth = 9; c.beginPath(); c.arc(x, y, 50 + a * 110, 0, 7); c.fill(); c.stroke(); }
  c.save(); c.translate(x + (1 - near) * 420 + away * 460, y + (1 - near) * 620 + away * 640); const s = 1.7 * unit * (1 - 0.06 * Math.sin(clamp((v + 0.04) / 0.2) * Math.PI)); c.rotate(-0.25); c.scale(s, s); c.translate(-130, -20); c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 24; c.shadowOffsetY = 10; c.fillStyle = '#d9a070'; c.fill(HAND); c.shadowColor = 'transparent'; c.strokeStyle = INK; c.lineWidth = 9; c.lineJoin = 'round'; c.stroke(HAND); c.restore();
}

/** Dadi's slip, line by line. The last line gets the question the film answers at the end. */
function slip(c, u, k) {
  const s = back(u / 0.4), PW = 760, PH = 900; c.save(); c.translate(W / 2, 880 + (1 - s) * 700); c.rotate(-0.045 + Math.sin(u * 1.1) * 0.012); c.scale(0.98 + k * 0.06, 0.98 + k * 0.06); c.translate(-PW / 2, -PH / 2);
  c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 60; c.shadowOffsetY = 24; c.fillStyle = '#fff6dc'; c.beginPath(); c.moveTo(0, 14); for (let i = 0; i <= 19; i++) c.lineTo((i * PW) / 19, i % 2 ? 0 : 16); c.lineTo(PW, PH); c.lineTo(0, PH); c.closePath(); c.fill(); c.shadowColor = 'transparent'; c.strokeStyle = INK; c.lineWidth = 8; c.lineJoin = 'round'; c.stroke();
  c.lineWidth = 3; c.strokeStyle = 'rgba(70,110,190,.35)'; for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(24, 212 + i * 128); c.lineTo(PW - 24, 212 + i * 128); c.stroke(); } c.strokeStyle = 'rgba(214,60,60,.45)'; c.beginPath(); c.moveTo(96, 40); c.lineTo(96, PH - 20); c.stroke();
  c.fillStyle = '#233a86'; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; SLIP.forEach((t, i) => { const a = clamp((k - 0.04 - i * 0.05) / 0.06); if (a <= 0) return; c.save(); c.globalAlpha = a; c.translate(130, 194 + i * 128); c.rotate(-0.012 + (i % 3) * 0.008); c.font = "600 72px 'Baloo 2'"; c.fillText(t, 0, 0); c.restore(); });
  const g = glide((k - 0.66) / 0.14); if (g > 0) { c.strokeStyle = '#dc2626'; c.lineWidth = 11; c.lineCap = 'round'; c.beginPath(); c.ellipse(340, 682, 270, 66, -0.03, -2.6, -2.6 + g * 6.6); c.stroke(); const p = back((k - 0.76) / 0.08); if (p > 0) { c.fillStyle = '#dc2626'; c.font = `800 ${150 * p}px 'Baloo 2'`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('?', 676, 690); } }
  c.restore();
}
