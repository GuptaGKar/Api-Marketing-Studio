// The "video game" look: every market problem costs a heart, the app is the cheat code, home delivery is the power-up.
// Effects come from pixelfx (MIT, library/pixelfx). Everything is drawn 180 pixels wide and blown up, so it looks like an old game.
import { clearFrame, composite, createFrame, createFx } from '/lib/pixelfx/core/index.js';
import { rasterText, textWidth } from '/lib/pixelfx/core/font.js';
import { LIVES, plain, planGame } from './game-rules.js';
import * as damage from '/lib/pixelfx/fx/ui/damage-number.js';
import * as heartLost from '/lib/pixelfx/fx/ui/heart-lost.js';
import * as achievement from '/lib/pixelfx/fx/ui/achievement.js';
import * as quest from '/lib/pixelfx/fx/ui/quest-complete.js';
import * as confetti from '/lib/pixelfx/fx/ui/confetti.js';
import * as stunned from '/lib/pixelfx/fx/status/stunned.js';
import * as star from '/lib/pixelfx/fx/pickups/power-star.js';
import * as pow from '/lib/pixelfx/fx/explosions/cartoon-pow.js';

const W = 180, H = 320, HEART = ['.XX.XX.', 'XWXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ink = (hex, a = 255) => ((a << 24) | (parseInt(hex.slice(5, 7), 16) << 16) | (parseInt(hex.slice(3, 5), 16) << 8) | parseInt(hex.slice(1, 3), 16)) >>> 0;
export function createGame(scenes, S, cam, w, h) {
  const plan = planGame(scenes), frame = createFrame(W, H), img = new ImageData(W, H), small = document.createElement('canvas'); small.width = W; small.height = H; const sg = small.getContext('2d');
  const mini = document.createElement('canvas'), mg = mini.getContext('2d'), k = w / W, live = new Map(); let last = -1;
  const dot = (x, y, col) => { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < W && y < H) frame.color[y * W + x] = col; };
  const rect = (x, y, a, b, col) => { for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) dot(x + i, y + j, col); };
  const text = (str, cx, y, size, col, font = 'big') => { const x0 = Math.round(cx - (textWidth(str, font) * size) / 2), dark = ink('#1a0f1c'); for (const [dx, dy, c] of [[1, 1, dark], [0, 1, dark], [0, 0, col]]) rasterText(str, font, (x, y1) => rect(x0 + x * size + dx * (size > 1 ? size / 2 : 1), y + y1 * size + dy * (size > 1 ? size : 1), size, size, c)); };
  const heart = (x, y, full) => HEART.forEach((row, j) => [...row].forEach((c, i) => c !== '.' && dot(x + i, y + j, full ? ink(c === 'W' ? '#ffd8cc' : j > 2 ? '#c81e32' : '#ff4a4a') : ink(c === 'W' ? '#5a4a5e' : '#3a2c40'))));
  /** Effects are little simulations, so each one is stepped forward from its own start. */
  const play = (mod, key, T, t0, opts, loopFor) => {
    const len = loopFor ?? mod.meta.duration; if (T < t0 || T > t0 + len) return; let it = live.get(key);
    if (!it || it.T > T || T - it.T > 0.25) { it = { fx: createFx(mod, opts), T: t0 }; live.set(key, it); }
    while (it.T < T - 1e-6) { const d = Math.min(1 / 30, T - it.T); it.fx.update(d); it.T += d; } it.fx.draw(frame);
  };
  /** One line if it fits, otherwise two of about the same length. */
  const lines = (t, room) => { const all = plain(t), ws = all.split(' '); if (textWidth(all, 'big') <= room || ws.length < 2) return [all]; let best = null; for (let n = 1; n < ws.length; n++) { const a = ws.slice(0, n).join(' '), b = ws.slice(n).join(' '), wide = Math.max(textWidth(a, 'big'), textWidth(b, 'big')); if (!best || wide < best[0]) best = [wide, a, b]; } return best.slice(1); };

  return {
    /** head: where the person's head is in the world, for stars and damage numbers. */
    draw(c, T, shot, head) {
      if (T < last) live.clear(); last = T; const i = scenes.findIndex((s) => s.id === shot.id), s = scenes[i], p = plan[i], u = T - shot.a, ending = shot.id === 'end', phone = shot.id === 'phone'; clearFrame(frame);
      const hitAt = p ? shot.a + (shot.b - shot.a) * 0.42 : 0, spot = head ? head.clone().project(cam) : null, hx = spot ? Math.round((spot.x * 0.5 + 0.5) * W) : W / 2, hy = spot ? Math.round((0.5 - spot.y * 0.5) * H) : H * 0.35;
      // A new scene arrives as big blocks that sharpen, like a level loading.
      if (u < 0.17) { const n = [14, 26, 48, 80][Math.min(3, Math.floor(u / 0.042))]; mini.width = n; mini.height = Math.round((n * h) / w); mg.imageSmoothingEnabled = true; mg.drawImage(c.canvas, 0, 0, mini.width, mini.height); c.imageSmoothingEnabled = false; c.drawImage(mini, 0, 0, w, h); c.imageSmoothingEnabled = true; }
      const age = T - hitAt, hurt = p && (p.kind === 'hit' || p.kind === 'over') && age >= 0;
      if (hurt && age < 0.35) { const a = 1 - age / 0.35, sx = Math.sin(age * 90) * 14 * a * (w / 1080); c.drawImage(c.canvas, sx, 0); c.fillStyle = `rgba(214,30,44,${0.36 * a})`; c.fillRect(0, 0, w, h); }
      if (p?.kind === 'over' && age > 0) { c.fillStyle = `rgba(20,6,18,${0.5 * clamp(age / 0.4)})`; c.fillRect(0, 0, w, h); }

      // Lives, always in the same corner.
      const base = p || plan[plan.length - 1], lives = phone ? plan[scenes.findIndex((x) => x.app)]?.to ?? 1 : ending ? LIVES : p.kind === 'power' || p.kind === 'win' ? Math.min(LIVES, p.from + Math.floor(clamp((u - 0.35) / 1.0) * (LIVES - p.from) + 0.001)) : hurt ? p.to : p.from;
      if (!phone && !ending) { rect(8, 25, 62, 13, ink('#1a0f1c', 235)); rect(9, 26, 60, 11, ink('#32203a', 235)); for (let j = 0; j < LIVES; j++) heart(13 + j * 11, 28, j < lives); } if (hurt) for (let j = p.to; j < p.from; j++) play(heartLost, `h${i}-${j}`, T, hitAt + (j - p.to) * 0.08, { x: 16 + j * 11, y: 31, seed: j + 1, light: 0.8 });

      if (!ending && !phone && s) {
        // The title is a game message box.
        const rows = lines(s.title, 74), big = 2, bh = rows.length * 17 + 15, top = 44, grow = clamp(u / 0.16), bw = Math.round(164 * grow); rect(90 - bw / 2 - 2, top - 2, bw + 4, bh + 4, ink('#1a0f1c')); rect(90 - bw / 2 - 1, top - 1, bw + 2, bh + 2, ink('#fff4e2')); rect(90 - bw / 2, top, bw, bh, ink('#32203a'));
        if (grow >= 1) { text(p.kicker, 90, top + 4, 1, ink(p.kind === 'hit' || p.kind === 'over' ? '#ff7a5c' : '#ffd23c')); const shown = Math.floor((u - 0.16) * 34); let used = 0; rows.forEach((r, j) => { const part = r.slice(0, Math.max(0, shown - used)); used += r.length; if (part) text(part + ' '.repeat(0), 90, top + 14 + j * 17, big, ink('#ffffff')); }); }
        if (p.kind === 'hit') { play(damage, `d${i}`, T, hitAt, { x: clamp(hx + 26, 30, 142), y: hy, text: `-${p.points}` }); if (p.points >= 45) play(pow, `p${i}`, T, hitAt, { x: clamp(hx - 30, 34, 146), y: hy + 10, light: 0.7 }); if (p.to <= 2) play(stunned, `s${i}`, T, hitAt + 0.3, { x: hx + 4, y: hy + 14 }, 9); }
        if (p.kind === 'cheat') play(star, `c${i}`, T, shot.a + 0.5, { x: 150, y: 128, light: 0.8 }, 9);
        if (p.kind === 'power') { play(achievement, `a${i}`, T, shot.a + 0.55, { x: 90, y: 214, title: 'NEW POWER', text: 'GHAR TAK!' }); play(star, `w${i}`, T, shot.a + 0.3, { x: 26, y: 120, light: 0.8 }, 9); }
        if (p.kind === 'win') { play(quest, `q${i}`, T, shot.a + 0.45, { x: 90, y: 214, text: 'QUEST COMPLETE' }); play(confetti, `f${i}`, T, shot.a + 0.1, { x: 90, y: 150 }); }
      }
      if (ending) play(confetti, 'end', T, shot.a + 0.5, { x: 90, y: 170 });
      composite(frame, img.data, null); sg.putImageData(img, 0, 0); c.imageSmoothingEnabled = false; c.drawImage(small, 0, 0, W * k, H * k); c.imageSmoothingEnabled = true; return base;
    },
    plan,
  };
}
