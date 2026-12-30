// "Balaji hai na": a plain little shop grows into a glowing bazaar, one layer at a time.
// The eight steps are the ones a cinematic 3D scene is built from: modelling, surfaces, crowds, shadows,
// water, lights, particles, and glow with film colour.
import * as THREE from 'three';
import { Cine, TIMES, U } from '../engine/cine/render.js';
import { Builder, enliven, orb } from '../engine/cine/kit.js';
import { beam, dust, halos, petals, rain, sparks, splashes, steam } from '../engine/cine/particles.js';
import { scooter } from '../engine/world.js';
import { buildSet } from './set.js';
import { bhaiya, cow, crowd, walkers } from './crowd.js';
import { person } from './people.js';
import { makePhone } from './phone.js';
import { loadScreens } from '../engine/app-screens.js';

export const FPS = 30;
const BEAT = 0.6, V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k, soft = (x) => { x = clamp(x); return x * x * (3 - 2 * x); }, glide = (x) => { x = clamp(x); return x * x * x * (x * (x * 6 - 15) + 10); }, out = (x) => 1 - (1 - clamp(x)) ** 3, back = (x) => { x = clamp(x) - 1; return 1 + 2.7 * x ** 3 + 1.7 * x * x; };
const mixV = (a, b, k) => a.clone().lerp(b, k);

// name, beats, words on screen
const PLAN = [['hook', 3, 'Is bazaar ki kahaani...'], ['dukaan', 6, 'Ek chhoti si dukaan.'], ['saamaan', 6, 'Ghar ka saamaan.'], ['log', 6, 'Apne log.'], ['din', 6, 'Subah se shaam.'], ['baarish', 6, 'Baarish ho...'], ['andhera', 6, '...ya andhera.'], ['hai', 6, 'Balaji hai na.'], ['app', 12, 'Ab app par bhi.'], ['end', 9, '']];
const TITLE_Y = { saamaan: 1560, hai: 1500, app: 300 }; // lower, where the signboard would be behind the words
// The phone goes through a real order, then Rohan rides out. Seconds after the phone appears.
const RIDE = 6 * BEAT, ORDER = { basket: 0.9, slide: [2 * BEAT, 2.9 * BEAT], placed: 3 * BEAT, track: 4.5 * BEAT };

export async function createFilm(w, h) {
  await Promise.all(['A', 'बालाजी ₹'].map((t) => document.fonts.load("800 40px 'Baloo 2'", t)));
  const S = {}; let at = 0; const shots = PLAN.map(([id, beats, words]) => { const s = { id, words, a: at, b: at + beats * BEAT, say: {} }; at = s.b; S[id] = s; return s; }); const duration = at, frames = Math.round(duration * FPS);
  const t = { rise: S.dukaan.a + 0.02, stock: S.saamaan.a + 0.75, people: S.log.a + 0.1, rain: S.baarish.a, night: S.andhera.a, on: S.andhera.a + 2 * BEAT }; Object.assign(t, { inside: S.baarish.a + 0.25, sign: t.on + 0.12, windows: t.on + 0.55, strings: t.on + 0.4, lamp: t.on + 0.85 });

  const film = new Cine(w, h), { scene } = film, b = new Builder(film.mats); buildSet(b, film.mats, t);
  crowd(b, { born: t.people, gone: -S.baarish.a }, { seed: 1, stagger: 1.5 }); crowd(b, { born: -S.baarish.a, gone: -S.andhera.a }, { seed: 2, wet: t.rain + 0.25 }); crowd(b, { born: -S.andhera.a, gone: 0 }, { seed: 3 });
  walkers(b, S.log.a + 1.6, { born: S.log.a + 1.2, gone: -S.baarish.a }); walkers(b, S.andhera.a - 0.6, { born: -S.andhera.a, gone: 0 }, false); cow(b, -1.75, 5.7, 1.12, t.people + 0.5, S.baarish.a, S.andhera.a); bhaiya(b, { born: t.stock + 0.9, gone: 0 }); b.build(scene); const triangles = b.triangles;

  /* ---- night lamps ---- */
  const lamps = new THREE.Group(); scene.add(lamps); const lit = [], point = (x, y, z, color, power, reach, on, flick = 0) => { const l = new THREE.PointLight(color, 0, reach, 2); l.position.set(x, y, z); lamps.add(l); lit.push({ l, power, on, flick }); return l; };
  point(-1.1, 2.72, -1.15, '#ffe4c0', 8, 6, t.inside); point(1.2, 2.72, -1.15, '#ffe4c0', 8, 6, t.inside + 0.1); point(0, 3.6, 2.7, '#ffa45a', 8, 9, t.sign); point(-2.3, 5.4, 2.9, '#ffbf78', 10, 9, t.strings); point(2.2, 5.5, 2.7, '#ffbf78', 10, 9, t.strings + 0.25); point(3.0, 1.75, 5.3, '#ff7a2a', 4, 5, t.on, 1); point(-4.0, 1.9, 3.2, '#ffa552', 9, 7, t.windows + 0.2); point(0.4, 4.3, 12.4, '#ffc792', 15, 13, t.strings + 0.3); // the last one is the shops behind the camera
  const spill = new THREE.SpotLight('#ffcf9c', 0, 22, 1.0, 0.7, 2); spill.position.set(0, 2.62, -0.9); spill.target.position.set(0, -0.6, 7); spill.castShadow = true; spill.shadow.mapSize.set(2048, 2048); spill.shadow.bias = -0.002; spill.shadow.normalBias = 0.03; spill.shadow.radius = 3; lamps.add(spill, spill.target); lit.push({ l: spill, power: 85, on: t.inside, flick: 0 });
  const street = new THREE.SpotLight('#ffcf94', 0, 16, 0.95, 0.85, 2); street.position.set(2.62, 5.15, 3.42); street.target.position.set(1.9, 0, 5.2); lamps.add(street, street.target); lit.push({ l: street, power: 70, on: t.lamp, flick: 0 });
  const face = new THREE.PointLight('#ffd9b0', 0, 14, 1.6); scene.add(face); const shopDay = new THREE.PointLight('#fff1da', 0, 6, 1.6); shopDay.position.set(0, 2.5, 0.1); scene.add(shopDay);
  const flick = (q, k) => (q < 0 ? 0 : q < 0.42 ? (Math.sin(Math.floor(q * 20) * 12.9 + k) * 43758.5 % 1 + 1) % 1 > 0.45 ? 1 : 0.1 : 1);

  /* ---- particles ---- */
  const fx = { rain: rain(), splash: splashes(), petals: petals(), dust: dust(), steam: steam([3.12, 1.95, 5.5], { color: '#ffe3c4' }), steam2: steam([-2.0, 0.1, 1.2], { n: 14, rise: 1.0, size: 0.6 }), sparks: sparks([3.22, 1.45, 5.52]), halo: halos([[2.62, 5.2, 3.42, 1.5, 1], [0, 3.55, 1.0, 3.4, 0.5], [0, 2.0, 1.95, 2.6, 0.36], [-4.0, 1.7, 3.0, 1.9, 0.5], [3.1, 1.5, 5.5, 0.8, 0.8]]) }; Object.values(fx).forEach((m) => scene.add(m)); fx.steam2.visible = false;
  const cone = beam(0.16, 1.9, 5.0, '#ffc98a'); cone.position.set(2.62, 5.2, 3.42); cone.rotation.set(-0.33, 0, -0.14); scene.add(cone);

  /* ---- Rohan and the scooter ---- */
  const bike = new THREE.Group(), body = scooter(); body.traverse((o) => { if (!o.isMesh) return; const m = o.material; o.layers.set(0); o.castShadow = true; o.receiveShadow = true; if (m.isMeshBasicMaterial && !m.map) { o.material = new THREE.MeshBasicMaterial({ color: '#fff0c8' }); o.userData.lamp = 1; return; } const hex = m.color?.getHexString() || 'ffffff', paint = hex === 'f97316'; o.material = enliven(new THREE.MeshStandardMaterial({ color: paint ? '#f0590c' : m.color, map: m.map || null, roughness: paint ? 0.2 : 0.42, metalness: paint ? 0.15 : ['cfd6dd', '8f98a3', 'b8c7d6'].includes(hex) ? 0.85 : 0 })); }); bike.add(body);
  const rider = new THREE.Group(); rider.position.set(0, 0.2, -0.12); rider.rotation.x = 0.12; { const q = new Builder(film.mats); person(q, 0, 0, 0, { kind: 'rider', h: 1.7, seed: 95, skin: '#b0744a', top: '#20356b', bottom: '#46618f', pose: 'ride', hat: 'helmet', hatColor: '#f26a14', face: 1, still: 1, extra: (e) => { e.add('cloth', orb(1, 14, 10), 0, 0.66, 0.05, { c: '#f26a14', s: [0.07, 0.1, 0.05] }); } }); q.build(rider); } bike.add(rider);
  { const q = new Builder(film.mats); q.add('enamel', new THREE.BoxGeometry(0.5, 0.46, 0.44), 0, 1.24, -0.86, { c: '#f26a14' }); q.add('smooth', new THREE.BoxGeometry(0.53, 0.05, 0.47), 0, 1.47, -0.86, { c: '#fff4e2' }); q.build(bike); }
  const headlamp = new THREE.SpotLight('#ffe2ae', 0, 26, 0.42, 0.6, 1.6); headlamp.position.set(0, 1.12, 0.7); headlamp.target.position.set(0, 0.1, 8); bike.add(headlamp, headlamp.target); const ray = beam(0.07, 1.5, 6.5, '#ffdca0'); ray.position.set(0, 1.12, 0.7); ray.rotation.x = -Math.PI / 2 + 0.1; bike.add(ray); const flare = halos([[0, 0, 0, 1.25, 1.6]], '#ffd9a0'); scene.add(flare); scene.add(bike); bike.visible = false; headlamp.visible = false;

  const phone = await makePhone(ORDER, TIMES.night.exp); scene.add(phone); phone.visible = false; const icon = (await loadScreens('icon')).icon;

  /* ---- words ---- */
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'), q = h / 1920; c.textBaseline = 'middle';
  function line(text, y, size, age, left, color = '#ffffff', gap = 0.09) {
    c.font = `800 ${size * q}px 'Baloo 2'`; c.textAlign = 'left'; const parts = text.split(' '), sp = size * q * 0.27, ws = parts.map((p) => c.measureText(p).width), all = ws.reduce((a, x) => a + x, 0) + sp * (parts.length - 1), k = Math.min(1, (w * 0.88) / all); let x = w / 2 - (all * k) / 2;
    parts.forEach((p, i) => { const u = back((age - i * gap) / 0.42), a = clamp((age - i * gap) / 0.2) * clamp(left / 0.22); if (a > 0) { c.save(); c.globalAlpha = a; c.translate(x + (ws[i] * k) / 2, y * q + (1 - u) * 46 * q); c.scale(k * (0.86 + 0.14 * u), k * (0.86 + 0.14 * u)); c.shadowColor = 'rgba(20,6,2,.75)'; c.shadowBlur = 30 * q; c.shadowOffsetY = 7 * q; c.fillStyle = color; c.fillText(p, -ws[i] / 2, 0); c.shadowBlur = 8 * q; c.shadowOffsetY = 3 * q; c.fillText(p, -ws[i] / 2, 0); c.restore(); } x += (ws[i] + sp) * k; });
  }

  /* ---- shots ---- */
  const scenes = {
    // The opening shows the finished bazaar for a moment, borrowed from the last scene
    hook(T) { const g = soft((T - S.end.a - 1.6) / 1.8); film.time('night'); film.view(V(lerp(0.75, 0.35, g), lerp(0.95, 1.25, g), lerp(16.2, 15.0, g)), V(-0.05, lerp(3.35, 3.5, g), 0), 47); return { focus: 14.5, blur: 4, bloom: 0.09, top: 0.3 }; },
    dukaan(T, s) { const u = T - s.a, g = soft(u / 3.75); film.time('clay'); film.view(V(lerp(3.4, 1.0, g), lerp(1.7, 2.5, g), lerp(22.5, 20.4, g)), V(lerp(0.3, 0.05, g), lerp(4.0, 4.7, g), 0), 44); return { focus: 21, blur: 3, bloom: 0.05, ao: 1, top: 0.18 }; },
    saamaan(T, s) { const u = T - s.a, g = glide((u - 0.35) / 2.55); film.time('clay', 'day', soft(u / 1.5)); const p = mixV(V(1.0, 2.5, 20.4), V(0.25, 2.0, 5.3), g), l = mixV(V(0.05, 4.7, 0), V(-0.12, 1.86, -1.2), g); p.x += Math.sin(u * 0.8) * 0.12 - Math.max(0, u - 2.4) * 0.12; film.view(p, l, lerp(44, 41, g)); return { focus: lerp(20, 6.8, g), blur: lerp(3, 7, g), bloom: 0.06, top: lerp(0.18, 0.42, g) }; },
    log(T, s) { const u = T - s.a, g = glide(u / 3.6); film.time('day'); film.view(mixV(V(-1.35, 1.05, 9.6), V(0.7, 3.7, 17.6), g), mixV(V(0.1, 2.3, 0), V(0, 3.7, 0), g), 46); return { focus: lerp(8.6, 16, g), blur: lerp(8, 4, g), bloom: 0.05, top: 0.32 }; },
    din(T, s) {
      const u = T - s.a, k = clamp(u / 3.45), a = lerp(0.2, 2.92, soft(k)), o = { sun: [Math.cos(a) * 0.95, 0.09 + Math.sin(a) * 0.72, 0.72], drift: u * 0.55, around: 'day', haze: 0.006 };
      if (k < 0.45) film.time('gold', 'day', soft(k / 0.38), o); else film.time('day', 'gold', soft((k - 0.55) / 0.4), o);
      film.view(V(lerp(0.9, -0.7, k), lerp(3.4, 3.1, k), lerp(19.4, 18.4, k)), V(0, 4.0, 0), 45); return { focus: 18, blur: 3, bloom: 0.06, top: 0.3 };
    },
    baarish(T, s) { const u = T - s.a, g = soft(u / 3.1); film.time('rain'); film.view(V(lerp(0.55, 0.2, g), lerp(0.45, 0.62, g), lerp(11.0, 10.3, g)), V(-0.42, 2.3, 0), 47); fx.halo.userData.set(0.35 * clamp((T - t.inside) / 0.5)); fx.rain.userData.set(clamp((u + 0.1) / 0.5) * 1.5); fx.splash.userData.set(clamp((u - 0.1) / 0.5)); return { focus: 8.4, blur: 6, bloom: 0.07, top: 0.36 }; },
    andhera(T, s) { const u = T - s.a, g = soft((u - 0.9) / 2.8), on = T - t.on; film.time('night'); film.view(V(lerp(-0.3, 0.1, g), lerp(1.5, 1.85, g), lerp(17.6, 16.4, g)), V(0, lerp(3.5, 3.75, g), 0), 47); return { focus: 16, blur: 3.5, bloom: 0.095, top: 0.2, flash: on > 0 && on < 0.1 ? 0.12 : 0 }; },
    hai(T, s) { const u = T - s.a, g = glide(u / 3.5); film.time('night'); film.view(mixV(V(1.55, 1.3, 9.8), V(-0.16, 1.72, 3.7), g), mixV(V(-0.5, 2.5, 0), V(-0.28, 1.72, -0.8), g), lerp(44, 38, g)); face.position.set(0.35, 1.55, 2.2); face.intensity = 4.6 * g; return { focus: lerp(9.2, 4.5, g), blur: lerp(9, 9, g), bloom: 0.085, top: 0.2 }; },
    app(T, s) {
      const u = T - s.a; film.time('night');
      if (u < RIDE) { const r = back(u / 0.5); film.view(V(0.0, 1.95, 9.5), V(0, 2.25, 0), 42); phone.visible = true; for (const m of [fx.petals, fx.dust]) m.material.uniforms.uMid.value.z = -4.2; phone.position.set(lerp(0.5, 0.0, r), lerp(0.7, 1.926, r), 7.05); phone.rotation.set(-0.04, lerp(-1.6, -0.15 + u * 0.08, r), lerp(0.3, 0.025, r)); phone.userData.show(u); phone.scale.setScalar(0.84 * (1 + 0.03 * Math.sin(clamp((u - ORDER.placed) / 0.32) * Math.PI))); return { focus: 2.45, blur: 20, bloom: 0.06, top: 0.4, flash: u < 0.07 ? 0.3 : 0 }; }
      const v = u - RIDE, L = s.b - s.a - RIDE, k = v / L, z = lerp(2.2, 12.1, k ** 1.2), x = lerp(0.8, 0.34, soft(k)) + Math.sin(v * 2.2) * 0.1 * (1 - k); bike.visible = true; bike.position.set(x, 0, z); const lean = Math.cos(v * 2.2) * 0.07; bike.rotation.set(0, -0.1 + lean * 0.8, -lean); body.userData.wheels.forEach((wh) => (wh.rotation.x = v * 26)); headlamp.visible = true; headlamp.intensity = 60; ray.userData.set(0.32); face.position.set(0.9, 2.3, z + 2.6); face.intensity = 13; flare.material.uniforms.uCol.value.set('#ffd9a0'); flare.position.copy(new THREE.Vector3(0, 1.15, 0.72).applyEuler(bike.rotation).add(bike.position)); flare.userData.set(2.6);
      film.view(V(0.5, 0.95, 14.6), V(lerp(0.25, -0.1, k), lerp(1.75, 1.45, k), 2), 47, 0.025); return { focus: Math.max(1.6, 14.4 - z), blur: 6, bloom: 0.085, top: 0.4 };
    },
    end(T, s) { const u = T - s.a, g = out(u / 3.6); film.time('night'); film.view(V(lerp(-0.6, 0.15, g), lerp(1.7, 2.35, g), lerp(17.8, 20.6, g)), V(0, lerp(3.7, 4.35, g), 0), 46); return { focus: 19, blur: 3, bloom: 0.1, top: 0.55 }; },
  };

  const canvas = cv;
  const shotAt = (T) => shots.find((x) => T >= x.a && T < x.b) || shots[shots.length - 1];
  /** One moment of the film, without words. */
  function moment(T, s) {
    if (s.id === 'hook') T += S.end.a + 1.6;
    const night = T >= S.andhera.a; U.uT.value = T;
    // Things that change over the whole film
    U.uReveal.value.set(-0.1, 1.7, -0.4, T < S.saamaan.a ? 0 : T > S.saamaan.a + 1.7 ? 999 : 34 * ((T - S.saamaan.a) / 1.7) ** 1.75); U.uEdge.value = T < S.saamaan.a || T > S.saamaan.a + 1.7 ? 0 : 1; const wet = night ? 1 : T >= S.baarish.a ? 0.55 + 0.45 * soft((T - S.baarish.a) / 1.1) : 0; U.uWet.value = wet; film.streetU.uPud.value = night ? 0.9 : T >= S.baarish.a ? lerp(0.35, 1, soft((T - S.baarish.a) / 1.6)) : 0; film.streetU.uRain.value = s.id === 'baarish' ? clamp((T - S.baarish.a + 0.1) / 0.5) : 0;
    const dark = night && T < t.on; U.uPower.value = dark ? 0 : 1; lamps.visible = T >= S.baarish.a; face.intensity = 0; shopDay.intensity = lamps.visible ? 0 : 7 * clamp((T - S.saamaan.a) / 0.6); for (const { l, power, on, flick: f } of lit) l.intensity = dark ? 0 : power * flick(T - on, l.position.x) * (f ? 0.8 + 0.2 * Math.sin(T * 21) * Math.sin(T * 13.7) : 1); const glow = clamp((T - t.on) / 0.5); fx.halo.userData.set(night ? glow * 0.75 : 0); cone.userData.set(night ? clamp((T - t.lamp) / 0.3) * 0.16 : 0);
    fx.rain.userData.set(0); fx.splash.userData.set(0); fx.petals.userData.set(night ? clamp((T - S.hai.a + 0.2) / 0.6) : T >= S.log.a + 0.5 && T < S.din.a ? clamp((T - S.log.a - 0.5) / 0.5) : 0, { uLit: new THREE.Color(night ? '#ffb27a' : '#ffffff').multiplyScalar(night ? 0.55 : 0.85) }); fx.dust.userData.set(night ? glow * 0.8 : 0); fx.steam.userData.set(T >= S.log.a + 1 ? (night ? 0.3 : 0.42) : 0, { uCol: new THREE.Color(night ? '#c98a5c' : '#ffffff').multiplyScalar(night ? 0.6 : 0.95) }); fx.sparks.userData.set(night ? glow : 0); phone.visible = bike.visible = headlamp.visible = false; for (const m of [fx.petals, fx.dust]) m.material.uniforms.uMid.value.z = 8; ray.userData.set(0); flare.userData.set(0);
    film.render(scenes[s.id](T, s));
  }
  /** A finished frame: the average of a few moments while the shutter is open, then the words. */
  function draw(T, moments = 3) {
    const s = shotAt(T), u = T - s.a; for (let i = 0; i < moments; i++) { moment(clamp(T + ((i + 0.5) / moments - 0.5) * (0.5 / FPS), s.a + 1e-4, s.b - 1e-4), s); c.globalAlpha = 1 / (i + 1); c.drawImage(film.r.domElement, 0, 0); } c.globalAlpha = 1;
    if (s.id === 'app' && u >= RIDE) line('Seedha aapke ghar.', 330, 156, u - RIDE - 0.12, s.b - T); else if (s.words) line(s.words, TITLE_Y[s.id] || 330, 156, u - 0.12, (s.id === 'app' ? s.a + RIDE : s.b) - T);
    else { const k = back((u - 0.2) / 0.45), z = 196 * q * k; if (k > 0) { c.save(); c.translate(w / 2, 268 * q); c.shadowColor = 'rgba(20,6,2,.6)'; c.shadowBlur = 40 * q; c.shadowOffsetY = 10 * q; c.fillStyle = '#f26a14'; c.beginPath(); c.roundRect(-z / 2, -z / 2, z, z, z * 0.23); c.fill(); c.shadowColor = 'transparent'; c.clip(); c.drawImage(icon, -z / 2, -z / 2, z, z); c.restore(); } line('App se order karo', 462, 142, u - 0.4, 9, '#ffd15c'); line('Sorana  ·  Pilakhni  ·  Sarsawa', 590, 66, u - 1.0, 9, '#ffffff', 0.05); } return s.id;
  }
  const events = { shots, ...t, beat: BEAT, reveal: S.saamaan.a, basketTap: S.app.a + ORDER.basket, slide: S.app.a + ORDER.slide[0], placed: S.app.a + ORDER.placed, track: S.app.a + ORDER.track, ride: S.app.a + RIDE };
  return { canvas, frames, duration, events, draw, triangles, film };
}
