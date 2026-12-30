// Turns any script from the studio into a 3D cartoon. The script says who speaks, where, and how they feel;
// this file is the director: it places people, chooses camera moves and adds the phone, the scooter and the last picture.
import { realScreen } from '../engine/actor.js';
import { DEMOS, drawDemo, loadDemos, tapTimes } from './app-demo.js';
import { createGame } from './game.js';
import { readable } from './game-rules.js';
import { MARKET_X, buildMarket } from './market.js';
import { FPS, V3, back, clamp, createStage, glide, lerp, out } from '../engine/stage.js';
export { FPS };

const COURTYARD = { dir: [-0.5, 1, 0.7], fog: ['#ffe6bd', 30, 200], color: '#fff0d2', lift: [0.012, 0.012, 0.03] };
const GOLD = { dir: [-0.75, 0.62, 0.85], color: '#ffc27a', power: 3.0, sky: '#c9b8f0', ground: '#f0a070', fill: 1.55, fog: ['#ffcf8f', 30, 190], lift: [0.03, 0.01, 0.045], gain: [1.05, 0.98, 0.93], sat: 1.16, tint: '#ffeeda' };

/** What the arms do for each feeling. s is 1 or -1, so two people in a row do not move alike. */
const GESTURE = {
  joy: (T, s) => ({ [s > 0 ? 'armR' : 'armL']: [128 + Math.sin(T * 9) * 14, 24], [s > 0 ? 'armL' : 'armR']: [34, 66] }),
  happy: (T, s, talk) => ({ [s > 0 ? 'armR' : 'armL']: [lerp(24, 58, talk) + Math.sin(T * 5) * 7 * talk, lerp(30, 88, talk)], [s > 0 ? 'armL' : 'armR']: [18, 24] }),
  worry: (T, s) => ({ [s > 0 ? 'armL' : 'armR']: [66, 104], [s > 0 ? 'armR' : 'armL']: [22, 34], look: [Math.sin(T * 1.7) * 0.6, 0.15] }),
  shock: () => ({ armL: [120, 118], armR: [120, 118] }),
  angry: (T) => ({ armL: [44, 112], armR: [44, 112], tilt: Math.sin(T * 6) * 2 }),
  deadpan: () => ({ armL: [16, 16], armR: [16, 16], bob: 0, tilt: 0 }),
  sly: (T, s) => ({ [s > 0 ? 'armR' : 'armL']: [58, 112], [s > 0 ? 'armL' : 'armR']: [20, 30], look: [0.7 * s, 0] }),
};
const HOLD = { // which hand, and how the arm bends to carry it
  phone: { hold: { R: 'phone' }, armR: [62, 102] }, parchi: { hold: { R: 'parchi' }, armR: [70, 74] }, bag: { hold: { L: 'bag' }, armL: [12, 8] }, cup: { hold: { R: 'cup' }, armR: [50, 104] }, thali: { hold: { R: 'thali' }, armR: [38, 68] },
  stick: { hold: { R: 'stick' }, armR: [26, 22] }, 'two bags': { hold: { L: 'bag', R: 'bag' }, armL: [10, 6], armR: [10, 6] }, 'bag and stick': { hold: { L: 'bag', R: 'stick' }, armL: [10, 6], armR: [26, 22] }, 'atta sack': { both: 'sack' }, belan: { hold: { R: 'belan' }, armR: [50, 96] }, 'empty box': { hold: { L: 'dabba' }, armL: [38, 78], propTilt: 0.55, boxLabel: '' },
};
const SLIP_LEFT = { hold: { L: 'parchi' }, armL: [70, 74] }; // whoever stands at the right shows the slip on the inner side
const REPLY = { joy: 'joy', happy: 'happy', worry: 'worry', shock: 'shock', angry: 'worry', deadpan: 'worry', sly: 'deadpan' };
const SHOT = { 'close-up': [1.85, 0.835], medium: [2.55, 0.79], wide: [3.5, 0.71] };

export async function createFilm(w, h) {
  const job = await (await fetch('/job/job.json')).json(), pictures = {};
  await Promise.all(job.scenes.filter((s) => s.product).map(async (s) => { const p = new Image(); p.src = `/job/${s.product.file}`; try { await p.decode(); pictures[s.id] = p; } catch { /* a broken photo is simply left out */ } }));
  const stage = await createStage(w, h, { screen: 'basket', cast: job.cast, voice: job.voice, end: { ...job.end, delay: 0.3 } });
  const { film, say, A, S, add, base, kick, DAY, INDOOR, view, show, face, dust, daySky, goldSky, shop, shopLights, rideOn, bike, stones, rotis, puffs, sparks, phoneShot } = stage;
  stones.forEach((m) => (m.visible = false)); rotis.forEach((m) => (m.visible = false));
  const market = job.scenes.some((s) => s.place === 'market') ? buildMarket(stage, { cow: stage.cow }) : null, SPOTS = ['jam', 'line', 'busy']; let corner = 0; job.scenes.forEach((s) => { if (s.place === 'market') s.spot ||= SPOTS[corner++ % 3]; });
  const PLACE = {
    kitchen: { set: 'kitchen', X: 500, z: 0.1, light: INDOOR, indoor: true }, lane: { set: 'lane', X: 0, z: 2.7, light: DAY }, shop: { set: 'shop', X: -500, z: 3.0, light: DAY }, courtyard: { set: 'yard', X: -1000, z: 0.9, light: COURTYARD }, road: { set: 'ride', X: 1000, z: 0, light: DAY }, market: { set: 'market', X: MARKET_X, z: 2.75, light: { ...DAY, dir: [0.4, 1, 0.9], sat: 1.08 } },
  };
  const names = Object.keys(job.cast), app = job.scenes.find((s) => s.app), demos = job.scenes.filter((s) => s.demo), screens = await loadDemos(demos.map((s) => s.demo));
  { const p = new Image(); p.src = `../app-screens/${demos.some((s) => s.demo.startsWith('list')) ? 'list-found' : 'basket'}.png`; await p.decode(); realScreen.picture = p; }

  job.scenes.forEach((s, i) => { add(s.id, i === 0 ? 0.55 : 0.28, [s.id], s.demo ? DEMOS[s.demo].stay : 0.42); if (s === app) add('phone', 1.95, [], 0.2); }); add('end', 2.9, [], 0);

  /** One person speaking, with someone else listening when there is room. */
  function talk(s, i) {
    const place = PLACE[s.place], who = s.on === 'nobody' ? null : s.on || s.who, look = who && job.cast[who], H = look?.height || 1.6, side = i % 2 ? -1 : 1, picture = pictures[s.id], behind = s.place === 'shop' && look?.outfit === 'apron';
    const crowd = s.place === 'market'; if (crowd && s.shot === 'close-up') s.shot = 'medium'; // a face alone would hide the crowd
    const [far, aim] = SHOT[s.shot] || SHOT.medium, d = far * (0.72 + 0.28 * (H / 1.62)), other = !picture && s.shot !== 'close-up' && s.other && s.other !== who ? s.other : null;
    const x = place.X + (behind ? 0.3 : 0) + (picture ? -side * 0.24 : other ? -side * 0.27 : crowd ? (s.spot === 'line' ? -0.3 : s.spot === 'jam' ? 0.27 : -0.1) : 0), y = behind ? 0.42 : 0, z0 = behind ? -1.05 : place.z, eye = y + H * aim;
    return (T, shot) => {
      const u = T - shot.a, D = shot.b - shot.a, z = s.walk ? z0 - 1.5 + u * 0.42 : z0, at = shot.say[s.id], ends = at + say[s.id].dur, talking = T >= at && T < ends ? 1 : 0, k = u / D; show(place.set); if (place.set === 'shop') { daySky.visible = true; goldSky.visible = false; } film.light(place.light);
      if (crowd) { film.cam && market.userData.play(s.spot, T, film.cam); }
      const push = s.camera === 'slow pull back' ? lerp(-0.22, 0.22, k) : s.camera === 'locked' ? 0 : lerp(0.2, -0.2, k), pan = s.camera === 'gentle pan' ? lerp(-0.22, 0.22, k) * side : side * 0.12 * (1 - k * 0.5), hand = s.camera === 'handheld follow' ? 0.012 : 0.003;
      const open = i === 0 ? 1 - out(u / 0.85) : 0, hit = s.mood === 'shock' ? kick(T, at, 0.04) : 0, cx = place.X + (behind ? 0.3 : 0), dist = d + push + (behind ? 0.9 : 0) + open * (place.indoor ? 1.0 : 4.2);
      const p = V3(cx + pan + Math.sin(T * 1.9) * hand + hit, eye + 0.12 + (behind ? 0.22 : crowd ? 0.2 : 0) + open * (place.indoor ? 0.15 : 1.2) + Math.sin(T * 2.7) * hand + hit, z + dist); view(p, V3(cx, eye - (behind ? 0.02 : 0), z), 40, side * 0.018 * (1 - k)); film.aim(V3(place.X, 0, place.indoor ? 0 : 1.5));
      const opts = { indoor: place.indoor };
      if (other) { const o = job.cast[other], hop = s.mood === 'joy' ? Math.max(0, Math.sin(T * 8)) * 0.06 : 0; A[other].put(place.X + side * 0.46, 0, z - (behind ? -1.6 : 0.55), { ...base(other, T, i + 3), mood: REPLY[s.mood] || 'happy', look: [-side * 0.8, (o.height > H ? 1 : -1) * 0.2], ...(s.mood === 'shock' ? GESTURE.shock() : { armL: [18, 22], armR: [18, 22] }), ...(job.scenes[i + 1]?.who === other && job.scenes[i + 1].holds === 'parchi' && !job.scenes[i + 1].demo ? (side > 0 ? { hold: { L: 'parchi' }, armL: [40, 92] } : { hold: { R: 'parchi' }, armR: [40, 92] }) : {}), t: T }, { ...opts, lift: hop }); }
      if (who) { const g = (GESTURE[s.mood] || GESTURE.happy)(T, side, talking), pop = back((u - 0.02) / 0.26), jump = s.mood === 'joy' && talking ? Math.max(0, Math.sin(T * 8.5)) * 0.045 : 0; A[who].put(x, y, z, { ...base(who, T, i + 1), mood: s.mood, ...g, ...(s.holds === 'parchi' && side < 0 ? SLIP_LEFT : HOLD[s.holds] || {}), ...(s.holds === 'empty box' && s.label ? { boxLabel: s.label } : {}), ...(s.walk ? { walk: u * 5.2, lean: s.mood === 'worry' ? 5 : 2, bob: Math.abs(Math.sin(u * 5.2)) * 7 } : {}), look: g.look || (other && !talking ? [side * 0.7, 0] : [0, 0]), squash: (1 - pop) * 0.12, t: T }, { ...opts, lift: jump }); }
      if (s.mood === 'joy' || s.mood === 'shock') { const q = clamp((T - at + 0.05) / 0.6); if (q > 0 && q < 1) for (let n = 0; n < 9; n++) { const m = sparks[n], a = (n / 9) * 6.28; m.visible = true; m.position.set(x + Math.cos(a) * q * 0.55, eye + 0.12 + Math.sin(a) * q * 0.55, z + 0.25); m.scale.setScalar(0.42 * Math.sin(q * Math.PI)); face(m); } }
      return { head: V3(x, eye + H * 0.12, z), focus: dist, blur: place.indoor ? 11 : 7, title: [s.title, s.sub], titleAt: i === 0 ? 0.1 : 0.12, card: picture && { ...s.product, picture }, cardAt: 0.45, cardLeft: side < 0 };
    };
  }

  /** The delivery ride, seen from the road ahead. */
  function road(s, i) {
    const who = s.who || names[0];
    return (T, shot) => {
      const X = 1000, u = T - shot.a, D = shot.b - shot.a, sp = 15, at = (q) => 12 + (q - shot.a) * sp, z = at(T), x = X + Math.sin(T * 2.1) * 0.5, lean = Math.cos(T * 2.1) * 0.09, hop = Math.max(0, Math.sin(T * 11)) * 0.04, k = u / D; show('ride'); film.light({ ...DAY, reach: 17, fog: ['#d8ecf6', 30, 230] });
      const p = k < 0.5 ? V3(X + 1.2 - u * 0.15, 1.62, z + 4.4) : V3(X + lerp(-1.6, -1.0, k), 1.75, z + 4.7); p.y += Math.sin(T * 23) * 0.01; view(p, V3(lerp(x, X, 0.3), 1.2, z), 44, -lean * 0.45); film.aim(V3(X, 0, z));
      bike.visible = true; bike.position.set(x, hop, z); bike.rotation.set(0, lean * 0.9, -lean); bike.userData.wheels.forEach((q) => (q.rotation.x = T * 38)); const look = A[who].look, old = look.style; if (look.outfit === 'delivery') look.style = 'helmet'; rideOn(x, 0.36 + hop, z - 0.3, { ...base(who, T, i + 1), mood: s.mood === 'worry' ? 'worry' : 'joy', lean: (lean * 180) / Math.PI, bob: hop * 60 }, who); look.style = old;
      dust(T, (q, n) => V3(X + Math.sin(q * 2.1) * 0.5 + Math.sin(n * 3) * 0.2, 0, at(q) - 0.9), 28, 0.9, 1.1); return { focus: p.distanceTo(V3(x, 1.2, z)), blur: 5, title: [s.title, s.sub], titleAt: 0.12, card: pictures[s.id] && { ...s.product, picture: pictures[s.id] }, cardAt: 0.45 };
    };
  }

  /** Everyone in front of the shop, with the closing words. */
  function end(T, shot) {
    const X = -500, u = T - shot.a, g = glide(u / 1.3), n = names.length; show('shop'); daySky.visible = false; goldSky.visible = true; film.light(GOLD); const p = V3(X + lerp(1.0, 0, g), lerp(1.5, 2.0, g), lerp(9.4, 12.1, g) - Math.max(0, u - 1.2) * 0.12); view(p, V3(X, lerp(2.1, 3.05, g), 0), 41, (1 - g) * 0.04); film.aim(V3(X, 0, 1));
    shopLights.forEach((b, i) => b.material.color.set('#ffd98a').multiplyScalar(1.15 + 0.55 * Math.sin(T * 6 + i * 1.3))); shop.userData.flags.forEach((f, i) => (f.rotation.z = Math.sin(T * 3 + i) * 0.12));
    if (names.some((k) => job.cast[k].outfit === 'delivery')) { bike.visible = true; bike.position.set(X + 1.85, 0, 3.4); bike.rotation.set(0, -0.5, 0); }
    names.forEach((k, i) => { const x = n === 1 ? 0 : lerp(-0.85, 0.85, i / (n - 1)), up = Math.sin(T * 7 + i * 1.6); A[k].put(X + x, 0, 4.7 - (i % 2) * 0.25, { ...base(k, T, i + 1), mood: i % 2 ? 'happy' : 'joy', [i % 2 ? 'armL' : 'armR']: [126 + up * 12, 24], [i % 2 ? 'armR' : 'armL']: [26, 60] }, { lift: job.cast[k].height < 1.3 ? Math.max(0, up) * 0.1 : 0 }); });
    return { focus: p.distanceTo(V3(X, 1.4, 4)), blur: 2 };
  }

  const scenes = { end, phone: (T, s) => { const from = PLACE[app.place === 'road' ? 'lane' : app.place]; return phoneShot(T, s, from.set, from.X, from.light); } }; job.scenes.forEach((s, i) => { scenes[s.id] = s.place === 'road' ? road(s, i) : talk(s, i); });
  // A scene that explains the app: the same person keeps talking, and the real screens are laid over the picture.
  for (const s of demos) { const film1 = scenes[s.id]; scenes[s.id] = (T, shot) => { const o = film1(T, shot), p = o.head.clone().project(film.cam || stage.cam), head = [(p.x * 0.5 + 0.5) * w, (0.5 - p.y * 0.5) * h]; o.card = null; o.under = (c) => drawDemo(c, screens, { kind: s.demo, u: T - shot.a, D: shot.b - shot.a, head, picture: film.r.domElement }, w, h); return o; }; }
  puffs.forEach((m) => (m.visible = false));
  if (job.look === 'game') { // the same film, played as a video game
    let game; for (const id of Object.keys(scenes)) { const film1 = scenes[id], s = job.scenes.find((x) => x.id === id); scenes[id] = (T, shot) => { const o = film1(T, shot) || {}; game ||= createGame(job.scenes, S, film.cam, w, h); if (s && readable(s.title)) o.title = null; o.overlay = (c) => game.draw(c, T, shot, o.head); return o; }; }
  }
  const made = stage.run(scenes, (S) => ({ places: job.scenes.map((s) => ({ id: s.id, place: s.place, mood: s.mood })), tap: S.phone ? S.phone.a + 1.05 : null, taps: demos.flatMap((s) => tapTimes(s.demo, S[s.id].b - S[s.id].a).map((t) => S[s.id].a + t)) }));

  /** A picture without words for the post and the story: one person at the left, with calm space above and beside them. */
  const poster = () => {
    const calm = job.scenes.filter((x) => x.who && !['road', 'market'].includes(x.place)), s = calm.find((x) => x.product) || calm.find((x) => x.mood === 'joy' || x.mood === 'happy') || calm[0] || job.scenes[0], who = s.who || names[0], look = job.cast[who], place = PLACE[['road', 'market'].includes(s.place) ? 'lane' : s.place];
    show(place.set); if (place.set === 'shop') { daySky.visible = true; goldSky.visible = false; } film.light(place.light); const y = (look.height || 1.6) + 0.1, d = 3.0; view(V3(place.X, y, place.z + d), V3(place.X, y, place.z), 40); film.aim(V3(place.X, 0, place.indoor ? 0 : 1.5));
    A[who].put(place.X - 0.25, 0, place.z, { ...base(who, 0.5, 1), mood: 'joy', armR: [112, 36], armL: [20, 28], ...(['phone', 'bag'].includes(s.holds) ? HOLD[s.holds] : {}), look: [0.3, -0.1], mouth: 0.4, t: 0.5 }, { indoor: place.indoor });
    film.render({ focus: d, blur: 13 }); const c = made.canvas.getContext('2d'); c.clearRect(0, 0, w, h); c.drawImage(film.r.domElement, 0, 0);
  };
  return { ...made, poster };
}
