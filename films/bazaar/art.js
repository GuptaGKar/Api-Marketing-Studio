// Painted things: the signboard, packet labels and small hand-lettered boards. All drawn here, with no real brands.
import * as THREE from 'three';
export const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const text = (g, s, x, y, size, color, font = "'Baloo 2'") => { g.font = `800 ${size}px ${font}`; g.fillStyle = color; g.fillText(s, x, y); };

export const signArt = () => canvas(2048, 384, (g, w, h) => {
  const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#ff8a1e'); q.addColorStop(1, '#e8520a'); g.fillStyle = q; g.fillRect(0, 0, w, h); g.strokeStyle = '#ffd98a'; g.lineWidth = 12; g.strokeRect(24, 24, w - 48, h - 48); g.lineWidth = 4; g.strokeRect(44, 44, w - 88, h - 88);
  const flower = (x, y, r) => { for (let i = 0; i < 8; i++) { g.save(); g.translate(x, y); g.rotate((i * Math.PI) / 4); g.fillStyle = i % 2 ? '#ffe9b8' : '#ffd166'; g.beginPath(); g.ellipse(0, -r * 0.6, r * 0.26, r * 0.46, 0, 0, 7); g.fill(); g.restore(); } g.fillStyle = '#b8321a'; g.beginPath(); g.arc(x, y, r * 0.24, 0, 7); g.fill(); };
  for (const x of [138, w - 138]) { flower(x, h / 2 - 6, 78); for (const k of [-1, 1]) flower(x + k * 52, h / 2 + 98, 26); }
  g.textAlign = 'center'; g.textBaseline = 'middle'; for (const [dx, dy, c] of [[9, 11, '#8a2408'], [0, 0, '#fffdf4']]) text(g, 'बालाजी प्रोविज़न स्टोर', w / 2 + dx, 178 + dy, 174, c); g.fillStyle = '#ffe3a0'; g.fillRect(560, 276, w - 1120, 5); text(g, 'BALAJI  PROVISION  STORE', w / 2, 316, 52, '#fff2cf');
});

const GOODS = [['आटा', '#f2701a', '#fff3da'], ['बेसन', '#ffc21f', '#7a3b0a'], ['मसाला', '#c81f2d', '#ffe08a'], ['अचार', '#2f8f3f', '#fff6c9'], ['साबुन', '#f5a7c0', '#8c1f4f'], ['तेल', '#ffd84d', '#a3300f'], ['सॉस', '#b81414', '#ffffff'], ['कुकीज़', '#7a4a24', '#ffe6b0'], ['सिरका', '#e8f1f4', '#2a6f9b'], ['धूप', '#7a2f8f', '#ffd9f2'], ['हल्दी', '#f7a400', '#5b2300'], ['मिर्च', '#d92a1c', '#fff0d0'], ['बिस्कुट', '#1f63c4', '#ffe25c'], ['डिटर्जेंट', '#1a86d9', '#ffffff'], ['मेथी', '#5b9a35', '#f6ffda'], ['खजूर', '#5c2a18', '#ffcf87']];
/** 16 made-up packets in a 4 x 4 sheet. */
export const labels = () => canvas(1024, 1280, (g) => {
  g.textAlign = 'center'; g.textBaseline = 'middle';
  GOODS.forEach(([name, bg, fg], i) => {
    const x = (i % 4) * 256, y = Math.floor(i / 4) * 320; g.save(); g.beginPath(); g.rect(x, y, 256, 320); g.clip(); const q = g.createLinearGradient(x, y, x + 256, y + 320); q.addColorStop(0, bg); q.addColorStop(1, new THREE.Color(bg).multiplyScalar(0.62).getStyle()); g.fillStyle = q; g.fillRect(x, y, 256, 320);
    g.globalAlpha = 0.24; g.fillStyle = fg; g.beginPath(); if (i % 3 === 0) g.arc(x + 128, y + 215, 104, 0, 7); else if (i % 3 === 1) { g.moveTo(x, y + 320); g.lineTo(x + 256, y + 150); g.lineTo(x + 256, y + 320); } else g.ellipse(x + 128, y + 330, 190, 130, 0, 0, 7); g.fill(); g.globalAlpha = 1;
    g.fillStyle = fg; g.beginPath(); g.roundRect(x + 22, y + 50, 212, 96, 22); g.fill(); const s = name.length > 5 ? 50 : 68; text(g, name, x + 128, y + 102, s, bg); g.fillStyle = fg; for (let k = 0; k < 3; k++) { g.globalAlpha = 0.85; g.beginPath(); g.ellipse(x + 78 + k * 50, y + 226 + (k % 2) * 12, 23, 27, 0.4 * k, 0, 7); g.fill(); } g.globalAlpha = 1; g.fillRect(x, y + 282, 256, 14); g.fillRect(x, y + 14, 256, 8); g.restore();
  });
});
export const board = (lines, bg, fg, w = 1024, h = 300) => canvas(w, h, (g) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = 12; g.strokeRect(18, 18, w - 36, h - 36); g.textAlign = 'center'; g.textBaseline = 'middle'; lines.forEach(([s, y, size]) => text(g, s, w / 2, h * y, size, fg)); });
