// The bazaar: Balaji's shop in the middle, two old houses beside it, the town behind, the lane in front.
// Metres, y up. The shop front stands at z = 0 and the camera is out in the lane at +z.
import * as THREE from 'three';
import { box, chance, cyl, enliven, lathe, orb, plane, ring } from '../engine/cine/kit.js';
import { archFrame, archWindow, bar, block, cable, chhatri, column, cornice, crate, finial, flags, garland, jar, railing, sack, stringLights, tank, wall } from './parts.js';
import { board, labels, signArt } from './art.js';

const CREAM = '#fff1d8', RED = '#b8432a', WALL = '#f3c67f';

/** `t` holds the moments when things happen, in film seconds. */
export function buildSet(b, mats, t) {
  const tex = labels(), std = (o) => enliven(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }));
  mats.define('label', std({ map: tex, roughness: 0.45 })); mats.define('foil', std({ map: tex, roughness: 0.26, metalness: 0.45, side: THREE.DoubleSide })); mats.define('sign', std({ map: signArt(), roughness: 0.4 }));
  mats.define('tea', std({ map: board([['चाय', 0.54, 200]], '#0f6e68', '#ffe9b0', 640, 300), roughness: 0.5 })); mats.define('tailor', std({ map: board([['दर्ज़ी', 0.54, 190]], '#24407a', '#ffe9b0', 640, 300), roughness: 0.5 }));
  shop(b, t); left(b, t); right(b, t); town(b, t); overhead(b, t); lane(b, t);
}

const up = (t, y, side = 0) => ({ born: t.rise + 0.1 + y * 0.19 + side });

function shop(b, t) {
  const r = chance(5), e = (y, s) => up(t, y, s);
  // Platform and steps
  block(b, 'stone', 7.0, 0.3, 1.9, 0, 0, 0.85, { ...e(0), c: '#d8b48c', bevel: 0.03 }); block(b, 'stone', 2.2, 0.16, 0.4, 1.9, 0, 1.98, { ...e(0.1), c: '#cfa980', bevel: 0.03 });
  // Ground floor
  wall(b, 'plaster', 6.4, 3.5, 0.34, [{ x: 0, y: 0.3, w: 4.7, h: 2.72 }], 0, 0, 0, { ...e(0.6), c: WALL }); block(b, 'brick', 0.3, 3.5, 4.6, -3.05, 0, -2.62, e(0.7)); block(b, 'brick', 0.3, 3.5, 4.6, 3.05, 0, -2.62, e(0.7));
  for (const k of [-1, 1]) { block(b, 'stone', 0.62, 0.34, 0.3, k * 2.78, 0.3, 0.1, { ...e(0.4), c: CREAM }); column(b, 'stone', k * 2.78, 0.64, 0.13, 2.2, 2.0, { ...e(0.9), c: RED }); }
  b.add('plaster', box(5.8, 2.8, 0.05), 0, 1.7, -2.7, { ...e(0.8), c: '#9fcfae' }); for (const k of [-1, 1]) b.add('plaster', box(0.05, 2.8, 2.5), k * 2.8, 1.7, -1.5, { ...e(0.8), c: '#9fcfae' }); b.add('stone', box(5.6, 0.04, 2.6), 0, 0.31, -1.5, { ...e(0.2), c: '#c9b79a' }); b.add('plaster', box(5.6, 0.05, 2.6), 0, 3.08, -1.5, { ...e(0.9), c: '#f2ead6' });
  stock(b, t, r);
  // Signboard with its bulbs
  b.at(0, 3.55, 0.5, 0, () => {
    const o = e(2.6); b.add('wood', box(6.06, 1.18, 0.08), 0, 0, -0.03, { ...o, c: '#6b3a1c', r: [0.12, 0, 0], turn: true }); b.add('sign', plane(5.86, 1.0), 0, 0, 0.018, { ...o, r: [0.12, 0, 0], uv: 'own', glow: [0.85, t.sign] });
    const n = 27; for (let i = 0; i < n; i++) for (const k of [-1, 1]) { const x = -2.96 + (i * 5.92) / (n - 1); b.add('bulb', orb(0.036, 8, 6), x, k * 0.545, 0.05 + k * 0.066 * -1, { ...o, c: i % 2 ? '#ffd68a' : '#ffae42', glow: [4.2, t.sign + 0.25 + i * 0.012] }); }
  });
  // Striped awning
  const n = 14, W = 5.6; for (let i = 0; i < n; i++) { const g = new THREE.PlaneGeometry(W / n, 1, 1, 8), P = g.attributes.position; for (let j = 0; j < P.count; j++) { const k = 0.5 - P.getY(j); P.setXYZ(j, P.getX(j), 2.98 - k * 0.52 - Math.sin(k * 3.14) * 0.07, 0.3 + k * 1.5); } g.computeVertexNormals(); const x = -W / 2 + ((i + 0.5) * W) / n, c = i % 2 ? '#fff4e0' : '#f26a14', o = { ...e(2.2, i * 0.02), c }; b.add('sheet', g, x, 0, 0, o); const s = new THREE.CircleGeometry(W / n / 2, 12, Math.PI, Math.PI); b.add('sheet', s, x, 2.46, 1.8, { ...o, s: [1, 1.15, 1], sway: [i * 0.7, 0.12, 2.1, 0], pivot: [x, 2.46, 1.8] }); }
  for (const k of [-1, 1]) bar(b, 'steel', [k * 2.7, 2.46, 1.78], [k * 2.7, 1.9, 0.05], 0.016, 0.016, { ...e(2.1), c: '#8c8f98' });
  cornice(b, 'stone', 6.4, 0, 4.24, 0.02, { ...e(4.1), c: CREAM });
  // First floor with the carved balcony
  const y1 = 4.5; wall(b, 'plaster', 6.4, 3.0, 0.32, [{ arch: 1, x: -2.2, y: 0.8, w: 0.98, h: 1.72 }, { arch: 1, x: 2.2, y: 0.8, w: 0.98, h: 1.72 }, { arch: 1, x: 0, y: 0.35, w: 1.3, h: 2.2 }], 0, y1, 0, { ...e(4.4), c: WALL }); block(b, 'brick', 6.36, 3.0, 4.4, 0, y1, -2.75, { ...e(4.4), bevel: 0 });
  b.at(0, y1, 0, 0, () => { for (const k of [-1, 1]) archWindow(b, k * 2.2, 0.8, 0.98, 1.72, { life: e(5), trim: CREAM, shutter: '#2c8f6e', open: 0.5 + k * 0.12, on: t.windows + 0.3 + k * 0.12, light: '#ffb45a', bright: 1.7, curtain: k > 0 ? '#e9839a' : '#8fd0c8' }); jharokha(b, t, e); });
  cornice(b, 'stone', 6.4, 0, y1 + 2.98, 0.02, { ...e(7), c: CREAM });
  // Roof terrace
  const y2 = y1 + 3.26; block(b, 'stone', 6.6, 0.1, 4.6, 0, y2 - 0.06, -2.2, { ...e(7), c: '#e0c39c' }); for (const k of [-1, 1]) railing(b, 'stone', k * 2.0 - 1.0, k * 2.0 + 1.0, y2, -0.02, 0.78, { ...e(7.4), c: CREAM });
  for (const k of [-1, 1]) chhatri(b, k * 2.75, y2 + 0.02, -0.42, 0.62, '#ef7a1a', CREAM, e(8.2)); railing(b, 'stone', -0.95, 0.95, y2, -0.02, 0.78, { ...e(7.4), c: CREAM });
  b.at(0, y2, -1.7, 0, () => { wall(b, 'plaster', 4.4, 2.1, 0.3, [-1.4, 0, 1.4].map((x) => ({ arch: 1, x, y: 0.02, w: 1.0, h: 1.62, cusps: 5 })), 0, 0, 0, { ...e(8.3), c: '#f6d79c' }); block(b, 'plaster', 4.4, 2.1, 0.2, 0, 0, -1.7, { ...e(8.3), c: '#c98d6a' }); for (const x of [-1.4, 0, 1.4]) { archFrame(b, 'stone', x, 0.02, 0.01, 1.0, 1.62, 0.09, 0.06, 5, { ...e(8.6), c: RED }); b.add('pane', plane(1.05, 1.6), x, 0.82, -1.0, { ...e(8.6), c: '#ff9a3c', glow: [0.9, t.windows + 0.9 + x * 0.1], uv: 'own' }); } block(b, 'stone', 4.7, 0.12, 2.3, 0, 2.1, -0.85, { ...e(9.2), c: CREAM }); cornice(b, 'stone', 4.4, 0, 2.02, 0.03, { ...e(9.2), c: CREAM }); chhatri(b, 0, 2.3, -0.75, 0.95, '#f58220', CREAM, e(10)); });
  tank(b, 2.3, y2, -3.4, 0.62, e(8.6));
}

function jharokha(b, t, e) {
  const w = 1.9, z = 0.92, o = { ...e(5.2), c: CREAM }, y = 0.22; block(b, 'stone', w + 0.3, 0.14, z + 0.24, 0, y, z / 2, { ...o, bevel: 0.03 }); b.add('stone', lathe([[0.04, -0.62], [0.2, -0.56], [0.36, -0.42], [0.66, -0.2], [0.98, -0.04], [1.02, 0]], 26), 0, y, 0.18, { ...o, s: [1, 1, 0.8] });
  for (let i = 0; i < 3; i++) { block(b, 'stone', w / 3 - 0.05, 0.62, 0.07, -w / 3 + (i * w) / 3, y + 0.14, z, { ...o, c: RED }); for (let a = 0; a < 3; a++) for (let c = 0; c < 3; c++) b.add('pane', cyl(0.05, 0.05, 0.02, 6), -w / 3 + (i * w) / 3 + (a - 1) * 0.15, y + 0.27 + c * 0.17, z + 0.032, { ...e(5.3), c: '#ffb04c', glow: [1.4, t.windows + 0.55], r: [Math.PI / 2, 0, 0] }); }
  for (const k of [-1, 1]) block(b, 'stone', 0.07, 0.62, z - 0.05, (k * w) / 2, y + 0.14, z / 2, { ...o, c: RED }); block(b, 'stone', w + 0.14, 0.07, 0.15, 0, y + 0.76, z, o);
  for (const x of [-w / 2, -w / 6, w / 6, w / 2]) column(b, 'stone', x, y + 0.82, z, 1.02, 0.62, o); for (const k of [-1, 1]) column(b, 'stone', (k * w) / 2, y + 0.82, 0.12, 1.02, 0.62, o);
  for (let i = 0; i < 3; i++) { const s = w / 3; wall(b, 'stone', s, 0.5, 0.08, [{ arch: 1, x: 0, y: -0.02, w: s - 0.12, h: 0.42, cusps: 3 }], -w / 3 + i * s, y + 1.86, z + 0.04, { ...o, c: '#fbe3b6' }); }
  b.add('pane', plane(1.34, 2.3), 0, 1.45, -0.26, { ...e(5), c: '#ffa845', glow: [2.4, t.windows + 0.5], uv: 'own' }); for (const k of [-1, 1]) b.add('sheet', plane(0.42, 2.1, 6, 1), k * 0.44, 1.4, -0.16, { ...e(5), c: '#d9364e', glow: [0.3, t.windows + 0.5] });
  b.add('plaster', lathe([[0.9, 0.08], [1.5, 0], [1.54, 0.03], [1.0, 0.2], [0.98, 0.26]], 4), 0, y + 2.32, z / 2, { ...e(6), c: CREAM, r: [0, Math.PI / 4, 0], s: [1.0, 1, 0.68] }); b.add('enamel', lathe([[0.9, 0], [0.95, 0.12], [0.98, 0.26], [0.86, 0.46], [0.58, 0.64], [0.26, 0.76], [0.06, 0.86]], 34, 18, 0.07), 0, y + 2.56, z / 2, { ...e(6.4), c: '#ef7a1a', s: [0.98, 0.72, 0.5] }); finial(b, 0, y + 3.14, z / 2, 0.62, e(6.8)); garland(b, [-w / 2, y + 1.84, z + 0.1], [0, y + 1.84, z + 0.1], 0.2, 13, { born: t.people + 0.2 }); garland(b, [0, y + 1.84, z + 0.1], [w / 2, y + 1.84, z + 0.1], 0.2, 13, { born: t.people + 0.25 });
}

/** Goods: shelves, counter, hanging packets, sacks and crates. They fill up when `t.stock` comes. */
function stock(b, t, r) {
  const wood = '#9a6236', e = { born: t.rise + 0.5 }; for (let k = 0; k < 6; k++) block(b, 'wood', 5.2, 0.035, 0.36, 0, 0.62 + k * 0.42, -2.46, { ...e, c: wood, turn: true, bevel: 0 }); for (let i = 0; i < 6; i++) block(b, 'wood', 0.04, 2.5, 0.36, -2.6 + i * 1.04, 0.31, -2.46, { ...e, c: wood, bevel: 0 });
  const uvTo = (geo, i) => { const g = geo.clone(), u = g.attributes.uv, n = g.attributes.normal; for (let j = 0; j < u.count; j++) { const front = n.getZ(j) > 0.5 || Math.abs(n.getZ(j)) < 0.5; u.setXY(j, ((i % 4) + (front ? u.getX(j) : 0.02) * 0.98 + 0.01) / 4, 1 - (Math.floor(i / 4) + 1 - (front ? u.getY(j) : 0.98) * 0.98) / 4); } return g; };
  const packs = []; for (let i = 0; i < 16; i++) packs.push(uvTo(box(1, 1, 1), i)); const cans = []; for (let i = 0; i < 16; i++) cans.push(uvTo(cyl(0.5, 0.5, 1, 14), i));
  const pillow = (i) => { const g = new THREE.SphereGeometry(0.5, 12, 8), P = g.attributes.position, U2 = g.attributes.uv; for (let j = 0; j < P.count; j++) { const x = P.getX(j) * 2, y = P.getY(j) * 2; P.setXYZ(j, (Math.sign(x) * Math.abs(x) ** 0.55) / 2, (Math.sign(y) * Math.abs(y) ** 0.55) / 2, P.getZ(j)); U2.setXY(j, ((i % 4) + 0.02 + (P.getX(j) + 0.5) * 0.96) / 4, 1 - (Math.floor(i / 4) + 0.98 - (P.getY(j) + 0.5) * 0.96) / 4); } g.computeVertexNormals(); return g; }, bags = []; for (let i = 0; i < 16; i++) bags.push(pillow(i));
  for (let k = 0; k < 6; k++) { let x = -2.55; while (x < 2.45) { const i = Math.floor(r() * 16), kind = r(), run = 1 + Math.floor(r() * 4), w = r.in(0.13, 0.22), h = r.in(0.2, 0.34); for (let q = 0; q < run && x + w < 2.56; q++) { const o = { born: t.stock + 0.05 + (x + 2.6) * 0.16 + k * 0.1 + r() * 0.1, uv: 'own', vary: 0.08 }, y = 0.655 + k * 0.42; if (kind < 0.5) b.add('label', packs[i], x + w / 2, y + h / 2, -2.4 + r() * 0.03, { ...o, s: [w * 0.94, h, 0.14], r: [0, r.in(-0.06, 0.06), 0] }); else if (kind < 0.74) b.add('label', cans[i], x + w / 2, y + h * 0.42, -2.4, { ...o, s: [w * 0.9, h * 0.84, w * 0.9], r: [0, r.in(-0.5, 0.5), 0] }); else b.add('foil', bags[i], x + w / 2, y + h / 2, -2.4, { ...o, s: [w, h, 0.13], r: [r.in(-0.1, 0.02), 0, r.in(-0.05, 0.05)] }); x += w + 0.012; } x += r.in(0.01, 0.05); } }
  // Counter
  const c = { born: t.rise + 0.7 }; block(b, 'enamel', 3.3, 0.92, 0.5, -0.7, 0.3, -0.32, { ...c, c: '#1f7f86', bevel: 0.02 }); for (let i = 0; i < 4; i++) block(b, 'enamel', 0.68, 0.66, 0.03, -1.93 + i * 0.82, 0.42, -0.06, { ...c, c: i % 2 ? '#f0b83c' : '#f6efdc' }); block(b, 'wood', 3.44, 0.06, 0.6, -0.7, 1.22, -0.32, { ...c, c: '#a8693a', turn: true, bevel: 0.02 });
  const jars = ['#e94f37', '#ffd166', '#7bc950', '#f7a1c4', '#8ecae6', '#ff9f1c']; jars.forEach((f, i) => jar(b, -2.1 + i * 0.235, 1.28, -0.2, 0.095, 0.25, f, { born: t.stock + 0.5 + i * 0.07, lid: i % 2 ? '#d0342c' : '#2458a6', vary: 0.1 })); b.at(0.62, 1.28, -0.28, -0.2, () => { const o = { born: t.stock + 1 }; block(b, 'smooth', 0.3, 0.09, 0.26, 0, 0, 0, { ...o, c: '#d9dde3', bevel: 0.02 }); b.add('steel', cyl(0.17, 0.15, 0.025, 20), 0, 0.13, 0, { ...o, c: '#dfe3e8' }); b.add('pane', plane(0.14, 0.05), 0, 0.05, 0.132, { ...o, c: '#ff4a2a', glow: [3, t.stock], uv: 'own' }); });
  // Packets hanging in strips
  bar(b, 'steel', [-2.35, 2.86, 0.06], [2.35, 2.86, 0.06], 0.012, 0.012, { born: t.rise + 1, c: '#9aa0a8' }); const xs = []; for (let i = 0; i < 9; i++) xs.push(-2.2 + i * 0.165); for (let i = 0; i < 9; i++) xs.push(0.82 + i * 0.165);
  xs.forEach((x, i) => { const k = (i * 5 + 3) % 16, g = bags[k], n = 6 + (i % 3); bar(b, 'plain', [x, 2.86, 0.07], [x, 2.6, 0.07], 0.004, 0.004, { born: t.rise + 1, c: '#e8e2d4' }, 5); for (let j = 0; j < n; j++) b.add('foil', g, x, 2.56 - j * 0.112, 0.07, { born: t.stock + 0.3 + i * 0.05 + j * 0.03, uv: 'own', s: [0.14, 0.104, 0.03], sway: [i * 1.1, 0.03, 1.7, 0], pivot: [x, 2.86, 0.07] }); });
  // Sacks, crates and oil tins out in front
  const fills = ['#fff3dd', '#f2c230', '#c8863c', '#9c2f22', '#7a9a3a']; [[1.42, 0.95], [2.05, 1.12], [2.68, 0.98], [1.75, 0.5], [2.4, 0.52]].forEach(([x, z], i) => sack(b, x, z, 0.3, 0.27, fills[i], { born: t.stock + 0.6 + i * 0.12, ry: i * 1.3 }));
  crate(b, -2.95, 0.3, 0.95, 0.62, 0.34, 0.44, 0.12, { born: t.stock + 0.5 }); for (let i = 0; i < 26; i++) b.add('smooth', orb(0.062, 10, 8), -2.95 + r.in(-0.24, 0.24), 0.56 + r() * 0.12, 0.95 + r.in(-0.15, 0.15), { born: t.stock + 0.8 + i * 0.012, c: r() < 0.5 ? '#e23b22' : '#f0a020', vary: 0.12 });
  for (let i = 0; i < 6; i++) b.add('label', packs[[5, 5, 13, 0, 0, 5][i]], -2.2 + (i % 3) * 0.27, 0.3 + 0.17 + Math.floor(i / 3) * 0.35, 0.72, { born: t.stock + 0.7 + i * 0.07, uv: 'own', s: [0.25, 0.34, 0.24], r: [0, 0.05 * i - 0.1, 0] });
  // Light inside
  b.add('bulb', box(1.3, 0.05, 0.05), -0.9, 3.0, -1.2, { born: t.rise + 1, c: '#fff3d8', glow: [5, t.inside] }); b.add('bulb', box(1.3, 0.05, 0.05), 1.0, 3.0, -1.2, { born: t.rise + 1, c: '#fff3d8', glow: [5, t.inside + 0.1] }); b.add('bulb', orb(0.07, 12, 8), 0.1, 2.32, 0.5, { born: t.rise + 1, c: '#ffc266', glow: [9, t.inside], sway: [0, 0.06, 1.4, 0], pivot: [0.1, 2.8, 0.5] }); bar(b, 'plain', [0.1, 2.9, 0.5], [0.1, 2.38, 0.5], 0.006, 0.006, { born: t.rise + 1, c: '#1c1a1e' });
}

/** A plain old town house: floors of arched windows, a door or shutter below, a parapet on top. */
function house(b, t, o) {
  const { w, floors, fh, color, trim = CREAM, side = 0, seed = 1, cols = 2, shutter = '#2c7a6e', depth = 5 } = o, r = chance(seed), e = (y) => up(t, y, 0.35 + side), H = floors * fh;
  for (let f = 0; f < floors; f++) { const y = f * fh, holes = []; for (let i = 0; i < cols; i++) { const x = -w / 2 + ((i + 0.5) * w) / cols; if (f) holes.push({ arch: 1, x, y: 0.75, w: 0.92, h: 1.6 }); else if (o.ground[i]) holes.push({ x, y: 0.0, w: o.ground[i].w, h: o.ground[i].h }); }
    wall(b, 'plaster', w, fh, 0.3, holes, 0, y, 0, { ...e(y), c: color }); block(b, 'brick', w - 0.04, fh, depth - 0.3, 0, y, -depth / 2 - 0.75, { ...e(y), bevel: 0 }); for (const k of [-1, 1]) { block(b, 'plaster', 0.3, fh, 0.95, k * (w / 2 - 0.15), y, -0.62, { ...e(y), c: color, bevel: 0 }); block(b, 'stone', 0.34, fh, 0.1, k * (w / 2 - 0.17), y, 0.04, { ...e(y), c: trim }); }
    cornice(b, 'stone', w, 0, y + fh - 0.16, 0.02, { ...e(y + fh), c: trim });
    if (f) for (let i = 0; i < cols; i++) b.at(-w / 2 + ((i + 0.5) * w) / cols, y, 0, 0, () => archWindow(b, 0, 0.75, 0.92, 1.6, { life: e(y + 1), trim, shutter, open: r.in(0.25, 0.9), on: r() < 0.82 ? t.windows + r.in(0, 1.1) : 9999, light: r.pick(['#ffb14e', '#ffc97a', '#ff9d45', '#fff0cf']), bright: r.in(0.9, 1.9), curtain: r.pick(['#e27d8f', '#7fc3bd', '#f0b35a', '#a58fd6', null]) })); }
  railing(b, 'stone', -w / 2 + 0.12, w / 2 - 0.12, H + 0.1, 0.02, 0.72, { ...e(H), c: trim }); return H;
}

function left(b, t) {
  b.at(-6.1, 0, 1.5, 0.3, () => {
    const e = (y) => up(t, y, 0.5); house(b, t, { w: 5.6, floors: 2, fh: 3.5, color: '#e08f92', side: 0.1, seed: 12, cols: 3, shutter: '#2f8f7a', ground: [{ w: 1.5, h: 2.5 }, { w: 1.5, h: 2.5 }, { w: 1.55, h: 2.5 }] });
    for (const x of [-1.87, 0]) b.add('shutter', box(1.5, 2.5, 0.04), x, 1.25, -0.16, { ...e(0.6), c: x ? '#4f8f9a' : '#b5653f', turn: false });
    // Tea room in the bay nearest the shop
    b.add('pane', plane(1.6, 2.5), 1.87, 1.25, -0.9, { ...e(0.5), c: '#ffa544', glow: [1.1, t.windows + 0.2], uv: 'own' }); b.add('tea', plane(1.5, 0.62), 1.87, 2.86, 0.12, { ...e(2.9), uv: 'own', glow: [0.8, t.windows + 0.2] });
    // Long balcony on the first floor
    block(b, 'stone', 5.5, 0.12, 0.95, 0, 3.52, 0.46, { ...e(3.6), c: CREAM }); for (let i = 0; i < 7; i++) block(b, 'stone', 0.12, 0.3, 0.6, -2.55 + i * 0.85, 3.22, 0.3, { ...e(3.5), c: CREAM }); railing(b, 'stone', -2.65, 2.65, 3.64, 0.86, 0.78, { ...e(3.9), c: CREAM });
    chhatri(b, 2.2, 7.1, -0.5, 0.55, '#c74b5b', CREAM, e(7.4)); chhatri(b, -2.2, 7.1, -0.5, 0.55, '#c74b5b', CREAM, e(7.4)); tank(b, 0.4, 7.05, -2.4, 0.6, e(7.4));
    const wash = ['#ffd166', '#5fb7d4', '#f07aa0', '#fff4e2']; cable(b, [-2.3, 5.9, 0.9], [2.3, 5.9, 0.9], 0.1, 0.006, e(5)); wash.forEach((c, i) => b.add('sheet', plane(0.62, 0.9, 5, 5), -1.75 + i * 0.95, 5.36, 0.9, { ...e(5.2), c, sway: [i * 1.4, 0.1, 1.9, 9], pivot: [-1.75 + i * 0.95, 5.85, 0.9] }));
  });
}
function right(b, t) {
  b.at(6.0, 0, 1.3, -0.3, () => {
    const e = (y) => up(t, y, 0.6); house(b, t, { w: 5.4, floors: 3, fh: 3.0, color: '#7fc0b2', side: 0.2, seed: 31, cols: 3, shutter: '#a5502f', ground: [{ w: 1.4, h: 2.3 }, { w: 1.4, h: 2.3 }, { w: 1.4, h: 2.3 }] });
    for (const x of [0, 1.8]) b.add('shutter', box(1.4, 2.3, 0.04), x, 1.15, -0.16, { ...e(0.6), c: x ? '#6a6f9c' : '#3f8a5a' }); b.add('pane', plane(1.45, 2.3), -1.8, 1.15, -0.8, { ...e(0.5), c: '#ffc070', glow: [1.0, t.windows + 0.6], uv: 'own' }); b.add('tailor', plane(1.35, 0.55), -1.8, 2.6, 0.12, { ...e(2.7), uv: 'own', glow: [0.8, t.windows + 0.6] }); chhatri(b, -2.1, 9.1, -0.5, 0.55, '#3f8f86', CREAM, e(9)); chhatri(b, 2.1, 9.1, -0.5, 0.55, '#3f8f86', CREAM, e(9));
    flags(b, [-2.6, 5.9, 0.3], [2.6, 5.9, 0.3], 0.25, 16, { born: t.people + 0.4 });
  });
}

/** Rooftops and trees behind, simpler the further away they are. */
function town(b, t) {
  const r = chance(77), cols = ['#e2b98c', '#cf8f86', '#a9c2b4', '#d9c49a', '#b7a6cf', '#e0a26a', '#9fb7cf']; for (let i = 0; i < 26; i++) { const row = Math.floor(i / 9), x = -16 + (i % 9) * 4 + r.in(-0.8, 0.8), z = -10 - row * 7 + r.in(-1.5, 1.5), h = r.in(6, 10.5) + row * 1.3, w = r.in(3.2, 4.6), o = { born: t.rise + 1.2 + r() * 0.9, c: r.pick(cols) }; block(b, 'plaster', w, h, 4, x, 0, z, { ...o, bevel: 0 }); block(b, 'stone', w + 0.2, 0.22, 4.2, x, h, z, { ...o, c: CREAM, bevel: 0 }); for (let f = 1; f * 2.6 < h - 0.5; f++) for (let k = -1; k <= 1; k++) if (r() < 0.8) { const X = x + k * w * 0.3, Y = f * 2.6 + 0.4; b.add('pane', plane(0.56, 0.95), X, Y, z + 2.02, { born: o.born, c: r.pick(['#ffb14e', '#ffd08a', '#ff9440']), glow: [r.in(0.35, 0.8), r() < 0.7 ? t.windows + 0.5 + r() * 1.3 : 9999], uv: 'own' }); block(b, 'plain', 0.05, 0.95, 0.03, X, Y - 0.475, z + 2.04, { born: o.born, c: '#3a2c26', bevel: 0 }); for (const q of [-0.16, 0.16]) block(b, 'plain', 0.56, 0.045, 0.03, X, Y + q, z + 2.04, { born: o.born, c: '#3a2c26', bevel: 0 }); } if (r() < 0.4) tank(b, x + r.in(-1, 1), h + 0.2, z, 0.6, o); }
  tree(b, -4.0, -4.4, 11.8, 4.6, 13000, t.rise + 1.5, 9); tree(b, 6.4, -8.0, 11.5, 4.2, 7000, t.rise + 1.7, 23);
}
export function tree(b, x, z, h, spread, leaves, born, seed) {
  const r = chance(seed), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.05, 0.075, 0.012, 0, 0.19, 0, -0.05, 0.075, 0.012], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0.3, 1, 0.4, 0.3, 0.9, 0, 0.3, 1, -0.4, 0.3, 0.9], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  bar(b, 'wood', [x, 0, z], [x + 0.3, h * 0.5, z], 0.42, 0.26, { born, c: '#5a4030' }, 12); const puffs = []; for (let i = 0; i < 15; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * spread * 0.72, p = [x + Math.cos(a) * d, h * 0.62 + r() * h * 0.36 - d * 0.18, z + Math.sin(a) * d * 0.8]; puffs.push(p); bar(b, 'wood', [x + 0.25, h * 0.42 + r() * 0.8, z], p, 0.13, 0.03, { born, c: '#5a4030' }, 7); }
  for (let i = 0; i < leaves; i++) { const p = puffs[i % puffs.length], u = r() * 2 - 1, a = r() * 6.283, R = (0.75 + 0.35 * r()) * spread * 0.36, s = Math.sqrt(1 - u * u), k = r.in(0.85, 1.45), X = p[0] + Math.cos(a) * s * R * 1.25, Y = p[1] + u * R * 0.8, Z = p[2] + Math.sin(a) * s * R; b.add('leaf', g, X, Y, Z, { born: born + 0.15 + r() * 0.5, c: r.pick(['#4f8a2c', '#6aa838', '#3d7326', '#82b83f']), vary: 0.18, s: k, r: [r.in(-1.4, 0.6), a, r.in(-0.8, 0.8)], sway: [X * 1.3 + Z, 0.12, 1.5, 0], pivot: [X, Y, Z] }); }
}

function overhead(b, t) {
  const on = t.strings, lit = { born: t.people + 0.1 };
  stringLights(b, [-3.6, 6.6, 1.6], [3.5, 6.2, 1.4], 0.75, 30, on, lit); stringLights(b, [-4.3, 6.4, 3.4], [3.9, 7.4, 2.8], 0.9, 34, on + 0.2, lit); stringLights(b, [-3.2, 7.75, 0.4], [-0.1, 5.3, 2.6], 0.35, 14, on + 0.35, lit); stringLights(b, [3.2, 7.75, 0.4], [0.1, 5.3, 2.6], 0.35, 14, on + 0.35, lit);
  stringLights(b, [-3.15, 7.55, 0.32], [3.15, 7.55, 0.32], 0.04, 34, on + 0.1, { ...lit, bright: 6 }); flags(b, [-4.0, 5.4, 2.6], [3.8, 5.8, 2.2], 0.6, 24, { born: t.people + 0.3 });
  for (let i = 0; i < 6; i++) garland(b, [-2.9 + i * 0.967, 2.99, 0.36], [-2.9 + (i + 1) * 0.967, 2.99, 0.36], 0.13, 14, { born: t.people + 0.1 + i * 0.04 }); for (const k of [-1, 1]) for (let j = 0; j < 3; j++) garland(b, [k * (2.52 + j * 0.13), 2.96, 0.34], [k * (2.52 + j * 0.13), 1.5 + j * 0.24, 0.34], 0, 16, { born: t.people + 0.3 });
  // Electricity pole and street lamp
  const p = { born: t.rise + 1.7 }; bar(b, 'smooth', [3.55, 0, 3.0], [3.55, 7.6, 3.0], 0.1, 0.07, { ...p, c: '#7f7a78' }, 10); block(b, 'wood', 1.3, 0.1, 0.1, 3.55, 6.9, 3.0, { ...p, c: '#5b463a' }); for (const [a, c] of [[[3.05, 7.0, 3], [-4.2, 7.2, 2.2]], [[3.3, 7.0, 3], [-0.6, 7.6, 0.2]], [[3.9, 7.0, 3], [4.6, 8.6, 1.4]], [[4.05, 7.0, 3], [9, 7.4, 9]]]) cable(b, a, c, 0.45, 0.01, p);
  bar(b, 'smooth', [3.55, 5.0, 3.0], [2.65, 5.35, 3.4], 0.03, 0.03, { ...p, c: '#6a6666' }); b.add('smooth', lathe([[0.03, 0.16], [0.08, 0.12], [0.24, 0], [0.22, 0]], 16), 2.62, 5.24, 3.42, { ...p, c: '#2f6b57' }); b.add('bulb', orb(0.085, 12, 8), 2.62, 5.22, 3.42, { ...p, c: '#ffd9a0', glow: [14, t.lamp] });
}

function lane(b, t) {
  // Tea cart on the right with its stove and kettle
  const e = { born: t.people + 0.15 }; b.at(3.0, 0, 5.4, -0.5, () => {
    block(b, 'enamel', 1.7, 0.5, 0.9, 0, 0.62, 0, { ...e, c: '#c8472c' }); block(b, 'steel', 1.8, 0.04, 1.0, 0, 1.12, 0, { ...e, c: '#c9ced6' }); for (const k of [-1, 1]) for (const q of [-0.55, 0.55]) { b.add('plain', ring(0.3, 0.03, 8, 22), q, 0.33, k * 0.42, { ...e, c: '#22201f' }); for (let i = 0; i < 4; i++) b.add('steel', box(0.02, 0.6, 0.02), q, 0.33, k * 0.42, { ...e, c: '#b9bec6', r: [0, 0, (i * Math.PI) / 4] }); }
    for (const k of [-1, 1]) for (const q of [-0.42, 0.42]) bar(b, 'steel', [k * 0.8, 1.14, q], [k * 0.8, 2.25, q], 0.018, 0.018, { ...e, c: '#b9bec6' }); const roof = lathe([[1.36, 0], [0.7, 0.24], [0.02, 0.42]], 4); b.add('sheet', roof, 0, 2.25, 0, { ...e, c: '#ffc23a', r: [0, Math.PI / 4, 0], s: [1, 1, 0.62] });
    b.add('smooth', cyl(0.17, 0.2, 0.2, 18), 0.3, 1.24, 0, { ...e, c: '#3a3436' }); b.add('bulb', lathe([[0.1, 0], [0.12, 0.03], [0.04, 0.12], [0.004, 0.16]], 12), 0.3, 1.32, 0, { ...e, c: '#ff7a1c', glow: [5, t.people + 0.2], sway: [0, 0.25, 11, 0], pivot: [0.3, 1.32, 0] }); b.add('steel', lathe([[0.02, 0], [0.17, 0.01], [0.2, 0.1], [0.16, 0.22], [0.08, 0.27], [0.02, 0.29]], 20), 0.3, 1.46, 0, { ...e, c: '#dfe4ea' }); bar(b, 'steel', [0.46, 1.56, 0], [0.62, 1.72, 0], 0.03, 0.018, { ...e, c: '#dfe4ea' }); b.add('steel', ring(0.12, 0.012, 6, 16, Math.PI), 0.3, 1.72, 0, { ...e, c: '#4a4346' });
    for (let i = 0; i < 9; i++) b.add('smooth', cyl(0.036, 0.027, 0.085, 10), -0.55 + (i % 3) * 0.1, 1.185, -0.1 + Math.floor(i / 3) * 0.1, { ...e, c: '#b5653a', vary: 0.1 }); jar(b, -0.12, 1.16, 0.22, 0.09, 0.24, '#d9a25a', e); jar(b, -0.12, 1.16, -0.05, 0.09, 0.24, '#e8c78a', e); stringLights(b, [-0.85, 2.25, 0.5], [0.85, 2.25, 0.5], 0.05, 9, t.strings + 0.6, e);
  });
  // Balloons on a pole on the left
  const r = chance(41), cols = ['#ff4d6d', '#ffd23f', '#3bc1ff', '#7be07b', '#ff8c42', '#c77dff']; b.at(-2.75, 0, 5.6, 0, () => { bar(b, 'wood', [0, 0, 0], [0, 2.3, 0], 0.02, 0.02, { ...e, c: '#7a5233' }); for (let i = 0; i < 19; i++) { const a = r() * 6.283, d = r() * 0.42, x = Math.cos(a) * d, y = 2.35 + r() * 0.85, z = Math.sin(a) * d; b.add('gloss', lathe([[0.004, -0.2], [0.03, -0.19], [0.1, -0.12], [0.155, 0], [0.15, 0.09], [0.1, 0.16], [0.01, 0.185]], 16), x, y, z, { born: t.people + 0.3 + i * 0.03, c: cols[i % 6], sway: [i, 0.09, 1.3, 0], pivot: [x * 0.2, 1.7, z * 0.2] }); } });
  // Bricks, pots and a drain cover to break the straight edges
  for (const [x, z, s] of [[-3.45, 2.1, 1], [-3.2, 2.45, 0.8], [3.3, 2.0, 0.9]]) { b.add('stone', lathe([[0.02, 0], [0.16, 0.01], [0.2, 0.12], [0.24, 0.3], [0.27, 0.34], [0.25, 0.36]], 18), x, 0, z, { born: t.rise + 2, c: '#c4683c', s }); for (let i = 0; i < 16; i++) { const a = i * 2.4; bar(b, 'leaf', [x, 0.32 * s, z], [x + Math.cos(a) * 0.2 * s, (0.55 + (i % 4) * 0.11) * s, z + Math.sin(a) * 0.2 * s], 0.012, 0.03, { born: t.rise + 2.1, c: i % 3 ? '#4f8f35' : '#7fb544' }, 5); } }
}
