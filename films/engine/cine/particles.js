// Rain, petals, steam, sparks, floating dust, halos and light beams. Every particle's place is worked out from the
// clock alone, so any frame can be drawn on its own.
import * as THREE from 'three';
import { U } from './kit.js';

const HASH = 'float hs(float n){ return fract(sin(n*127.1)*43758.5453); }';
const quads = (n) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const id = new Float32Array(n); for (let i = 0; i < n; i++) id[i] = i + 1; g.setAttribute('aId', new THREE.InstancedBufferAttribute(id, 1)); g.instanceCount = n; return g; };
function system(n, uniforms, vert, frag, o = {}) {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uT: U.uT, uAmt: { value: 0 }, ...uniforms },
    vertexShader: `attribute float aId; uniform float uT, uAmt; varying vec2 vQ; varying float vA; varying vec3 vC; ${HASH} ${vert}`, fragmentShader: `varying vec2 vQ; varying float vA; varying vec3 vC; uniform float uAmt, uT; ${frag}` });
  const mesh = new THREE.Mesh(quads(n), m); mesh.frustumCulled = false; mesh.renderOrder = o.order ?? 5; mesh.visible = false; mesh.userData.set = (amount, set = {}) => { m.uniforms.uAmt.value = amount; mesh.visible = amount > 0.001; for (const [k, v] of Object.entries(set)) m.uniforms[k].value = v; }; return mesh;
}
const FACE = 'vec4 v=viewMatrix*vec4(p,1.); v.xy+=position.xy*s; gl_Position=projectionMatrix*v;';

/** Streaks that fall through a box in front of the shop. */
export const rain = (n = 5200) => system(n, { uBox: { value: new THREE.Vector3(9, 11, 24) }, uMid: { value: new THREE.Vector3(0, 0, 8) } }, `uniform vec3 uBox, uMid; void main(){ vQ=position.xy; float a=hs(aId), b=hs(aId+.37), c=hs(aId+.71), sp=9.5+3.*c; vec3 p=vec3((a-.5)*uBox.x, uBox.y*(1.-fract(b+uT*sp/uBox.y)), (c-.5)*uBox.z)+uMid; vec3 dir=normalize(vec3(.07,-1.,.02)); vec4 v=viewMatrix*vec4(p,1.), d=viewMatrix*vec4(dir,0.); vec2 along=normalize(d.xy+1e-5), side=vec2(-along.y,along.x); float len=.20+.12*a; v.xy+=side*position.x*.0042*max(1.,-v.z*.16)+along*position.y*len; vA=smoothstep(.6,2.5,-v.z)*(.55+.45*a); vC=vec3(.72,.82,1.); gl_Position=projectionMatrix*v; }`,
  'void main(){ float a=(1.-abs(vQ.x))*(1.-vQ.y*vQ.y); gl_FragColor=vec4(vC*a*vA*uAmt*.34,1.); }', { add: true });
/** Small crowns where drops hit the lane. */
export const splashes = (n = 1500) => system(n, {}, `void main(){ vQ=position.xy; float per=.42+.3*hs(aId), k=uT/per+hs(aId+.2), c=floor(k), f=fract(k); vec3 p=vec3((hs(aId+c*3.1)-.5)*9., .012+.11*f*(1.-f)*4.*(.5+hs(aId+c)), 1.8+hs(aId+c*7.7)*17.); float s=.011+.016*f; vA=(1.-f); vC=vec3(.75,.85,1.); ${FACE} }`,
  'void main(){ float r=length(vQ); gl_FragColor=vec4(vC*smoothstep(1.,.2,r)*vA*uAmt*.5,1.); }', { add: true });
/** Marigold petals turning as they fall. */
export const petals = (n = 520) => system(n, { uLit: { value: new THREE.Color('#ffffff') }, uBox: { value: new THREE.Vector3(8, 10, 18) }, uMid: { value: new THREE.Vector3(0, 0, 8) } }, `uniform vec3 uBox, uMid, uLit; void main(){ vQ=position.xy; float a=hs(aId), b=hs(aId+.31), c=hs(aId+.77), sp=.55+.5*b, h=fract(b+uT*sp/uBox.y); vec3 p=vec3((a-.5)*uBox.x+sin(uT*1.1+a*40.)*.35, uBox.y*(1.-h), (c-.5)*uBox.z+cos(uT*.9+c*40.)*.3)+uMid; float x=uT*(2.+3.*a)+a*20., y=uT*(1.5+2.*c)+c*20.; vec3 e=vec3(position.x*.030,position.y*.043,0.); e.yz=mat2(cos(x),sin(x),-sin(x),cos(x))*e.yz; e.xz=mat2(cos(y),sin(y),-sin(y),cos(y))*e.xz; p+=e; vec4 v=viewMatrix*vec4(p,1.); float shade=.55+.45*abs(sin(x)*cos(y)); vC=mix(vec3(1.,.36,.02),mix(vec3(1.,.72,.08),vec3(.92,.12,.16),step(.8,c)),step(.45,b))*shade*uLit; vA=smoothstep(.35,1.2,-v.z); gl_Position=projectionMatrix*v; }`,
  'void main(){ float r=length(vQ*vec2(1.,.9+.25*vQ.y)); if(r>1.) discard; gl_FragColor=vec4(vC*(1.-.3*r),vA*uAmt); }', { order: 4 });
/** Soft smoke or steam rising from one point. */
export const steam = (at, o = {}) => system(o.n || 26, { uAt: { value: new THREE.Vector3(...at) }, uCol: { value: new THREE.Color(o.color || '#ffffff') }, uRise: { value: o.rise || 1.5 }, uSize: { value: o.size || 0.42 } }, `uniform vec3 uAt, uCol; uniform float uRise, uSize; varying float vN; void main(){ float r=hs(aId), k=fract(uT*.21*(1.+.3*r)+aId/${(o.n || 26).toFixed(1)}); vec3 p=uAt+vec3(sin(k*5.+r*20.)*.16*k+k*k*.38, k*uRise, cos(k*4.+r*30.)*.12*k); float s=mix(.05,uSize,pow(k,.8)), a=r*6.28+uT*(.3+r*.4)*(r<.5?-1.:1.); vQ=position.xy; vec4 v=viewMatrix*vec4(p,1.); v.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*s; gl_Position=projectionMatrix*v; vA=smoothstep(0.,.12,k)*pow(1.-k,1.4); vC=uCol; vN=aId; }`,
  `varying float vN; float h2(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); } float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); } void main(){ float r=length(vQ), n=n2(vQ*2.2+vN)*.6+n2(vQ*5.+vN*2.)*.4; float a=smoothstep(1.,.05,r)*smoothstep(.25,.85,n+.25*(1.-r)); gl_FragColor=vec4(vC,a*vA*uAmt); }`, { order: 6 });
/** Bright sparks blown up from a flame. */
export const sparks = (at, n = 90, spread = 0.5, rise = 2.6) => system(n, { uAt: { value: new THREE.Vector3(...at) } }, `uniform vec3 uAt; void main(){ vQ=position.xy; float r=hs(aId), q=hs(aId+.5), life=1.1+1.5*q, k=fract(uT/life+r); vec3 p=uAt+vec3(sin(k*7.+r*50.)*.14+(r-.5)*${spread.toFixed(2)}*k*2.4+k*k*.3, k*${rise.toFixed(2)}*(.5+.7*q), cos(k*6.+q*50.)*.14+(q-.5)*${spread.toFixed(2)}*k*2.); float s=(.006+.009*q)*(1.-k*.6); vA=smoothstep(0.,.05,k)*(1.-k)*(.6+.4*sin(uT*30.+r*90.)); vC=mix(vec3(1.,.72,.3),vec3(1.,.28,.05),k); ${FACE} }`,
  'void main(){ gl_FragColor=vec4(vC*smoothstep(1.,.0,length(vQ))*vA*uAmt*16.,1.); }', { add: true });
/** Slow specks that catch the light. */
export const dust = (n = 420) => system(n, { uCol: { value: new THREE.Color('#ffc987') }, uMid: { value: new THREE.Vector3(0, 0, 8) } }, `uniform vec3 uCol, uMid; void main(){ vQ=position.xy; float a=hs(aId), b=hs(aId+.31), c=hs(aId+.77); vec3 p=vec3((a-.5)*8.+sin(uT*.35+a*30.)*.5, .3+b*6.5+sin(uT*.27+b*40.)*.4, (c-.5)*18.+cos(uT*.3+c*30.)*.5)+uMid; float s=.007+.012*b*b; vA=(.35+.65*pow(.5+.5*sin(uT*(.8+a*1.6)+b*60.),3.)); vC=uCol; ${FACE} }`,
  'void main(){ gl_FragColor=vec4(vC*smoothstep(1.,.0,length(vQ))*vA*uAmt*2.4,1.); }', { add: true });
/** Soft light around lamps. Each spot: [x, y, z, size, strength]. */
export function halos(spots, color = '#ff9a3c') {
  const m = system(spots.length, { uCol: { value: new THREE.Color(color) } }, `attribute vec4 aSpot; attribute float aPow; uniform vec3 uCol; void main(){ vQ=position.xy; vec3 p=aSpot.xyz; float s=aSpot.w; vA=aPow*smoothstep(3.,15.,distance(cameraPosition,p)); vC=uCol; ${FACE} }`, 'void main(){ float r=length(vQ), g=max(0.,1.-r); gl_FragColor=vec4(vC*(g*g*g*.55+pow(g,9.)*.8)*vA*uAmt,1.); }', { add: true, order: 7 });
  m.geometry.setAttribute('aSpot', new THREE.InstancedBufferAttribute(new Float32Array(spots.flatMap((s) => s.slice(0, 4))), 4)); m.geometry.setAttribute('aPow', new THREE.InstancedBufferAttribute(new Float32Array(spots.map((s) => s[4] ?? 1)), 1)); return m;
}
/** A visible beam of light from a lamp, pointing down the cone's own -y axis. */
export function beam(r0, r1, len, color) {
  const g = new THREE.CylinderGeometry(r0, r1, len, 40, 1, true); g.translate(0, -len / 2, 0);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uCol: { value: new THREE.Color(color) }, uAmt: { value: 0 }, uLen: { value: len } }, vertexShader: 'varying float vL; varying vec3 vN, vE; void main(){ vL=-position.y; vec4 v=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vE=normalize(-v.xyz); gl_Position=projectionMatrix*v; }', fragmentShader: 'varying float vL; varying vec3 vN, vE; uniform vec3 uCol; uniform float uAmt, uLen; void main(){ float k=clamp(vL/uLen,0.,1.), e=pow(abs(dot(normalize(vN),normalize(vE))),2.2); gl_FragColor=vec4(uCol*e*pow(1.-k,1.7)*uAmt,1.); }' });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.visible = false; mesh.userData.set = (a) => { m.uniforms.uAmt.value = a; mesh.visible = a > 0.001; }; return mesh;
}
