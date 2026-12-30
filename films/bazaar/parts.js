// Building blocks of a North Indian bazaar: arches, windows, balconies, domes, lights, sacks, packets.
import * as THREE from 'three';
import { box, chance, cyl, extrude, lathe, orb, plane, ring } from '../engine/cine/kit.js';

/** A box that stands on y. */
export const block = (b, mat, w, h, d, x, y, z, o = {}) => b.add(mat, box(w, h, d, o.bevel ?? 0.014), x, y + h / 2, z, o);
/** A round bar between two points. */
export function bar(b, mat, a, c, r0, r1 = r0, o = {}, seg = 8) {
  const A = new THREE.Vector3(...a), C = new THREE.Vector3(...c), d = C.clone().sub(A), len = d.length() || 1e-4, q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(len)), m = A.add(C).multiplyScalar(0.5);
  return b.add(mat, cyl(+r1.toFixed(3), +r0.toFixed(3), 1, seg), m.x, m.y, m.z, { ...o, q, s: [1, len, 1] });
}

/** The outline of a pointed arch, plain or with cusps. */
export function archLine(P, cx, y0, w, h, cusps = 0) {
  const rise = w * 0.62, spring = h - rise, n = cusps ? cusps * 8 : 22; P.moveTo(cx - w / 2, y0); P.lineTo(cx - w / 2, y0 + spring);
  for (let i = 0; i <= n; i++) { const a = Math.PI * (1 - i / n), k = cusps ? 1 - 0.13 * Math.abs(Math.cos((a * cusps))) ** 3 : 1, c = Math.cos(a), s = Math.sin(a); P.lineTo(cx + (c * w * k) / 2, y0 + spring + rise * k * (s * 0.86 + 0.14 * (1 - Math.abs(c)) ** 3)); }
  P.lineTo(cx + w / 2, y0); P.lineTo(cx - w / 2, y0); return P;
}
const rect = (P, x, y, w, h) => { P.moveTo(x, y); P.lineTo(x + w, y); P.lineTo(x + w, y + h); P.lineTo(x, y + h); P.lineTo(x, y); return P; };
/** A wall with real openings. The front face is at z = 0. */
export function wall(b, mat, w, h, d, holes, x, y, z, o = {}) {
  const s = rect(new THREE.Shape(), -w / 2, 0, w, h); for (const q of holes) s.holes.push(q.arch ? archLine(new THREE.Path(), q.x, q.y, q.w, q.h, q.cusps) : rect(new THREE.Path(), q.x - q.w / 2, q.y, q.w, q.h));
  const g = extrude(s, d); g.translate(0, 0, -d); return b.add(mat, g, x, y, z, o);
}
/** A raised frame that follows an arch. */
export function archFrame(b, mat, x, y, z, w, h, t = 0.09, depth = 0.07, cusps = 0, o = {}) { const s = archLine(new THREE.Shape(), 0, 0, w + t * 2, h + t * 1.3); s.holes.push(archLine(new THREE.Path(), 0, 0, w, h, cusps)); return b.add(mat, extrude(s, depth, 0.012), x, y, z, o); }

export function cornice(b, mat, w, x, y, z, o = {}) {
  block(b, mat, w + 0.1, 0.09, 0.16, x, y, z, o); block(b, mat, w + 0.26, 0.08, 0.3, x, y + 0.09, z + 0.03, o); block(b, mat, w + 0.44, 0.1, 0.44, x, y + 0.17, z + 0.06, { ...o, bevel: 0.03 });
  const n = Math.floor(w / 0.24); for (let i = 0; i <= n; i++) block(b, mat, 0.09, 0.13, 0.13, x - w / 2 + (i * w) / n, y - 0.08, z + 0.07, { ...o, bevel: 0 });
}
const post = [[0.10, 0], [0.10, 0.05], [0.07, 0.08], [0.062, 0.14], [0.055, 0.5], [0.05, 0.84], [0.062, 0.87], [0.085, 0.91], [0.075, 0.94], [0.11, 0.97], [0.11, 1]];
/** A turned column with base and capital, 1 m profile stretched to height h. */
export const column = (b, mat, x, y, z, h, r = 1, o = {}) => { b.add(mat, lathe(post, 14), x, y, z, { ...o, s: [r, h, r] }); block(b, mat, 0.25 * r, 0.05, 0.25 * r, x, y + h, z, o); block(b, mat, 0.27 * r, 0.06, 0.27 * r, x, y - 0.01, z, o); };
const spindle = [[0.05, 0], [0.05, 0.05], [0.025, 0.1], [0.05, 0.3], [0.052, 0.4], [0.026, 0.62], [0.03, 0.85], [0.05, 0.92], [0.05, 1]];
export function railing(b, mat, x0, x1, y, z, h = 0.75, o = {}, step = 0.17) { const w = x1 - x0, n = Math.max(1, Math.round(w / step)); for (let i = 0; i <= n; i++) b.add(mat, lathe(spindle, 8), x0 + (i * w) / n, y + 0.06, z, { ...o, s: [1, h - 0.12, 1] }); block(b, mat, w + 0.12, 0.07, 0.15, (x0 + x1) / 2, y + h - 0.07, z, o); block(b, mat, w + 0.1, 0.06, 0.13, (x0 + x1) / 2, y, z, o); }

/** A small domed kiosk for a roof corner. */
export function chhatri(b, x, y, z, r, dome, trim, o = {}) {
  b.at(x, y, z, 0, () => {
    b.add('stone', cyl(1.18, 1.26, 0.12, 8), 0, 0.06 * r, 0, { ...o, c: trim, s: r }); const H = 1.35 * r; for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + 0.52; column(b, 'stone', Math.cos(a) * 0.86 * r, 0.12 * r, Math.sin(a) * 0.86 * r, H, 0.9 * r, { ...o, c: trim }); }
    b.add('stone', cyl(1.02, 1.02, 0.14, 24), 0, H + 0.24 * r, 0, { ...o, c: trim, s: r }); b.add('plaster', lathe([[0.9, 0.1], [1.42, 0.0], [1.46, 0.03], [1.0, 0.24], [0.98, 0.3]], 24), 0, H + 0.26 * r, 0, { ...o, c: trim, s: r });
    b.add('enamel', lathe([[0.9, 0], [0.94, 0.12], [1.0, 0.32], [0.98, 0.52], [0.84, 0.78], [0.58, 1.0], [0.3, 1.14], [0.12, 1.24], [0.07, 1.32]], 32, 16, 0.07), 0, H + 0.52 * r, 0, { ...o, c: dome, s: r }); finial(b, 0, H + 1.8 * r, 0, r, o);
  });
}
export const finial = (b, x, y, z, r, o = {}) => b.add('gold', lathe([[0.16, 0], [0.17, 0.03], [0.05, 0.08], [0.1, 0.16], [0.11, 0.2], [0.04, 0.27], [0.075, 0.34], [0.03, 0.41], [0.045, 0.46], [0.008, 0.66]], 14), x, y, z, { ...o, c: '#ffc95e', s: r });

/** A louvred shutter leaf hinged on its left edge. */
function leaf(b, w, h, color, o) { for (const x of [0.03, w - 0.03]) block(b, 'enamel', 0.055, h, 0.035, x, 0, 0, { ...o, c: color, bevel: 0 }); for (const y of [0, h / 2 - 0.03, h - 0.06]) block(b, 'enamel', w, 0.06, 0.035, w / 2, y, 0, { ...o, c: color, bevel: 0 }); const n = Math.floor(h / 0.085); for (let i = 1; i < n; i++) b.add('enamel', box(w - 0.09, 0.075, 0.012), w / 2, (i * h) / n, 0, { ...o, c: color, r: [0.6, 0, 0] }); }
/** Arched window: frame, glowing room behind, curtains, bars and open shutters. */
export function archWindow(b, x, y, w, h, o = {}) {
  const e = o.life || {}, trim = o.trim || '#fff1d8', on = o.on || 0; archFrame(b, 'stone', x, y, 0.01, w, h, 0.1, 0.075, o.cusps || 0, { ...e, c: trim }); block(b, 'stone', w + 0.42, 0.1, 0.26, x, y - 0.1, 0.08, { ...e, c: trim }); for (const k of [-1, 1]) block(b, 'stone', 0.1, 0.18, 0.18, x + k * w * 0.42, y - 0.28, 0.06, { ...e, c: trim });
  b.add('pane', plane(w + 0.1, h + 0.1), x, y + h / 2, -0.24, { ...e, c: o.light || '#ffb14e', glow: [o.bright ?? 1.5, on], uv: 'own' });
  if (o.curtain) for (const k of [-1, 1]) b.add('sheet', plane(w * 0.34, h * 0.98, 6, 1), x + k * w * 0.35, y + h * 0.49, -0.19, { ...e, c: o.curtain, glow: [0.32, on] });
  for (let i = 1; i < 5; i++) bar(b, 'enamel', [x - w / 2 + (i * w) / 5, y, -0.1], [x - w / 2 + (i * w) / 5, y + h * 0.93, -0.1], 0.012, 0.012, { ...e, c: '#3a2d2a' }, 6); for (const k of [0.3, 0.62]) block(b, 'enamel', w, 0.03, 0.03, x, y + h * k, -0.1, { ...e, c: '#3a2d2a', bevel: 0 });
  if (o.shutter) for (const k of [-1, 1]) b.at(x + (k * w) / 2, y + 0.02, 0.06, k > 0 ? -(o.open ?? 0.55) : Math.PI + (o.open ?? 0.55), () => leaf(b, w * 0.5, h * 0.66, o.shutter, e));
}

/** A cable with bulbs, garland flowers or flags on it. */
export const sag = (a, c, drop, k) => [a[0] + (c[0] - a[0]) * k, a[1] + (c[1] - a[1]) * k - drop * 4 * k * (1 - k), a[2] + (c[2] - a[2]) * k];
export function cable(b, a, c, drop, r = 0.008, o = {}, seg = 14) { for (let i = 0; i < seg; i++) bar(b, 'plain', sag(a, c, drop, i / seg), sag(a, c, drop, (i + 1) / seg), r, r, { c: '#1d1a20', ...o }, 5); }
const BULBS = ['#ffb648', '#ff9d3a', '#ffd27a', '#ffb648', '#ffc25e'];
export function stringLights(b, a, c, drop, n, on, o = {}) { cable(b, a, c, drop, 0.007, o); const many = o.colors || BULBS; for (let i = 0; i < n; i++) { const [x, y, z] = sag(a, c, drop, (i + 0.5) / n), t = on + i * (o.step ?? 0.02); b.add('plain', cyl(0.018, 0.022, 0.05, 6), x, y - 0.03, z, { ...o, c: '#22201f' }); b.add('bulb', orb(0.042, 8, 6), x, y - 0.09, z, { ...o, c: many[i % many.length], glow: [o.bright ?? 5, t], sway: [i, 0.05, 1.6, 0], pivot: [x, y, z] }); } }
export function garland(b, a, c, drop, n, o = {}) { const r = chance(n * 31 + 7); for (let i = 0; i < n; i++) { const [x, y, z] = sag(a, c, drop, (i + 0.5) / n), k = 0.8 + r() * 0.45; b.add('leaf', orb(0.062, 8, 6), x + (r() - 0.5) * 0.02, y, z + (r() - 0.5) * 0.02, { c: i % 5 === 4 ? '#ffd23c' : r() < 0.5 ? '#ff8a12' : '#f8700c', vary: 0.14, s: [k, k * 0.86, k], r: [r() * 3, r() * 3, 0], ...o }); } }
export function flags(b, a, c, drop, n, o = {}) { cable(b, a, c, drop, 0.006, o); const cols = ['#e63f5b', '#ffb52e', '#1fa39a', '#fff4e2', '#f0701e', '#7a4fb0']; for (let i = 0; i < n; i++) { const p = sag(a, c, drop, (i + 0.5) / n), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.13, 0, 0, 0.13, 0, 0, 0, -0.3, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2)); b.add('sheet', g, p[0], p[1], p[2], { ...o, c: cols[i % cols.length], sway: [i * 1.3, 0.22, 2.4, 0], pivot: p }); } }

export function sack(b, x, z, y, r, fill, o = {}) { b.at(x, y, z, o.ry || 0, () => { b.add('jute', lathe([[0.02, 0], [0.8, 0.02], [0.98, 0.2], [1.0, 0.55], [0.92, 0.95], [0.95, 1.05], [1.04, 1.1], [1.04, 1.2], [0.94, 1.22], [0.86, 1.12]], 20, 9, 0.035), 0, 0, 0, { ...o, c: '#dcbf8c', s: [r, r * 1.05, r] }); b.add('grain', lathe([[0.9, 0], [0.6, 0.2], [0.25, 0.36], [0.02, 0.4]], 18), 0, r * 1.12, 0, { ...o, c: fill, s: [r, r, r] }); }); }
export function crate(b, x, y, z, w, h, d, ry, o = {}) { b.at(x, y, z, ry, () => { const c = o.c || '#c99a63'; for (const k of [-1, 1]) for (let i = 0; i < 3; i++) { block(b, 'wood', w, h / 3 - 0.02, 0.016, 0, (i * h) / 3, (k * d) / 2, { ...o, c, vary: 0.12, turn: true, bevel: 0 }); block(b, 'wood', 0.016, h / 3 - 0.02, d, (k * w) / 2, (i * h) / 3, 0, { ...o, c, vary: 0.12, turn: true, bevel: 0 }); } block(b, 'wood', w, 0.02, d, 0, 0, 0, { ...o, c, bevel: 0 }); for (const i of [-1, 1]) for (const k of [-1, 1]) block(b, 'wood', 0.04, h, 0.04, (i * w) / 2, 0, (k * d) / 2, { ...o, c, bevel: 0 }); }); }
export function jar(b, x, y, z, r, h, fill, o = {}) { b.add('gloss', lathe([[0.02, 0], [0.92, 0.01], [1, 0.08], [1, 0.74], [0.8, 0.86], [0.78, 0.9]], 16), x, y, z, { ...o, c: fill, s: [r, h, r] }); b.add('gloss', cyl(0.84, 0.84, 0.16, 16), x, y + h * 0.95, z, { ...o, c: o.lid || '#d0342c', s: [r, h, r] }); }
export function umbrella(b, x, y, z, r, color, o = {}) { b.at(x, y, z, 0, () => { const g = lathe([[0.02, 0.36], [0.3, 0.32], [0.62, 0.2], [0.86, 0.06], [1, -0.05]], 16, 8, 0.07); b.add('sheet', g, 0, 0, 0, { ...o, c: color, s: r }); bar(b, 'steel', [0, -0.95, 0], [0, 0.42 * r, 0], 0.012, 0.012, { ...o, c: '#c9ccd2' }, 6); }); }
export function tank(b, x, y, z, r, o = {}) { b.add('smooth', lathe([[0.02, 0], [1, 0], [1, 0.3], [0.96, 0.34], [1, 0.38], [1, 0.8], [0.96, 0.84], [1, 0.88], [1, 1.35], [0.9, 1.55], [0.42, 1.7], [0.4, 1.84], [0.02, 1.86]], 26), x, y, z, { ...o, c: '#1b1c22', s: r }); }
export { ring };
