// Who is in the bazaar, and where they stand. The same places are filled three times: dry, in the rain, and at night.
import { bar, umbrella } from './parts.js';
import { box, chance, cyl, lathe, orb, ring } from '../engine/cine/kit.js';
import { person, someone } from './people.js';

const PI = Math.PI;
// [x, z, facing, pose, extra]
const PLACES = [
  [-1.75, 1.05, PI - 0.25, 'idle', { y: 0.3, bag: '#d8a13a' }], [0.95, 1.15, PI + 0.35, 'point', { y: 0.3 }], [-2.35, 2.9, 0.9, 'chat'], [-1.75, 3.25, -1.9, 'back'], [-2.9, 3.7, 1.7, 'idle', { bag: '#4f8f5a' }],
  [2.1, 3.0, -0.7, 'chat'], [2.7, 2.5, -1.5, 'idle'], [1.55, 2.6, 0.7, 'phone'], [2.05, 5.6, 1.35, 'cup'], [2.25, 6.35, 1.9, 'chat'], [-2.55, 4.2, 0.6, 'idle', { kid: 1 }], [-2.3, 7.0, 2.4, 'cheer', { kid: 1 }], [-3.3, 6.7, 0.8, 'idle', { bag: '#c94f4f' }],
  [-1.0, 4.4, 2.7, 'idle', { bag: '#e9d6a8' }], [1.0, 4.3, 3.4, 'back'], [-3.5, 4.7, 1.2, 'chat'], [-4.0, 2.6, 0.7, 'idle'], [3.5, 3.9, -1.0, 'idle'], [-2.6, 8.4, 0.5, 'phone'], [2.6, 8.6, -0.6, 'chat'], [2.95, 9.2, -2.2, 'idle', { bag: '#5a86b8' }], [-3.0, 9.4, 2.2, 'chat'],
];
const COLORS = ['#e63f5b', '#ffb52e', '#1fa39a', '#f26a14', '#5d6fd6', '#e86aa6', '#7bbf3f', '#ffd84d'];

/** life: { born, gone }, wet: umbrellas open from this moment */
export function crowd(b, life, { seed = 1, wet = 0, stagger = 0 } = {}) {
  PLACES.forEach(([x, z, ry, pose, extra = {}], i) => {
    const r = chance(500 + i * 13), o = someone(r, { seed: 40 + i, ...extra }); if (extra.kid) Object.assign(o, { kind: 'kid', h: 1.08 + (i % 2) * 0.12, top: ['#ff5d73', '#3bb7ff'][i % 2], bottom: '#33415c', hat: null, moustache: false, veil: false });
    const born = life.born < 0 ? life.born : life.born + (stagger ? r() * stagger : 0), hold = wet && r() < 0.82 && !extra.kid; Object.assign(o, { born, gone: life.gone, pose: hold ? 'umbrella' : wet && pose === 'cup' ? 'cup' : pose, umbrella: COLORS[(i * 3 + seed) % COLORS.length], open: hold ? wet + r() * 0.75 : 0, span: r.in(0.33, 0.4) });
    person(b, x, z, ry, o);
  });
  // The tea seller, and neighbours looking on from above
  person(b, 3.55, 4.75, -0.75, { ...life, seed: 71, kind: 'kurta', h: 1.68, top: '#e9e3d2', bottom: '#5b6a86', pose: 'carry', moustache: 1, hat: 'topi', hatColor: '#d9364e' });
  person(b, -0.02, 0.5, 0.05, { ...life, y: 4.88, seed: 72, kind: 'saree', h: 1.5, top: '#1f9c8a', blouse: '#ffc23a', drape: '#ffc23a', pose: 'wave' }); person(b, 1.75, -0.55, -0.2, { ...life, y: 7.78, seed: 74, kind: 'kid', h: 1.2, top: '#ffb52e', bottom: '#33415c', pose: 'cheer' });
  b.at(-6.1, 0, 1.5, 0.3, () => { person(b, 1.6, 0.5, -0.3, { ...life, y: 3.64, seed: 75, kind: 'suit', h: 1.56, top: '#7a4fb0', bottom: '#ffd166', drape: '#ffd166', pose: 'idle' }); person(b, 0.7, 0.45, 0.25, { ...life, y: 3.64, seed: 76, kind: 'kurta', h: 1.7, top: '#f4efe2', bottom: '#d8c9ab', pose: 'chat', grey: 1, moustache: 1, hat: 'turban', hatColor: '#f26a14' }); });
}
/** People crossing the lane while the film runs. */
export function walkers(b, from, life, near = true) {
  const W = (x, z, dx, dz, o) => person(b, x, z, Math.atan2(dx, dz), { ...life, ...o, walk: [dx, dz, from, 7.2] }); if (near) W(-3.6, 7.4, 0.95, -0.12, { seed: 81, kind: 'saree', h: 1.54, top: '#d9364e', drape: '#ffe08a', blouse: '#ffe08a', veil: 1, bag: '#d8a13a' }); W(3.4, 2.05, -0.8, 0.1, { seed: 82, kind: 'kurta', h: 1.7, top: '#6fb0c9', bottom: '#efe6d2', moustache: 1 }); W(-2.0, 13.6, 0.05, -0.9, { seed: 83, kind: 'shirt', h: 1.7, top: '#f0a92e', bottom: '#2f3b52', bag: '#6d8f4f' }); W(1.5, 0.9 + 6, -0.12, 0.85, { seed: 84, kind: 'suit', h: 1.55, top: '#3f9a6b', bottom: '#fff1c4', drape: '#fff1c4', bag: '#c94f4f' });
}
/** The shopkeeper behind the counter. */
export const bhaiya = (b, life, pose = 'namaste') => person(b, -0.32, -0.82, 0, { ...life, y: 0.31, seed: 91, kind: 'shirt', h: 1.72, skin: '#bd8354', top: '#fff0d6', bottom: '#5b4a3a', pose, moustache: 1, face: 1, short: true, extra: (q) => q.add('cloth', box(0.17, 0.33, 0.02), 0, 0.6, 0.083, { c: '#f26a14' }) });

/** The lane's most respected resident. In the rain she gets her own umbrella. */
export function cow(b, x, z, ry, born, wetFrom, wetTo) {
  b.at(x, 0, z, ry, () => b.with({ born }, () => {
    const W = '#f2e6d4', T = '#d9bfa0', part = (r, px, y, pz, s, c = W, o = {}) => b.add('skin', orb(1, 20, 14), px, y, pz, { c, s: s.map((k) => k * r), ...o }), head = { sway: [0.4, 0.05, 1.1, 0], pivot: [0, 1.2, 0.5] };
    part(1, 0, 0.98, -0.12, [0.33, 0.35, 0.66]); part(1, 0, 1.0, 0.34, [0.3, 0.34, 0.34]); part(1, 0, 1.02, -0.56, [0.31, 0.33, 0.32], T); part(1, 0, 1.36, 0.22, [0.14, 0.18, 0.2], T); part(1, 0, 0.82, 0.56, [0.05, 0.24, 0.2], T); bar(b, 'skin', [0, 1.12, 0.45], [0, 1.44, 0.86], 0.2, 0.13, { c: W, ...head }, 16);
    part(1, 0, 1.48, 0.98, [0.13, 0.15, 0.2], W, head); part(1, 0, 1.4, 1.16, [0.1, 0.09, 0.12], '#e2a999', head); for (const k of [-1, 1]) { part(1, k * 0.045, 1.42, 1.265, [0.016, 0.02, 0.012], '#4a2a26', head); b.add('gloss', orb(0.032, 12, 10), k * 0.108, 1.52, 1.05, { c: '#140c0a', ...head }); part(1, k * 0.21, 1.5, 0.93, [0.12, 0.045, 0.06], T, { ...head, r: [0, k * 0.3, k * -0.25] }); b.add('smooth', ring(0.13, 0.022, 8, 14, 1.9), k * 0.17, 1.62, 0.9, { c: '#6a5a4c', r: [0, k > 0 ? 0 : Math.PI, 0.9], ...head }); }
    for (const [lx, lz] of [[-0.18, 0.36], [0.18, 0.4], [-0.19, -0.56], [0.19, -0.5]]) { bar(b, 'skin', [lx, 0.85, lz], [lx, 0.12, lz + 0.02], 0.1, 0.052, { c: W }, 12); b.add('smooth', cyl(0.056, 0.066, 0.1, 12), lx, 0.05, lz + 0.02, { c: '#3a2d28' }); }
    bar(b, 'skin', [0, 1.12, -0.86], [0.03, 0.62, -0.95], 0.026, 0.018, { c: W, sway: [1, 0.16, 1.8, 0], pivot: [0, 1.12, -0.86] }, 8); b.add('plain', orb(1, 10, 8), 0.03, 0.53, -0.95, { c: '#2a1c18', s: [0.04, 0.12, 0.04], sway: [1, 0.16, 1.8, 0], pivot: [0, 1.12, -0.86] });
    for (let i = 0; i < 22; i++) { const a = (i / 22) * 6.283; b.add('leaf', orb(0.052, 8, 6), Math.cos(a) * 0.2, 1.2 + Math.sin(a) * 0.18, 0.66 - Math.sin(a) * 0.14, { c: i % 3 ? '#ff8a12' : '#ffd23c', ...head }); } b.add('gold', lathe([[0.02, 0.1], [0.05, 0.09], [0.07, 0], [0.06, 0]], 14), 0, 0.9, 0.78, { c: '#ffc95e', ...head });
  }));
  b.at(x, 0, z, ry, () => { bar(b, 'steel', [0.05, 1.3, 0.5], [0.05, 2.25, 0.62], 0.014, 0.014, { born: -wetFrom, gone: -wetTo, c: '#c9ccd2' }, 6); umbrella(b, 0.05, 2.02, 0.62, 0.86, '#ff5d8f', { born: wetFrom + 0.45, gone: -wetTo }); });
}
