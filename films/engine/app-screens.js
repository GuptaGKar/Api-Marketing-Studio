// Real screenshots of the Balaji app (version 2.0), kept in films/app-screens. To update a screen in every film,
// replace its picture with a new screenshot of the same screen and check the positions below.
// Positions are pixels on the original pictures.
export const SPOT = {
  home: { basketTab: [913, 2110] },
  basket: { knob: [121, 1885], radius: 63, end: 957, orange: '#ff6b00' },
  placed: { track: [540, 1533] },
  cookies: { add: [352, 681] },
};

export async function loadScreens(...names) {
  const pictures = await Promise.all(names.map(async (n) => { const p = new Image(); p.src = `../app-screens/${n}.png`; await p.decode(); return [n, p]; }));
  return Object.fromEntries(pictures);
}

/** The basket with its real "Slide to Place Order" button moved along by k (0 to 1), as it moves in the app. */
export function drawBasket(g, picture, k = 0) {
  g.drawImage(picture, 0, 0); if (k <= 0) return; const { knob: [x, y], radius: r, end, orange } = SPOT.basket, now = x + (end - x) * Math.min(1, k);
  g.fillStyle = orange; g.beginPath(); g.arc(x, y, r + 7, Math.PI / 2, -Math.PI / 2); g.arc(now, y, r + 7, -Math.PI / 2, Math.PI / 2); g.fill();
  g.save(); g.beginPath(); g.arc(now, y, r - 1, 0, 7); g.clip(); g.drawImage(picture, x - r, y - r, r * 2, r * 2, now - r, y - r, r * 2, r * 2); g.restore();
}

/** A soft round mark where a finger touches the glass. */
export function drawTouch(g, [x, y], k, r = 74) { if (k <= 0) return; g.save(); g.globalAlpha = Math.min(1, k); g.fillStyle = 'rgba(96,46,14,.30)'; g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 7; g.beginPath(); g.arc(x, y, r * (1.25 - 0.25 * Math.min(1, k)), 0, 7); g.fill(); g.stroke(); g.restore(); }
