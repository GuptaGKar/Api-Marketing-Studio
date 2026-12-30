// The cinematic camera: mirror picture for the wet street -> main picture -> contact shadows -> lens blur -> bloom -> film colour.
// The order of steps follows the MIT-licensed "threejs-skills" and "cinematic-3d-video" guides (see THIRD_PARTY_NOTICES.md);
// the shaders are our own.
import * as THREE from 'three';
import { bakeSurfaces } from './surfaces.js';
import { createMaterials, enliven, U } from './kit.js';

const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const NOISE = /* glsl */ `
float hh(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*ns(p); p=p*2.03+17.1; a*=.5; } return s; }`;

const SHADERS = {
  // Soft dark where surfaces meet, measured from the depth picture.
  ao: `varying vec2 vUv; uniform sampler2D tD; uniform mat4 uPI; uniform vec2 px; uniform float uRad, uScale;
    vec3 at(vec2 u){ u=(floor(u/px-.25)+.5)*px; vec4 p=uPI*vec4(vec3(u,texture2D(tD,u).x)*2.-1.,1.); return p.xyz/p.w; }
    void main(){ if(texture2D(tD,vUv).x>=.99999){ gl_FragColor=vec4(1.); return; } vec3 P=at(vUv), a=at(vUv+vec2(px.x,0.))-P, b=P-at(vUv-vec2(px.x,0.)), c=at(vUv+vec2(0.,px.y))-P, d=P-at(vUv-vec2(0.,px.y));
      vec3 N=normalize(cross(abs(a.z)<abs(b.z)?a:b, abs(c.z)<abs(d.z)?c:d)); float rs=min(uRad*uScale/-P.z,.12), spin=6.283*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))), s=0.;
      for(int i=0;i<16;i++){ float k=(float(i)+.5)/16., w=k*31.4+spin; vec3 V=at(vUv+vec2(cos(w),sin(w)*px.y/px.x)*k*rs)-P; float vv=dot(V,V), f=max(uRad*uRad-vv,0.); s+=f*f*f*max((dot(V,N)-.012+P.z*.0009)/(vv+.004),0.); }
      gl_FragColor=vec4(vec3(clamp(1.-s*5.*uRad/(pow(uRad,6.)*16.)*1.15,0.,1.)),1.); }`,
  aoblur: `varying vec2 vUv; uniform sampler2D tC, tD; uniform vec2 px; uniform float n, f; float z(vec2 u){ float d=texture2D(tD,u).x; return n*f/(f-d*(f-n)); }
    void main(){ float c=z(vUv), s=0., w=0.; for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ vec2 u=vUv+vec2(x,y)*px; float k=1./(.02+abs(z(u)-c)/c*8.); s+=texture2D(tC,u).x*k; w+=k; } gl_FragColor=vec4(vec3(s/w),1.); }`,
  join: `varying vec2 vUv; uniform sampler2D tC, tA; uniform float uAo; void main(){ vec3 c=texture2D(tC,vUv).rgb; float l=max(c.r,max(c.g,c.b)), a=texture2D(tA,vUv).x; a=mix(1.,a,uAo*(1.-smoothstep(1.2,3.,l))); gl_FragColor=vec4(c*mix(vec3(a),vec3(1.),vec3(.10,.03,0.)*(1.-a)),texture2D(tC,vUv).a); }`, // the fourth channel marks what may glow
  lens: `varying vec2 vUv; uniform sampler2D tC, tD; uniform vec2 px; uniform float n, f, focus, amount, k; float zed(vec2 u){ float d=texture2D(tD,u).x; return n*f/(f-d*(f-n)); }
    float coc(float z){ return clamp((abs(z-focus)-focus*.05)/z,0.,1.)*amount*k; }
    void main(){ float z0=zed(vUv), c0=coc(z0); vec3 s=texture2D(tC,vUv).rgb; float w=1.; if(amount>.01) for(int i=1;i<44;i++){ float t=float(i), r=sqrt(t/44.)*amount*k*.92, a=t*2.39996; vec2 u=vUv+vec2(cos(a),sin(a))*r*px; float z=zed(u), c=coc(z), m=smoothstep(r-1.5,r+1.5,z>z0?min(c,c0+.5):c); s+=texture2D(tC,u).rgb*m; w+=m; } gl_FragColor=vec4(s/w,texture2D(tC,vUv).a); }`,
  down: `varying vec2 vUv; uniform sampler2D tC; uniform vec2 px; uniform float uFirst; vec3 q(float x,float y){ vec4 p=texture2D(tC,vUv+vec2(x,y)*px); return uFirst>.5?p.rgb*min(p.a,1.):p.rgb; } vec3 soft(vec3 c){ return uFirst>.5?c/(1.+max(c.r,max(c.g,c.b))*.12):c; }
    void main(){ gl_FragColor=vec4(soft(q(0.,0.))*.125+(soft(q(-2.,2.))+soft(q(2.,2.))+soft(q(-2.,-2.))+soft(q(2.,-2.)))*.03125+(soft(q(0.,2.))+soft(q(-2.,0.))+soft(q(2.,0.))+soft(q(0.,-2.)))*.0625+(soft(q(-1.,1.))+soft(q(1.,1.))+soft(q(-1.,-1.))+soft(q(1.,-1.)))*.125,1.); }`,
  up: `varying vec2 vUv; uniform sampler2D tC, tA; uniform vec2 px; uniform float uMix; vec3 q(float x,float y){ return texture2D(tC,vUv+vec2(x,y)*px).rgb; }
    void main(){ vec3 s=q(0.,0.)*4.+(q(-1.,0.)+q(1.,0.)+q(0.,1.)+q(0.,-1.))*2.+q(-1.,1.)+q(1.,1.)+q(-1.,-1.)+q(1.,-1.); gl_FragColor=vec4(texture2D(tA,vUv).rgb+s/16.*uMix,1.); }`,
  grade: `varying vec2 vUv; uniform sampler2D tC, tB; uniform vec3 uLow, uHigh; uniform float uExp, uBloom, uSat, uCon, uVig, uGrain, uFlash, uFade, uT, uTop; ${NOISE}
    vec3 film(vec3 c){ c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.); }
    void main(){ vec2 v=vUv-.5; vec3 c; float ca=dot(v,v)*.0022; c.r=texture2D(tC,vUv+v*ca).r; c.g=texture2D(tC,vUv).g; c.b=texture2D(tC,vUv-v*ca).b; vec3 b=texture2D(tB,vUv).rgb; c=c*(1.-uBloom*.35)+b*uBloom; c*=uExp;
      c*=1.-uVig*smoothstep(.25,.95,length(v*vec2(.86,1.1))); c*=1.-uTop*smoothstep(.60,.98,vUv.y); c=film(c*1.6); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,uSat); c=mix(c,c*c*(3.-2.*c),uCon); c+=uLow*(1.-l)*(1.-l)+uHigh*l*l; c=clamp(c,0.,1.);
      c=mix(c,vec3(1.,.95,.86),uFlash); c=pow(max(c,0.),vec3(1./2.2)); c+=(hh(gl_FragCoord.xy+floor(uT*24.)*7.3)-.5)*uGrain; gl_FragColor=vec4(c*uFade,1.); }`,
};

const SKY = `varying vec3 vP; uniform vec3 uZen, uHor, uSunC, uSun; uniform float uCloud, uStar, uDrift, uT, uDim; ${NOISE}
  void main(){ vec3 d=normalize(vP); float y=max(d.y,0.); vec3 c=mix(uHor,uZen,pow(y,.5)); float s=max(dot(d,normalize(uSun)),0.); c+=uSunC*(pow(s,900.)*14.+pow(s,60.)*.5+pow(s,7.)*.22);
    vec2 q=d.xz/(d.y+.22)*1.35; float a=fbm(q+vec2(uDrift,uDrift*.3)), e=fbm(q*2.3-vec2(uDrift*1.4,0.)+a), m=smoothstep(.42,.86,a*.72+e*.34)*smoothstep(.0,.16,d.y)*uCloud; vec3 lit=mix(uHor*1.25,vec3(1.)*dot(uHor+uZen,vec3(.36)),.45)+uSunC*(.10+.55*pow(s,5.)); c=mix(c,lit*mix(.78,1.12,e),m*.92);
    if(uStar>.01){ vec2 g=vec2(atan(d.z,d.x)*60.,d.y*95.), i=floor(g); float r=hh(i), z=length(fract(g)-.5-(vec2(hh(i+3.),hh(i+9.))-.5)*.7); c+=vec3(.8,.88,1.)*step(.9,r)*(.25+.75*fract(r*57.))*smoothstep(.055,.0,z)*(.6+.4*sin(uT*3.+r*90.))*uStar*(1.-m); }
    gl_FragColor=vec4(max(c*uDim,0.),1.); }`;

/** Times of day. The film blends between them. */
export const TIMES = {
  clay: { zen: '#b9825a', hor: '#f3d6b2', sunC: '#ffe2b8', sun: [-0.62, 0.62, 0.62], power: 4.0, fill: 0.5, sky: '#ffeedd', ground: '#a9805f', env: 0.24, cloud: 0, star: 0, fog: ['#ecc79c', 0.007], exp: 0.66, low: [0.012, 0.012, 0.02], high: [0.01, 0.0, -0.01], sat: 1.04, con: 0.12, vig: 0.22 },
  day: { zen: '#3d86d6', hor: '#bfdcf0', sunC: '#fff0d2', sun: [0.55, 0.75, 0.6], power: 3.6, fill: 0.95, sky: '#bcd9ff', ground: '#c99a72', env: 0.5, cloud: 0.8, star: 0, fog: ['#cfe0ec', 0.008], exp: 0.7, low: [0.0, 0.006, 0.02], high: [0.014, 0.004, -0.012], sat: 1.14, con: 0.28, vig: 0.26 },
  gold: { zen: '#d39a7c', hor: '#ffdca6', sunC: '#ffa456', sun: [-0.75, 0.2, 0.55], power: 5.2, fill: 0.7, sky: '#ffd9b8', ground: '#c98f62', env: 0.42, cloud: 0.7, star: 0, fog: ['#f7d6a6', 0.008], exp: 0.86, low: [0.004, 0.002, 0.018], high: [0.024, 0.006, -0.022], sat: 1.1, con: 0.3, vig: 0.32 },
  rain: { zen: '#5a6e8c', hor: '#a9bacd', sunC: '#000000', sun: [0.2, 0.9, 0.5], power: 0.7, fill: 1.35, sky: '#b9cbe4', ground: '#7d7a80', env: 0.95, cloud: 1, star: 0, fog: ['#8397b0', 0.018], exp: 0.88, low: [0.0, 0.01, 0.03], high: [0.0, 0.004, 0.012], sat: 1.05, con: 0.3, vig: 0.36 },
  night: { zen: '#0b1336', hor: '#2b3672', sunC: '#1a2350', sun: [-0.5, 0.75, 0.35], power: 1.05, fill: 0.6, sky: '#8d9dd6', ground: '#353052', env: 0.42, cloud: 0.5, star: 1, fog: ['#1b2450', 0.012], exp: 0.86, low: [0.0, 0.004, 0.024], high: [0.014, 0.006, -0.008], sat: 1.06, con: 0.3, vig: 0.4 },
};

export class Cine {
  constructor(w, h) {
    this.w = w; this.h = h; const r = (this.r = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(1); r.setSize(w, h, false); r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.surfaces = bakeSurfaces(r); this.mats = createMaterials(this.surfaces); this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(40, w / h, 0.1, 500); this.mirror = new THREE.PerspectiveCamera(40, w / h, 0.1, 500);
    const rt = (a, b, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
    this.A = rt(w, h, { samples: 4, depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }); this.B = rt(w, h); this.C = rt(w, h); this.a1 = rt(w / 2, h / 2, { type: THREE.UnsignedByteType }); this.a2 = rt(w / 2, h / 2, { type: THREE.UnsignedByteType });
    this.M = rt(w / 2, h / 2, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.g = [0, 1, 2, 3, 4, 5, 6].map((i) => rt(w / 2 ** (i + 1), h / 2 ** (i + 1))); this.u = [0, 1, 2, 3, 4, 5].map((i) => rt(w / 2 ** (i + 1), h / 2 ** (i + 1)));
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); const V2 = (a, b) => new THREE.Vector2(a, b), D = this.A.depthTexture, k = h / 1920;
    const uni = { ao: { tD: D, uPI: new THREE.Matrix4(), px: V2(1 / w, 1 / h), uRad: 0.55, uScale: 1 }, aoblur: { tC: this.a1.texture, tD: D, px: V2(2 / w, 2 / h), n: 0.1, f: 500 }, join: { tC: this.A.texture, tA: this.a2.texture, uAo: 0.85 }, lens: { tC: this.B.texture, tD: D, px: V2(1 / w, 1 / h), n: 0.1, f: 500, focus: 8, amount: 0, k },
      down: { tC: null, px: V2(0, 0), uFirst: 0 }, up: { tC: null, tA: null, px: V2(0, 0), uMix: 1 }, grade: { tC: this.C.texture, tB: this.u[0].texture, uLow: new THREE.Vector3(), uHigh: new THREE.Vector3(), uExp: 1, uBloom: 0.1, uSat: 1, uCon: 0.2, uVig: 0.3, uGrain: 0.022, uFlash: 0, uFade: 1, uT: 0, uTop: 0 } };
    this.p = Object.fromEntries(Object.entries(SHADERS).map(([n, frag]) => [n, new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: frag, depthTest: false, depthWrite: false, uniforms: Object.fromEntries(Object.entries(uni[n]).map(([a, b]) => [a, { value: b }])) })]));
    this.buildSky(); this.buildGround();
    const s = (this.sun = new THREE.DirectionalLight('#fff', 3)); s.castShadow = true; s.shadow.mapSize.set(4096, 4096); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.035; s.shadow.radius = 2.2; this.hemi = new THREE.HemisphereLight('#fff', '#888', 1); this.scene.add(s, s.target, this.hemi); this.reach = 15; this.center = new THREE.Vector3(0, 0, 3);
  }
  buildSky() {
    this.skyU = { uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uCloud: { value: 0 }, uStar: { value: 0 }, uDrift: { value: 0 }, uT: U.uT, uDim: { value: 1 } };
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.skyU, vertexShader: 'varying vec3 vP; void main(){ vP=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }', fragmentShader: SKY });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 32), m); this.sky.frustumCulled = false; this.sky.renderOrder = -10; this.scene.add(this.sky);
    // One soft surrounding light per time of day, taken from the same sky.
    const gen = new THREE.PMREMGenerator(this.r), sc = new THREE.Scene(), em = m.clone(); em.uniforms = THREE.UniformsUtils.clone(this.skyU); em.vertexShader = 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }'; sc.add(new THREE.Mesh(new THREE.SphereGeometry(60, 48, 32), em)); const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 32), new THREE.MeshBasicMaterial()); floor.rotation.x = -Math.PI / 2; floor.position.y = -1.5; sc.add(floor); this.envs = {};
    for (const [n, t] of Object.entries(TIMES)) { em.uniforms.uZen.value.set(t.zen); em.uniforms.uHor.value.set(t.hor); em.uniforms.uSunC.value.set(t.sunC); em.uniforms.uSun.value.set(...t.sun); em.uniforms.uCloud.value = t.cloud; floor.material.color.set(t.ground).multiplyScalar(0.35); this.envs[n] = gen.fromScene(sc, 0.01, 0.1, 200).texture; } gen.dispose();
  }
  buildGround() {
    const s = this.surfaces.road; this.streetU = { tM: { value: this.M.texture }, uM: { value: new THREE.Matrix4() }, uPud: { value: 0 }, uRain: { value: 0 }, tH: { value: s.orm } };
    const pars = `uniform sampler2D tM, tH; uniform mat4 uM; uniform float uPud, uRain; ${NOISE}
      vec2 drops(vec2 p, float t){ vec2 s=vec2(0.); for(int l=0;l<3;l++){ float k=2.2+float(l)*1.7; vec2 q=p*k+float(l)*13.7, i=floor(q); float r=hh(i), c=t*(1.1+r*.5)+r*9., f=fract(c); vec2 o=vec2(hh(i+floor(c)+3.),hh(i+floor(c)+7.))*.5+.25, d=fract(q)-o; float D=length(d), w=sin((D-f*.5)*52.)*exp(-abs(D-f*.5)*17.)*(1.-f); s+=d/max(D,.01)*w; } return s; }`;
    const finish = `{ vec2 g=vWp.xz; float hgt=texture2D(tH,vMapUv).a, pool=fbm(g*.42+3.1)*.75+fbm(g*1.3)*.25, level=(pool-.52+uPud*.34)*3.2, pud=smoothstep(.0,.16,level-hgt*.55)*step(.01,uPud)*rv;
        vec3 V=normalize(cameraPosition-vWp), wn=inverseTransformDirection(normal,viewMatrix); vec2 rip=drops(g,uT)*uRain, sm=(vec2(ns(g*7.+uT*.9),ns(g*7.3-uT*.8+40.))-.5)*.03; vec2 bump=mix(wn.xz*.5, rip*.24+sm, pud); vec4 q=uM*vec4(vWp,1.); vec2 ru=q.xy/q.w+bump*vec2(.10,.16);
        float nv=clamp(V.y,0.,1.), rough=mix(3.6,.35+uRain*.8,pud); vec3 refl=vec3(0.); float tot=0.; for(int i=-3;i<=3;i++){ float w=exp(-float(i*i)*.16); refl+=textureLod(tM,ru+vec2(0.,float(i)*mix(.017,.0012,pud)),rough).rgb*w; tot+=w; } refl/=tot; if(any(isnan(refl))) refl=vec3(0.);
        float F=mix(.05+.55*pow(1.-nv,4.), .10+.90*pow(1.-nv,2.6), pud)*uWet*rv; outgoingLight=mix(outgoingLight*(1.-.35*pud*uWet), refl, clamp(F,0.,.94)); }`;
    const m = enliven(new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normal, roughnessMap: s.orm, aoMap: s.orm, roughness: 1, normalScale: new THREE.Vector2(1.1, 1.1) }), { key: 'street', uniforms: this.streetU, pars, finish, base: `{ vec2 g=vWp.xz; float a=fbm(g*.23+7.), b=fbm(g*.9+2.), e=smoothstep(3.4,.6,abs(vWp.z-1.2))*.35+smoothstep(2.4,4.2,abs(vWp.x))*.3; diffuseColor.rgb*=mix(.62,1.2,a)*mix(.82,1.12,b); diffuseColor.rgb=mix(diffuseColor.rgb, vec3(.33,.255,.18)*mix(.7,1.15,b), clamp(smoothstep(.45,.72,a*.6+b*.4)*.55+e*.6,0.,.72)*(1.-uWet*.5)*rv); }` });
    const g = new THREE.PlaneGeometry(90, 90, 1, 1); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / s.size, -p.getZ(i) / s.size);
    this.street = new THREE.Mesh(g, m); this.street.receiveShadow = true; this.scene.add(this.street);
  }
  /** Sets the time of day, or a blend of two. `o` overrides single values. */
  time(a, b = a, k = 0, o = {}) {
    const A = TIMES[a], B = TIMES[b], L = (x, y) => x + (y - x) * k, C = (x, y) => new THREE.Color(x).lerp(new THREE.Color(y), k), g = this.p.grade.uniforms, v = (n) => o[n] ?? L(A[n], B[n]);
    this.skyU.uZen.value.copy(C(A.zen, B.zen)); this.skyU.uHor.value.copy(C(A.hor, B.hor)); this.skyU.uSunC.value.copy(C(A.sunC, B.sunC)); const sun = o.sun || A.sun.map((x, i) => L(x, B.sun[i])); this.skyU.uSun.value.set(...sun).normalize(); this.skyU.uCloud.value = v('cloud'); this.skyU.uStar.value = v('star'); this.skyU.uDrift.value = o.drift ?? U.uT.value * 0.012;
    this.sun.color.copy(C(A.sunC === '#000000' ? '#c8d6ea' : A.sunC, B.sunC === '#000000' ? '#c8d6ea' : B.sunC)); if (a === 'night' && b === 'night') this.sun.color.set('#b3c0ee'); this.sun.intensity = v('power'); this.sunDir = new THREE.Vector3(...sun).normalize(); this.hemi.color.copy(C(A.sky, B.sky)); this.hemi.groundColor.copy(C(A.ground, B.ground)); this.hemi.intensity = v('fill');
    this.scene.environment = this.envs[o.around || (k < 0.5 ? a : b)]; this.scene.environmentIntensity = v('env'); this.scene.fog = this.fog ??= new THREE.FogExp2('#fff', 0.01); this.fog.color.copy(C(A.fog[0], B.fog[0])); this.fog.density = o.haze ?? L(A.fog[1], B.fog[1]);
    g.uExp.value = v('exp'); g.uSat.value = v('sat'); g.uCon.value = v('con'); g.uVig.value = v('vig'); g.uLow.value.set(...A.low.map((x, i) => L(x, B.low[i]))); g.uHigh.value.set(...A.high.map((x, i) => L(x, B.high[i])));
  }
  view(p, look, fov = 40, roll = 0) { const c = this.cam; c.position.copy(p); c.fov = fov; c.up.set(Math.sin(roll), Math.cos(roll), 0); c.lookAt(look); c.updateProjectionMatrix(); c.updateMatrixWorld(); }
  pass(name, target, set = {}) { const m = this.p[name]; for (const [k, v] of Object.entries(set)) m.uniforms[k].value = v; this.quad.material = m; this.r.setRenderTarget(target); this.r.render(this.quad, this.flat); }
  mirrorPicture() {
    const c = this.cam, m = this.mirror, R = new THREE.Matrix4().extractRotation(c.matrixWorld), f = new THREE.Vector3(0, 0, -1).applyMatrix4(R), up = new THREE.Vector3(0, 1, 0).applyMatrix4(R);
    m.position.set(c.position.x, -c.position.y, c.position.z); m.up.set(up.x, -up.y, up.z); m.lookAt(m.position.clone().add(new THREE.Vector3(f.x, -f.y, f.z))); m.projectionMatrix.copy(c.projectionMatrix); m.projectionMatrixInverse.copy(c.projectionMatrixInverse); m.updateMatrixWorld();
    this.streetU.uM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    this.street.visible = false; const sm = this.r.shadowMap; this.r.setRenderTarget(this.M); this.r.render(this.scene, m); this.street.visible = true; sm.autoUpdate = false;
  }
  render({ focus = 10, blur = 0, bloom = 0.1, ao = 0.85, flash = 0, fade = 1, top = 0, exposure = 1 } = {}) {
    const { r, scene, cam, sun } = this, d = this.sunDir, s = sun.shadow.camera, R = this.reach; sun.target.position.copy(this.center); sun.position.copy(this.center).addScaledVector(d, 60); Object.assign(s, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 130 }); s.updateProjectionMatrix(); sun.target.updateMatrixWorld();
    r.shadowMap.autoUpdate = true; if (U.uWet.value > 0.01) this.mirrorPicture(); r.setRenderTarget(this.A); r.render(scene, cam); r.shadowMap.autoUpdate = true;
    this.p.ao.uniforms.uPI.value.copy(cam.projectionMatrixInverse); this.pass('ao', this.a1, { uScale: cam.projectionMatrix.elements[0] * 0.5 }); this.pass('aoblur', this.a2); this.pass('join', this.B, { uAo: ao }); this.pass('lens', this.C, { focus, amount: blur });
    let src = this.C; this.g.forEach((t, i) => { this.p.down.uniforms.px.value.set(1 / src.width, 1 / src.height); this.pass('down', t, { tC: src.texture, uFirst: i ? 0 : 1 }); src = t; });
    for (let i = 5, from = this.g[6]; i >= 0; i--) { this.p.up.uniforms.px.value.set(1 / from.width, 1 / from.height); this.pass('up', this.u[i], { tC: from.texture, tA: this.g[i].texture, uMix: 1.05 }); from = this.u[i]; }
    const e = this.p.grade.uniforms.uExp.value; this.pass('grade', null, { uBloom: bloom, uFlash: flash, uFade: fade, uT: U.uT.value, uTop: top, uExp: e * exposure }); this.p.grade.uniforms.uExp.value = e;
  }
}
export { U };
