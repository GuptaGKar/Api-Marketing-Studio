// Townspeople, built like small clay figures. Measurements are parts of the person's own height.
import * as THREE from 'three';
import { box, chance, cyl, lathe, orb, plane, ring } from '../engine/cine/kit.js';
import { bar, umbrella } from './parts.js';

const SKIN = ['#b57a4e', '#a3683f', '#c48a5e', '#8f5836', '#cf9a6d'], HAIR = '#17110f';
const HANDS = { // where the left and right hand go
  idle: [[-0.165, 0.475, 0.03], [0.165, 0.475, 0.03]], chat: [[-0.165, 0.475, 0.03], [0.15, 0.66, 0.19]], phone: [[-0.165, 0.475, 0.03], [0.055, 0.79, 0.17]], point: [[-0.165, 0.475, 0.03], [0.27, 0.82, 0.24]], wave: [[-0.165, 0.475, 0.03], [0.25, 1.02, 0.07]],
  namaste: [[-0.012, 0.735, 0.145], [0.012, 0.735, 0.145]], cup: [[-0.165, 0.475, 0.03], [0.05, 0.745, 0.17]], umbrella: [[-0.165, 0.475, 0.03], [0.085, 0.725, 0.15]], carry: [[-0.09, 0.62, 0.2], [0.09, 0.62, 0.2]], cheer: [[-0.24, 1.03, 0.05], [0.24, 1.03, 0.05]], ride: [[-0.247, 0.647, 0.254], [0.247, 0.647, 0.254]], back: [[-0.05, 0.56, -0.11], [0.05, 0.56, -0.11]],
};
/** Bends an arm or leg so its end lands on the target. */
export function bend(a, c, l1, l2, hint) {
  const A = new THREE.Vector3(...a), C = new THREE.Vector3(...c), d = C.clone().sub(A), len = Math.min(d.length(), (l1 + l2) * 0.999), dir = d.normalize(), k = (l1 * l1 + len * len - l2 * l2) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)), n = new THREE.Vector3(...hint); n.addScaledVector(dir, -n.dot(dir)).normalize();
  return { mid: A.clone().addScaledVector(dir, k).addScaledVector(n, h).toArray(), end: A.clone().addScaledVector(dir, len).toArray() };
}
const cap = (r, seg = 18) => { const g = new THREE.SphereGeometry(r, seg, 10, 0, Math.PI * 2, 0, 1.42); return g; };
const HAIRCAP = cap(1), HOOD = new THREE.SphereGeometry(1, 20, 12, Math.PI * 0.12 + Math.PI, Math.PI * 0.76 * 1, 0, 2.3);

/**
 * o: { h, kind: 'kurta'|'shirt'|'saree'|'suit'|'kid'|'rider', top, bottom, trim, skin, hair, pose, born, gone, y, seed,
 *      walk: [dx, dz, from, steps], hat: 'turban'|'cap'|'monkey'|'topi', color of hat, beard, moustache, glasses, bag, face }
 */
export function person(b, x, z, ry, o = {}) {
  const r = chance((o.seed ?? Math.round(x * 97 + z * 31)) + 900), h = o.h || 1.66, kind = o.kind || 'kurta', skin = o.skin || r.pick(SKIN), top = o.top || '#f4efe2', bottom = o.bottom || '#efe6d2', female = kind === 'saree' || kind === 'suit', y0 = o.y || 0;
  const life = { born: o.born || 0, gone: o.gone || 0 }, ph = r() * 6.28;
  b.at(x, y0, z, ry, () => b.with({ ...life, pivot: [0, 0, 0], sway: o.walk ? [ph, 0, 0, 0] : [ph, o.still ? 0 : 0.012, r.in(1.1, 1.9), 0], move: o.walk || null }, () => {
    const limb = (k, hip) => (o.walk ? { sway: [ph, 0, 0, k * hip] } : {}), S = (key, geo, a, c, d, q = {}) => b.add(key, geo, a, c, d, q);
    // Legs or skirt
    if (kind === 'rider') { for (const k of [-1, 1]) { const q = bend([k * 0.055, 0.49, -0.02], [k * 0.075, 0.158, 0.142], 0.215, 0.215, [k * 0.25, 0.6, 1]); bar(b, 'cloth', [k * 0.055, 0.49, -0.02], q.mid, 0.062, 0.05, { c: bottom }, 10); S('cloth', orb(0.05, 10, 8), ...q.mid, { c: bottom }); bar(b, 'cloth', q.mid, q.end, 0.048, 0.034, { c: bottom }, 10); S('smooth', orb(0.04, 10, 8), q.end[0], q.end[1] - 0.012, q.end[2] + 0.03, { c: '#f2f2f2', s: [0.95, 0.75, 1.75] }); } }
    else if (female) {
      const len = kind === 'saree' ? 0.012 : 0.2; if (kind === 'suit') for (const k of [-1, 1]) bar(b, 'cloth', [k * 0.05, 0.35, 0], [k * 0.05, 0.04, 0.005], 0.05, 0.03, { c: bottom, ...limb(k, 0.45) }, 10);
      S('cloth', lathe([[0.168, len], [0.16, len + 0.12], [0.143, 0.38], [0.122, 0.5], [0.1, 0.6], [0.095, 0.64]], 28, 15, 0.09), 0, 0, 0, { c: top, s: [1, 1, 0.8] }); S('gold', lathe([[0.171, len], [0.168, len + 0.035]], 28, 15, 0.09), 0, 0, 0, { c: '#e9b84a', s: [1.01, 1, 0.82] });
      for (const k of [-1, 1]) S('smooth', orb(0.03, 8, 6), k * 0.05, 0.02, 0.09, { c: '#7a2f2f', s: [0.9, 0.6, 1.6], ...limb(k, 0.45) });
    } else {
      for (const k of [-1, 1]) { bar(b, 'cloth', [k * 0.055, 0.5, 0], [k * 0.055, 0.045, 0], 0.062, 0.04, { c: bottom, ...limb(k, 0.48) }, 10); S('smooth', orb(0.036, 10, 8), k * 0.055, 0.024, 0.03, { c: o.shoe || '#4a2f22', s: [0.95, 0.65, 1.8], ...limb(k, 0.48) }); }
      if (kind === 'kurta') S('cloth', lathe([[0.138, 0.3], [0.132, 0.38], [0.118, 0.5], [0.108, 0.62]], 24, 8, 0.06), 0, 0, 0, { c: top, s: [1, 1, 0.74] });
    }
    if (!female) S('cloth', orb(1, 16, 10), 0, 0.505, 0, { c: kind === 'kurta' ? top : bottom, s: [0.112, 0.075, 0.08] });
    // Body, neck, head
    const body = female ? [[0.095, 0.56], [0.086, 0.64], [0.105, 0.73], [0.112, 0.775], [0.082, 0.81], [0.04, 0.828]] : [[0.108, 0.46], [0.112, 0.55], [0.108, 0.64], [0.125, 0.74], [0.126, 0.785], [0.09, 0.815], [0.044, 0.832]];
    S('cloth', lathe(body, 22), 0, 0, 0, { c: female ? o.blouse || top : top, s: [1, 1, 0.7] }); S('skin', cyl(0.03, 0.036, 0.07, 12), 0, 0.845, 0, { c: skin }); if (!female && kind !== 'rider') S('cloth', ring(0.041, 0.009, 6, 16), 0, 0.832, 0.004, { c: o.trim || top, r: [1.45, 0, 0] });
    const H = [0.074, 0.09, 0.08], hy = 0.922; S('skin', orb(1, 20, 14), 0, hy, 0, { c: skin, s: H }); S('skin', orb(1, 12, 8), 0, hy - 0.045, 0.012, { c: skin, s: [0.055, 0.045, 0.06] }); for (const k of [-1, 1]) S('skin', orb(0.016, 8, 6), k * 0.075, hy - 0.004, 0, { c: skin, s: [0.5, 1, 0.8] }); S('skin', orb(0.0125, 8, 6), 0, hy - 0.008, 0.082, { c: skin, s: [1, 1.25, 1] });
    // Face
    const big = o.face ? 1 : 0.8; for (const k of [-1, 1]) { if (o.face) { S('gloss', orb(0.0165, 14, 10), k * 0.029, hy + 0.011, 0.0665, { c: '#fff7ee', s: [1.1, 0.82, 0.55] }); S('skin', orb(0.0178, 14, 8), k * 0.029, hy + 0.0225, 0.0645, { c: skin, s: [1.12, 0.52, 0.66] }); S('gloss', orb(0.0024, 6, 5), k * 0.0285 + 0.003, hy + 0.0155, 0.0795, { c: '#ffffff' }); } S('gloss', orb(0.0104 * big, 12, 8), k * 0.0285, hy + 0.0105, o.face ? 0.0712 : 0.0705, { c: '#1c0f0a', s: [1, 1.12, 0.6] }); S('plain', box(0.026, 0.0055, 0.006), k * 0.03, hy + 0.037, 0.0725, { c: HAIR, r: [0, k * 0.35, k * -0.12] }); }
    if (o.moustache) for (const k of [-1, 1]) S('plain', orb(0.0175, 10, 8), k * 0.0155, hy - 0.0245, 0.0805, { c: o.grey ? '#cfcac2' : HAIR, s: [1.3, 0.44, 0.62], r: [0, k * 0.36, k * -0.24] }); S('smooth', ring(0.02, 0.0034, 6, 16, Math.PI), 0, hy - 0.036, 0.0755, { c: female ? '#b3283c' : '#7c3a30', r: [0.15, 0, Math.PI] }); if (o.face) S('gloss', orb(1, 14, 8), 0, hy - 0.0435, 0.0745, { c: '#fffaf2', s: [0.0165, 0.0068, 0.0055] }); if (o.beard) S('plain', orb(1, 14, 10), 0, hy - 0.052, 0.02, { c: o.grey ? '#dcd8d0' : HAIR, s: [0.061, 0.048, 0.064] }); if (female) S('bulb', orb(0.0052, 8, 6), 0, hy + 0.036, 0.0785, { c: '#d3122e' });
    if (o.glasses) { for (const k of [-1, 1]) S('smooth', ring(0.02, 0.0024, 6, 16), k * 0.029, hy + 0.01, 0.084, { c: '#2a2320', s: [1, 1, 1] }); S('smooth', box(0.016, 0.003, 0.003), 0, hy + 0.012, 0.081, { c: '#2a2320' }); }
    // Hair, cap or scarf
    const hair = o.hair || (o.grey ? '#d9d5cc' : HAIR); if (o.hat === 'turban') { const c = o.hatColor || '#e2475b'; for (let i = 0; i < 4; i++) S('cloth', ring(0.069 - i * 0.008, 0.0225, 8, 20), 0, hy + 0.04 + i * 0.019, -0.004, { c, r: [Math.PI / 2 + 0.18 * (i % 2 ? 1 : -1), 0.1, 0], vary: 0.05 }); S('cloth', orb(0.046, 12, 8), 0, hy + 0.09, -0.004, { c }); S('sheet', plane(0.045, 0.16, 1, 4), 0.02, hy - 0.05, -0.088, { c }); }
    else if (o.hat === 'cap') { const c = o.hatColor || '#f26a14'; S('cloth', cap(1), 0, hy + 0.012, 0, { c, s: [0.082, 0.092, 0.09] }); S('smooth', cyl(0.07, 0.07, 0.008, 18), 0, hy + 0.028, 0.055, { c, s: [0.95, 1, 0.95] }); S('smooth', orb(0.009, 8, 6), 0, hy + 0.1, 0, { c }); }
    else if (o.hat === 'helmet') { const c = o.hatColor || '#f26a14'; S('gloss', cap(1), 0, hy + 0.004, -0.006, { c, s: [0.095, 0.11, 0.107], r: [-0.2, 0, 0] }); S('gloss', ring(0.094, 0.008, 8, 30), 0, hy + 0.017, -0.004, { c: '#fff4e2', r: [Math.PI / 2 - 0.2, 0, 0], s: [1, 1.12, 1] }); for (const k of [-1, 1]) S('plain', box(0.006, 0.07, 0.014), k * 0.076, hy - 0.035, 0.016, { c: '#26222a', r: [0.2, 0, k * 0.2] }); }
    else if (o.hat === 'topi') S('cloth', cyl(0.06, 0.07, 0.055, 20), 0, hy + 0.066, -0.004, { c: o.hatColor || '#ffffff' });
    else if (o.hat === 'monkey') { const c = o.hatColor || '#2f8f5b'; S('cloth', orb(1, 20, 14), 0, hy - 0.004, -0.016, { c, s: [0.09, 0.107, 0.088] }); S('cloth', orb(0.024, 10, 8), 0, hy + 0.108, -0.012, { c: '#fff4e2' }); }
    else { S('smooth', HAIRCAP, 0, hy + 0.006, -0.006, { c: hair, s: [0.081, 0.095, 0.088], r: [-0.42, 0, 0] }); if (!female) { S('smooth', orb(1, 14, 10), 0.012, hy + 0.076, 0.018, { c: hair, s: [0.06, 0.028, 0.056], r: [0.25, 0, -0.16] }); S('smooth', orb(1, 12, 8), -0.03, hy + 0.066, 0.034, { c: hair, s: [0.034, 0.024, 0.036], r: [0.3, 0, 0.3] }); } if (female && !o.veil) { S('smooth', orb(0.036, 12, 8), 0, hy + 0.012, -0.094, { c: hair }); for (let i = 0; i < 5; i++) S('plain', orb(0.009, 6, 5), Math.cos(i * 1.2) * 0.033, hy + 0.02 + Math.sin(i * 1.2) * 0.022, -0.1, { c: '#fff6e8' }); } }
    if (female) { const c = o.drape || o.trim || '#ffc23a'; S('cloth', ring(0.112, 0.03, 8, 26), 0.005, 0.68, 0.0, { c, r: [Math.PI / 2 - 0.12, 0.86, 0], s: [1.04, 0.86, 1.0] }); S('sheet', plane(0.13, 0.34, 3, 6), -0.075, 0.6, -0.1, { c, r: [-0.05, Math.PI, 0.1] }); if (o.veil) S('sheet', HOOD, 0, hy + 0.004, 0.004, { c, s: [0.095, 0.111, 0.107] }); }
    // Arms
    const hands = HANDS[o.pose || 'idle'], sleeve = female ? o.blouse || top : top, short = o.short ?? (female || kind === 'kid' || kind === 'shirt' || kind === 'rider');
    [-1, 1].forEach((k, i) => { const sh = [k * 0.112, 0.778, 0], q = bend(sh, hands[i], 0.165, 0.158, o.pose === 'cheer' || (o.pose === 'wave' && k > 0) ? [k, 0.2, 0] : [k * 0.55, -0.7, -0.75]), w = limb(-k, 0.77); S('cloth', orb(0.04, 10, 8), ...sh, { c: sleeve, ...w }); bar(b, 'cloth', sh, q.mid, 0.038, 0.033, { c: sleeve, ...w }, 10); S(short ? 'skin' : 'cloth', orb(short ? 0.026 : 0.032, 10, 8), ...q.mid, { c: short ? skin : sleeve, ...w }); bar(b, short ? 'skin' : 'cloth', q.mid, q.end, short ? 0.026 : 0.032, short ? 0.02 : 0.026, { c: short ? skin : sleeve, ...w }, 10); if (o.pose === 'namaste') S('skin', orb(0.0255, 12, 10), k * 0.0115, 0.776, 0.15, { c: skin, s: [0.48, 2.1, 1.2], r: [0.12, 0, 0] }); else { S('skin', orb(0.0305, 12, 9), ...q.end, { c: skin, s: [0.8, 1.2, 1], ...w }); S('skin', orb(0.0125, 8, 6), q.end[0] - k * 0.016, q.end[1] + 0.012, q.end[2] + 0.016, { c: skin, s: [0.9, 1.5, 0.9], ...w }); } if (female) S('gold', ring(0.022, 0.0045, 6, 14), q.end[0], q.end[1] + 0.02, q.end[2] - 0.006, { c: k > 0 ? '#ff4d6d' : '#ffcf5a', r: [Math.PI / 2, 0, 0], ...w }); });
    // Things in the hands
    const R = hands[1], L = hands[0]; if (o.bag) { S('jute', lathe([[0.02, 0], [0.07, 0.005], [0.078, 0.08], [0.066, 0.16]], 14), L[0] - 0.012, L[1] - 0.235, L[2], { c: o.bag, s: [1, 1, 0.62], ...limb(1, 0.77) }); S('jute', ring(0.034, 0.005, 6, 12), L[0] - 0.012, L[1] - 0.045, L[2], { c: o.bag, s: [1, 1.35, 1], ...limb(1, 0.77) }); }
    if (o.pose === 'phone') { S('smooth', box(0.044, 0.085, 0.006), R[0] - 0.004, R[1] + 0.03, R[2] + 0.012, { c: '#17181d', r: [-0.5, 0, 0] }); S('bulb', plane(0.038, 0.076), R[0] - 0.004, R[1] + 0.0315, R[2] + 0.0085, { c: '#cfe6ff', r: [-0.5 + Math.PI, 0, 0], glow: [1.3, 0] }); }
    if (o.pose === 'cup') S('smooth', cyl(0.02, 0.015, 0.045, 10), R[0], R[1] + 0.025, R[2] + 0.014, { c: '#b5653a' });
    if (o.pose === 'umbrella') umbrella(b, R[0], R[1] + 0.52, R[2] - 0.05, o.span || 0.36, o.umbrella || '#e2475b', { born: o.open || life.born, pivot: 'self' });
    if (o.extra) o.extra(b);
  }), h);
}

const TOPS = ['#f7f1e3', '#e2556a', '#3f7fbf', '#f0a92e', '#3f9a6b', '#8d5bb5', '#e8774a', '#c9d8e6', '#d64f8a', '#5aa9a3'], BOTTOMS = ['#efe6d2', '#4a5568', '#6b5a4a', '#2f3b52', '#d8c9ab'];
/** One random but repeatable passer-by. */
export function someone(r, extra = {}) {
  const k = r(), top = r.pick(TOPS), other = r.pick(['#ffc23a', '#ff6f91', '#7ee0c3', '#ffd6e0', '#f26a14', '#fff1c4']); if (k < 0.34) return { kind: 'kurta', h: r.in(1.62, 1.76), top, bottom: r.pick(BOTTOMS), moustache: r() < 0.6, hat: r() < 0.2 ? 'turban' : r() < 0.2 ? 'topi' : null, hatColor: r.pick(['#e2475b', '#f7b32b', '#ffffff', '#f26a14']), grey: r() < 0.25, ...extra };
  if (k < 0.52) return { kind: 'shirt', h: r.in(1.62, 1.76), top, bottom: r.pick(['#2f3b52', '#4a5568', '#5b4a3a']), ...extra }; if (k < 0.8) return { kind: 'saree', h: r.in(1.5, 1.6), top, blouse: other, drape: other, veil: r() < 0.4, ...extra }; return { kind: 'suit', h: r.in(1.5, 1.62), top, bottom: other, drape: other, ...extra };
}
