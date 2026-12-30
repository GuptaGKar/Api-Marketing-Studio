// Picture pipeline: world -> ink lines -> lens blur -> glow -> colour. Method learned from the MIT-licensed
// "claude-animated-shorts" skill (see THIRD_PARTY_NOTICES.md); the shaders here are our own.
import * as THREE from 'three';
import { NOINK } from './world.js';
import { drawActor, W, H, FEET } from './actor.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
const pass = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });

const MASK = `varying vec2 vUv; uniform sampler2D tN, tD, tM; uniform vec2 px; uniform float n, f, k;
float inv(sampler2D t, vec2 u){ float d = texture2D(t,u).x; return d >= .99999 ? 0. : 1./((n*f)/(f - d*(f-n))); }
void main(){
  float i0 = inv(tD, vUv); float im = i0; for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) im = max(im, inv(tD, vUv+vec2(x,y)*px));
  float zn = im > 0. ? 1./im : 999.; if (im > i0*1.06+.0004 && inv(tM, vUv) < im*1.02) { gl_FragColor = vec4(.92*(1.-smoothstep(70.,190.,zn)*.85)); return; }
  if (i0 <= 0.) { gl_FragColor = vec4(0.); return; }
  float z = 1./i0; if (inv(tM, vUv) > i0*1.004) { gl_FragColor = vec4(0.); return; }
  float w = mix(4.6, 2.0, clamp(log(z/3.)/log(26.),0.,1.))*k; vec3 n0 = texture2D(tN, vUv).xyz*2.-1.; float e = 0.;
  for (int a=0;a<4;a++){ vec2 d = a==0?vec2(1.,0.):a==1?vec2(0.,1.):a==2?vec2(.707,.707):vec2(.707,-.707);
    for (int r=1;r<=2;r++){ vec2 o = d*px*w*(r==1?.5:1.); float l = inv(tD, vUv-o), m = inv(tD, vUv+o);
      e = max(e, smoothstep(.018,.05,(2.*i0-l-m)/i0)*(r==1?1.:.85));
      if (r==1){ for(int s=0;s<2;s++){ vec2 q = s==0?vUv-o:vUv+o; float iq = s==0?l:m; if (abs(iq-i0)<i0*.03){ float c = dot(n0, texture2D(tN,q).xyz*2.-1.); e = max(e, (1.-smoothstep(.55,.82,c))*.8);} } } } }
  gl_FragColor = vec4(e * (1.-smoothstep(70.,190.,z)*.85)); }`;
// The graphics card sometimes returns an invalid colour for one pixel on a sliver of geometry. Left in, the glow
// blur spreads it into a black square, so it is replaced with a healthy neighbour here, before any blur.
const INK = `varying vec2 vUv; uniform sampler2D tC, tE; uniform vec2 px; uniform vec3 ink;
bool bad(vec3 c){ return any(isnan(c)) || any(isinf(c)) || !(c.r+c.g+c.b >= 0. && c.r+c.g+c.b < 200.); }
vec3 clean(vec2 u){ vec3 c = texture2D(tC,u).rgb; if (!bad(c)) return c; for(int r=1;r<=3;r++) for(int i=0;i<4;i++){ vec2 d = i==0?vec2(1.,0.):i==1?vec2(-1.,0.):i==2?vec2(0.,1.):vec2(0.,-1.); vec3 q = texture2D(tC,u+d*float(r)*px).rgb; if (!bad(q)) return q; } return ink; }
void main(){ float e = 0.; for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) e += texture2D(tE, vUv+vec2(x,y)*px*.7).x*(x==0&&y==0?4.:(x==0||y==0)?2.:1.); e/=16.;
  vec3 c = clean(vUv); gl_FragColor = vec4(mix(c, ink, clamp(e*1.15,0.,.94)), 1.); }`;
const LENS = `varying vec2 vUv; uniform sampler2D tC, tD; uniform vec2 px; uniform float n, f, focus, amount, k;
float zed(vec2 u){ float d = texture2D(tD,u).x; return (n*f)/(f-d*(f-n)); }
float coc(float z){ return clamp((abs(z-focus)-focus*.07)/z, 0., 1.)*amount*k; }
void main(){ float c0 = coc(zed(vUv)); vec3 s = texture2D(tC,vUv).rgb; float w = 1.; if (amount > .01) {
  for(int i=1;i<30;i++){ float t = float(i); float r = sqrt(t/30.)*amount*k; float a = t*2.39996; vec2 u = vUv + vec2(cos(a),sin(a))*r*px; float c = coc(zed(u)); float m = smoothstep(r-1.5, r+1.5, min(c, zed(u) > zed(vUv) ? c0+.5 : c)); s += texture2D(tC,u).rgb*m; w += m; } }
  gl_FragColor = vec4(s/w,1.); }`;
const BRIGHT = `varying vec2 vUv; uniform sampler2D tC; void main(){ vec3 c = texture2D(tC,vUv).rgb; float l = max(c.r,max(c.g,c.b)); gl_FragColor = vec4(c*smoothstep(.98,1.6,l),1.); }`;
const BLUR = `varying vec2 vUv; uniform sampler2D tC; uniform vec2 d; void main(){ vec3 s = texture2D(tC,vUv).rgb*.2; for(int i=1;i<=6;i++){ float g = exp(-float(i*i)/14.)*.16; s += (texture2D(tC,vUv+d*float(i)).rgb+texture2D(tC,vUv-d*float(i)).rgb)*g; } gl_FragColor = vec4(s,1.); }`;
const GRADE = `varying vec2 vUv; uniform sampler2D tC, tB; uniform float sat, vig, flash, fade; uniform vec3 lift, gain;
void main(){ vec3 c = texture2D(tC,vUv).rgb + texture2D(tB,vUv).rgb*.55; c = c*gain + lift*(1.-clamp(c,0.,1.));
  float p = max(c.r,max(c.g,c.b)); if (p > .82) { float q = .82 + (1.-.82)*(1.-exp(-(p-.82)/(1.-.82))); c *= q/p; }
  float l = dot(c, vec3(.2126,.7152,.0722)); c = mix(vec3(l), c, sat); vec2 v = vUv-.5; c *= 1.-vig*smoothstep(.32,.86,length(v*vec2(.82,1.)));
  c = mix(c, vec3(1.,.97,.9), flash); c *= fade; gl_FragColor = vec4(pow(clamp(c,0.,1.), vec3(1./2.2)),1.); }`;

export class Film3D {
  constructor(width, height) {
    this.w = width; this.h = height;
    const r = (this.r = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(1); r.setSize(width, height, false); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.autoClear = true;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(40, width / height, 0.1, 600);
    const depth = () => { const d = new THREE.DepthTexture(width, height, THREE.UnsignedIntType); return d; };
    const rt = (o = {}) => new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, ...o });
    this.A = rt({ samples: 4, depthTexture: depth() }); this.N = rt({ type: THREE.UnsignedByteType, depthTexture: depth() }); this.E = rt({ type: THREE.UnsignedByteType }); this.B = rt(); this.C = rt();
    const sm = () => new THREE.WebGLRenderTarget(width >> 2, height >> 2, { type: THREE.HalfFloatType }); this.g1 = sm(); this.g2 = sm();
    const px = new THREE.Vector2(1 / width, 1 / height), k = height / 1920, near = 0.1, far = 600;
    const u = (o) => Object.fromEntries(Object.entries(o).map(([a, b]) => [a, { value: b }]));
    this.m = {
      mask: pass(MASK, u({ tN: this.N.texture, tD: this.N.depthTexture, tM: this.A.depthTexture, px, n: near, f: far, k })), ink: pass(INK, u({ tC: this.A.texture, tE: this.E.texture, px, ink: new THREE.Color('#1d0f16') })),
      lens: pass(LENS, u({ tC: this.B.texture, tD: this.A.depthTexture, px, n: near, f: far, focus: 6, amount: 0, k })), bright: pass(BRIGHT, u({ tC: this.C.texture })),
      blur: pass(BLUR, u({ tC: null, d: new THREE.Vector2() })), grade: pass(GRADE, u({ tC: this.C.texture, tB: this.g1.texture, sat: 1.14, vig: 0.26, flash: 0, fade: 1, lift: new THREE.Color(0, 0, 0), gain: new THREE.Color(1, 1, 1) })),
    };
    this.normal = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
    this.sun = new THREE.DirectionalLight('#fff3dc', 2.7); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03; this.sun.shadow.radius = 3;
    this.hemi = new THREE.HemisphereLight('#cfe2ff', '#e8b98a', 1.75); this.scene.add(this.sun, this.sun.target, this.hemi); this.sunDir = new THREE.Vector3(0.6, 1, 0.7);
  }
  light({ dir, color = '#fff3dc', power = 2.7, sky = '#cfe2ff', ground = '#e8b98a', fill = 1.75, fog, gain = [1, 1, 1], lift = [0, 0, 0], sat = 1.14, reach = 14, tint = '#ffffff' }) {
    this.sunDir.set(...dir).normalize(); this.sun.color.set(color); this.sun.intensity = power; this.hemi.color.set(sky); this.hemi.groundColor.set(ground); this.hemi.intensity = fill; this.tint = tint;
    this.scene.fog = fog ? new THREE.Fog(fog[0], fog[1], fog[2]) : null; this.m.grade.uniforms.gain.value.setRGB(...gain); this.m.grade.uniforms.lift.value.setRGB(...lift); this.m.grade.uniforms.sat.value = sat; this.reach = reach;
  }
  aim(center) { const c = this.sun.shadow.camera, s = this.reach; this.sun.target.position.copy(center); this.sun.position.copy(center).addScaledVector(this.sunDir, 60); Object.assign(c, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 130 }); c.updateProjectionMatrix(); this.sun.target.updateMatrixWorld(); }
  draw(material, target) { quad.material = material; this.r.setRenderTarget(target); this.r.render(quad, quadCam); }
  render({ focus = 6, blur = 0, flash = 0, fade = 1 }) {
    const { r, scene, cam, m } = this; cam.updateMatrixWorld();
    cam.layers.enableAll(); r.setRenderTarget(this.A); r.render(scene, cam);
    cam.layers.set(0); const fog = scene.fog, sh = r.shadowMap.enabled; scene.fog = null; scene.overrideMaterial = this.normal; r.shadowMap.autoUpdate = false; r.setClearColor(0x000000, 0); r.setRenderTarget(this.N); r.render(scene, cam); scene.overrideMaterial = null; scene.fog = fog; r.shadowMap.autoUpdate = true;
    this.draw(m.mask, this.E); this.draw(m.ink, this.B); m.lens.uniforms.focus.value = focus; m.lens.uniforms.amount.value = blur; this.draw(m.lens, this.C);
    this.draw(m.bright, this.g1); const b = m.blur.uniforms; for (let i = 0; i < 2; i++) { b.tC.value = this.g1.texture; b.d.value.set(1.6 / this.g1.width, 0); this.draw(m.blur, this.g2); b.tC.value = this.g2.texture; b.d.value.set(0, 1.6 / this.g1.height); this.draw(m.blur, this.g1); }
    m.grade.uniforms.flash.value = flash; m.grade.uniforms.fade.value = fade; this.draw(m.grade, null);
  }
}

/** A drawn actor standing in the 3D world. Always faces the camera and throws a soft shadow along the ground. */
export class Actor {
  constructor(film, look, scale = 0.62) {
    this.film = film; this.look = look; this.u = look.height / 900; this.s = scale;
    this.canvas = document.createElement('canvas'); this.canvas.width = W * scale; this.canvas.height = H * scale; this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    const geo = new THREE.PlaneGeometry(W * this.u, H * this.u); geo.translate(0, (FEET - H / 2) * this.u, 0);
    this.card = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, alphaTest: 0.45, alphaToCoverage: true, side: THREE.DoubleSide })); this.card.layers.set(NOINK);
    this.shadow = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, color: '#000', transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); this.shadow.layers.set(NOINK); this.shadow.matrixAutoUpdate = false;
    const blob = document.createElement('canvas'); blob.width = blob.height = 64; const g = blob.getContext('2d'), rg = g.createRadialGradient(32, 32, 4, 32, 32, 32); rg.addColorStop(0, 'rgba(20,8,24,.62)'); rg.addColorStop(1, 'rgba(20,8,24,0)'); g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(0.95 * look.height * 0.55, 0.42 * look.height * 0.55), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(blob), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); this.blob.rotation.x = -Math.PI / 2; this.blob.layers.set(NOINK);
    this.group = new THREE.Group(); this.group.add(this.card, this.shadow, this.blob); film.scene.add(this.group); this.group.visible = false;
  }
  put(x, y, z, state, o = {}) {
    this.group.visible = true; const cam = this.film.cam; this.ctx.setTransform(this.s, 0, 0, this.s, 0, 0); drawActor(this.ctx, this.look, state); this.tex.needsUpdate = true;
    const yaw = Math.atan2(cam.position.x - x, cam.position.z - z) + (o.yaw || 0), lift = o.lift || 0; this.card.position.set(x, y + lift, z); this.card.rotation.set(0, yaw, 0); this.card.material.color.set(o.tint || this.film.tint || '#fff');
    this.blob.position.set(x, y + 0.012, z); this.blob.material.opacity = Math.max(0, 1 - lift * 1.2); this.blob.visible = o.shadow !== false;
    const d = this.film.sunDir, len = Math.min(1.7, Math.hypot(d.x, d.z) / d.y), a = Math.atan2(-d.x, -d.z); this.shadow.visible = o.shadow !== false && !o.indoor;
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), up = new THREE.Vector3(Math.sin(a) * len, 0, Math.cos(a) * len); this.shadow.matrix.makeBasis(right, up, new THREE.Vector3(0, 1, 0)); this.shadow.matrix.setPosition(x + up.x * lift, y + 0.015, z + up.z * lift); this.shadow.matrixWorldNeedsUpdate = true;
  }
  /** Where a point in the world appears on this actor's drawing, seen from the camera. Lets hands meet real objects. */
  spot(world, x, y, z, state = {}) {
    const c = this.film.cam.position, yaw = Math.atan2(c.x - x, c.z - z), nrm = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), d = world.clone().sub(c);
    const p = c.clone().addScaledVector(d, new THREE.Vector3(x, y, z).sub(c).dot(nrm) / d.dot(nrm)); let px = ((p.x - x) * Math.cos(yaw) - (p.z - z) * Math.sin(yaw)) / this.u, py = -(p.y - y) / this.u;
    const a = (-(state.lean || 0) * Math.PI) / 180; [px, py] = [px * Math.cos(a) - py * Math.sin(a), px * Math.sin(a) + py * Math.cos(a)]; return [350 + px, FEET + py - (state.bob || 0)];
  }
  hide() { this.group.visible = false; }
}
