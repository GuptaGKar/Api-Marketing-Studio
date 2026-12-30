// A 3D phone that goes through a real order in the shop's own app. The screens are real screenshots.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { enliven } from '../engine/cine/kit.js';
import { drawBasket, drawTouch, loadScreens, SPOT } from '../engine/app-screens.js';

// The film's colour curve would grey the whites and dull the orange. This undoes it for the screen, so the app keeps its own colours.
const TRUE_COLOURS = `#include <map_fragment>
  { vec3 t = inverse(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)) * (diffuseColor.rgb * .84); t = clamp(t, 0., .97);
    vec3 a = .432951 * t - .0245786, q = 1. - .983729 * t; t = (a + sqrt(a * a + 4. * q * (.000090537 + .238081 * t))) / (2. * q);
    diffuseColor.rgb = max(inverse(mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)) * t, 0.) / (1.6 * EXPOSURE); }`;

const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

/** when: seconds after the phone appears, { basket, slide: [from, to], placed, track }. exposure: the film's exposure in that scene */
export async function makePhone(when, exposure) {
  const screens = await loadScreens('home', 'basket', 'placed', 'track'), g = new THREE.Group(), W = 1080, H = 2280, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.76, 1.56, 0.075, 5, 0.075), enliven(new THREE.MeshStandardMaterial({ color: '#15161c', roughness: 0.22, metalness: 0.7 })));
  const w = 0.35, h = (w * H) / W, r = 0.03, shape = new THREE.Shape(); shape.moveTo(-w + r, -h); shape.lineTo(w - r, -h); shape.absarc(w - r, -h + r, r, -Math.PI / 2, 0); shape.absarc(w - r, h - r, r, 0, Math.PI / 2); shape.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI); shape.absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5);
  const sg = new THREE.ShapeGeometry(shape, 8), P = sg.attributes.position, uv = sg.attributes.uv; for (let i = 0; i < P.count; i++) uv.setXY(i, P.getX(i) / (2 * w) + 0.5, P.getY(i) / (2 * h) + 0.5);
  const screen = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false })); screen.position.z = 0.0395; screen.material.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', TRUE_COLOURS.replace('EXPOSURE', exposure.toFixed(4))).replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a = 0.; // no glow, so the small text stays sharp'); }; g.add(body, screen);

  const touch = (u, at) => ease((u - at + 0.26) / 0.1) * (u < at + 0.06 ? 1 : 0); // a finger rests, then lifts
  g.userData.show = (u) => {
    const { basket, slide: [a, b], placed, track } = when, k = ease((u - a) / (b - a)), { knob, end } = SPOT.basket; c.globalAlpha = 1; c.drawImage(screens.home, 0, 0);
    if (u < basket) drawTouch(c, SPOT.home.basketTab, touch(u, basket)); else { c.globalAlpha = ease((u - basket) / 0.16); drawBasket(c, screens.basket, k); c.globalAlpha = 1; if (u > a - 0.2 && u < placed) drawTouch(c, [knob[0] + (end - knob[0]) * k, knob[1]], ease((u - a + 0.2) / 0.12), 84); }
    if (u >= placed) { c.globalAlpha = ease((u - placed) / 0.14); c.drawImage(screens.placed, 0, 0); c.globalAlpha = 1; if (u < track) drawTouch(c, SPOT.placed.track, touch(u, track)); }
    if (u >= track) { const x = (1 - ease((u - track) / 0.24)) * W; c.drawImage(screens.track, x, 0); }
    tex.needsUpdate = true;
  };
  return g;
}
