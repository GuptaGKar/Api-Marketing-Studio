// Real-looking surfaces made from code: each one is painted once on the graphics card into colour, bump and
// roughness pictures that repeat without a seam. No photos or downloads are used.
import * as THREE from 'three';

const TOOLS = /* glsl */ `
precision highp float; in vec2 vUv;
vec3 rgb(float r, float g, float b){ return pow(vec3(r,g,b)/255., vec3(2.2)); }
float h1(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p, vec2 r){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h1(mod(i,r)),h1(mod(i+vec2(1,0),r)),f.x), mix(h1(mod(i+vec2(0,1),r)),h1(mod(i+vec2(1,1),r)),f.x), f.y); }
float fb(vec2 uv, vec2 n){ float s=0., a=.5; vec2 p=uv*n; for(int i=0;i<5;i++){ s+=a*vn(p,n); p*=2.; n*=2.; a*=.5; } return s/.97; }
float fb(vec2 uv, float n){ return fb(uv, vec2(n)); }
// How far a point is from the nearest crack of a dried surface.
float crack(vec2 uv, float n){ vec2 p=uv*n, i=floor(p), f=fract(p); float a=9., b=9.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), c=mod(i+g,vec2(n)); float d=length(g+vec2(h1(c),h1(c+7.7))-f); if(d<a){ b=a; a=d; } else if(d<b) b=d; } return b-a; }
// Bricks or blocks in rows; returns the distance to the joint in brick heights.
float bond(vec2 uv, vec2 n, out vec2 id){ vec2 p=uv*n; float row=floor(p.y); p.x+=.5*mod(row,2.); id=vec2(mod(floor(p.x),n.x),row); vec2 f=fract(p), e=min(f,1.-f)*vec2(n.y/n.x,1.);
  vec2 k=max(vec2(.16)-e,0.); return min(min(e.x,e.y), .16-length(k)); }
vec3 redBrick(vec2 id, vec2 uv, float n){ float r=h1(id+3.1); vec3 c=mix(rgb(150.,74.,52.), rgb(186.,104.,74.), r); c=mix(c, rgb(118.,62.,56.), step(.86,h1(id*1.7+9.2))); return c*(.72+.56*fb(uv,n)); }
`;

// Each body fills c (colour), h (height 0..1), ro (roughness), me (metal), tint (how much the object's own colour shows).
const BODIES = {
  // The herringbone brick lane found all over western UP.
  road: [1.84, 0.02, 2048, `
    vec2 p=uv*16., i=floor(p), l=fract(p), o=i, z=vec2(2.,1.); float m=mod(i.x-i.y,4.);
    if(m>.5&&m<1.5){ o.x-=1.; l.x+=1.; } else if(m>1.5&&m<2.5){ o.y-=1.; l.y+=1.; z=vec2(1.,2.); } else if(m>2.5) z=vec2(1.,2.);
    vec2 id=mod(o,16.), e=min(l,z-l), k=max(vec2(.2)-e,0.); float r=h1(id+5.), d=min(min(e.x,e.y),.2-length(k))-fb(uv,60.)*.07, b=smoothstep(.0,.11,d);
    float chip=smoothstep(.62,.7,fb(uv,26.)); h=b*(.66+.34*r)-chip*b*.16+.10*fb(uv,110.)+(1.-b)*.2*fb(uv,50.);
    vec3 mud=mix(rgb(126.,108.,88.),rgb(156.,136.,110.),fb(uv,36.)); c=mix(mud, redBrick(id,uv,30.), b); c=mix(c, rgb(170.,146.,120.), smoothstep(.48,.8,fb(uv,7.))*.42); c=mix(c, rgb(84.,92.,58.), (1.-b)*smoothstep(.55,.75,fb(uv,9.))*.6);
    ro=mix(.96,.8,b); tint=0.;`],
  brick: [1.92, 0.012, 1024, `
    vec2 id; float d=bond(uv,vec2(8.,24.),id)-fb(uv,60.)*.06, b=smoothstep(.0,.1,d); h=b*(.7+.3*h1(id))+.12*fb(uv,90.);
    c=mix(rgb(168.,150.,128.)*(.7+.5*fb(uv,40.)), redBrick(id,uv,24.), b); ro=.9; tint=0.;`],
  // Lime plaster: rain streaks, hairline cracks, and patches where the bricks show.
  plaster: [3.6, 0.014, 2048, `
    float n=fb(uv,5.), fine=fb(uv,80.), sk=crack(uv+.03*vec2(fb(uv,14.),fb(uv+.37,14.)),5.), line=(1.-smoothstep(.0,.022,sk))*smoothstep(.5,.62,fb(uv,4.));
    float mask=smoothstep(.735,.752,fb(uv+.21,4.)+.07*fine), rim=smoothstep(.69,.735,fb(uv+.21,4.)+.07*fine)*(1.-mask);
    vec2 id; float d=bond(uv,vec2(15.,45.),id), b=smoothstep(.0,.12,d);
    h=mix(.72+.1*fine+.1*n-.4*line, b*.38+.06*fine, mask); c=vec3(.66+.30*n)*(.88+.2*fine); c*=1.-.34*smoothstep(.5,.85,fb(uv,vec2(38.,3.)))-.55*line-.2*rim;
    c=mix(c, mix(rgb(160.,142.,120.), redBrick(id,uv,30.), b), mask); ro=mix(.88,.95,mask); tint=1.-mask;`],
  stone: [2.4, 0.012, 1024, `
    vec2 id; float d=bond(uv,vec2(3.,6.),id), b=smoothstep(.0,.05,d-fb(uv,40.)*.02); h=b*(.8+.2*h1(id))*(.86+.2*fb(uv,60.))-.12*smoothstep(.6,.75,fb(uv,18.));
    c=vec3(.62+.3*h1(id+2.)+.25*fb(uv,10.)-.12)*(.8+.3*fb(uv,70.)); c*=mix(.42,1.,b); ro=.84; tint=1.;`],
  wood: [1.2, 0.006, 1024, `
    float n=8., x=uv.x*n, id=floor(x), f=fract(x), e=min(f,1.-f), g=fb(vec2(uv.x,uv.y+h1(vec2(id,2.))),vec2(90.,4.)), ring=sin((g*9.+fb(uv,vec2(24.,2.))*7.)*6.283)*.5+.5;
    float gap=smoothstep(.0,.05,e), nail=smoothstep(.1,.07,length((vec2(f-.5,fract(uv.y*2.)-.06))*vec2(1.,4.)));
    h=gap*(.75+.2*g)-.12*ring; c=mix(vec3(.42),vec3(1.),g*.7+ring*.3)*(.75+.35*h1(vec2(id,7.)))*mix(.22,1.,gap); c*=1.-.6*nail; ro=.62+.2*g; tint=1.;`],
  cloth: [0.17, 0.0005, 512, `
    vec2 q=uv*56.*6.283; float a=sin(q.x)*.5+.5, d=sin(q.y)*.5+.5, over=step(.5,fract((floor(uv.x*56.)+floor(uv.y*56.))*.5)); h=mix(a,d,over)*.8+.3*fb(uv,30.);
    c=vec3(.86+.14*h)*(.92+.12*fb(uv,8.)); ro=.95; tint=1.;`],
  shutter: [1.0, 0.03, 1024, `
    float v=uv.y*11., f=fract(v); h=pow(abs(sin(f*3.14159)),.6); float rust=smoothstep(.62,.74,fb(uv,7.)+.12*(1.-h)); c=mix(vec3(.9)*(.78+.3*fb(uv,vec2(30.,3.))), rgb(122.,70.,44.)*(.6+.7*fb(uv,40.)), rust); c*=.55+.45*h; ro=mix(.45,.9,rust); me=mix(.35,.05,rust); tint=1.-rust;`],
  jute: [0.3, 0.003, 512, `
    vec2 q=uv*22.*6.283; float a=pow(sin(q.x)*.5+.5,.7), d=pow(sin(q.y)*.5+.5,.7), over=step(.5,fract((floor(uv.x*22.)+floor(uv.y*22.))*.5)); h=mix(a,d,over); c=mix(rgb(120.,92.,58.),rgb(206.,172.,120.),h)*(.75+.4*fb(uv,14.)); ro=.97; tint=.5;`],
  grain: [0.22, 0.008, 512, `
    float d=crack(uv,30.); h=smoothstep(.0,.55,d); c=vec3(.5+.5*h)*(.75+.4*fb(uv,30.)); ro=.7; tint=1.;`],
  enamel: [1.6, 0.002, 1024, `
    float n=fb(uv,9.), chip=smoothstep(.765,.78,fb(uv,16.)+.06*fb(uv,90.)); h=.8-.4*chip+.05*fb(uv,60.); c=mix(vec3(.82+.2*n), rgb(176.,146.,116.), chip); ro=mix(.36+.2*n,.85,chip); tint=1.-chip;`],
};

const FULL = 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const FINISH = (body) => `precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D tA, tB; uniform float uK, uE; void main(){ ${body} }`;

export function bakeSurfaces(renderer) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); scene.add(quad); quad.frustumCulled = false;
  const u = { tA: { value: null }, tB: { value: null }, uK: { value: 1 }, uE: { value: 1 } };
  const finish = (body) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: u, vertexShader: FULL, fragmentShader: FINISH(body) });
  const steps = {
    map: finish('o=texture(tA,vUv);'),
    normal: finish('float a=texture(tB,vUv+vec2(uE,0.)).x-texture(tB,vUv-vec2(uE,0.)).x, b=texture(tB,vUv+vec2(0.,uE)).x-texture(tB,vUv-vec2(0.,uE)).x; o=vec4(normalize(vec3(-a*uK,-b*uK,1.))*.5+.5,1.);'),
    orm: finish('vec4 b=texture(tB,vUv); o=vec4(mix(.42,1.,smoothstep(0.,.62,b.x)), clamp(b.y,.04,1.), b.z, clamp(b.x,0.,1.));'),
  };
  const draw = (material, target) => { quad.material = material; renderer.setRenderTarget(target); renderer.render(scene, cam); renderer.setRenderTarget(null); };
  const out = {};
  for (const [name, [size, bump, px, body]] of Object.entries(BODIES)) {
    const raw = new THREE.WebGLRenderTarget(px, px, { count: 2, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    const paint = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: FULL,
      fragmentShader: `${TOOLS} layout(location=0) out vec4 oA; layout(location=1) out vec4 oB; void main(){ vec2 uv=vUv; vec3 c; float h, ro=.8, me=0., tint=1.; ${body} oA=vec4(max(c,0.),clamp(tint,0.,1.)); oB=vec4(h,ro,me,1.); }` });
    draw(paint, raw); [u.tA.value, u.tB.value] = raw.textures; u.uE.value = 1 / px; u.uK.value = (bump * px) / (2 * size);
    out[name] = { size };
    for (const [key, material] of Object.entries(steps)) {
      const rt = new THREE.WebGLRenderTarget(px, px, { type: key === 'map' ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
      draw(material, rt); out[name][key] = rt.texture; out[name].check ??= rt;
    }
    raw.dispose(); paint.dispose();
  }
  return out;
}
