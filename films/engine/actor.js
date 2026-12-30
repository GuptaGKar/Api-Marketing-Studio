// Full-body cartoon actors, drawn fresh for every frame on a 2D canvas and shown as cards in the 3D world.
// Design space: 1000 x 1100, feet at y = 1060. Drawing is centred on x = 350 and shifted by 150.
export const W = 1000, H = 1100, FEET = 1060;
const INK = '#26161c';

const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.max(0, Math.min(255, Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
};

class Pen {
  constructor(c) { this.c = c; c.lineJoin = c.lineCap = 'round'; }
  fill(d, color, lw = 7) {
    const p = typeof d === 'string' ? new Path2D(d) : d;
    this.c.fillStyle = color; this.c.fill(p);
    if (lw) { this.c.strokeStyle = INK; this.c.lineWidth = lw; this.c.stroke(p); }
    return p;
  }
  line(d, color = INK, lw = 6) { this.c.strokeStyle = color; this.c.lineWidth = lw; this.c.stroke(new Path2D(d)); }
  oval(x, y, rx, ry, color, lw = 7, rot = 0) {
    const p = new Path2D(); p.ellipse(x, y, rx, ry, rot, 0, 7); this.fill(p, color, lw);
  }
  /** A bent limb: ink underneath, colour on top. */
  limb(a, b, c, color, w) {
    const d = `M${a[0]} ${a[1]} Q${b[0]} ${b[1]} ${c[0]} ${c[1]}`;
    this.line(d, INK, w + 13); this.line(d, color, w);
  }
  clip(path, fn) { this.c.save(); this.c.clip(path); fn(); this.c.restore(); }
}

/** Two-bone arm: angles in degrees, 0 = straight down, positive = away from the body. */
function arm(shoulder, side, [up, fore], L1 = 128, L2 = 120) {
  const a = (up * Math.PI) / 180, b = ((up + fore) * Math.PI) / 180;
  const elbow = [shoulder[0] + side * Math.sin(a) * L1, shoulder[1] + Math.cos(a) * L1];
  const hand = [elbow[0] + side * Math.sin(b) * L2, elbow[1] + Math.cos(b) * L2];
  return { elbow, hand, angle: b * side };
}

/** Bends the arm so the hand lands exactly on a point, for holding a handlebar or a cup. */
function reach(shoulder, side, target, L1 = 128, L2 = 120) {
  const dx = target[0] - shoulder[0], dy = target[1] - shoulder[1], d = Math.min(L1 + L2 - 2, Math.max(30, Math.hypot(dx, dy)));
  const a = Math.atan2(dy, dx), b = Math.acos((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d));
  const k = a + side * b;
  return { elbow: [shoulder[0] + Math.cos(k) * L1, shoulder[1] + Math.sin(k) * L1], hand: [shoulder[0] + Math.cos(a) * d, shoulder[1] + Math.sin(a) * d] };
}

function hand(p, [x, y], skin, r = 23) { p.oval(x, y, r, r * 0.95, skin, 6); }

const HEAD = { x: 350, y: 300, rx: 122, ry: 132 };

function face(p, look, s, t) {
  const { x, y } = HEAD, c = p.c;
  const mood = s.mood || 'happy';
  const lookX = (s.look?.[0] || 0) * 9, lookY = (s.look?.[1] || 0) * 8;
  const big = mood === 'shock' ? 1.32 : mood === 'joy' ? 1.05 : 1;
  const blink = s.blink ?? 0;
  const eyeY = y + 6;
  for (const k of [-1, 1]) {
    const ex = x + k * 47;
    if (mood === 'joy' && !s.talking) { p.line(`M${ex - 21} ${eyeY + 6} Q${ex} ${eyeY - 22} ${ex + 21} ${eyeY + 6}`, INK, 8); continue; }
    const open = Math.max(0.06, 1 - blink) * (mood === 'deadpan' ? 0.62 : 1);
    p.oval(ex, eyeY, 24 * big, 29 * big * open, '#fff', 5);
    if (open > 0.25) {
      const clip = new Path2D(); clip.ellipse(ex, eyeY, 23 * big, 28 * big * open, 0, 0, 7);
      p.clip(clip, () => {
        c.fillStyle = '#20120f'; c.beginPath(); c.arc(ex + lookX, eyeY + lookY, mood === 'shock' ? 9 : 14, 0, 7); c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.arc(ex + lookX + 5, eyeY + lookY - 6, 4.5, 0, 7); c.fill();
      });
    }
    if (look.gender === 'female') p.line(`M${ex + k * 22} ${eyeY - 12 * big} l${k * 11} ${-9}`, INK, 6);
    const lift = { shock: -24, joy: -12, happy: -4, worry: -10, deadpan: 6, angry: 8, sly: k > 0 ? -16 : 4 }[mood] ?? 0;
    const tilt = { worry: 12, angry: -13, shock: 2, deadpan: 0 }[mood] ?? 3;
    const by = eyeY - 46 * (big * 0.5 + 0.5) + lift;
    p.line(`M${ex - 24} ${by + (k < 0 ? tilt : -tilt * 0.4)} Q${ex} ${by - 9} ${ex + 24} ${by + (k > 0 ? tilt : -tilt * 0.4)}`, look.brow || shade(look.hair, 0.02), look.gender === 'male' ? 12 : 8);
  }
  p.line(`M${x} ${y + 22} q-9 22 7 24`, shade(look.skin, -0.4), 6);
  // cheeks
  c.globalAlpha = 0.2; c.fillStyle = '#e2553f';
  for (const k of [-1, 1]) { c.beginPath(); c.ellipse(x + k * 74, y + 48, 21, 14, 0, 0, 7); c.fill(); }
  c.globalAlpha = 1;
  const my = y + 78, open = s.mouth || 0;
  if (look.beard) p.fill(`M${x - 118} ${y + 20} Q${x - 104} ${y + 168} ${x} ${y + 178} Q${x + 104} ${y + 168} ${x + 118} ${y + 20} Q${x + 92} ${y + 58} ${x + 62} ${y + 56} Q${x} ${y + 34} ${x - 62} ${y + 56} Q${x - 92} ${y + 58} ${x - 118} ${y + 20}Z`, look.hair, 6);
  if (open > 0.08 || mood === 'shock') {
    const o = Math.max(open, mood === 'shock' ? 0.55 : 0), w = mood === 'shock' ? 22 + 10 * o : 30 + 12 * o, h = 9 + 33 * o;
    const m = new Path2D(); m.ellipse(x, my + h * 0.15, w, h, 0, 0, 7);
    p.fill(m, '#5c1420', 6);
    p.clip(m, () => { c.fillStyle = '#fff'; c.fillRect(x - w, my - h, w * 2, h * 0.55); c.fillStyle = '#e4707a'; c.beginPath(); c.ellipse(x, my + h * 0.98, w * 0.72, h * 0.5, 0, 0, 7); c.fill(); });
  } else if (mood === 'deadpan') p.line(`M${x - 26} ${my + 4} L${x + 26} ${my + 4}`, INK, 8);
  else if (mood === 'worry' || mood === 'angry') p.line(`M${x - 28} ${my + 14} Q${x} ${my - 12} ${x + 28} ${my + 14}`, INK, 8);
  else if (mood === 'joy') { const m = p.fill(`M${x - 42} ${my - 8} Q${x} ${my + 4} ${x + 42} ${my - 8} Q${x + 30} ${my + 44} ${x} ${my + 44} Q${x - 30} ${my + 44} ${x - 42} ${my - 8}Z`, '#5c1420', 6); p.clip(m, () => { c.fillStyle = '#fff'; c.fillRect(x - 44, my - 14, 88, 17); }); }
  else p.line(`M${x - 32} ${my - 4} Q${x + (mood === 'sly' ? 12 : 0)} ${my + 24} ${x + 32} ${my - (mood === 'sly' ? 12 : 4)}`, INK, 8);
  if (look.moustache) p.fill(`M${x} ${my - 24} Q${x - 24} ${my - 42} ${x - 58} ${my - 12} Q${x - 28} ${my - 2} ${x} ${my - 13} Q${x + 28} ${my - 2} ${x + 58} ${my - 12} Q${x + 24} ${my - 42} ${x} ${my - 24}Z`, look.hair, 5);
}

function hairBack(p, look) {
  const { x, y } = HEAD, h = look.hair;
  if (look.style === 'bun') p.oval(x, y - 142, 50, 46, h);
  if (look.style === 'long') p.fill(`M${x - 128} ${y - 20} Q${x - 160} ${y + 190} ${x - 120} ${y + 232} L${x + 120} ${y + 232} Q${x + 160} ${y + 190} ${x + 128} ${y - 20}Z`, h);
  if (look.style === 'dupatta') p.fill(`M${x - 150} ${y + 40} Q${x - 158} ${y - 168} ${x} ${y - 172} Q${x + 158} ${y - 168} ${x + 150} ${y + 40} L${x + 196} ${y + 420} L${x - 196} ${y + 420}Z`, shade(look.accent, -0.15));
}
function hairFront(p, look) {
  const { x, y } = HEAD, h = look.hair, c = p.c;
  const cap = (d, col = h) => p.fill(d, col);
  if (look.style === 'bun' || look.style === 'long') {
    cap(`M${x - 124} ${y + 22} Q${x - 140} ${y - 136} ${x} ${y - 140} Q${x + 140} ${y - 136} ${x + 124} ${y + 22} Q${x + 108} ${y - 66} ${x + 2} ${y - 92} Q${x - 108} ${y - 66} ${x - 124} ${y + 22}Z`);
    p.line(`M${x} ${y - 138} L${x + 1} ${y - 94}`, shade(h, 0.3), 5);
  } else if (look.style === 'short') {
    cap(`M${x - 124} ${y + 6} Q${x - 146} ${y - 138} ${x + 6} ${y - 146} Q${x + 146} ${y - 142} ${x + 124} ${y + 6} Q${x + 116} ${y - 42} ${x + 94} ${y - 62} Q${x + 26} ${y - 48} ${x - 44} ${y - 84} Q${x - 94} ${y - 60} ${x - 124} ${y + 6}Z`);
    p.line(`M${x - 62} ${y - 112} Q${x + 8} ${y - 134} ${x + 70} ${y - 106}`, shade(h, 0.28), 6);
  } else if (look.style === 'curly') {
    const b = [[-112, -18, 32], [-104, -66, 38], [-70, -108, 42], [-20, -128, 46], [34, -126, 46], [80, -100, 42], [108, -58, 38], [114, -14, 30]];
    b.forEach(([dx, dy, r]) => p.oval(x + dx, y + dy, r, r, h));
    c.fillStyle = h; c.beginPath(); c.ellipse(x, y - 70, 104, 48, 0, 0, 7); c.fill();
    p.line(`M${x - 92} ${y - 38} q24 -20 46 -4 q26 -20 50 0 q26 -18 52 0 q20 -14 36 4`, INK, 6);
  } else if (look.style === 'dupatta') {
    cap(`M${x - 112} ${y - 8} Q${x - 104} ${y - 122} ${x} ${y - 124} Q${x + 104} ${y - 122} ${x + 112} ${y - 8} Q${x + 80} ${y - 74} ${x} ${y - 84} Q${x - 80} ${y - 74} ${x - 112} ${y - 8}Z`);
    p.fill(`M${x - 138} ${y + 118} Q${x - 164} ${y - 158} ${x} ${y - 162} Q${x + 164} ${y - 158} ${x + 138} ${y + 118} Q${x + 142} ${y - 112} ${x} ${y - 124} Q${x - 142} ${y - 112} ${x - 138} ${y + 118}Z`, look.accent);
    p.line(`M${x - 136} ${y + 96} Q${x - 146} ${y - 128} ${x} ${y - 136} Q${x + 146} ${y - 128} ${x + 136} ${y + 96}`, '#f3c64b', 6);
  } else if (look.style === 'turban') {
    p.fill(`M${x - 134} ${y - 30} Q${x - 166} ${y - 178} ${x} ${y - 186} Q${x + 166} ${y - 178} ${x + 134} ${y - 30} Q${x + 60} ${y - 86} ${x} ${y - 82} Q${x - 60} ${y - 86} ${x - 134} ${y - 30}Z`, look.accent);
    p.line(`M${x - 134} ${y - 52} Q${x - 30} ${y - 150} ${x + 112} ${y - 140} M${x - 122} ${y - 96} Q${x - 10} ${y - 176} ${x + 84} ${y - 166} M${x - 70} ${y - 78} Q${x + 40} ${y - 128} ${x + 138} ${y - 88}`, shade(look.accent, -0.3), 6);
  } else if (look.style === 'cap') {
    cap(`M${x - 124} ${y + 6} Q${x - 128} ${y - 40} ${x - 112} ${y - 62} L${x + 112} ${y - 62} Q${x + 128} ${y - 40} ${x + 124} ${y + 6} L${x + 104} ${y - 30} L${x - 104} ${y - 30}Z`);
    p.fill(`M${x - 130} ${y - 44} Q${x - 138} ${y - 172} ${x} ${y - 176} Q${x + 138} ${y - 172} ${x + 130} ${y - 44}Z`, look.accent);
    p.fill(`M${x - 136} ${y - 42} Q${x} ${y - 88} ${x + 136} ${y - 42} Q${x + 150} ${y - 22} ${x + 128} ${y - 22} Q${x} ${y - 58} ${x - 128} ${y - 22} Q${x - 150} ${y - 22} ${x - 136} ${y - 42}Z`, shade(look.accent, -0.22));
    p.oval(x, y - 116, 27, 27, '#fff', 5); c.fillStyle = look.accent; c.font = "800 42px 'Baloo 2'"; c.textAlign = 'center'; c.fillText('B', x, y - 101);
  } else if (look.style === 'helmet') {
    p.fill(`M${x - 146} ${y + 40} Q${x - 168} ${y - 170} ${x} ${y - 176} Q${x + 168} ${y - 170} ${x + 146} ${y + 40} L${x + 116} ${y + 40} Q${x + 124} ${y - 58} ${x} ${y - 66} Q${x - 124} ${y - 58} ${x - 116} ${y + 40}Z`, look.accent);
    p.line(`M${x - 132} ${y - 52} Q${x} ${y - 104} ${x + 132} ${y - 52}`, '#fff', 11);
    p.oval(x, y - 124, 26, 24, '#fff', 5); c.fillStyle = look.accent; c.font = "800 40px 'Baloo 2'"; c.textAlign = 'center'; c.fillText('B', x, y - 110);
  }
  if (look.style === 'monkey') { // the knitted cap every North Indian child knows
    const k = look.cap || '#d23c4e';
    const ring = new Path2D(`M${x - 140} ${y + 96} Q${x - 168} ${y - 176} ${x} ${y - 180} Q${x + 168} ${y - 176} ${x + 140} ${y + 96} Q${x + 118} ${y + 176} ${x} ${y + 180} Q${x - 118} ${y + 176} ${x - 140} ${y + 96}Z`);
    ring.addPath(new Path2D(`M${x - 104} ${y + 4} Q${x - 100} ${y + 126} ${x} ${y + 128} Q${x + 100} ${y + 126} ${x + 104} ${y + 4} Q${x + 98} ${y - 74} ${x} ${y - 78} Q${x - 98} ${y - 74} ${x - 104} ${y + 4}Z`));
    c.fillStyle = k; c.fill(ring, 'evenodd'); c.strokeStyle = INK; c.lineWidth = 7; c.stroke(ring);
    c.save(); c.clip(ring, 'evenodd'); p.line(`M${x - 170} ${y - 104} H${x + 170}`, '#fff4e2', 20); p.line(`M${x - 170} ${y - 134} H${x + 170}`, shade(k, -0.35), 10); for (let i = -6; i <= 6; i++) p.line(`M${x + i * 24} ${y - 92} l0 -1`, shade(k, -0.3), 9); c.restore();
    p.oval(x, y - 194, 36, 34, '#fff4e2');
  }
  if (look.bindi) { c.fillStyle = '#c3172f'; c.beginPath(); c.arc(x, y - 44, 9, 0, 7); c.fill(); }
  if (look.glasses) {
    c.fillStyle = 'rgba(255,255,255,.16)'; c.strokeStyle = '#3a2620'; c.lineWidth = 8;
    for (const k of [-1, 1]) { c.beginPath(); c.arc(x + k * 47, y + 8, 40, 0, 7); c.fill(); c.stroke(); }
    p.line(`M${x - 9} ${y + 4} q9 -8 18 0`, '#3a2620', 8);
  }
}

/** The real app screen shown on the phone in somebody's hand. A film sets it before drawing. */
export const realScreen = { picture: null };

function props(p, name, [x, y], s, t) {
  const c = p.c;
  if (name === 'phone') {
    c.save(); c.translate(x, y - 26); c.rotate(-0.12);
    p.fill('M-30 -62 h60 q10 0 10 10 v112 q0 10 -10 10 h-60 q-10 0 -10 -10 v-112 q0 -10 10 -10Z', '#17181d', 6);
    if (realScreen.picture) c.drawImage(realScreen.picture, 0, 96, 1080, 1742, -31, -50, 62, 100); // the app itself, never a drawn one
    else { c.fillStyle = '#ffedd8'; c.fillRect(-31, -50, 62, 100); }
    c.restore();
  } else if (name === 'parchi') { // a handwritten shopping slip
    c.save(); c.translate(x, y - 34); c.rotate(-0.14); p.fill('M-44 -66 L44 -66 L46 70 L-46 66Z', '#fff6dc', 6);
    for (let i = 0; i < 5; i++) p.line(`M-30 ${-44 + i * 22} q${10 + i * 3} ${i % 2 ? 5 : -5} ${40 - (i % 3) * 8} 0`, '#233a86', 5); c.restore();
  } else if (name === 'dabba') {
    c.save(); c.translate(x, y); c.rotate((s.propTilt || 0));
    p.fill('M-74 -120 L-66 60 Q0 84 66 60 L74 -120Z', '#c9d3dc'); p.oval(0, -120, 74, 22, '#6f7c88');
    p.line('M-48 -84 L-42 40', '#f4f8fb', 12); c.fillStyle = '#7c2d12'; c.font = "800 46px 'Baloo 2'"; c.textAlign = 'center'; c.fillText(s.boxLabel ?? 'आटा', 8, -8);
    c.restore();
  } else if (name === 'sack') {
    c.save(); c.translate(x, y); c.rotate(s.propTilt || 0);
    p.fill('M-98 -128 Q-112 -20 -100 96 Q0 122 100 96 Q112 -20 98 -128 Q60 -112 0 -118 Q-60 -112 -98 -128Z', '#f2dfb8', 8);
    p.fill('M-98 -128 Q-50 -164 0 -132 Q50 -164 98 -128 Q0 -100 -98 -128Z', '#e2c48c', 7);
    c.fillStyle = '#ea580c'; c.beginPath(); c.roundRect(-70, -72, 140, 112, 16); c.fill();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = "800 62px 'Baloo 2'"; c.fillText('आटा', 0, -4); c.font = "700 34px 'Baloo 2'"; c.fillText('10 kg', 0, 32);
    c.restore();
  } else if (name === 'bag') {
    p.fill(`M${x - 62} ${y + 6} h124 l12 120 h-148Z`, s.bagColor || '#8a3b2a', 7); p.line(`M${x - 30} ${y + 8} q30 -46 60 0`, INK, 9);
  } else if (name === 'thali') {
    p.oval(x, y - 6, 104, 24, '#d5dde4'); for (let i = 0; i < (s.rotis ?? 3); i++) p.oval(x + Math.sin(i * 2.3) * 4, y - 16 - i * 9, 66, 14, i % 2 ? '#e9c48a' : '#f0d19c', 4);
  } else if (name === 'cup') {
    c.save(); c.translate(x, y - 26); p.fill('M-34 -40 L-26 40 Q0 50 26 40 L34 -40Z', '#c9743a', 6); c.fillStyle = 'rgba(255,255,255,.4)'; c.fillRect(-22, -26, 8, 52); p.oval(0, -40, 34, 9, '#8f4a22', 5);
    for (let i = 0; i < 3; i++) { const u = ((s.t || 0) * 0.55 + i / 3) % 1; c.globalAlpha = Math.sin(u * Math.PI) * 0.75; p.line(`M${-14 + i * 14} ${-52 - u * 78} q12 -15 0 -30 q-12 -15 0 -30`, '#ffffff', 9); } c.globalAlpha = 1; c.restore();
  } else if (name === 'cookies') {
    c.save(); c.translate(x, y - 40); c.rotate(-0.08); p.fill('M-104 -52 L104 -52 L112 -40 L104 -28 L112 -14 L104 0 L112 14 L104 28 L112 42 L104 54 L-104 54 L-112 42 L-104 28 L-112 14 L-104 0 L-112 -14 L-104 -28 L-112 -40Z', '#d62839', 7); c.fillStyle = '#ffd166'; c.fillRect(-100, 22, 200, 22); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = "800 50px 'Baloo 2'"; c.fillText('COOKIES', 0, 8); c.restore();
  } else if (name === 'stick') p.line(`M${x} ${y - 30} L${x + 10} ${FEET}`, INK, 20), p.line(`M${x} ${y - 30} L${x + 10} ${FEET - 4}`, '#8b5a2b', 9);
  else if (name === 'belan') { c.save(); c.translate(x, y); c.rotate(0.5); p.fill('M-80 -13 h160 q13 13 0 26 h-160 q-13 -13 0 -26Z', '#d9a566', 6); p.line('M-104 0 h22 M82 0 h22', INK, 16); p.line('M-103 0 h20 M83 0 h20', '#b98345', 8); c.restore(); }
}

/**
 * s: { mood, mouth 0..1, blink 0..1, look:[x,y], tilt, lean, bob, armL:[up,fore], armR:[up,fore], hold:{L,R}, both, walk (phase), sit, t }
 */
export function drawActor(ctx, look, s) {
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  const p = new Pen(ctx), c = ctx, skin = look.skin, main = look.main, acc = look.accent;
  const bob = s.bob || 0;
  c.translate(150, 0);
  c.translate(350, FEET); c.rotate(((s.lean || 0) * Math.PI) / 180); c.scale(1 + (s.squash || 0), 1 - (s.squash || 0)); c.translate(-350, -FEET);
  const ph = s.walk ?? null, st = ph === null ? 0 : Math.sin(ph) * 34, lift = (k) => (ph === null ? 0 : Math.max(0, Math.sin(ph + (k > 0 ? 0 : Math.PI))) * 34);

  c.save(); c.translate(0, bob);
  const headTilt = () => { c.translate(350, 440); c.rotate(((s.tilt || 0) * Math.PI) / 180); c.translate(-350, -440 + (s.nod || 0)); };
  c.save(); headTilt(); hairBack(p, look); c.restore();
  c.restore();

  // legs
  const legTop = 800, longSkirt = look.outfit === 'saree' || look.outfit === 'suit';
  if (!s.sit) {
    if (!longSkirt) {
      for (const k of [-1, 1]) {
        const fx = 350 + k * 48 + st * 0.12 * k, fy = FEET - 14 - lift(k);
        const shorts = look.outfit === 'kid';
        p.limb([350 + k * 38, legTop + bob], [350 + k * 46, 900], [fx, fy - 22], shorts ? skin : look.legs || '#4b5563', shorts ? 40 : 58);
        if (shorts) p.fill(`M${350 + k * 4} ${790 + bob} L${350 + k * 84} ${790 + bob} L${350 + k * 86} 902 L${350 + k * 12} 902Z`, look.legs || '#374151');
        p.oval(fx + k * 9, fy, 44, 19, look.shoe || '#5b3a29', 7);
      }
    } else {
      for (const k of [-1, 1]) p.oval(350 + k * 40, FEET - 12 - lift(k), 36, 15, look.shoe || '#7a2f2f', 6);
    }
  }
  c.save(); c.translate(0, bob);

  const shL = [264, 516], shR = [436, 516];
  const aL = s.reachL ? reach(shL, 1, s.reachL) : arm(shL, -1, s.armL || [12, 14]), aR = s.reachR ? reach(shR, -1, s.reachR) : arm(shR, 1, s.armR || [12, 14]);
  const sleeve = { saree: acc, apron: main, delivery: main, kid: main, kurta: main, suit: main, shirt: main }[look.outfit] || main;
  const shortSleeve = ['saree', 'delivery', 'kid'].includes(look.outfit);
  const drawArm = (a, sh, side) => {
    p.limb(sh, a.elbow, a.hand, shortSleeve ? skin : sleeve, 40);
    if (shortSleeve) p.limb(sh, [(sh[0] + a.elbow[0]) / 2, (sh[1] + a.elbow[1]) / 2], [sh[0] + (a.elbow[0] - sh[0]) * 0.72, sh[1] + (a.elbow[1] - sh[1]) * 0.72], sleeve, 52);
    if (look.gender === 'female' && look.outfit !== 'kid') { const q = 0.8, bx = a.elbow[0] + (a.hand[0] - a.elbow[0]) * q, by = a.elbow[1] + (a.hand[1] - a.elbow[1]) * q; p.line(`M${bx - 20} ${by} L${bx + 20} ${by}`, '#e11d48', 8); p.line(`M${bx - 20} ${by + 10} L${bx + 20} ${by + 10}`, '#f3c64b', 7); }
    hand(p, a.hand, skin);
  };
  const behind = s.armsBehind;
  if (behind) { drawArm(aL, shL, -1); drawArm(aR, shR, 1); }

  // torso
  const tor = 'M262 484 Q350 452 438 484 Q466 510 462 600 L474 812 Q350 838 226 812 L238 600 Q234 510 262 484Z';
  if (look.outfit === 'saree') {
    const skirt = p.fill(`M250 640 L450 640 Q486 800 506 1034 Q350 1064 194 1034 Q214 800 250 640Z`, main);
    p.clip(skirt, () => { p.line('M330 660 Q318 860 296 1050 M362 660 Q360 860 352 1056 M394 660 Q402 860 412 1050', shade(main, -0.28), 7); p.line('M186 1016 Q350 1048 514 1016', '#f3c64b', 20); });
    p.fill('M262 484 Q350 452 438 484 Q462 512 454 648 Q350 672 246 648 Q238 512 262 484Z', acc);
    const pallu = p.fill('M250 492 Q300 470 330 470 Q420 580 462 670 L456 716 Q340 690 240 690 Q236 560 250 492Z', main);
    p.clip(pallu, () => { p.line('M326 466 Q424 584 474 690', '#f3c64b', 18); p.line('M262 520 Q310 620 380 706 M246 580 Q280 650 320 706', shade(main, -0.28), 6); });
    p.fill('M244 520 Q196 640 206 796 L262 790 Q250 650 272 560Z', shade(main, 0.08));
  } else if (look.outfit === 'suit') {
    const k = p.fill('M262 484 Q350 452 438 484 Q468 512 464 620 L498 1026 Q350 1050 202 1026 L236 620 Q232 512 262 484Z', main);
    p.clip(k, () => { p.line('M350 480 L350 660', shade(main, -0.25), 6); p.line('M196 1004 Q350 1030 504 1004', '#f3c64b', 14); [530, 570, 610].forEach((yy) => { c.fillStyle = acc; c.beginPath(); c.arc(350, yy, 7, 0, 7); c.fill(); }); });
    if (look.style !== 'dupatta') p.fill('M256 492 Q300 560 292 900 L240 900 Q246 640 256 492Z', acc);
  } else if (look.outfit === 'kurta') {
    const k = p.fill('M262 484 Q350 452 438 484 Q470 512 464 620 L488 900 Q350 924 212 900 L236 620 Q230 512 262 484Z', main);
    p.clip(k, () => { p.line('M350 470 L350 660', shade(main, -0.25), 7); [520, 565, 610].forEach((yy) => { c.fillStyle = acc; c.beginPath(); c.arc(350, yy, 7, 0, 7); c.fill(); }); });
    if (look.vest) p.fill('M262 486 Q300 470 318 476 L330 800 L230 806 L240 600 Q236 512 262 486Z M438 486 Q400 470 382 476 L370 800 L470 806 L460 600 Q464 512 438 486Z', look.vest);
  } else {
    p.fill(tor, main);
    if (look.outfit === 'apron') {
      p.fill('M306 470 L350 520 L394 470 L380 462 L320 462Z', shade(main, 0.35), 6);
      const ap = p.fill('M286 566 L414 566 L450 640 L462 846 Q350 868 238 846 L250 640Z', acc);
      p.line('M290 568 L276 486 M410 568 L424 486', INK, 22); p.line('M290 568 L276 486 M410 568 L424 486', acc, 12);
      p.clip(ap, () => { c.fillStyle = shade(acc, -0.14); c.beginPath(); c.roundRect(296, 706, 108, 88, 14); c.fill(); });
      c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = "800 44px 'Baloo 2'"; c.fillText('बालाजी', 350, 666);
    } else if (look.outfit === 'delivery') {
      p.line('M284 478 L262 812 M416 478 L438 812', INK, 36); p.line('M284 480 L262 810 M416 480 L438 810', acc, 24);
      c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = "800 40px 'Baloo 2'"; c.fillText('बालाजी', 350, 640);
    } else if (look.outfit === 'kid') { p.oval(350, 640, 44, 44, acc, 6); p.fill('M350 608 l10 22 24 3 -18 16 5 24 -21 -12 -21 12 5 -24 -18 -16 24 -3Z', '#fff', 0); }
    else { p.fill('M300 468 L350 540 L400 468 L380 460 L320 460Z', shade(main, 0.35), 6); p.line('M350 540 L350 810', shade(main, -0.28), 6); }
  }

  if (look.shawl) { const w = p.fill('M250 486 Q350 440 450 486 Q506 560 498 760 Q350 800 202 760 Q194 560 250 486Z', look.shawl); p.clip(w, () => { p.line('M200 700 Q350 744 500 700', shade(look.shawl, 0.55), 16); p.line('M350 470 Q330 620 372 780', shade(look.shawl, -0.3), 6); }); }
  // head
  c.save(); headTilt();
  p.fill('M314 404 L386 404 L390 484 Q350 512 310 484Z', shade(skin, -0.12));
  for (const k of [-1, 1]) p.oval(350 + k * 122, 312, 21, 30, shade(skin, -0.08));
  p.fill(`M${350 - 122} 286 Q${350 - 124} 168 350 166 Q${350 + 124} 168 ${350 + 122} 286 Q${350 + 120} 388 ${350 + 58} 424 Q350 444 ${350 - 58} 424 Q${350 - 120} 388 ${350 - 122} 286Z`, skin);
  face(p, look, s);
  hairFront(p, look);
  if (look.gender === 'female' && look.style !== 'dupatta') for (const k of [-1, 1]) p.oval(350 + k * 124, 350, 9, 11, '#f3c64b', 4);
  c.restore();

  if (look.muffler) { p.fill('M270 446 Q350 500 430 446 Q452 470 440 506 Q350 556 260 506 Q248 470 270 446Z', look.muffler); const f = s.wind || 0; p.fill(`M400 500 Q${430 + f * 60} ${560 - f * 30} ${418 + f * 170} ${660 - f * 130} L${476 + f * 160} ${650 - f * 160} Q${486 + f * 60} ${560 - f * 50} 446 484Z`, shade(look.muffler, -0.1)); }
  if (s.both) { // carried in both arms, in front of the body
    const y = 700; props(p, s.both, [350, y], s);
    for (const k of [-1, 1]) { const sh = k < 0 ? shL : shR, hx = 350 + k * 88, hy = y + 34; p.limb(sh, [350 + k * 168, 640], [hx, hy], shortSleeve ? skin : sleeve, 40); if (shortSleeve) p.limb(sh, [350 + k * 122, 556], [350 + k * 138, 590], sleeve, 52); hand(p, [hx, hy], skin); }
  } else {
    if (s.hold?.L) props(p, s.hold.L, aL.hand, s);
    if (s.hold?.R && s.hold.R !== 'phone') props(p, s.hold.R, aR.hand, s);
    if (!behind) { drawArm(aL, shL, -1); drawArm(aR, shR, 1); }
    if (s.hold?.R === 'phone') { props(p, 'phone', aR.hand, s); hand(p, [aR.hand[0] + 4, aR.hand[1] + 20], skin, 20); }
  }
  c.restore();
  ctx.restore();
}

export const CAST = {
  meera: { gender: 'female', skin: '#d9a070', hair: '#1f1512', style: 'bun', outfit: 'saree', main: '#0f8a7e', accent: '#f6b62a', bindi: true, height: 1.62 },
  bhaiya: { gender: 'male', skin: '#c98d5e', hair: '#231815', style: 'short', outfit: 'apron', main: '#fff0d6', accent: '#f97316', legs: '#6b5a4a', moustache: true, height: 1.74 },
  rohan: { gender: 'male', skin: '#b97a4e', hair: '#1a1210', style: 'cap', outfit: 'delivery', main: '#243244', accent: '#f97316', legs: '#3f6ea5', shoe: '#e9e9ee', height: 1.72 },
  dadi: { gender: 'female', skin: '#cf9a6d', hair: '#e2dfda', brow: '#a49d96', style: 'dupatta', outfit: 'suit', main: '#f3e3cc', accent: '#a3174a', glasses: true, bindi: true, height: 1.46 },
  chintu: { gender: 'male', skin: '#cb8f61', hair: '#241814', style: 'curly', outfit: 'kid', main: '#2f6fed', accent: '#f97316', legs: '#8a4b2a', height: 1.16 },
  uncle: { gender: 'male', skin: '#bd8456', hair: '#4a4340', style: 'turban', outfit: 'kurta', main: '#fbf4e4', accent: '#d81e5b', legs: '#e9dfca', vest: '#5b3a78', moustache: true, height: 1.76 },
  aunty: { gender: 'female', skin: '#dba679', hair: '#221613', style: 'long', outfit: 'saree', main: '#8e2a7e', accent: '#f59e0b', bindi: true, height: 1.6 },
  mama: { gender: 'male', skin: '#c08a5a', hair: '#2a201c', style: 'short', outfit: 'shirt', main: '#3c9a5f', accent: '#fff', legs: '#51525c', beard: true, height: 1.72 },
  cousin: { gender: 'female', skin: '#cd9465', hair: '#1c1311', style: 'long', outfit: 'suit', main: '#e2475b', accent: '#ffd166', height: 1.5 },
};
