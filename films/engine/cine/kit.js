// Materials and the builder. Every part of the set can pop into place at a set time, sway, walk or light up,
// all worked out on the graphics card from the film's clock, so thousands of parts stay cheap to draw.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** Shared switches that the film turns: clock, reveal (centre and radius), glowing edge, wetness, electricity. */
export const U = {
  uT: { value: 0 }, uReveal: { value: new THREE.Vector4(0, 1.6, 0, 999) }, uEdge: { value: 0 }, uWet: { value: 0 }, uPower: { value: 1 },
};

const LIVE = /* glsl */ `
attribute vec3 aPivot; attribute vec2 aLife; attribute vec4 aSway; attribute vec4 aMove; uniform float uT;
float overshoot(float x){ x=clamp(x,0.,1.)-1.; return 1.+2.5*x*x*x+1.5*x*x; }
mat2 turn(float a){ float c=cos(a), s=sin(a); return mat2(c,s,-s,c); }
void live(inout vec3 p){
  float s=1.; if(aLife.x>0.) s=uT<aLife.x?0.:overshoot((uT-aLife.x)/.45); if(aLife.x<0.) s=step(-aLife.x,uT); if(aLife.y>0.) s*=1.-smoothstep(0.,.25,uT-aLife.y); if(aLife.y<0.) s*=step(uT,-aLife.y);
  p=aPivot+(p-aPivot)*s;
  if(aMove.w>1.5){ float ph=uT*aMove.w+aSway.x, hip=abs(aSway.w); vec2 d=normalize(aMove.xy);
    if(hip>.01){ vec3 r=p-aPivot-vec3(0.,hip,0.); float a=sin(ph)*.5*sign(aSway.w), u=dot(r.xz,d), w=dot(r.xz,vec2(-d.y,d.x)); vec2 q=turn(a)*vec2(u,r.y); p=aPivot+vec3(0.,hip+q.y,0.); p.xz+=d*q.x+vec2(-d.y,d.x)*w; }
    p.xz+=aMove.xy*(uT-aMove.z); p.y+=abs(cos(ph))*.022; }
  else if(aSway.w>8.5){ float k=length(p.xz-aPivot.xz)+max(0.,aPivot.y-p.y)*.6; p.z+=sin(uT*aSway.z+aSway.x-k*5.)*aSway.y*k; p.x+=cos(uT*aSway.z*.8+aSway.x-k*4.)*aSway.y*k*.3; }
  else if(aSway.y>0.){ vec3 r=p-aPivot; r.xy=turn(sin(uT*aSway.z+aSway.x)*aSway.y)*r.xy; r.zy=turn(sin(uT*aSway.z*.73+aSway.x*1.7)*aSway.y*.7)*r.zy; p=aPivot+r; }
}`;

/** Adds the pop, sway, reveal, wetness and light behaviour to a normal three.js material. */
export function enliven(material, extra) {
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, extra?.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${LIVE}\nattribute vec2 aGlow; uniform float uPower; varying vec3 vWp; varying float vGlow;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nlive(transformed);')
      .replace('#include <project_vertex>', `#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;
        { float q=uT-aGlow.y, on=aGlow.y<=0.?1.:q<0.?0.:q<.4?step(.45,fract(sin(floor(q*20.)*12.9+aGlow.y*78.2)*43758.5)):1.; vGlow=aGlow.x*on*uPower; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec4 uReveal; uniform float uEdge, uWet, uT; varying vec3 vWp; varying float vGlow; ${extra?.pars || ''}`)
      .replace('#include <map_fragment>', `float tintMask=1.;\n#ifdef USE_MAP\n vec4 tx=texture2D(map,vMapUv); diffuseColor.rgb*=tx.rgb; tintMask=tx.a;\n#endif`)
      .replace('#include <color_fragment>', `vec3 own=vec3(1.);\n#ifdef USE_COLOR\n own=vColor;\n#endif
        float rd=uReveal.w-distance(vWp,uReveal.xyz)+(sin(vWp.x*3.1+vWp.y*2.3)*.5+sin(vWp.y*5.7-vWp.z*4.1)*.3)*.22, rv=smoothstep(-.05,.05,rd);
        diffuseColor.rgb*=mix(vec3(1.),own,tintMask); ${extra?.base || ''} diffuseColor.rgb*=1.-.3*(1.-smoothstep(0.,1.1,vWp.y+.25*sin(vWp.x*2.7)*sin(vWp.x*7.1+vWp.z)));
        diffuseColor.rgb=mix(mix(vec3(.47,.405,.335),own,.10),diffuseColor.rgb,rv);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(.92,roughnessFactor,rv);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor*=rv;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal=normalize(mix(nonPerturbedNormal,normal,rv));
        { vec3 wn=inverseTransformDirection(nonPerturbedNormal,viewMatrix); float w=uWet*(.3+.7*clamp(wn.y,0.,1.)); roughnessFactor=mix(roughnessFactor,.2,w*.7); diffuseColor.rgb*=1.-.4*w; }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nvec3 lit=own;\n#ifdef USE_MAP\n lit*=tx.rgb;\n#endif\ntotalEmissiveRadiance+=lit*vGlow*rv+vec3(1.,.5,.15)*uEdge*exp(-abs(rd)*20.)*7.;')
      .replace('#include <aomap_fragment>', THREE.ShaderChunk.aomap_fragment.replace('* aoMapIntensity', '* aoMapIntensity * rv'))
      .replace('#include <opaque_fragment>', `${extra?.finish || ''}\n#include <opaque_fragment>\ngl_FragColor.rgb=min(gl_FragColor.rgb,vec3(60.)); if(any(isnan(gl_FragColor))||any(isinf(gl_FragColor))) gl_FragColor=vec4(0.,0.,0.,1.);`);
  };
  material.customProgramCacheKey = () => `cine${extra?.key || ''}`;
  return material;
}

/** The same movement for the shadow picture. */
export function shadowMaterial() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (sh) => { sh.uniforms.uT = U.uT; sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${LIVE}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nlive(transformed);'); };
  return m;
}

/** Named materials. `s` is the baked surface set. */
export function createMaterials(s) {
  const made = new Map(), from = (n, o = {}) => ({ map: s[n].map, normalMap: s[n].normal, roughnessMap: s[n].orm, aoMap: s[n].orm, metalnessMap: s[n].orm, metalness: 1, roughness: 1, size: s[n].size, ...o });
  const recipes = {
    plaster: () => from('plaster'), brick: () => from('brick'), stone: () => from('stone'), wood: () => from('wood'), cloth: () => from('cloth'), shutter: () => from('shutter'), jute: () => from('jute'), grain: () => from('grain'), enamel: () => from('enamel'),
    sheet: () => from('cloth', { side: THREE.DoubleSide }),
    plain: () => ({ roughness: 0.82 }), smooth: () => ({ roughness: 0.42 }), skin: () => ({ roughness: 0.58 }), gloss: () => ({ roughness: 0.16 }), leaf: () => ({ roughness: 0.6, side: THREE.DoubleSide }),
    gold: () => ({ roughness: 0.24, metalness: 1 }), steel: () => ({ roughness: 0.32, metalness: 1 }), pane: () => ({ color: '#000000', roughness: 0.22 }), bulb: () => ({ roughness: 0.4 }),
  };
  const get = (key) => {
    if (!made.has(key)) {
      const { size, ...o } = recipes[key](); const m = enliven(new THREE.MeshStandardMaterial({ vertexColors: true, ...o })); m.userData.size = size || 0; made.set(key, m);
    }
    return made.get(key);
  };
  get.define = (key, material, size = 0) => { material.userData.size = size; made.set(key, material); return material; };
  return get;
}

/* ---------------- shapes ---------------- */
const cache = new Map(), keep = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
export const box = (w, h, d, bevel = 0) => keep(`b${w}|${h}|${d}|${bevel}`, () => (bevel ? new RoundedBoxGeometry(w, h, d, 1, Math.min(bevel, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d)));
export const cyl = (r1, r2, h, seg = 12, open = false) => keep(`c${r1}|${r2}|${h}|${seg}|${open}`, () => new THREE.CylinderGeometry(r1, r2, h, seg, 1, open));
export const orb = (r, a = 14, b = 10) => keep(`o${r}|${a}|${b}`, () => new THREE.SphereGeometry(r, a, b));
export const ring = (r, t, a = 8, b = 20, arc = Math.PI * 2) => keep(`t${r}|${t}|${a}|${b}|${arc}`, () => new THREE.TorusGeometry(r, t, a, b, arc));
export const plane = (w, h, a = 1, b = 1) => keep(`p${w}|${h}|${a}|${b}`, () => new THREE.PlaneGeometry(w, h, a, b));
/** A turned shape from [radius, height] pairs; ribs > 0 makes a fluted dome or a pleated skirt. */
export function lathe(points, seg = 18, ribs = 0, depth = 0.06) {
  return keep(`l${JSON.stringify(points)}|${seg}|${ribs}|${depth}`, () => {
    const g = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)), seg);
    if (ribs) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 - depth * Math.abs(Math.sin((a * ribs) / 2)); p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k); } g.computeVertexNormals(); }
    return g;
  });
}
export const extrude = (shape, depth, bevel = 0, curve = 14) => { const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments: curve }); return g; };

const tmpC = new THREE.Color(), tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpP = new THREE.Vector3(), tmpS = new THREE.Vector3();
const N3 = new THREE.Matrix3(), v = new THREE.Vector3(), n = new THREE.Vector3();

/** Collects parts and turns them into one mesh per material. */
export class Builder {
  constructor(mats) { this.mats = mats; this.bins = new Map(); this.m = new THREE.Matrix4(); this.stack = []; this.k = 1; this.now = { born: 0, gone: 0, pivot: null, sway: null, move: null, glow: null }; this.count = 0; }
  /** Works inside a moved and turned corner of the set. */
  at(x, y, z, ry, fn, scale = 1) {
    this.stack.push(this.m.clone()); this.m.multiply(tmpM.compose(tmpP.set(x, y, z), tmpQ.setFromEuler(tmpE.set(0, ry || 0, 0)), tmpS.setScalar(scale)).clone()); this.k *= scale; fn(this); this.k /= scale; this.m = this.stack.pop(); return this;
  }
  /** Sets birth time, pivot, sway... for everything added inside. */
  with(o, fn) { const old = this.now; this.now = { ...old, ...o }; if (Array.isArray(o.pivot)) this.now.pivot = v.set(...o.pivot).applyMatrix4(this.m).toArray(); fn(this); this.now = old; return this; }
  add(key, geo, x = 0, y = 0, z = 0, o = {}) {
    if (!this.bins.has(key)) this.bins.set(key, { pos: [], nor: [], uv: [], col: [], piv: [], life: [], sway: [], move: [], glow: [], idx: [], n: 0 });
    const b = this.bins.get(key), r = o.r || [0, 0, 0], s = o.s ?? 1, q = o.q ? tmpQ.copy(o.q) : tmpQ.setFromEuler(tmpE.set(r[0], r[1], r[2]));
    const local = tmpM.compose(tmpP.set(x, y, z), q, Array.isArray(s) ? tmpS.set(...s) : tmpS.setScalar(s)), full = this.m.clone().multiply(local); N3.getNormalMatrix(full);
    const P = geo.attributes.position, N = geo.attributes.normal, T = geo.attributes.uv, size = this.mats(key).userData.size, own = o.uv === 'own' || !size, sx = (Array.isArray(s) ? s : [s, s, s]).map((x) => x * this.k);
    const now = { ...this.now, ...o }; let piv = now.pivot; if (!piv || piv === 'self') { geo.boundingBox || geo.computeBoundingBox(); const bb = geo.boundingBox; piv = v.set((bb.min.x + bb.max.x) / 2, bb.min.y, (bb.min.z + bb.max.z) / 2).applyMatrix4(full).toArray(); }
    tmpC.set(o.c ?? '#ffffff'); if (o.vary) { this.seed = ((this.seed || 7) * 16807) % 2147483647; const k = 1 + (this.seed / 2147483647 - 0.5) * 2 * o.vary; tmpC.multiplyScalar(k); }
    const life = [now.born || 0, now.gone || 0], sway = now.sway || [0, 0, 0, 0], move = now.move || [0, 0, 0, 0], glow = now.glow || [0, 0]; const jx = own ? 0 : ((this.count * 0.6180339) % 1) * size, jy = own ? 0 : ((this.count * 0.7548776) % 1) * size; this.count++;
    const colors = geo.attributes.color;
    for (let i = 0; i < P.count; i++) {
      const lx = P.getX(i) * sx[0], ly = P.getY(i) * sx[1], lz = P.getZ(i) * sx[2]; v.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(full); b.pos.push(v.x, v.y, v.z);
      const ax = N.getX(i), ay = N.getY(i), az = N.getZ(i); n.set(ax, ay, az).applyMatrix3(N3).normalize(); b.nor.push(n.x, n.y, n.z);
      if (own) b.uv.push(T ? T.getX(i) : 0, T ? T.getY(i) : 0); else { const X = Math.abs(ax), Y = Math.abs(ay), Z = Math.abs(az); let a, c; if (Y > X && Y > Z) { a = lx; c = lz; } else if (X > Z) { a = lz; c = ly; } else { a = lx; c = ly; } if (o.turn) [a, c] = [c, a]; b.uv.push((a + jx) / size, (c + jy) / size); }
      if (colors) b.col.push(tmpC.r * colors.getX(i), tmpC.g * colors.getY(i), tmpC.b * colors.getZ(i)); else b.col.push(tmpC.r, tmpC.g, tmpC.b);
      b.piv.push(piv[0], piv[1], piv[2]); b.life.push(life[0], life[1]); b.sway.push(...sway); b.move.push(...move); b.glow.push(...glow);
    }
    if (geo.index) { const I = geo.index; for (let i = 0; i < I.count; i++) b.idx.push(I.getX(i) + b.n); } else for (let i = 0; i < P.count; i++) b.idx.push(i + b.n);
    b.n += P.count; return this;
  }
  /** Finishes: one mesh per material, added to `parent`. */
  build(parent, { shadow = true } = {}) {
    const depth = (Builder.depth ??= shadowMaterial()), list = [];
    for (const [key, b] of this.bins) {
      const g = new THREE.BufferGeometry(), f = (name, data, k) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(data), k));
      f('position', b.pos, 3); f('normal', b.nor, 3); f('uv', b.uv, 2); f('color', b.col, 3); f('aPivot', b.piv, 3); f('aLife', b.life, 2); f('aSway', b.sway, 4); f('aMove', b.move, 4); f('aGlow', b.glow, 2); g.setIndex(b.n > 65535 ? new THREE.BufferAttribute(new Uint32Array(b.idx), 1) : new THREE.BufferAttribute(new Uint16Array(b.idx), 1));
      const m = new THREE.Mesh(g, this.mats(key)); m.name = key; m.castShadow = shadow && key !== 'bulb' && key !== 'pane'; m.receiveShadow = true; m.frustumCulled = false; m.customDepthMaterial = depth; parent.add(m); list.push(m);
    }
    this.triangles = [...this.bins.values()].reduce((a, b) => a + b.idx.length / 3, 0); this.bins.clear(); return list;
  }
}

/** Repeatable chance. */
export function chance(seed) { let a = seed >>> 0; const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.in = (lo, hi) => lo + (hi - lo) * f(); f.pick = (list) => list[Math.floor(f() * list.length)]; return f; }
