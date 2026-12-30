// A crowded small-town market: stalls, a traffic jam, a queue and a cow that is in no hurry. All names on the boards are plain words.
import * as THREE from 'three';
import { drawActor, W, H, FEET } from '../engine/actor.js';
import * as Wd from '../engine/world.js';
const { box, tube, ball, mesh, mat, paint, sign, rng } = Wd, V3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const MARKET_X = 1500;

const LOOKS = [
  { gender: 'male', skin: '#bd8456', hair: '#4a4340', style: 'turban', outfit: 'kurta', main: '#fbf4e4', accent: '#2f8f5b', legs: '#e9dfca', moustache: true, height: 1.74 },
  { gender: 'female', skin: '#dba679', hair: '#221613', style: 'long', outfit: 'saree', main: '#8e2a7e', accent: '#f59e0b', bindi: true, height: 1.58 },
  { gender: 'male', skin: '#c08a5a', hair: '#2a201c', style: 'short', outfit: 'shirt', main: '#3c6fb8', accent: '#fff', legs: '#51525c', beard: true, height: 1.72 },
  { gender: 'female', skin: '#cd9465', hair: '#1c1311', style: 'dupatta', outfit: 'suit', main: '#e2475b', accent: '#ffd166', height: 1.55 },
  { gender: 'male', skin: '#c98d5e', hair: '#3a302b', style: 'short', outfit: 'kurta', main: '#9ec7b8', accent: '#5b3a78', legs: '#e9dfca', glasses: true, moustache: true, height: 1.7 },
  { gender: 'female', skin: '#d39c6c', hair: '#1f1512', style: 'bun', outfit: 'saree', main: '#c2410c', accent: '#1fa39a', bindi: true, height: 1.6 },
  { gender: 'male', skin: '#b97a4e', hair: '#1a1210', style: 'monkey', cap: '#6b4fa0', outfit: 'shirt', main: '#b98a3e', accent: '#fff', legs: '#3f4a5c', height: 1.68 },
  { gender: 'male', skin: '#cb8f61', hair: '#241814', style: 'curly', outfit: 'shirt', main: '#e9e2d0', accent: '#fff', legs: '#3b3a46', height: 1.75 },
];

/** Someone in the crowd: drawn once, then only moved a little. */
function extra(parent, k, x, z, state = {}, flip = false) {
  const look = LOOKS[k % LOOKS.length], u = look.height / 900, s = 0.5, g = new THREE.Group();
  const map = paint(W * s, H * s, (c) => { c.setTransform(s, 0, 0, s, 0, 0); drawActor(c, look, { mood: 'deadpan', armL: [14, 16], armR: [14, 16], look: [0, 0], ...state }); });
  const geo = new THREE.PlaneGeometry(W * u, H * u); geo.translate(0, (FEET - H / 2) * u, 0); const card = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide })); card.layers.set(Wd.NOINK); if (flip) card.scale.x = -1;
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), new THREE.MeshBasicMaterial({ color: '#1a0c18', transparent: true, opacity: 0.32, depthWrite: false })); blob.scale.y = 0.42; blob.rotation.x = -Math.PI / 2; blob.position.y = 0.015; blob.layers.set(Wd.NOINK);
  g.add(card, blob); g.position.set(x, 0, z); g.userData = { card, k: k * 1.7 + x }; parent.add(g); return g;
}

function stall(parent, x, z, side, word, color, heap, seed) {
  const g = new THREE.Group(), r = rng(seed); box(g, 1.9, 0.78, 1.0, '#a86a3d', 0, 0, 0); box(g, 2.0, 0.07, 1.1, '#d9a566', 0, 0.78, 0);
  for (let i = 0; i < 3; i++) { const bx = -0.62 + i * 0.62; box(g, 0.54, 0.16, 0.7, '#8a5a34', bx, 0.85, 0.1); for (let j = 0; j < 11; j++) ball(g, 0.085 + r() * 0.035, heap[i], bx - 0.17 + r() * 0.34, 1.03 + r() * 0.12, -0.12 + r() * 0.44); }
  for (const [a, b] of [[-0.95, -0.5], [0.95, -0.5], [-0.95, 0.62], [0.95, 0.62]]) tube(g, 0.035, 0.035, 2.25, '#7a4a35', a, 0, b, 8);
  for (let i = 0; i < 8; i++) { const s = mesh(new THREE.BoxGeometry(0.27, 0.04, 1.6), mat(i % 2 ? '#fff4e2' : color), g, -0.945 + i * 0.27, 2.3, 0.18); s.rotation.x = 0.24; }
  const b = mesh(new THREE.PlaneGeometry(1.7, 0.5), new THREE.MeshBasicMaterial({ map: sign([[word, 0.58, 150]], { w: 850, h: 250, bg: color, shadow: '#26161c' }) }), g, 0, 2.62, 0.72, false); b.rotation.x = -0.06; box(g, 1.78, 0.58, 0.06, '#5a3a2c', 0, 2.33, 0.66);
  g.position.set(x, 0, z); g.rotation.y = side * 0.95; parent.add(g); return g;
}

/** Anybody else's scooter: another colour and no number plate. */
function scooter(parent, color, x, z, turn) {
  const s = Wd.scooter(); s.traverse((m) => { if (!m.isMesh) return; if (m.geometry.type === 'PlaneGeometry') m.visible = false; else if (m.material.color?.getHexString() === 'f97316') { m.material = m.material.clone(); m.material.color.set(color); } }); s.position.set(x, 0, z); s.rotation.y = turn; parent.add(s); return s;
}

function rickshaw(parent, x, z, turn) {
  const g = new THREE.Group(), T = '#1fa39a', K = '#2a2630'; box(g, 1.15, 0.52, 2.0, T, 0, 0.32, -0.2); box(g, 0.86, 0.62, 0.3, T, 0, 0.36, 0.95); box(g, 1.25, 0.09, 2.5, '#ffd166', 0, 1.82, -0.05); for (const [a, b] of [[-0.54, 1.02], [0.54, 1.02], [-0.54, -1.1], [0.54, -1.1]]) box(g, 0.05, 1.0, 0.05, K, a, 0.84, b);
  const glass = mesh(new THREE.PlaneGeometry(1.02, 0.66), new THREE.MeshBasicMaterial({ color: '#cfe9f4', transparent: true, opacity: 0.55 }), g, 0, 1.38, 1.05, false); glass.layers.set(Wd.NOINK); for (const a of [-0.28, 0.28]) ball(g, 0.09, new THREE.MeshBasicMaterial({ color: '#fff6cf' }), a, 0.72, 1.12);
  const wheel = (a, b) => { const t = mesh(new THREE.TorusGeometry(0.2, 0.08, 10, 22), mat(K), g, a, 0.28, b); t.rotation.y = Math.PI / 2; }; wheel(0, 1.05); wheel(-0.52, -0.85); wheel(0.52, -0.85); g.position.set(x, 0, z); g.rotation.y = turn; parent.add(g); return g;
}

export function buildMarket({ make }, sets) {
  const m = make('market', MARKET_X), dirt = mat(Wd.ground('#dcb58b', ['#c99b6b', '#ecd0a6', '#b98a5e'], [6, 26])); m.add(Wd.sky('#5a9fe0', '#ffe9c9')); Wd.clouds(m, 23, '#fff6ea', 8, 0, 0); const g = mesh(new THREE.PlaneGeometry(70, 120), dirt, m, 0, 0, -30); g.rotation.x = -Math.PI / 2;
  for (let i = 0; i < 6; i++) for (const k of [-1, 1]) { const q = Wd.house(120 + i * 3 + (k > 0 ? 1 : 0), { floors: i % 2 ? 2 : 1 }); q.position.set(k * 7.2, 0, 1 - i * 6.2); q.rotation.y = (-k * Math.PI) / 2; m.add(q); }
  const VEG = ['#e2475b', '#5fae52', '#f59e0b'], FRUIT = ['#f97316', '#ffd166', '#8fbf4d'], SPICE = ['#c3172f', '#f2b01e', '#8a5a34'], CLOTH = ['#8e44ad', '#19a5a0', '#e2475b'];
  [[-3.3, 0.6, 1, 'सब्ज़ी', '#2f8f5b', VEG], [3.3, 0.2, -1, 'फल', '#e2475b', FRUIT], [-3.5, -3.6, 1, 'मसाले', '#c2410c', SPICE], [3.5, -4.0, -1, 'कपड़ा', '#6b4fa0', CLOTH], [-3.6, -8.4, 1, 'चाट', '#d9480f', FRUIT], [3.6, -8.8, -1, 'बर्तन', '#2f6fed', ['#c9d3dc', '#d5dde4', '#aab6c1']], [-3.7, -13.4, 1, 'मिठाई', '#e2475b', FRUIT], [3.7, -13.8, -1, 'जूते', '#19a5a0', CLOTH]].forEach(([x, z, s, w, c, h], i) => stall(m, x, z, s, w, c, h, 300 + i));
  for (let i = 0; i < 5; i++) { Wd.bunting(m, V3(-4.6, 4.9, 1 - i * 5), V3(4.6, 5.2, 0.4 - i * 5), 15, 0.8); Wd.pole(m, 4.9, 1.5 - i * 7); if (i) for (const k of [-0.5, 0, 0.5]) Wd.wire(m, V3(4.9 + k, 5.85, 1.5 - (i - 1) * 7), V3(4.9 + k, 5.85, 1.5 - i * 7), 0.6 + Math.abs(k)); Wd.wire(m, V3(-4.8, 5.4 + (i % 2) * 0.5, 1 - i * 5), V3(4.9, 5.85, -2 - i * 5), 0.9); }
  const people = []; const add = (p, ...a) => people.push(extra(p, ...a));
  // The far crowd is always there.
  const rr = rng(41); for (let i = 0; i < 17; i++) add(m, i, -2.3 + ((i * 1.37) % 4.6), -5 - i * 0.85, { mood: i % 3 ? 'deadpan' : 'worry', hold: i % 2 ? { L: 'bag' } : {}, bagColor: ['#2f6fed', '#8a3b2a', '#5fae52'][i % 3] }, rr() < 0.5);
  const spots = { jam: new THREE.Group(), line: new THREE.Group(), busy: new THREE.Group() }; Object.values(spots).forEach((s) => m.add(s));
  const shake = [scooter(spots.jam, '#5fae52', 1.7, 0.2, -0.3), rickshaw(spots.jam, 1.25, -2.9, -0.1), scooter(spots.jam, '#e2475b', -1.5, -2.9, 0.15), rickshaw(spots.jam, -0.55, -5.2, 0.05), scooter(spots.jam, '#2f6fed', 0.35, -3.6, 0)];
  add(spots.jam, 7, 1.8, -0.5, { mood: 'angry', armL: [60, 100] }); add(spots.jam, 2, -1.55, -3.6, { mood: 'angry', armR: [120, 60] }); add(spots.jam, 6, 0.42, -4.3, { mood: 'angry', armL: [120, 40] });
  if (sets.cow) { const c = sets.cow.clone(); c.visible = true; c.position.set(-0.4, 0.96, -1.5); c.rotation.set(0, 0.1, 0); spots.jam.add(c); spots.cow = c; }
  // A queue that goes on and on, up to the counter at the back.
  for (let i = 0; i < 9; i++) add(spots.line, [4, 1, 0, 5, 2, 3, 7, 6, 1][i], [0.74, 0.86, 0.84, 0.82, 0.72, 0.6, 0.42, 0.2, -0.05][i], 1.5 - i * 0.95, { mood: ['happy', 'deadpan', 'deadpan', 'worry', 'angry', 'deadpan', 'worry', 'deadpan', 'deadpan'][i], ...(i === 0 ? { mouth: 0.6, armR: [70, 96] } : { hold: i % 2 ? { L: 'bag' } : {} }) });
  add(spots.line, 6, -1.35, 0.4, { mood: 'worry', armL: [66, 104] }); add(spots.line, 3, -1.75, -0.9, { mood: 'deadpan', hold: { L: 'bag' } });
  // Shoulder to shoulder.
  [[-1.25, 1.2, 1], [1.3, 1.35, 7], [-0.75, 0.1, 4], [0.85, 0.2, 5], [-1.8, -0.6, 0], [1.9, -0.4, 2], [0.1, -1.0, 3], [-1.0, -1.7, 6], [1.15, -1.9, 1]].forEach(([x, z, k], i) => add(spots.busy, k, x, z, { mood: i % 3 === 0 ? 'worry' : i % 3 === 1 ? 'deadpan' : 'angry', hold: i % 2 ? { L: 'bag', R: 'bag' } : { L: 'bag' }, bagColor: ['#2f6fed', '#5fae52', '#8e44ad'][i % 3] }, i % 2 === 0));
  /** Shows one corner of the market and keeps the crowd alive. */
  m.userData.play = (spot, T, cam) => { for (const k of ['jam', 'line', 'busy']) spots[k].visible = k === spot; for (const p of people) { const { card, k } = p.userData; card.position.y = Math.abs(Math.sin(T * 2.2 + k)) * 0.018; card.rotation.y = Math.atan2(cam.position.x - (MARKET_X + p.position.x), cam.position.z - p.position.z); card.rotation.z = Math.sin(T * 1.5 + k) * 0.012; } shake.forEach((s, i) => { s.position.y = Math.abs(Math.sin(T * 26 + i)) * 0.008; }); if (spots.cow) spots.cow.position.y = 0.96 + Math.sin(T * 1.4) * 0.008; };
  return m;
}
