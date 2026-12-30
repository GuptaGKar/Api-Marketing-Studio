// The shared stage: town, shop, kitchen, props, phone, captions. A film only adds its shots.
import * as THREE from 'three';
import { Actor, Film3D } from './render.js';
import { CAST } from './actor.js';
import * as Wd from './world.js';
import { drawBasket, drawTouch, loadScreens, SPOT } from './app-screens.js';

const { box, tube, ball, mesh, mat, paint, sign, rng } = Wd;
export const FPS = 30;
export const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const glide = (x) => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10); };
export const out = (x) => 1 - (1 - clamp(x)) ** 3;
export const back = (x) => { x = clamp(x); const c = 1.9; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
export const lerp = (a, b, k) => a + (b - a) * k;

/** order.screen: the real app screen the phone starts on, 'basket' (slide to order) or 'cookies' (tap ADD).
 * order.cast, order.voice and order.end replace the film's own people, lines and closing words (used by films/auto). */
export async function createStage(w, h, order, extend) {
  await Promise.all(['A', 'आटा ₹'].map((t) => document.fonts.load("800 40px 'Baloo 2'", t)));
  const voice = order.voice || await (await fetch('voice.json')).json(); const say = Object.fromEntries(voice.map((v) => [v.id, v]));
  const screens = await loadScreens(order.screen, 'placed');
  const film = new Film3D(w, h), { scene, cam } = film;
  const A = Object.fromEntries(Object.entries(order.cast || CAST).map(([k, l]) => [k, new Actor(film, l, order.cast || ['meera', 'dadi', 'bhaiya', 'rohan', 'chintu', 'uncle'].includes(k) ? 0.9 : 0.62)]));
  const sets = {}; const make = (n, x) => { const g = new THREE.Group(); g.position.x = x; scene.add(g); sets[n] = g; return g; };

  /* ---------------- sets ---------------- */
  const dirt = mat(Wd.ground('#e3b884', ['#d39f68', '#efcd9e', '#c98f5c'], [5, 30])), grass = mat(Wd.ground('#86b457', ['#6f9f47', '#a3c86b', '#5f8e3f'], [26, 26])), stone = mat(Wd.ground('#d9b79a', ['#c79f82', '#e8cdb4'], [8, 8]));

  // The lane in front of Meera Didi's house.
  const lane = make('lane', 0); { const day = Wd.sky('#3d8fdc', '#cfe6f5'); lane.add(day); Wd.clouds(lane, 4, '#ffffff', 10, 0, 0);
    const g = mesh(new THREE.PlaneGeometry(300, 300), grass, lane, 0, -0.03, 0); g.rotation.x = -Math.PI / 2; const r = mesh(new THREE.PlaneGeometry(11, 120), dirt, lane, 0, 0, 30); r.rotation.x = -Math.PI / 2;
    lane.add(Wd.house(11, { w: 6.4, floors: 2, color: '#ffcf5c', doorX: 0 })); [[-8.2, 21, 0], [8.4, 33, 0]].forEach(([x, s]) => { const q = Wd.house(s, { w: 5.4 }); q.position.set(x, 0, -1.4); lane.add(q); });
    for (let i = 0; i < 5; i++) for (const k of [-1, 1]) { const q = Wd.house(40 + i * 2 + (k > 0 ? 1 : 0), { floors: i % 2 ? 1 : 2 }); q.position.set(k * 6.1, 0, 8.6 + i * 6.4); q.rotation.y = (-k * Math.PI) / 2; lane.add(q); }
    [[-12, -12, 1.6], [11, -10, 1.8], [-4.6, 4.2, 0.62], [15, 3, 1.5]].forEach(([x, z, s], i) => { const t = Wd.tree(i + 3, s); t.position.set(x, 0, z); lane.add(t); });
    for (let i = 0; i < 4; i++) { Wd.pole(lane, 4.5, 3.4 + i * 10); if (i) for (const k of [-0.5, 0, 0.5]) Wd.wire(lane, V3(4.5 + k, 5.85, 3.4 + (i - 1) * 10), V3(4.5 + k, 5.85, 3.4 + i * 10), 0.55); }
    Wd.bunting(lane, V3(-4.3, 5.4, 6), V3(4.3, 5.7, 6)); Wd.bunting(lane, V3(-4.3, 5.6, 12), V3(4.3, 5.2, 12.6));
    // tulsi pot, cot, cycle-shop colour
    box(lane, 0.8, 0.7, 0.8, '#e2475b', -2.5, 0, 1.6); box(lane, 0.95, 0.12, 0.95, '#fff1d6', -2.5, 0.7, 1.6); for (let i = 0; i < 6; i++) ball(lane, 0.2, i % 2 ? '#4f9a4a' : '#63b356', -2.5 + Math.sin(i * 2) * 0.2, 1.02 + (i % 3) * 0.17, 1.6 + Math.cos(i * 2) * 0.2);
    for (const [x, z, c] of [[2.45, 1.4, '#2f6fed'], [2.95, 1.75, '#1fa39a']]) { tube(lane, 0.24, 0.18, 0.42, c, x, 0, z); for (let i = 0; i < 5; i++) ball(lane, 0.13, i % 2 ? '#e2475b' : '#5fae52', x + Math.sin(i * 1.4) * 0.17, 0.55 + (i % 3) * 0.1, z + Math.cos(i * 1.4) * 0.17); }
  }

  // Kitchen.
  const kit = make('kitchen', 500); { const wall = mat(Wd.plaster('#9ed3c8', 77, 1024, 512)); const f = mesh(new THREE.PlaneGeometry(9, 8), mat(Wd.tiles('#f3dcc0', '#dd9f7a', [7, 6])), kit, 0, 0, 0.6); f.rotation.x = -Math.PI / 2;
    box(kit, 7.6, 3.9, 0.2, wall, 0, 0, -2.3); box(kit, 0.2, 3.9, 6, mat(Wd.plaster('#8cc7bb', 78)), -3.5, 0, 0.6); box(kit, 0.2, 3.9, 6, mat(Wd.plaster('#8cc7bb', 79)), 3.5, 0, 0.6); box(kit, 7.6, 0.16, 6, '#f6ead2', 0, 3.9, 0.6);
    const back = mesh(new THREE.PlaneGeometry(6.8, 0.95), mat(Wd.tiles('#fff4e2', '#f6c9a0', [14, 2])), kit, 0, 1.42, -2.19);
    box(kit, 6.8, 0.92, 0.85, '#c96f4a', 0, 0, -1.82); box(kit, 6.95, 0.09, 0.98, '#3b3a46', 0, 0.92, -1.8); for (let i = 0; i < 5; i++) box(kit, 1.18, 0.7, 0.03, i % 2 ? '#e88b5e' : '#e27f52', -2.7 + i * 1.35, 0.1, -1.385);
    Wd.shelfWall(kit, -3.1, 0.3, [2.18, 2.86], -2.0, 5, 0.42);
    // window with morning light
    box(kit, 1.72, 1.5, 0.08, '#fff4e2', 1.95, 1.95, -2.18); const view = mesh(new THREE.PlaneGeometry(1.5, 1.28), new THREE.MeshBasicMaterial({ map: paint(512, 440, (g) => { const q = g.createLinearGradient(0, 0, 0, 440); q.addColorStop(0, '#8fcdf5'); q.addColorStop(1, '#fff2cf'); g.fillStyle = q; g.fillRect(0, 0, 512, 440); g.fillStyle = '#fff6d8'; g.beginPath(); g.arc(360, 120, 52, 0, 7); g.fill(); g.fillStyle = '#7fb65a'; g.beginPath(); g.ellipse(140, 440, 260, 120, 0, 0, 7); g.fill(); g.fillStyle = '#5f9d49'; g.beginPath(); g.ellipse(430, 450, 220, 90, 0, 0, 7); g.fill(); }), color: '#ffffff' }), kit, 1.95, 2.7, -2.13, false); view.material.color.setScalar(1.25); for (const x of [1.45, 1.95, 2.45]) box(kit, 0.05, 1.3, 0.05, '#7a4a35', x, 2.06, -2.08); box(kit, 1.5, 0.05, 0.05, '#7a4a35', 1.95, 2.68, -2.08);
    // stove, tawa, pots
    box(kit, 0.95, 0.14, 0.55, '#c9d3dc', 1.5, 1.01, -1.75); for (const x of [1.28, 1.72]) tube(kit, 0.13, 0.13, 0.04, '#2a2630', x, 1.15, -1.75); tube(kit, 0.27, 0.24, 0.05, '#2a2630', 1.28, 1.19, -1.75); tube(kit, 0.22, 0.19, 0.28, '#d5dde4', 1.76, 1.19, -1.75); Wd.dabba(kit, -1.0, 1.01, -1.85, 1.05, '#c9d3dc'); Wd.dabba(kit, -1.45, 1.01, -1.85, 0.85, '#e9c46a'); Wd.dabba(kit, 2.6, 1.01, -1.8, 1.0, '#e9c46a'); tube(kit, 0.1, 0.1, 0.42, '#c3172f', -2.2, 1.01, -1.8); tube(kit, 0.09, 0.09, 0.36, '#f9b233', -2.45, 1.01, -1.8);
    const cal = mesh(new THREE.PlaneGeometry(0.62, 0.86), new THREE.MeshBasicMaterial({ map: paint(300, 420, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 300, 420); g.fillStyle = '#ea580c'; g.fillRect(0, 0, 300, 170); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = "800 56px 'Baloo 2'"; g.fillText('बालाजी', 150, 104); g.fillStyle = '#7c2d12'; g.font = "700 25px 'Baloo 2'"; for (let i = 0; i < 28; i++) g.fillText(i + 1, 40 + (i % 7) * 37, 218 + Math.floor(i / 7) * 52); }) }), kit, 0.72, 2.75, -2.17, false);
    tube(kit, 0.012, 0.012, 0.6, '#2a2630', 0, 3.3, 0.2, 6); const lampShade = mesh(new THREE.ConeGeometry(0.3, 0.26, 20, 1, true), mat('#e2475b', { side: THREE.DoubleSide }), kit, 0, 3.26, 0.2); ball(kit, 0.09, new THREE.MeshBasicMaterial({ color: '#fff0b8' }), 0, 3.15, 0.2);
    // Dadi's stool
    tube(kit, 0.34, 0.3, 0.1, '#c9854f', -1.75, 0.42, 0.1); for (const [a, b] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) tube(kit, 0.035, 0.035, 0.42, '#8a5a34', -1.75 + a, 0, 0.1 + b, 8);
  }

  kit.children.forEach((m) => { if (m.isMesh && (m.position.y > 3.6 || Math.abs(m.position.x) > 3.3)) m.castShadow = false; });

  // Balaji Provision Store.
  const shop = make('shop', -500); let shopLights = []; const daySky = Wd.sky('#3d8fdc', '#cfe6f5'), goldSky = Wd.sky('#7f7fc4', '#ffcf8f', '#ffb35c'); { shop.add(daySky, goldSky); Wd.clouds(shop, 9, '#ffffff', 9, 0, 0);
    const g = mesh(new THREE.PlaneGeometry(300, 300), grass, shop, 0, -0.03, 0); g.rotation.x = -Math.PI / 2; const r = mesh(new THREE.PlaneGeometry(60, 13), mat(Wd.ground('#e3b884', ['#d39f68', '#efcd9e'], [16, 4])), shop, 0, 0, 5.4); r.rotation.x = -Math.PI / 2;
    const wall = mat(Wd.plaster('#ffe2b0', 12)); box(shop, 0.7, 3.5, 4.4, wall, -3, 0, -2.2); box(shop, 0.7, 3.5, 4.4, wall, 3, 0, -2.2); box(shop, 6.7, 2.35, 4.4, wall, 0, 2.95, -2.2); box(shop, 5.3, 2.95, 0.2, '#fff1d6', 0, 0, -4.2); const f = mesh(new THREE.PlaneGeometry(5.3, 4.2), mat(Wd.tiles('#fbe6c8', '#e9b98c', [6, 5])), shop, 0, 0.16, -2.1); f.rotation.x = -Math.PI / 2; box(shop, 7.1, 0.16, 1.3, '#c9854f', 0, 0, 0.5); box(shop, 6.9, 0.2, 4.6, '#ffd9a0', 0, 5.3, -2.2);
    Wd.shelfWall(shop, -2.6, 2.6, [0.55, 1.12, 1.69, 2.26], -3.85, 21, 0.3); for (const k of [-1, 1]) { const s = new THREE.Group(); s.position.set(k * 2.52, 0, -2.3); s.rotation.y = (-k * Math.PI) / 2; Wd.shelfWall(s, -1.4, 1.4, [0.55, 1.12, 1.69, 2.26], 0, 30 + k, 0.32); shop.add(s); }
    const board = mesh(new THREE.BoxGeometry(4.34, 2.08, 0.16), mat('#7c2d12'), shop, 0, 4.2, 0.14); const face = mesh(new THREE.PlaneGeometry(4.18, 1.92), new THREE.MeshBasicMaterial({ map: sign([['बालाजी', 0.345, 272], ['प्रोविज़न स्टोर', 0.635, 172, '#fff1d6'], ['BALAJI PROVISION STORE', 0.815, 74, '#ffe08a']], { w: 1300, h: 597, bg: '#ea580c', shadow: '#7c2d12', band: '#ffd166' }) }), shop, 0, 4.2, 0.23, false);
    for (let i = 0; i < 11; i++) { const s = mesh(new THREE.BoxGeometry(0.62, 0.05, 1.5), mat(i % 2 ? '#fff4e2' : '#e2475b'), shop, -3.1 + i * 0.62, 2.98, 0.72); s.rotation.x = 0.34; mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.04, 16, 1, false, 0, Math.PI), mat(i % 2 ? '#fff4e2' : '#e2475b'), shop, -3.1 + i * 0.62, 2.74, 1.44).rotation.set(Math.PI / 2, Math.PI / 2, 0); }
    box(shop, 3.9, 0.95, 0.62, '#c9682f', -0.45, 0.16, -0.62); box(shop, 4.05, 0.08, 0.74, '#fff1d6', -0.45, 1.11, -0.6); for (let i = 0; i < 6; i++) box(shop, 0.56, 0.66, 0.03, i % 2 ? '#f0913f' : '#f7a859', -2.1 + i * 0.65, 0.28, -0.3);
    const jr = rng(5); for (let i = 0; i < 5; i++) { const x = -2.15 + i * 0.36; tube(shop, 0.14, 0.14, 0.34, ['#e2475b', '#f9b233', '#7bc043', '#ffd9a0', '#8e44ad'][i], x, 1.19, -0.55); tube(shop, 0.1, 0.12, 0.08, '#e2475b', x, 1.53, -0.55); }
    for (const [x, z, c, c2] of [[-2.35, 0.75, '#c9a36a', '#f3d06f'], [-1.62, 0.95, '#c9a36a', '#e2744b'], [2.35, 0.7, '#c9a36a', '#fff4e2'], [1.72, 0.98, '#c9a36a', '#8fae4c']]) { const s = tube(shop, 0.34, 0.3, 0.56, c, x, 0.16, z); const l = mesh(new THREE.TorusGeometry(0.33, 0.07, 10, 22), mat('#dcbd8a'), shop, x, 0.74, z); l.rotation.x = Math.PI / 2; const m = ball(shop, 0.31, c2, x, 0.68, z); m.scale.y = 0.45; }
    const hr = rng(8); for (let i = 0; i < 9; i++) { const x = -2.35 + i * 0.59; Wd.pack(shop, hr, x, 2.66, 0.02, 0.27, 0.27); }
    for (let i = 0; i < 13; i++) { const b = ball(shop, 0.07, new THREE.MeshBasicMaterial({ color: '#ffe9a8' }), -3.1 + i * 0.517, 3.14 - Math.abs(Math.sin(i * 1.3)) * 0.06, 0.34); shopLights.push(b); }
    [[-7.4, 61], [7.6, 63], [-13.4, 65], [13.6, 68]].forEach(([x, s]) => { const q = Wd.house(s, {}); q.position.set(x, 0, -0.6); shop.add(q); }); for (const [x, z, s] of [[-9.8, -9, 2], [9.2, -10, 2.1], [0, -13, 2.4], [-18, 2, 1.7]]) { const t = Wd.tree(x + 50, s); t.position.set(x, 0, z); shop.add(t); } Wd.pole(shop, 4.4, 1.6); Wd.pole(shop, -11, 1.6); for (const k of [-0.5, 0, 0.5]) Wd.wire(shop, V3(4.4 + k, 5.85, 1.6), V3(-11 + k, 5.85, 1.6), 1.0);
    shop.userData = { flags: Wd.bunting(shop, V3(-5.2, 5.2, 2.4), V3(4.4, 5.7, 1.7), 15, 0.9), r: jr };
  }

  // The road between the villages.
  const STONES = [['सोराना', '8 km', 18, -1], ['पिलखनी', '4 km', 43.5, 1], ['सरसावा', '1 km', 75, -1]];
  const ride = make('ride', 1000); { ride.add(Wd.sky('#2f86d8', '#d8ecf6')); Wd.clouds(ride, 17, '#ffffff', 12, 0, 60); const g = mesh(new THREE.PlaneGeometry(500, 500), grass, ride, 0, -0.04, 80); g.rotation.x = -Math.PI / 2; const r = mesh(new THREE.PlaneGeometry(6.2, 420), mat(Wd.ground('#dcb07d', ['#c9965f', '#ecc997', '#bb8654'], [2, 90])), ride, 0, 0, 80); r.rotation.x = -Math.PI / 2;
    const q = rng(77); for (let z = -40; z < 170; z += 5.2) for (const k of [-1, 1]) { const pick = q(); if (STONES.some((s) => s[3] === k && z - s[2] > -9 && z - s[2] < 7)) continue; if (pick < 0.36) { const t = Wd.tree(z * 3 + k, 1 + q() * 0.6); t.position.set(k * (5.4 + q() * 3), 0, z); ride.add(t); } else if (pick < 0.62) { for (let i = 0; i < 3; i++) { const c = Wd.cane(z + i * 9 + k); c.position.set(k * (4.4 + i * 1.7), 0, z + (i - 1) * 1.1); ride.add(c); } } else if (pick < 0.86) { const o = Wd.house(Math.abs(z * 2 + k * 9) + 5, {}); o.position.set(k * 6.8, 0, z); o.rotation.y = (-k * Math.PI) / 2; ride.add(o); } }
    for (let i = 0; i < 9; i++) { const z = -30 + i * 22; Wd.pole(ride, 3.7, z); if (i) for (const k of [-0.5, 0, 0.5]) Wd.wire(ride, V3(3.7 + k, 5.85, z - 22), V3(3.7 + k, 5.85, z), 1.1); }
  }
  const stones = STONES.map(([t, km, z, k]) => { const m = Wd.milestone(t, km); m.position.set(k * 4.3, 0, z); m.rotation.y = -k * 0.2; m.scale.setScalar(2.25); ride.add(m); return m; });
  const cow = (() => { const t = paint(700, 520, (g) => { const I = '#26161c'; g.lineJoin = g.lineCap = 'round'; g.lineWidth = 9; g.strokeStyle = I; const f = (d, c) => { const p = new Path2D(d); g.fillStyle = c; g.fill(p); g.stroke(p); }; for (const x of [190, 250, 440, 500]) f(`M${x} 330 h44 v150 h-44Z`, '#fdf6ea'); f('M150 190 Q160 130 300 140 L520 146 Q590 160 580 260 Q576 350 500 356 L230 356 Q150 350 150 190Z', '#fdf6ea'); g.save(); g.clip(new Path2D('M150 190 Q160 130 300 140 L520 146 Q590 160 580 260 Q576 350 500 356 L230 356 Q150 350 150 190Z')); g.fillStyle = '#a4613c'; for (const [x, y, a, b] of [[330, 180, 80, 50], [520, 300, 70, 60], [210, 320, 50, 40]]) { g.beginPath(); g.ellipse(x, y, a, b, 0.4, 0, 7); g.fill(); } g.restore(); f('M70 120 Q60 60 130 60 Q206 62 200 140 Q196 236 134 240 Q76 236 70 120Z', '#fdf6ea'); f('M82 196 Q134 172 188 196 Q184 244 134 246 Q86 244 82 196Z', '#f2b9a5'); f('M66 92 Q26 78 16 110 Q40 130 72 122Z M202 92 Q242 78 252 110 Q228 130 198 122Z', '#a4613c'); f('M88 66 Q66 30 84 8 Q100 34 112 58Z M180 66 Q202 30 184 8 Q168 34 156 58Z', '#e8d9b8'); g.fillStyle = I; for (const x of [106, 162]) { g.beginPath(); g.arc(x, 130, 10, 0, 7); g.fill(); } for (const x of [118, 150]) { g.beginPath(); g.arc(x, 212, 6, 0, 7); g.fill(); } f('M110 262 h48 l10 34 h-68Z', '#f3c64b'); }); const m = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2), new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.5, alphaToCoverage: true })); m.layers.set(Wd.NOINK); ride.add(m); m.position.set(-2.5, 0.96, 75); return m; })();

  // The courtyard where everybody eats.
  const yard = make('yard', -1000); { yard.add(Wd.sky('#4d95dd', '#ffe6bd')); Wd.clouds(yard, 31, '#fff6ea', 8, 0, 0); const f = mesh(new THREE.PlaneGeometry(16, 14), stone, yard, 0, 0, 0); f.rotation.x = -Math.PI / 2; const w = mat(Wd.plaster('#f4a988', 91, 1024, 512)); box(yard, 13, 3.2, 0.3, w, 0, 0, -4); box(yard, 13.3, 0.2, 0.55, '#fff1d6', 0, 3.2, -4); box(yard, 0.3, 3.2, 9, mat(Wd.plaster('#eea07f', 92)), -4.6, 0, 0); box(yard, 0.3, 3.2, 9, mat(Wd.plaster('#eea07f', 93)), 4.6, 0, 0);
    for (const x of [-2.4, 2.4]) { box(yard, 1.5, 2.3, 0.1, '#fff1d6', x, 0, -3.84); box(yard, 1.2, 2.1, 0.1, x < 0 ? '#2f6f8f' : '#8a3b2a', x, 0, -3.8); } const t = Wd.tree(8, 1.9); t.position.set(-3, 0, -7); yard.add(t); const t2 = Wd.tree(14, 1.7); t2.position.set(4, 0, -6.6); yard.add(t2); box(yard, 0.9, 0.8, 0.9, '#1fa39a', 0, 0, -3.2); box(yard, 1.05, 0.12, 1.05, '#fff1d6', 0, 0.8, -3.2); for (let i = 0; i < 8; i++) ball(yard, 0.22, i % 2 ? '#4f9a4a' : '#63b356', Math.sin(i * 2) * 0.24, 1.14 + (i % 3) * 0.2, -3.2 + Math.cos(i * 2) * 0.2);
    Wd.bunting(yard, V3(-4.5, 3.5, -2.6), V3(4.5, 3.6, -2.8), 15, 0.7); Wd.bunting(yard, V3(-4.5, 3.8, 0.4), V3(4.5, 3.5, 0), 15, 0.8); const rug = mesh(new THREE.PlaneGeometry(5.2, 3.4), mat(paint(700, 460, (g) => { g.fillStyle = '#b8324a'; g.fillRect(0, 0, 700, 460); g.strokeStyle = '#ffd166'; g.lineWidth = 16; g.strokeRect(26, 26, 648, 408); g.fillStyle = '#ffd166'; for (let i = 0; i < 12; i++) for (let j = 0; j < 7; j++) if ((i + j) % 2) { g.save(); g.translate(75 + i * 50, 80 + j * 50); g.rotate(0.785); g.fillRect(-9, -9, 18, 18); g.restore(); } })), yard, 0, 0.012, 0.3); rug.rotation.x = -Math.PI / 2; tube(yard, 0.62, 0.55, 0.34, '#c9854f', 0, 0, 0.9, 26); tube(yard, 0.66, 0.66, 0.05, '#e0a468', 0, 0.34, 0.9, 26); tube(yard, 0.44, 0.4, 0.05, '#d5dde4', 0, 0.39, 0.9, 28); }
  const rotiGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.035, 26), rotiMat = mat(paint(256, 256, (g) => { g.fillStyle = '#f0cf98'; g.fillRect(0, 0, 256, 256); const r = rng(3); for (let i = 0; i < 26; i++) { g.globalAlpha = 0.55; g.fillStyle = r() < 0.6 ? '#b9743a' : '#d99f5e'; g.beginPath(); g.ellipse(r() * 256, r() * 256, 5 + r() * 15, 4 + r() * 11, r() * 3, 0, 7); g.fill(); } })); const rotis = Array.from({ length: 46 }, () => { const m = mesh(rotiGeo, rotiMat, yard); m.visible = false; return m; });

  if (extend) extend({ make, scene, film, sets });

  // Movable props.
  const bike = Wd.scooter(); scene.add(bike); const sack = Wd.sackMesh(); scene.add(sack);
  const phone = new THREE.Group(); scene.add(phone); const screen = document.createElement('canvas'); screen.width = 1080; screen.height = 2160; const sg = screen.getContext('2d'), screenTex = new THREE.CanvasTexture(screen); screenTex.colorSpace = THREE.SRGBColorSpace; screenTex.anisotropy = 8; { const s = new THREE.Shape(); const a = 0.5, b = 1, r = 0.12; s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -1.571, 0); s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, 1.571); s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, 1.571, 3.1416); s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, 3.1416, 4.712); const g = new THREE.ExtrudeGeometry(s, { depth: 0.09, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 3 }); g.translate(0, 0, -0.1); mesh(g, mat('#1b1b22'), phone); mesh(new THREE.PlaneGeometry(0.92, 1.84), new THREE.MeshBasicMaterial({ map: screenTex }), phone, 0, 0, 0.03, false); }
  const finger = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ transparent: true, map: paint(256, 256, (g) => { g.lineWidth = 9; g.strokeStyle = '#26161c'; g.lineJoin = 'round'; g.fillStyle = '#d9a070'; const p = new Path2D('M108 40 Q108 14 130 14 Q152 14 152 40 L152 120 Q170 104 186 118 Q206 104 216 128 Q238 122 236 150 L230 210 Q222 250 180 250 L140 250 Q112 248 96 216 L58 156 Q48 134 70 130 Q88 130 108 158Z'); g.fill(p); g.stroke(p); }) })); finger.layers.set(Wd.NOINK); scene.add(finger);
  const puffTex = paint(128, 128, (g) => { const q = g.createRadialGradient(64, 64, 8, 64, 64, 60); q.addColorStop(0, 'rgba(255,240,214,.95)'); q.addColorStop(0.7, 'rgba(240,214,176,.75)'); q.addColorStop(1, 'rgba(240,214,176,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }); const puffs = Array.from({ length: 34 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: puffTex, transparent: true, depthWrite: false })); m.layers.set(Wd.NOINK); scene.add(m); m.visible = false; return m; });
  const spark = paint(128, 128, (g) => { g.fillStyle = '#fff3b0'; g.translate(64, 64); for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(0, -60); g.quadraticCurveTo(7, -7, 60, 0); g.quadraticCurveTo(7, 7, 0, 60); g.fill(); } }); const sparks = Array.from({ length: 14 }, () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshBasicMaterial({ map: spark, transparent: true, depthWrite: false })); m.layers.set(Wd.NOINK); scene.add(m); m.visible = false; return m; });

  /** Puts Rohan on the seat with both hands on the real grips. */
  const rideOn = (x, y, z, state, who = 'rohan') => { bike.updateMatrixWorld(true); const grip = (k) => bike.userData.body.localToWorld(V3(k * 0.42, 1.24, 0.44)); A[who].put(x, y, z, { ...state, sit: true, reachL: A[who].spot(grip(-1), x, y, z, state), reachR: A[who].spot(grip(1), x, y, z, state) }, { shadow: false }); };

  const TOP = { basket: 90, cookies: 76, placed: 90 }; // the status bar is left out
  function app(k, done) { // the phone shows the real app: first the screen being touched, then the order going through
    const g = sg, name = done > 0 ? 'placed' : order.screen; g.save(); g.setTransform(1, 0, 0, 1, 0, -TOP[name]); if (name === 'basket') drawBasket(g, screens.basket, k); else g.drawImage(screens[name], 0, 0); if (name === 'cookies') drawTouch(g, SPOT.cookies.add, Math.sin(clamp(k) * Math.PI) * 1.2, 92); g.restore(); screenTex.needsUpdate = true;
  }
  /** Where a pixel of a real screen is on the standing phone, seen at the depth of the finger. */
  const onPhone = (name, [x, y], X, depth) => { const wx = X + (x / 1080 - 0.5) * 0.92, wy = 1.46 + (0.5 - (y - TOP[name]) / 2160) * 1.84, k = (3 - depth) / 3.29; return [X + (wx - X) * k, 1.5 + (wy - 1.5) * k]; };

  /* ---------------- timing and acting ---------------- */
  const shots = []; let t = 0; const add = (id, before, line, after, gap) => { const s = { id, a: t, say: {} }; let u = t + before; for (const l of line) { s.say[l] = u; u += say[l].dur + (gap || 0.12); } s.b = u - (line.length ? gap || 0.12 : 0) + after; t = s.b; shots.push(s); return s; };
  let duration = 0, frames = 0; const S = {}, speaking = [], words = [];
  /** Call once all shots are added. */
  const lock = () => { duration = t; frames = Math.round(t * FPS); shots.forEach((s) => { S[s.id] = s; Object.entries(s.say).forEach(([id, at]) => speaking.push({ ...say[id], at })); }); words.push(...speaking.map(group).flat()); };

  const mouth = (who, T) => { for (const l of speaking) if (l.who === who && T >= l.at && T < l.at + l.dur) { const e = l.env[Math.floor((T - l.at) * FPS)] || 0; return { mouth: clamp(e * 1.15 - 0.08), talking: 1 }; } return {}; };
  const blink = (T, seed) => { const p = 2.3 + seed * 0.37, q = (T + seed * 1.7) % p; return q < 0.13 ? Math.sin((q / 0.13) * Math.PI) : 0; };
  const base = (who, T, seed) => ({ blink: blink(T, seed), bob: Math.sin(T * 2.4 + seed) * 2.5, tilt: Math.sin(T * 1.3 + seed * 2) * 1.5, ...mouth(who, T) });
  const kick = (T, at, amp) => { const f = (T - at) * FPS; return f < 0 || f > 8 ? 0 : amp * (1 - f / 8) * (Math.floor(f) % 2 ? -1 : 1); };
  const DAY = { dir: [0.55, 1, 0.75], fog: ['#cfe6f5', 26, 210], lift: [0.012, 0.012, 0.03] };
  const INDOOR = { dir: [0.5, 1, 0.9], power: 2.1, fill: 2.15, sky: '#fff2dd', ground: '#d99a78', color: '#ffeccb', reach: 6, sat: 1.12, tint: '#fffaf2' };
  const view = (p, l, fov = 40, roll = 0) => { cam.position.copy(p); cam.fov = fov; cam.up.set(Math.sin(roll), Math.cos(roll), 0); cam.lookAt(l); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); };
  const mixV = (a, b, k) => a.clone().lerp(b, k);
  const show = (name) => { for (const [n, g] of Object.entries(sets)) g.visible = n === name; Object.values(A).forEach((a) => a.hide()); bike.visible = sack.visible = phone.visible = finger.visible = false; [...puffs, ...sparks].forEach((m) => (m.visible = false)); };
  const face = (m) => m.quaternion.copy(cam.quaternion);
  const dust = (T, src, n = 20, life = 0.75, size = 1) => { for (let i = 0; i < n; i++) { const age = ((T * 1.35 + i / n) % 1) * life, k = age / life, p = src(T - age, i); const m = puffs[i]; m.visible = true; m.position.set(p.x + Math.sin(i * 7) * 0.35 * k, p.y + 0.12 + k * 0.7, p.z + Math.cos(i * 5) * 0.3); m.scale.setScalar((0.35 + k * 1.5) * size); m.material.opacity = (1 - k) * 0.85; face(m); } };

  /* ---------------- captions ---------------- */
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'), q = h / 1920;
  function group(l) { const ws = l.caption.split(' '), len = ws.map((x) => x.length + (/[.!?]/.test(x) ? 5 : 1.5)), sum = len.reduce((a, b) => a + b, 0); let u = l.at; const W2 = ws.map((x, i) => { const o = { x, a: u }; u += (l.dur * len[i]) / sum; o.b = u; return o; }); const groups = []; let g = []; W2.forEach((o, i) => { g.push(o); const chars = g.reduce((a, b) => a + b.x.length, 0); if (chars > 11 || /[.!?]$/.test(o.x) || i === W2.length - 1) { groups.push(g); g = []; } }); return groups; }
  function captions(T) {
    const i = words.findIndex((g, k) => T >= g[0].a && T < Math.min(g[g.length - 1].b + 0.28, words[k + 1]?.[0].a ?? 1e9)); if (i < 0) return; const g = words[i], y = (S.end && T >= S.end.a ? 1092 : 1452) * q; let size = 104 * q; c.textBaseline = 'middle'; c.textAlign = 'left'; c.lineJoin = 'round'; const set = () => (c.font = `800 ${size}px 'Baloo 2'`); set(); const wid = () => g.reduce((a, o) => a + c.measureText(o.x).width, 0) + (g.length - 1) * size * 0.33; if (wid() > w * 0.9) { size *= (w * 0.9) / wid(); set(); } let x = (w - wid()) / 2;
    const born = T - g[0].a, pop = 0.82 + 0.18 * back(born / 0.16); c.save(); c.translate(w / 2, y); c.scale(pop, pop); c.translate(-w / 2, -y); for (const o of g) { const on = T >= o.a - 0.02 && T < o.b, W3 = c.measureText(o.x).width; c.save(); c.translate(x + W3 / 2, y); const k = on ? 1.08 : 1; c.scale(k, k); c.strokeStyle = '#26161c'; c.lineWidth = size * 0.24; c.strokeText(o.x, -W3 / 2, 0); c.fillStyle = on ? '#ffc93c' : '#ffffff'; c.fillText(o.x, -W3 / 2, 0); c.restore(); x += W3 + size * 0.33; } c.restore();
  }
  function endCard(T) {
    const s = S.end, u = T - s.a - (order.end?.delay ?? 1.0); if (T < s.a || u < 0) return; const k = back(u / 0.38), y0 = 262 * q; c.save(); c.translate(w / 2, y0); c.scale(k, k); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; const line = (t2, y, size, col, lw = 0.22) => { if (!t2) return; const sz = fitSize(t2, size); c.strokeStyle = '#26161c'; c.lineWidth = sz * q * lw; c.strokeText(t2, 0, y * q); c.fillStyle = col; c.fillText(t2, 0, y * q); }; line(order.end?.line || 'App se order karo', -40, 124, '#ffc93c'); line(order.end ? order.end.areas : 'Sorana  ·  Pilakhni  ·  Sarsawa', 72, 58, '#ffffff', 0.24); c.restore();
  }


  /** A big line at the top of the picture, for the time, place or price. */
  const fitSize = (text, size, room = 0.92) => { c.font = `800 ${size * q}px 'Baloo 2'`; const wide = c.measureText(text).width; const sz = wide > w * room ? (size * w * room) / wide : size; c.font = `800 ${sz * q}px 'Baloo 2'`; return sz; };
  function title([a, b], age) {
    const k = back(age / 0.34); if (k <= 0) return; c.save(); c.translate(w / 2, 300 * q); c.scale(k, k); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    const line = (t2, y, size, col) => { const sz = fitSize(t2, size); c.strokeStyle = '#26161c'; c.lineWidth = sz * q * 0.23; c.strokeText(t2, 0, y * q); c.fillStyle = col; c.fillText(t2, 0, y * q); }; if (a) line(a, 0, 118, '#ffffff'); if (b) line(b, 112, 74, '#ffc93c'); c.restore();
  }
  /** A product with its real photo and price. p: { picture, name, unit, price, mrp }, all from the shop's catalogue. */
  function card(p, age, left) {
    const k = back(age / 0.4); if (k <= 0) return; const W = 400, H = 500, cx = left ? 250 : 830; c.save(); c.translate(cx * q, 1010 * q); c.rotate((left ? -1 : 1) * 0.045); c.scale(k * q, k * q); c.translate(-W / 2, -H / 2);
    c.shadowColor = 'rgba(38,22,28,.45)'; c.shadowBlur = 40; c.shadowOffsetY = 14; c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(0, 0, W, H, 40); c.fill(); c.shadowColor = 'transparent'; c.lineWidth = 9; c.strokeStyle = '#26161c'; c.stroke();
    const f = Math.min((W - 60) / p.picture.width, 270 / p.picture.height), iw = p.picture.width * f, ih = p.picture.height * f; c.drawImage(p.picture, (W - iw) / 2, 26 + (270 - ih) / 2, iw, ih);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#3b2417'; let size = 38; const words = p.name.split(' '), rows = ['']; do { c.font = `700 ${size}px 'Baloo 2'`; rows.length = 0; rows.push(''); for (const x of words) { const t2 = `${rows[rows.length - 1]} ${x}`.trim(); if (c.measureText(t2).width > W - 44 && rows[rows.length - 1]) rows.push(x); else rows[rows.length - 1] = t2; } size -= 2; } while (rows.length > 2 && size > 22); rows.slice(0, 2).forEach((t2, n) => c.fillText(t2, W / 2, 326 + (n + (rows.length === 1 ? 0.5 : 0)) * 40));
    const price = `₹${p.price}`, was = p.mrp > p.price ? `₹${p.mrp}` : ''; c.font = "800 84px 'Baloo 2'"; const pw = c.measureText(price).width; c.font = "600 40px 'Baloo 2'"; const ww = was ? c.measureText(was).width + 22 : 0, x0 = (W - pw - ww) / 2; c.textAlign = 'left'; c.font = "800 84px 'Baloo 2'"; c.fillStyle = '#c2410c'; c.fillText(price, x0, 440); if (was) { c.font = "600 40px 'Baloo 2'"; c.fillStyle = '#8a7468'; c.fillText(was, x0 + pw + 22, 444); c.strokeStyle = '#8a7468'; c.lineWidth = 4; c.beginPath(); c.moveTo(x0 + pw + 18, 444); c.lineTo(x0 + pw + ww + 4, 444); c.stroke(); }
    c.restore();
  }
  /** The phone rises, a finger taps, the order is placed. */
  function phoneShot(T, s, set, X, lights) {
    const u = T - s.a, tapAt = 1.05; show(set); film.light(lights); view(V3(X, 1.5, 3), V3(X, 1.5, 0), 38); film.aim(V3(X, 0, 0)); const r = back(u / 0.42); phone.visible = true; phone.position.set(X, lerp(-0.9, 1.46, r), -0.32 + (s.near || 0)); phone.rotation.set(-0.05, Math.sin(u * 1.1 - 0.5) * 0.2 + (1 - r) * 1.6, 0.03); const tp = (u - tapAt) / 0.24, slide = glide((u - 0.7) / 0.44); app(order.screen === 'basket' ? slide : tp, u > tapAt + 0.16 ? 1 : 0); phone.scale.setScalar(u > tapAt ? 1 + 0.035 * Math.sin(clamp((u - tapAt) / 0.3) * Math.PI) : 1);
    const slides = order.screen === 'basket', f = glide((u - (slides ? 0.3 : 0.62)) / (slides ? 0.34 : 0.4)), ff = glide((u - tapAt - 0.2) / 0.3), press = Math.sin(clamp(tp) * Math.PI) * (slides ? 0 : 0.05), depth = 0.02 - press; finger.visible = u > (slides ? 0.28 : 0.6);
    const { knob, end } = SPOT.basket, [tx, ty] = slides ? onPhone('basket', [lerp(knob[0], end, slide), knob[1]], X, depth) : onPhone('cookies', SPOT.cookies.add, X, depth); finger.position.set(lerp(X + 0.95, tx + 0.13, f) + ff * 0.9, lerp(0.1, ty - 0.37, f) - ff * 0.7, depth); finger.scale.setScalar(1.7); face(finger); finger.rotateZ(0.32);
    const e = clamp((u - tapAt - 0.14) / 0.55); if (e > 0 && e < 1) for (let i = 0; i < 14; i++) { const m = sparks[i], a = (i / 14) * 6.28 + 0.2; m.visible = true; m.position.set(X + Math.cos(a) * (0.3 + out(e) * 0.8), 0.72 + Math.sin(a) * (0.15 + out(e) * 0.75), (s.near || 0)); m.scale.setScalar(0.62 * Math.sin(e * Math.PI)); face(m); } return { focus: 3.3 - (s.near || 0), blur: 15, flash: u < 0.07 ? 0.5 : 0 };
  }
  function run(scenes, events) {
    lock();
    const draw = (T) => { const s = shots.find((x) => T >= x.a && T < x.b) || shots[shots.length - 1]; if (A.rohan && !['ride', 'door'].includes(s.id)) A.rohan.look.style = A.rohan.base || 'cap'; const o = scenes[s.id](T, s) || {}; film.render(o); c.clearRect(0, 0, w, h); c.drawImage(film.r.domElement, 0, 0); if (o.under) o.under(c); captions(T); endCard(T); if (o.title) title(o.title, T - s.a - (o.titleAt || 0)); if (o.card) card(o.card, T - s.a - (o.cardAt || 0), o.cardLeft); if (o.overlay) o.overlay(c); return s.id; };
    return { draw, canvas: cv, frames, duration, film, events: { shots: shots.map(({ id, a, b, say: y }) => ({ id, a, b, say: y })), duration, ...events(S, say) } };
  }
  return { phoneShot, film, scene, cam, say, A, sets, make, S, shots, add, run, mouth, blink, base, kick, DAY, INDOOR, view, mixV, show, face, dust, daySky, goldSky, shop, shopLights, ride, lane, kit, yard, stones, STONES, cow, rideOn, rotis, bike, sack, phone, app, finger, puffs, sparks, getDuration: () => duration };
}
