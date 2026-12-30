// A small North Indian town built from code: painted textures on simple shapes, inked later by the renderer.
import * as THREE from 'three';

export const NOINK = 3; // Layer for sky, cards and effects that must not get ink lines.

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const ramp = (() => { const t = new THREE.DataTexture(new Uint8Array([120, 120, 200, 255, 255]), 5, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; })();
const mats = new Map();
export function mat(color, opts = {}) {
  const key = typeof color === 'string' ? color + JSON.stringify(opts) : null;
  if (key && mats.has(key)) return mats.get(key);
  const m = new THREE.MeshToonMaterial({ gradientMap: ramp, ...(typeof color === 'string' ? { color } : { map: color }), ...opts });
  if (key) mats.set(key, m);
  return m;
}

export function paint(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

const mix = (hex, k) => `#${new THREE.Color(hex).lerp(new THREE.Color(k < 0 ? '#2a1420' : '#ffffff'), Math.abs(k)).getHexString()}`;

export function mesh(geo, material, parent, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m;
}
const geos = new Map();
const cube = (w, h, d) => { const k = `${w}|${h}|${d}`; if (!geos.has(k)) geos.set(k, new THREE.BoxGeometry(w, h, d)); return geos.get(k); };
export const box = (p, w, h, d, m, x, y, z) => mesh(cube(w, h, d), typeof m === 'string' ? mat(m) : m, p, x, y + h / 2, z);
export const tube = (p, r1, r2, h, m, x, y, z, seg = 20) => mesh(new THREE.CylinderGeometry(r1, r2, h, seg), typeof m === 'string' ? mat(m) : m, p, x, y + h / 2, z);
export const ball = (p, r, m, x, y, z) => mesh(new THREE.SphereGeometry(r, 20, 14), typeof m === 'string' ? mat(m) : m, p, x, y, z);

/* ---------- painted surfaces ---------- */
export const plaster = (color, seed = 1, w = 512, h = 512) => paint(w, h, (g) => {
  const r = rng(seed); g.fillStyle = color; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) { g.globalAlpha = 0.05 + r() * 0.07; g.fillStyle = mix(color, r() < 0.5 ? -0.5 : 0.6); g.beginPath(); g.ellipse(r() * w, r() * h, 30 + r() * 120, 20 + r() * 70, r() * 3, 0, 7); g.fill(); }
  g.globalAlpha = 0.5; g.strokeStyle = mix(color, -0.35); g.lineWidth = 3;
  for (let i = 0; i < 3; i++) { let x = r() * w, y = r() * h * 0.6; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 4; j++) g.lineTo((x += (r() - 0.5) * 40), (y += 14 + r() * 26)); g.stroke(); }
  if (r() < 0.55) { // a patch where bricks show
    const bx = r() * w * 0.7, by = h * (0.35 + r() * 0.35); g.globalAlpha = 1; g.save(); g.beginPath(); g.ellipse(bx + 60, by + 36, 74, 44, 0, 0, 7); g.clip();
    for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) { g.fillStyle = r() < 0.5 ? '#b5573c' : '#c4674a'; g.fillRect(bx + b * 36 - (a % 2) * 18, by + a * 18, 33, 15); } g.restore();
  }
  g.globalAlpha = 1; g.fillStyle = mix(color, -0.42); g.fillRect(0, h * 0.86, w, h * 0.14);
});

export const ground = (base, dots, rep) => paint(512, 512, (g, w, h) => {
  const r = rng(9); g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 120; i++) { g.globalAlpha = 0.10 + r() * 0.14; g.fillStyle = dots[Math.floor(r() * dots.length)]; g.beginPath(); g.ellipse(r() * w, r() * h, 8 + r() * 46, 4 + r() * 16, 0, 0, 7); g.fill(); }
  g.globalAlpha = 0.5; for (let i = 0; i < 60; i++) { g.fillStyle = mix(base, -0.3); g.beginPath(); g.ellipse(r() * w, r() * h, 2 + r() * 4, 2 + r() * 3, 0, 0, 7); g.fill(); }
}, rep);

export function sign(lines, o = {}) {
  const w = o.w || 1024, h = o.h || 256;
  return paint(w, h, (g) => {
    g.fillStyle = o.bg || '#f97316'; g.fillRect(0, 0, w, h);
    if (o.band) { g.fillStyle = o.band; g.fillRect(0, h - h * 0.13, w, h * 0.13); g.fillRect(0, 0, w, h * 0.06); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach(([text, y, size, color]) => { g.font = `800 ${size}px 'Baloo 2'`; g.fillStyle = color || '#fff'; if (o.shadow) { g.save(); g.fillStyle = o.shadow; g.fillText(text, w / 2 + size * 0.045, y * h + size * 0.055); g.restore(); } g.fillText(text, w / 2, y * h); });
  });
}
const flat = (tex) => new THREE.MeshBasicMaterial({ map: tex, toneMapped: true });

/* ---------- street things ---------- */
const WALLS = ['#f4b28a', '#8fc9b9', '#f6d06f', '#e79aa0', '#9dbfe6', '#f1e2c4', '#c7b3e0', '#f09c62', '#a8d08d'];
const DOORS = ['#2f6f8f', '#8a3b2a', '#2f7d4f', '#7a4a8c', '#b5462f'];
const doorTex = new Map();
function door(color) {
  if (!doorTex.has(color)) doorTex.set(color, mat(paint(256, 512, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h); g.strokeStyle = mix(color, -0.5); g.lineWidth = 8; g.strokeRect(6, 6, w - 12, h - 12); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
    for (const x of [28, 150]) for (const y of [40, 200, 360]) { g.fillStyle = mix(color, 0.22); g.fillRect(x, y, 78, 118); g.strokeRect(x, y, 78, 118); }
    g.fillStyle = '#f3c64b'; for (const x of [112, 144]) { g.beginPath(); g.arc(x, h * 0.55, 9, 0, 7); g.fill(); }
  })));
  return doorTex.get(color);
}
const windowMat = mat(paint(256, 256, (g, w, h) => {
  g.fillStyle = '#41536b'; g.fillRect(0, 0, w, h); g.fillStyle = '#6f8aa8'; g.beginPath(); g.moveTo(20, 236); g.lineTo(130, 20); g.lineTo(190, 20); g.lineTo(80, 236); g.fill();
  g.strokeStyle = '#f6ead2'; g.lineWidth = 22; g.strokeRect(0, 0, w, h); g.lineWidth = 9; for (const x of [70, 128, 186]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } g.beginPath(); g.moveTo(0, 128); g.lineTo(w, 128); g.stroke();
}));

export function house(seed, o = {}) {
  const r = rng(seed * 7919 + 3), g = new THREE.Group();
  const w = o.w || 4.4 + r() * 1.8, floors = o.floors || (r() < 0.45 ? 2 : 1), d = o.d || 5, fh = 3.1, h = floors * fh;
  const color = o.color || WALLS[Math.floor(r() * WALLS.length)], trim = mix(color, 0.55), dark = mix(color, -0.35);
  const wall = mat(plaster(color, seed)); box(g, w, h, d, wall, 0, 0, -d / 2);
  box(g, w + 0.24, 0.22, d + 0.24, trim, 0, h, -d / 2);
  for (let i = 0; i < 7; i++) box(g, 0.22, 0.42, 0.14, trim, -w / 2 + 0.2 + (i * (w - 0.4)) / 6, h + 0.2, 0.02);
  box(g, w + 0.1, 0.1, 0.16, trim, 0, h + 0.6, 0.02);
  const dx = o.doorX ?? (r() < 0.5 ? -1 : 1) * w * 0.22;
  box(g, 1.34, 2.34, 0.12, trim, dx, 0.3, 0.02); mesh(new THREE.PlaneGeometry(1.1, 2.15), door(DOORS[Math.floor(r() * DOORS.length)]), g, dx, 0.3 + 1.08, 0.095);
  box(g, 1.9, 0.15, 0.75, dark, dx, 0.15, 0.38); box(g, 2.3, 0.15, 1.15, dark, dx, 0, 0.56);
  box(g, 1.9, 0.12, 0.8, trim, dx, 2.82, 0.36);
  const wx = dx > 0 ? -w * 0.24 : w * 0.24;
  const win = (x, y) => { mesh(new THREE.PlaneGeometry(1.05, 1.05), windowMat, g, x, y, 0.03); box(g, 1.4, 0.1, 0.42, trim, x, y + 0.62, 0.2); };
  win(wx, 1.65);
  if (floors === 2) { win(wx, fh + 1.65); win(dx, fh + 1.65); if (r() < 0.6) { box(g, w * 0.94, 0.14, 0.9, trim, 0, fh, 0.45); for (let i = 0; i < 9; i++) tube(g, 0.03, 0.03, 0.75, '#5b4a52', -w * 0.44 + (i * w * 0.88) / 8, fh + 0.14, 0.84, 8); box(g, w * 0.94, 0.07, 0.07, '#5b4a52', 0, fh + 0.88, 0.84); } }
  if (r() < 0.75) { tube(g, 0.55, 0.55, 0.95, '#2b2f3a', (r() - 0.5) * w * 0.5, h + 0.3, -d * 0.5); tube(g, 0.2, 0.34, 0.16, '#2b2f3a', 0, -9, 0); }
  if (r() < 0.5) { const dish = mesh(new THREE.SphereGeometry(0.42, 16, 8, 0, 6.3, 0, 0.9), mat('#dfe5ea', { side: THREE.DoubleSide }), g, w * 0.32, h + 0.95, -0.8); dish.rotation.x = 1.2; }
  return g;
}

export function tree(seed, s = 1) {
  const r = rng(seed * 31 + 7), g = new THREE.Group(); const greens = ['#4f9a4a', '#5fae52', '#3f8746'];
  tube(g, 0.14 * s, 0.24 * s, 2.2 * s, '#7b4a2e', 0, 0, 0, 10);
  for (let i = 0; i < 7; i++) { const b = ball(g, (0.75 + r() * 0.5) * s, greens[i % 3], (r() - 0.5) * 1.9 * s, (2.5 + r() * 1.3) * s, (r() - 0.5) * 1.6 * s); b.scale.y = 0.82; }
  return g;
}
export function cane(seed) { // a clump of sugarcane
  const r = rng(seed + 55), g = new THREE.Group();
  for (let i = 0; i < 9; i++) { const x = (r() - 0.5) * 1.5, z = (r() - 0.5) * 1.2, h = 2 + r() * 0.8; tube(g, 0.05, 0.06, h, i % 2 ? '#8fae4c' : '#a9b85c', x, 0, z, 6); for (let k = 0; k < 4; k++) { const l = mesh(new THREE.PlaneGeometry(0.16, 1.1), mat('#6fa844', { side: THREE.DoubleSide }), g, x, h * (0.72 + k * 0.1), z); l.rotation.set(0.9, k * 1.7 + r(), 0); l.translateY(0.4); } }
  return g;
}
export function pole(g, x, z) { tube(g, 0.08, 0.11, 6.2, '#8d8078', x, 0, z, 10); box(g, 1.3, 0.1, 0.1, '#6d5c50', x, 5.6, z); for (const k of [-0.5, 0, 0.5]) tube(g, 0.05, 0.05, 0.16, '#e9e2d6', x + k, 5.7, z, 8); }
export function wire(g, a, b, sag = 0.5) { const m = a.clone().lerp(b, 0.5); m.y -= sag; mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m, b), 20, 0.022, 5), mat('#2b2430'), g, 0, 0, 0, false); }
export function bunting(g, a, b, n = 12, sag = 0.7) {
  const m = a.clone().lerp(b, 0.5); m.y -= sag; const c = new THREE.QuadraticBezierCurve3(a, m, b); mesh(new THREE.TubeGeometry(c, 24, 0.015, 5), mat('#4a3038'), g, 0, 0, 0, false);
  const cols = ['#f97316', '#ffd166', '#1fa39a', '#e2475b', '#fff4df']; const shape = new THREE.Shape([new THREE.Vector2(-0.17, 0), new THREE.Vector2(0.17, 0), new THREE.Vector2(0, -0.36)]); const geo = new THREE.ShapeGeometry(shape); const flags = [];
  for (let i = 1; i < n; i++) { const f = mesh(geo, mat(cols[i % 5], { side: THREE.DoubleSide }), g, 0, 0, 0); f.position.copy(c.getPoint(i / n)); f.lookAt(f.position.clone().add(new THREE.Vector3(-(b.z - a.z), 0, b.x - a.x))); flags.push(f); }
  return flags;
}
export function milestone(text, km) {
  const g = new THREE.Group(); box(g, 1.25, 0.95, 0.36, '#fbf6ea', 0, 0, 0);
  const arch = new THREE.Shape(); arch.absarc(0, 0, 0.625, 0, Math.PI); arch.closePath(); const capGeo = new THREE.ExtrudeGeometry(arch, { depth: 0.36, bevelEnabled: false, curveSegments: 24 }); capGeo.translate(0, 0, -0.18); mesh(capGeo, mat('#f9b233'), g, 0, 0.95, 0);
  const face = mesh(new THREE.PlaneGeometry(1.2, 1.5), new THREE.MeshBasicMaterial({ transparent: true, map: paint(480, 600, (c) => { c.textAlign = 'center'; c.fillStyle = '#26161c'; c.font = "800 128px 'Baloo 2'"; const s = Math.min(1, 440 / c.measureText(text).width); c.save(); c.translate(240, 415); c.scale(s, s); c.fillText(text, 0, 0); c.restore(); c.font = "800 88px 'Baloo 2'"; c.fillText(km, 240, 530); c.fillStyle = '#7c2d12'; c.font = "800 84px 'Baloo 2'"; c.fillText('➜', 240, 200); }) }), g, 0, 0.79, 0.19, false);
  face.renderOrder = 2; face.layers.set(NOINK); return g;
}

/* ---------- scooter ---------- */
export function scooter() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const O = '#f97316', K = '#2a2630', C = '#fff4e2';
  const wheel = (z) => { const w = new THREE.Group(); const t = mesh(new THREE.TorusGeometry(0.21, 0.085, 12, 26), mat(K), w); t.rotation.y = Math.PI / 2; const hub = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.09, 16), mat('#cfd6dd'), w); hub.rotation.z = Math.PI / 2; for (let i = 0; i < 3; i++) { const s = box(w, 0.1, 0.3, 0.05, '#8f98a3', 0, -0.15, 0); s.rotation.x = (i * Math.PI) / 3; } w.position.set(0, 0.29, z); g.add(w); return w; };
  const wf = wheel(0.72), wb = wheel(-0.62);
  const cap = (w, h, d, r, col, x, y, z) => { const s = new THREE.Shape(); const a = w / 2 - r, b = h / 2 - r; s.absarc(a, b, r, 0, 1.571); s.absarc(-a, b, r, 1.571, 3.1416); s.absarc(-a, -b, r, 3.1416, 4.712); s.absarc(a, -b, r, 4.712, 6.283); const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 8 }); geo.translate(0, 0, -d / 2); return mesh(geo, mat(col), body, x, y, z); };
  cap(0.5, 0.82, 0.1, 0.18, O, 0, 0.78, 0.56).rotation.x = -0.16; cap(0.3, 0.3, 0.44, 0.12, O, 0, 0.5, 0.74); cap(0.4, 0.1, 0.78, 0.04, K, 0, 0.36, 0.12);
  cap(0.44, 0.44, 0.9, 0.16, O, 0, 0.62, -0.52); cap(0.42, 0.14, 0.86, 0.06, '#5a3a2c', 0, 0.92, -0.46);
  cap(0.44, 0.2, 0.14, 0.09, O, 0, 1.14, 0.52); const lamp = mesh(new THREE.SphereGeometry(0.095, 18, 12), new THREE.MeshBasicMaterial({ color: '#fff6cf' }), body, 0, 1.15, 0.61);
  const bar = mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.86, 10), mat(K), body, 0, 1.24, 0.44); bar.rotation.z = Math.PI / 2;
  for (const k of [-1, 1]) { ball(body, 0.05, K, k * 0.42, 1.24, 0.44); const m = mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.03, 16), mat('#b8c7d6'), body, k * 0.45, 1.5, 0.42); m.rotation.x = Math.PI / 2; const s = box(body, 0.026, 0.24, 0.026, K, k * 0.4, 1.24, 0.43); s.rotation.z = -k * 0.2; s.castShadow = false; }
  mesh(new THREE.PlaneGeometry(0.4, 0.14), flat(sign([['BALAJI 01', 0.54, 92, '#26161c']], { w: 400, h: 140, bg: '#ffffff' })), body, 0, 0.5, 1.015, false);
  g.userData = { wheels: [wf, wb], body, lamp }; return g;
}
export function sackMesh() {
  const g = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(0.5, 24, 18), mat('#f2dfb8'), g, 0, 0.42, 0); b.scale.set(0.82, 0.92, 0.62);
  const t = mesh(new THREE.ConeGeometry(0.2, 0.24, 14, 1, true), mat('#e2c48c', { side: THREE.DoubleSide }), g, 0, 0.92, 0); t.rotation.x = Math.PI; const tie = mesh(new THREE.TorusGeometry(0.12, 0.03, 8, 18), mat('#a3174a'), g, 0, 0.83, 0); tie.rotation.x = Math.PI / 2;
  const l = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.42, 20, 1, true, -0.55, 1.1), new THREE.MeshBasicMaterial({ map: sign([['आटा', 0.42, 150], ['10 kg', 0.8, 74]], { w: 380, h: 300, bg: '#ea580c' }) }), g, 0, 0.42, 0, false); l.scale.z = 0.78; return g;
}

/* ---------- interiors ---------- */
const dabbaGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.4, 20), lidGeo = new THREE.CylinderGeometry(0.178, 0.178, 0.07, 20);
export function dabba(p, x, y, z, s = 1, col = '#c9d3dc') { const g = new THREE.Group(); mesh(dabbaGeo, mat(col), g, 0, 0.2, 0); mesh(lidGeo, mat('#aab6c1'), g, 0, 0.43, 0); g.scale.setScalar(s); g.position.set(x, y, z); p.add(g); return g; }
const PACKS = ['#e2475b', '#f9b233', '#2f8f5b', '#2f6fed', '#f97316', '#8e44ad', '#19a5a0', '#fff1d6', '#d9480f'];
export function pack(p, r, x, y, z, w, h) { const c = PACKS[Math.floor(r() * PACKS.length)]; const m = box(p, w, h, 0.14, c, x, y, z); box(p, w * 0.7, h * 0.28, 0.02, mix(c, r() < 0.5 ? 0.75 : -0.45), x, y + h * 0.4, z + 0.075).castShadow = false; return m; }

export function shelfWall(p, x0, x1, ys, z, seed, dense = 0.34) {
  const r = rng(seed);
  for (const y of ys) { box(p, x1 - x0, 0.07, 0.46, '#8a5a34', (x0 + x1) / 2, y - 0.07, z); let x = x0 + 0.2; while (x < x1 - 0.12) { const w = 0.2 + r() * 0.16; if (r() < 0.22) dabba(p, x + 0.08, y, z + 0.02, 0.72 + r() * 0.3, r() < 0.5 ? '#e9c46a' : '#c9d3dc'); else pack(p, r, x, y, z + 0.06, w, 0.3 + r() * 0.22); x += w * 0.5 + dense * 0.5 + r() * 0.05; } }
}
export const tiles = (a, b, rep) => paint(256, 256, (g) => { g.fillStyle = a; g.fillRect(0, 0, 256, 256); g.fillStyle = b; g.fillRect(0, 0, 128, 128); g.fillRect(128, 128, 128, 128); g.strokeStyle = 'rgba(60,30,40,.28)'; g.lineWidth = 5; g.strokeRect(0, 0, 128, 128); g.strokeRect(128, 128, 128, 128); g.strokeRect(0, 0, 256, 256); }, rep);

/* ---------- sky ---------- */
export function sky(top, low, sunColor) {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: new THREE.Color(top) }, b: { value: new THREE.Color(low) }, s: { value: new THREE.Color(sunColor || low) }, sd: { value: new THREE.Vector3(0, 0.12, -1).normalize() }, k: { value: sunColor ? 1 : 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying vec3 d; uniform vec3 a,b,s,sd; uniform float k; void main(){ vec3 n = normalize(d); float h = smoothstep(-.02,.55,n.y); vec3 c = mix(b,a,h); float q = max(dot(n,sd),0.); c += k*s*(pow(q,6.)*.35 + smoothstep(.9965,.9975,q)*1.2); gl_FragColor = vec4(c,1.); }' });
  const o = new THREE.Mesh(new THREE.SphereGeometry(380, 32, 20), m); o.layers.set(NOINK); o.renderOrder = -10; o.frustumCulled = false; return o;
}
const cloudTex = () => paint(512, 256, (g) => { for (const [x, y, r] of [[110, 170, 58], [180, 120, 78], [270, 100, 92], [360, 130, 74], [420, 175, 52], [250, 180, 80]]) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(150,170,215,.42)'; g.beginPath(); g.ellipse(270, 236, 280, 62, 0, 0, 7); g.fill(); });
let cloudMat;
export function clouds(p, seed, tint = '#ffffff', n = 9, cx = 0, cz = 0) { cloudMat ??= cloudTex(); const r = rng(seed); for (let i = 0; i < n; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(60, 30), new THREE.MeshBasicMaterial({ map: cloudMat, transparent: true, color: tint, fog: false, depthWrite: false })); const a = -Math.PI * (0.05 + 0.9 * (i / n)) + r() * 0.1; m.position.set(cx + Math.cos(a) * 230, 46 + r() * 62, cz + Math.sin(a) * 230); m.scale.setScalar(0.7 + r() * 0.8); m.lookAt(cx, 20, cz); m.layers.set(NOINK); m.renderOrder = -9; p.add(m); } }
