// Effects. Every particle is a closed-form function of world time, so any frame can be drawn in isolation.
//  - fireballs, trailing flames, ground fire: raymarched density/temperature volumes (3D billow noise)
//  - streamers, dust, tyre spray: noise-eroded puffs   - sparks/embers: tapered velocity ribbons
//  - debris: real instanced geometry with ballistic flight and bounces   - air: raymarched fog lit by every blast
import * as THREE from 'three';
import { U, GLSL, MAXL, premult, additive, shader } from './shared.js';
import { rng, smooth, lerp, clamp, fbm1 } from './util.js';
import { EVENTS, FIRE_D, dist, lateral, speed, burn, carPose } from './story.js';

/* ---------- tileable 3D noise: R perlin fbm, G billow (inverted worley) fbm, B fine billow, A perlin fbm 2 ---------- */
function noiseTexture() {
  const N = 64, D = new Uint8Array(N * N * N * 4), R = rng(4242);
  const worley = (c) => { const pt = new Float32Array(c * c * c * 3).map(() => R()), out = new Float32Array(N * N * N), s = c / N;
    for (let z = 0, q = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, q++) { const X = x * s, Y = y * s, Z = z * s, ix = X | 0, iy = Y | 0, iz = Z | 0; let m = 9;
      for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const p = (((ix + i + c) % c) + c * (((iy + j + c) % c) + c * ((iz + k + c) % c))) * 3; const a = ix + i + pt[p] - X, b = iy + j + pt[p + 1] - Y, e = iz + k + pt[p + 2] - Z, d = a * a + b * b + e * e; if (d < m) m = d; }
      out[q] = clamp(1 - Math.sqrt(m) * 0.95); } return out; };
  const perlin = (c) => { const g = new Float32Array(c * c * c * 3); for (let i = 0; i < c * c * c; i++) { const u = R() * 2 - 1, a = R() * 6.28318, r = Math.sqrt(1 - u * u); g[i * 3] = r * Math.cos(a); g[i * 3 + 1] = r * Math.sin(a); g[i * 3 + 2] = u; }
    const f = (t) => t * t * t * (t * (t * 6 - 15) + 10), out = new Float32Array(N * N * N), s = c / N;
    for (let z = 0, q = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, q++) { const X = x * s, Y = y * s, Z = z * s, ix = X | 0, iy = Y | 0, iz = Z | 0, fx = X - ix, fy = Y - iy, fz = Z - iz, u = f(fx), v = f(fy), w = f(fz); let r = 0;
      for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const p = (((ix + i) % c) + c * (((iy + j) % c) + c * ((iz + k) % c))) * 3; r += (g[p] * (fx - i) + g[p + 1] * (fy - j) + g[p + 2] * (fz - k)) * (i ? u : 1 - u) * (j ? v : 1 - v) * (k ? w : 1 - w); }
      out[q] = r; } return out; };
  const w4 = worley(4), w8 = worley(8), w16 = worley(16), p4 = perlin(4), p8 = perlin(8), p16 = perlin(16), q4 = perlin(4), q8 = perlin(9);
  for (let i = 0; i < N * N * N; i++) { D[i * 4] = 255 * clamp(.5 + .85 * (p4[i] + .5 * p8[i] + .25 * p16[i])); D[i * 4 + 1] = 255 * clamp(w4[i] * .60 + w8[i] * .27 + w16[i] * .13); D[i * 4 + 2] = 255 * clamp(w8[i] * .6 + w16[i] * .4); D[i * 4 + 3] = 255 * clamp(.5 + .85 * (q4[i] + .5 * q8[i])); }
  const t = new THREE.Data3DTexture(D, N, N, N); t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

const FX = GLSL + /* glsl */`
precision highp sampler3D;
uniform sampler3D uNoise; uniform sampler2D uDepth; uniform float uUseDepth,uNear,uFar,uSteps; uniform vec2 uRes; uniform mat4 uCarInv;
float sceneDist(vec3 rd){ if(uUseDepth<.5)return 1e5; float z=textureLod(uDepth,gl_FragCoord.xy/uRes,0.).r*2.-1.; float vz=2.*uNear*uFar/(uFar+uNear-z*(uFar-uNear)); vec3 f=-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]); return vz/max(dot(rd,f),.05); }
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
// flame colour: soot red -> orange -> yellow -> near white
vec3 flame(float T){ T=max(T,0.); vec3 c=vec3(.62,.060,.006)*smoothstep(.14,.52,T); c+=vec3(1.05,.30,.022)*smoothstep(.42,.90,T); c+=vec3(1.5,.82,.20)*smoothstep(.80,1.30,T)*1.5; c+=vec3(1.2,1.1,.75)*smoothstep(1.25,1.8,T)*1.6; return c; }
float hz(float d){return exp(-d*(1.15/520.));}
float sdHull(vec3 l){ vec3 q=abs(l-vec3(0.,.50,0.))-vec3(.72,.22,1.95); float a=length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-.20; vec3 c=(l-vec3(0.,.80,.25))/vec3(.62,.34,1.35); return min(a,(length(c)-1.)*.34); }
`;
const VOLV = /* glsl */`uniform mat4 uM; uniform vec3 uB,uBc; varying vec3 vW; void main(){ vec4 w=uM*vec4(position*2.*uB+uBc,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const VOLF = (kind) => FX + /* glsl */`
 uniform mat4 uMI; uniform vec3 uB,uBc,uSeed,uTint; uniform float uR,uHeat,uErode,uRoll,uPunch,uLen,uDens; varying vec3 vW;
 float map(vec3 p,out float T,out float bil,out float rr){
 ${kind === 0 ? /* glsl */`
  vec3 q=p/uR; float r=length(q); rr=r; T=0.; bil=.5; if(r>1.62)return -1.;
  vec4 a=texture(uNoise,q*.20+uSeed+vec3(0.,-uRoll*.05,0.));
  vec3 w=q*.40+(vec3(a.r,a.a,a.b)-.5)*.30+uSeed.zxy;
  vec4 b=texture(uNoise,w+vec3(0.,-uRoll*.13,0.)), c=texture(uNoise,w*2.9+vec3(.37,-uRoll*.34,.11));
  bil=b.g*.62+c.g*.38; float fine=c.b;
  float big=smoothstep(5.,9.,uR); if(big>0.){ vec4 e=texture(uNoise,w*7.3+vec3(.13,-uRoll*.9,.71)); bil+=(e.g-.46)*.42*big; fine=mix(fine,e.b,.5*big); }
  float d=1.-r+(bil-.47)*1.35+(a.r-.5)*.62-uErode;
  d-=.10*(1.-fine)*smoothstep(.5,0.,d);
  T=uHeat-.34+(.49-bil)*2.1+(a.a-.5)*.7+clamp(d,0.,1.)*.42-max(q.y,0.)*mix(.28,.95,step(.01,uPunch))*(1.6-uHeat);
  if(uPunch>0.){ vec3 l=(uCarInv*(uM*vec4(p,1.))).xyz; float h=sdHull(l); d-=(1.-smoothstep(.0,1.1,h+(bil-.5)*.9))*1.5*uPunch;
   if(l.z>1.5){ float tr=length((l.xy-vec2(0.,.7))*vec2(.85,1.)); d-=(1.-smoothstep(.5,2.0,tr+(bil-.5)*1.4))*exp(-(l.z-1.5)/8.)*1.05*uPunch; } T+=(1.-smoothstep(0.,1.8,h))*.35*uPunch; }
  return d;` : kind === 1 ? /* glsl */`
  float zb=p.z-1.7; vec3 f=vec3(p.x,p.y-max(zb,0.)*.12,p.z-uRoll);
  vec4 a=texture(uNoise,f*vec3(.23,.23,.10)+uSeed); vec3 w=f*vec3(.46,.42,.17)+(a.rab-.5)*.34; vec4 b=texture(uNoise,w), c=texture(uNoise,w*2.7+.4);
  bil=b.g*.55+c.g*.45; float n=(b.r-.5)*1.5+(c.r-.5)*.7; rr=max(zb,0.)/uLen;
  float h=sdHull(p); float tail=smoothstep(-1.7,1.9,p.z);
  float d1=(.03+.24*tail)-h+n*(.13+.38*tail)-.10*(1.-tail); d1*=2.2;
  float rad=.80+.13*max(zb,0.), cy=.66+.085*max(zb,0.); float q=length(vec2(p.x,(p.y-cy)*1.12))/rad;
  float d2=(1.-q)*.85+n*1.25-rr*1.25; d2=zb>-.6?mix(d1,d2,smoothstep(-.6,.5,zb)):d1;
  float d=d2-(1.-uHeat)*.9;
  T=.58-rr*.75+n*.75+clamp(d,0.,1.)*.55; return d;` : /* glsl */`
  vec3 q=(p-uBc)/uB; float h=p.y/(2.*uB.y); rr=h; vec3 f=vec3(p.x*.30,p.y*.11-uTime*.95,p.z*.30)+uSeed; vec4 a=texture(uNoise,f*.6); vec4 b=texture(uNoise,f+(a.rab-.5)*.35), c=texture(uNoise,f*2.6);
  bil=b.g*.6+c.g*.4; float n=(b.r-.5)*1.7+(c.r-.5)*.8; float e=1.-dot(q.xz,q.xz);
  float d=e*.75-h*1.25+n*(.5+h)-.12-(1.-uHeat)*.9; T=.80-h*.75+n*.6+clamp(d,0.,1.)*.4; return d;`}
 }
 uniform mat4 uM;
 void main(){
  vec3 ro=(uMI*vec4(cameraPosition,1.)).xyz, rdw=normalize(vW-cameraPosition), rd=mat3(uMI)*rdw;
  vec3 a=(uBc-uB-ro)/rd,b=(uBc+uB-ro)/rd,mn=min(a,b),mx=max(a,b); float t0=max(max(max(mn.x,mn.y),mn.z),.25),t1=min(min(mx.x,mx.y),mx.z);
  if(rdw.y<0.&&cameraPosition.y>0.)t1=min(t1,-cameraPosition.y/rdw.y); if(cameraPosition.y<0.&&rdw.y>0.)t0=max(t0,-cameraPosition.y/rdw.y);
  float sd=sceneDist(rdw); t1=min(t1,sd); if(t1<=t0)discard;
  float dt=(t1-t0)/uSteps, t=t0+dt*fract(ign(gl_FragCoord.xy)+uJit*7.236); vec3 L=vec3(0.); float Tr=1.; float tw=0.,wa=0.;
  vec3 sunL=normalize(SUN+vec3(0.,.35,0.));
  for(int i=0;i<64;i++){ if(float(i)>=uSteps||Tr<.02)break; vec3 p=ro+rd*t; float T,bil,rr; float d=map(p,T,bil,rr);
   if(d>0.){ float den=smoothstep(0.,.20,d)*uDens*smoothstep(.3,2.2,t); float al=1.-exp(-den*dt);
    vec3 e=flame(T); vec3 nn=normalize(p-uBc+1e-3); vec3 wn=nn;
    float ao=.25+.75*smoothstep(.25,.75,bil);
    vec3 smoke=(vec3(.050,.040,.085)+vec3(.34,.10,.09)*max(dot(wn,sunL)*.6+.4,0.)*.5)*ao*.55;
    smoke+=vec3(1.,.24,.045)*uHeat*uHeat*(.30*(1.-bil)+.10*max(-wn.y,0.));
    vec3 c=smoke*(1.-smoothstep(.2,.7,T))+e*uTint; L+=Tr*al*c; tw+=t*Tr*al; wa+=Tr*al; Tr*=1.-al; }
   t+=dt; }
  float A=1.-Tr; if(A<.002)discard; float k=hz(tw/max(wa,1e-4)); vec3 hc=skyColor(normalize(vec3(rdw.x,.03,rdw.z)))*.6;
  gl_FragColor=vec4(L*k+hc*(1.-k)*A,A); }`;
let CLEAR = false; // game: fire between lens and car thins out so the road stays readable
const volMat = (kind) => { const f = (CLEAR ? VOLF(kind).replace('smoothstep(.3,2.2,t)', 'smoothstep(3.5,10.,t)') : VOLF(kind)).replace('uniform mat4 uM;\n void main', ' void main').replace('uniform mat4 uMI;', 'uniform mat4 uMI,uM;'); const v = (x) => ({ value: x });
  return shader({ ...premult, side: THREE.BackSide, vertexShader: VOLV, fragmentShader: f, uniforms: { uM: v(new THREE.Matrix4()), uMI: v(new THREE.Matrix4()), uB: v(new THREE.Vector3(1, 1, 1)), uBc: v(new THREE.Vector3()), uSeed: v(new THREE.Vector3()), uTint: v(new THREE.Vector3(1, 1, 1)), uR: v(1), uHeat: v(1), uErode: v(0), uRoll: v(0), uPunch: v(0), uLen: v(9), uDens: v(1) } }); };

export function buildFX(engine, game = false) {
  CLEAR = game; U.uNoise.value = noiseTexture();
  const R = rng(777), volS = new THREE.Scene(), sparkS = new THREE.Scene(), solidG = new THREE.Group(), volG = new THREE.Group(); volS.add(volG);
  const cube = new THREE.BoxGeometry(1, 1, 1);

  /* ---- blast list: scheduled hits plus the great fireball built from overlapping lobes ---- */
  const B = EVENTS.map((e) => ({ ...e, big: false }));
  const big = [
    { s: 6.42, x: -9.5, d: FIRE_D - 4, R: 10.5 }, { s: 6.50, x: 10.0, d: FIRE_D - 2, R: 10.5 }, { s: 6.60, x: 0.2, d: FIRE_D - 3, R: 15 }, { s: 6.72, x: 2.5, d: FIRE_D - 3, R: 11.5, up: 12 }, { s: 6.86, x: -12.5, d: FIRE_D + 7, R: 8.6 }, { s: 6.96, x: 12.5, d: FIRE_D + 7, R: 8.0 },
  ].map((e) => ({ ...e, big: true }));
  const POOL = 9, all = game ? Array.from({ length: POOL }, () => ({ s: -1e6, x: 0, d: 0, R: 3, big: false })) : [...B, ...big];
  all.forEach((b) => { b.seed = new THREE.Vector3(R(), R(), R()); b.mesh = new THREE.Mesh(cube, volMat(0)); b.mesh.frustumCulled = false; volG.add(b.mesh); });
  const trail = new THREE.Mesh(cube, volMat(1)); trail.frustumCulled = false; volG.add(trail);
  // burning wreckage left on the verge
  const grounds = (game ? [] : [[-7.6, FIRE_D + 15.5, 2.0, 1.5], [7.4, FIRE_D + 17.5, 1.7, 1.25], [-8.0, FIRE_D + 24, 1.2, .9], [8.1, FIRE_D + 27, 1.1, .8], [-6.6, EVENTS[3].d, 2.2, 1.6], [5.8, EVENTS[1].d, 2, 1.3], [6.8, EVENTS[5].d, 2, 1.4]]).map(([x, d, w, h], i) => {
    const m = new THREE.Mesh(cube, volMat(2)); m.frustumCulled = false; volG.add(m); return { x, d, w, h, m, s: i < 4 ? 6.8 : [0, 0, 0, 0, EVENTS[3].s, EVENTS[1].s, EVENTS[5].s][i] + .15, seed: new THREE.Vector3(R(), R(), R()) }; });

  /* ---- puffs ---- */
  const P = []; let toP = (r) => P.push(r), toS = (r) => SP.push(r), toD = (k, d) => DB[k].push(d);
  const puff = (p, s, v, drag, s0, s1, life, heat, buoy, op, kind = 0) => toP([p[0], p[1], p[2], s, v[0], v[1], v[2], drag, s0, s1, life, R(), heat, buoy, op, kind]);
  /* ---- sparks ---- */
  const SP = []; const spark = (p, s, v, drag, life, w, heat, grav, curl = 0) => toS([p[0], p[1], p[2], s, v[0], v[1], v[2], drag, life, w, heat, R(), grav, curl]);
  /* ---- debris ---- */
  const DB = [[], [], [], []];
  const G = 13;
  const flight = (d, a) => { // CPU twin of the vertex-shader trajectory (first flight only), used to seed streamers
    const k = .35, f = (1 - Math.exp(-k * a)) / k; return [d.p[0] + d.v[0] * f, Math.max(.05, d.p[1] + d.v[1] * a - .5 * G * a * a), d.p[2] + d.v[2] * f]; };
  const sph = (up) => { const a = R() * 6.28318, y = lerp(up, 1, R()), r = Math.sqrt(Math.max(0, 1 - y * y)); return [Math.cos(a) * r, y, Math.sin(a) * r]; };
  const emitBlast = (b) => {
    const c = [b.x, .8, -b.d], k = b.big ? 1 : 1, nd = b.big ? 46 : 54;
    for (let i = 0; i < nd; i++) { const n = sph(.12), sp = R.range(7, 24) * (b.R < 3 ? .5 : .7 + b.R * .055), d = { p: [c[0] + n[0] * b.R * .15, .5 + R() * .8, c[2] + n[2] * b.R * .15], v: [n[0] * sp, n[1] * sp * .85, n[2] * sp - 6], s: b.s + R() * .04, size: R.range(.07, .30) * (R() < .14 ? 2.6 : 1), ax: sph(-1), w: R.range(-17, 17), hot: R() };
      const kind = R.pick([0, 0, 1, 1, 2, 3]), zl = c[2] + d.v[2] * 2, xl = c[0] + d.v[0] * 2; if (kind === 1) d.size *= .55;
      // keep heavy pieces off the car's line and off the last camera
      const xm = c[0] + d.v[0] * 1.1; if (!(b.big && d.v[2] < -1 && Math.min(Math.abs(xl), Math.abs(xm)) < 7)) toD(kind, d);
      if (i < (b.big ? 7 : 13)) { const m = 15, len = R.range(.55, 1.15), th = (d.size * 1.2 + .14) * Math.min(1, .35 + b.R * .13); for (let j = 0; j < m; j++) { const a = (j + R() * .6) / m * len, p = flight(d, a); puff(p, d.s + a, [d.v[0] * .10 + R.range(-.5, .5), .8 + R.range(-.3, .6), d.v[2] * .10 + R.range(-.5, .5)], 1.5, th, th * R.range(3.2, 5.2), R.range(.7, 1.25), 1.25 - a * .35, .7, .62, 1); } } }
    for (let i = 0; i < (b.big ? 0 : 26); i++) { const a = i / 26 * 6.28318 + R() * .2, v = R.range(15, 25) * (b.R < 3 ? .25 : .5 + b.R * .06); puff([c[0], .35, c[2]], b.s + .02, [Math.cos(a) * v, R.range(.3, 1.8), Math.sin(a) * v], 3.6, .7 * Math.min(1, b.R / 4), R.range(2.2, 3.8) * (b.R < 3 ? .25 : .6 + b.R * .05), R.range(1.1, 1.9), .25, .35, .26, 2); }
    for (let i = 0; i < 24; i++) { const n = sph(.25), v = R.range(9, 23) * (b.R < 3 ? .22 : .55 + b.R * .06); puff([c[0], 1.2, c[2]], b.s + R() * .05, [n[0] * v, n[1] * v, n[2] * v], 2.6, .5 * Math.min(1, b.R / 4), R.range(1.4, 2.8) * (b.R < 3 ? .32 : .5 + b.R * .06), R.range(.45, .9), 1.45, 1.6, .75, 1); }
    const ns = b.big ? 750 : 620; for (let i = 0; i < ns; i++) { const n = sph(-.02), q = R(), v = lerp(10, 58, q * q) * (.6 + b.R * .05); spark([c[0], .9, c[2]], b.s + R() * R() * .16, [n[0] * v, n[1] * v * .8, n[2] * v], R.range(1.1, 2.6), b.big ? R.range(.35, 1.15) : R.range(.45, 1.7), R.range(.010, .026), R.range(.8, 1.5), R.range(6, 12), R() < .3 ? R.range(.3, 1.2) : 0); }
  }
  if (!game) all.forEach(emitBlast);
  // tyre spray, and smoke/flame shed after the fire
  const cp = {}, wp = new THREE.Vector3();
  if (!game) for (let s = -.6, i = 0; s < 9; s += 1 / 120, i++) { carPose(s, cp); const v = speed(s); for (const sd of [-1, 1]) { wp.set(sd * .82, .12, 1.72).applyMatrix4(cp.mat); puff([wp.x + R.range(-.12, .12), wp.y, wp.z], s, [sd * R.range(.2, 1.7), R.range(.7, 2.6), -v * R.range(.30, .55)], 2.4, .10, R.range(.55, 1.15), R.range(.28, .55), 0, .2, .085, 3); }
    if (s > 7.72) { for (let j = 0; j < 3; j++) { wp.set(R.range(-.9, .9), R.range(.45, 1.1), R.range(.4, 2.2)).applyMatrix4(cp.mat); puff([wp.x, wp.y, wp.z], s, [R.range(-1, 1), R.range(.5, 2.4), -v * R.range(.45, .7)], 2.2, R.range(.10, .22), R.range(.5, 1.1), R.range(.16, .40), 1.3, 2.5, .62, 1); }
      if (i % 2 === 0) { wp.set(R.range(-.7, .7), 1.0, 2.0).applyMatrix4(cp.mat); puff([wp.x, wp.y, wp.z], s, [R.range(-.8, .8), R.range(1.2, 2.6), -v * .35], 1.6, .35, R.range(1.5, 2.6), R.range(.7, 1.3), .35, 1.6, .26, 0); } } }
  if (!game) for (let i = 0; i < 3400; i++) { const s = 7.66 + R() * 1.2, v = speed(s); carPose(s, cp); wp.set(R.range(-1, 1), R.range(.15, 1.1), R.range(-1.6, 2.3)).applyMatrix4(cp.mat); const n = sph(-.4), q = R.range(1, 9); spark([wp.x, wp.y, wp.z], s, [n[0] * q, n[1] * q * .8 + 1.4, -v * R.range(.35, .92) + n[2] * q], R.range(1.2, 3.2), R.range(.14, .75), R.range(.006, .015), R.range(.8, 1.5), R.range(2, 9), R.range(0, 1.4)); }
  // floating embers around the last camera, and ash through the final frames
  if (!game) for (let i = 0; i < 420; i++) spark([R.range(-10, 10), R.range(.1, 8), -FIRE_D - R.range(8, 38)], 7.2 + R() * .8, [R.range(-1.2, 1.2), R.range(.2, 2.2), R.range(-3, 0)], .5, R.range(1.2, 3), .004 + .013 * R() ** 3, R.range(.3, 1.0), -.6, R.range(.5, 1.8));

  // Game mode: the same buffers become ring pools that are written as things happen.
  const NP = 2400, NS = 7000, ND = 170, none = -1e6;
  if (game) { for (const k of [0, 1]) for (let i = 0; i < NP; i++) puff([0, 0, 0], none, [0, 0, 0], 1, 1, 1, 1, 0, 0, 0, k); for (let i = 0; i < NS; i++) spark([0, 0, 0], none, [0, 0, 0], 1, 1, .01, 1, 1); DB.forEach((l) => { for (let i = 0; i < ND; i++) l.push({ p: [0, 0, 0], v: [0, 0, 0], s: none, size: .1, ax: [0, 1, 0], w: 0, hot: 0 }); }); }
  const inst = (base, rows, names) => { const g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const k in base.attributes) g.setAttribute(k, base.attributes[k]); let o = 0; for (const [nm, sz] of names) { const a = new Float32Array(rows.length * sz); rows.forEach((r, i) => { for (let j = 0; j < sz; j++) a[i * sz + j] = r[o + j]; }); g.setAttribute(nm, new THREE.InstancedBufferAttribute(a, sz)); o += sz; } g.instanceCount = rows.length; return g; };
  const quad = new THREE.PlaneGeometry(2, 2);
  P.sort((a, b) => (a[15] === 1) - (b[15] === 1)); // smoke, dust and spray under flame
  const puffM = new THREE.Mesh(inst(quad, P, [['iA', 4], ['iB', 4], ['iC', 4], ['iD', 4]]), shader({ ...premult, side: THREE.DoubleSide,
    vertexShader: /* glsl */`attribute vec4 iA,iB,iC,iD; uniform float uTime; varying vec2 vP; varying vec4 vC,vD; varying float vA; varying vec3 vW;
     void main(){ float a=uTime-iA.w, k=a/iC.z; if(a<0.||k>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
      float f=(1.-exp(-iB.w*a))/iB.w; vec3 c=iA.xyz+iB.xyz*f+vec3(0.,iD.y*a,0.); float s=mix(iC.x,iC.y,1.-pow(1.-k,2.2)); c.y=max(c.y,s*.35);
      vec3 v=(viewMatrix*vec4(iB.xyz*exp(-iB.w*a),0.)).xyz; float sp=length(v.xy); vec2 d=sp>.01?v.xy/sp:vec2(1.,0.); float st=1.+min(sp*.045,.9)*(iD.w==1.?1.:.35); float an=iC.w*6.283; vec2 q=position.xy; 
      vec2 o=d*q.x*st+vec2(-d.y,d.x)*q.y; vec4 mv=viewMatrix*vec4(c,1.); mv.xy+=o*s; vW=(vec4(c,1.)).xyz; vP=q; vC=iC; vD=iD; vA=k; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: FX + (game ? '#define NEARF smoothstep(3.5,9.,dc)\n' : '#define NEARF smoothstep(.5,2.2,dc)\n') + /* glsl */`varying vec2 vP; varying vec4 vC,vD; varying float vA; varying vec3 vW;
     void main(){ float r=length(vP); if(r>1.)discard; vec3 v=vW-cameraPosition; float dc=length(v); float sd=sceneDist(v/dc); float soft=smoothstep(0.,max(.35*mix(vC.x,vC.y,vA),.05),sd-dc+.12)*NEARF;
      float an=vC.w*6.283; vec2 q=mat2(cos(an),-sin(an),sin(an),cos(an))*vP; vec3 u=vec3(q*.30,vC.w*7.+vA*.22); vec4 a=texture(uNoise,u); vec4 b=texture(uNoise,u*2.4+(a.rab-.5)*.28);
      float n=(a.g-.45)*.9+(b.g-.45)*.75+(a.r-.5)*.5; float d=1.-r*1.55+n*1.75-vA*1.15-.05; d=min(d,(1.-r)*2.5); float al=smoothstep(0.,.60,d)*vD.z*soft*(1.-smoothstep(.6,1.,vA))*smoothstep(0.,.05,vA+.02); if(al<.003)discard;
      float T=vD.x*(1.-vA*1.25)*.85-.22+(.48-b.g)*.9+d*.35; vec3 e=flame(T)*step(.01,vD.x);
      vec3 nn=normalize(vec3(vP+(a.ra-.5),.6)); vec3 amb=vec3(.055,.045,.09)+vec3(.20,.07,.07)*(.5+.5*nn.y);
      if(vD.w==3.){ amb=vec3(.42,.36,.55); vec3 l=(uCarInv*vec4(vW,1.)).xyz; amb+=vec3(1.5,.05,.06)*exp(-max(l.z-2.2,0.)*.8)*.8; }
      vec3 c=amb*.8+.035*min(blast(vW,vec3(0.,1.,0.),2.),vec3(14.))*vec3(1.,.55,.38); c=c*(1.-smoothstep(.2,.7,T)*step(.01,vD.x))+e*.85; float k=hz(dc); gl_FragColor=vec4(c*al*k,al); }`,
  })); puffM.frustumCulled = false; puffM.renderOrder = 20; volS.add(puffM);

  const sparkM = new THREE.Mesh(inst(new THREE.PlaneGeometry(1, 2), SP, [['iA', 4], ['iB', 4], ['iC', 4], ['iG', 2]]), shader({ ...additive, side: THREE.DoubleSide,
    vertexShader: /* glsl */`attribute vec4 iA,iB,iC; attribute vec2 iG; uniform float uTime,uDt,uPass,uSub; varying float vG; uniform mat4 uVP1; uniform vec2 uRes; varying vec2 vP; varying float vK,vH,vW1; varying vec3 vW;
     vec3 at(float a){ float f=(1.-exp(-iB.w*a))/iB.w; vec3 p=iA.xyz+iB.xyz*f; p.y-=iG.x*(a-f)/max(iB.w,.01); float s=iC.w*40.; p+=iG.y*vec3(sin(a*5.+s)+.5*sin(a*11.+s*2.),.6*sin(a*7.+s*3.),cos(a*6.+s*1.7))*a*.35; p.y=p.y<.02?.02+abs(p.y)*.28:p.y; return p; }
     void main(){ float a=uTime-iA.w,k=a/iC.x; if(a<=0.||k>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
      vec3 h=at(a),t=at(max(a-(uPass<.5?.0022:.009),0.)); vec4 ch=viewMatrix*vec4(h,1.),ct=viewMatrix*vec4(t,1.); if(ch.z>-.15||ct.z>-.15){gl_Position=vec4(2.,2.,2.,1.);return;}
      vec4 ph=projectionMatrix*ch,pt=projectionMatrix*ct; if(uPass<.5){ vec4 p1=uVP1*vec4(at(a+uDt),1.); if(p1.w>.15)ph=p1; } vec2 asp=vec2(uRes.x/uRes.y,1.); vec2 d=(ph.xy/ph.w-pt.xy/pt.w)*asp; float L=length(d); d=L>1e-5?d/L:vec2(0.,1.); vec2 n=vec2(-d.y,d.x);
      float w=iC.y*projectionMatrix[1][1]/ph.w, mw=1.6/uRes.y; vW1=min(1.,w/mw); w=max(w,mw); float seg=length((ph.xy/ph.w-(projectionMatrix*viewMatrix*vec4(at(a),1.)).xy/ch.z/-1.)*asp); vG=uPass<.5?1.+(uSub-1.)*seg/(seg+1.5*w):1.; float y=position.y*.5+.5; vec4 p=mix(pt,ph,y); p.xy+=(n*position.x*2.*w+d*(position.y)*w*1.0)/asp*p.w;
      vP=vec2(position.x*2.,position.y); vK=k; vH=iC.z*(.75+.25*sin(a*50.+iC.w*90.)); vW=mix(t,h,y); gl_Position=p; }`,
    fragmentShader: FX + /* glsl */`varying vec2 vP; varying float vK,vH,vW1,vG; varying vec3 vW; void main(){ float dc=distance(vW,cameraPosition); if(sceneDist((vW-cameraPosition)/dc)<dc-.02)discard; float m=(1.-vP.x*vP.x)*smoothstep(-1.,-.6,vP.y)*(1.-smoothstep(.7,1.,vP.y)); float T=vH*(1.-vK*.75); vec3 c=mix(vec3(1.,.16,.02),vec3(1.,.72,.34),smoothstep(.35,1.1,T))*(1.+4.6*T*T)*vG*smoothstep(1.2,4.5,dc); gl_FragColor=vec4(c*m*vW1*(1.-vK*vK)*hz(dc),0.); }`,
  })); sparkM.frustumCulled = false; sparkS.add(sparkM);

  /* debris meshes */
  const jag = (g, k) => { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, h = (x, y, z, s) => { const v = Math.sin(x * 91.7 + y * 47.3 + z * 73.1 + s * 13.7) * 43758.5; return v - Math.floor(v) - .5; }; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x + h(x, y, z, 1) * k, y + h(x, y, z, 2) * k, z + h(x, y, z, 3) * k); } g.computeVertexNormals(); g.deleteAttribute('uv'); return g; };
  const shapes = [jag(new THREE.BoxGeometry(2.2, .10, 1.5, 4, 1, 3), .34), jag(new THREE.IcosahedronGeometry(.9, 1), .55), jag(new THREE.BoxGeometry(.16, .16, 3.4, 1, 1, 4), .16), jag(new THREE.TetrahedronGeometry(1.1, 1), .6)];
  const debM = [];
  shapes.forEach((g, i) => { const rows = DB[i].map((d) => [...d.p, d.s, ...d.v, d.size, ...d.ax, d.w, d.hot, i]); const m = new THREE.Mesh(inst(g, rows, [['iA', 4], ['iB', 4], ['iR', 4], ['iS', 2]]), shader({ side: THREE.DoubleSide,
    vertexShader: /* glsl */`attribute vec4 iA,iB,iR; attribute vec2 iS; uniform float uTime; varying vec3 vW,vN,vO; varying float vA,vH; const float g=13.;
     vec3 rot(vec3 v,vec3 k,float a){return v*cos(a)+cross(k,v)*sin(a)+k*dot(k,v)*(1.-cos(a));}
     void main(){ float a=uTime-iA.w; if(a<0.||a>3.){gl_Position=vec4(2.,2.,2.,1.);return;} float vy=iB.y,y0=iA.y; float t0=(vy+sqrt(vy*vy+2.*g*y0))/g, y; float f=(1.-exp(-.35*a))/.35;
      if(a<t0)y=y0+vy*a-.5*g*a*a; else { float v1=(g*t0-vy)*.36,b=a-t0,t1=2.*v1/g; if(b<t1)y=v1*b-.5*g*b*b; else { float v2=v1*.36; b-=t1; float t2=2.*v2/g; y=b<t2?v2*b-.5*g*b*b:0.; } f=(1.-exp(-.35*t0))/.35+(1.-exp(-2.2*(a-t0)))/2.2*.6; }
      vec3 c=iA.xyz+iB.xyz*f; c.y=y+iB.w*.4; float an=iR.w*(1.-exp(-.55*a))/.55; vec3 p=rot(position*iB.w,iR.xyz,an); vN=rot(normal,iR.xyz,an); vO=position; vW=c+p; vA=a; vH=iS.x; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    fragmentShader: GLSL + /* glsl */`varying vec3 vW,vN,vO; varying float vA,vH; void main(){ vec3 n=normalize(vN); if(!gl_FrontFacing)n=-n; vec3 v=normalize(vW-cameraPosition),r=reflect(v,n); r.y=abs(r.y); vec3 b=mix(vec3(.05,.05,.058),vec3(.10,.085,.075),h11(vH*91.)); vec3 c=b*(vec3(.4,.3,.65)*(.6+.4*n.y)+blast(vW,n,.15)*2.4)+skyColor(r)*.07; float ed=1.-abs(2.*fbm(vO.xy*4.+vO.z*3.1+vH*30.)-1.); float ht=step(.45,vH)*exp(-vA*1.3); c*=.7+.6*fbm(vO.xz*9.+vO.y*7.); c+=vec3(1.,.20,.02)*pow(ed,9.)*ht*3.2; gl_FragColor=vec4(haze(c,vW),1.); }`,
  })); m.frustumCulled = false; solidG.add(m); debM.push(m); });

  /* volumetric air */
  const fogQ = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader({ ...premult, depthTest: false, uniforms: { uIVP: { value: new THREE.Matrix4() }, uFogK: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: FX + /* glsl */`uniform mat4 uIVP; uniform float uLamp; varying vec2 vUv; 
     vec3 neon(vec3 p){ float c=floor(p.z/46.); float f=smoothstep(.2,.8,fract(p.z/46.)); vec3 a=.5+.5*cos(6.283*(h11(c+3.)+vec3(0.,.36,.62))), b=.5+.5*cos(6.283*(h11(c+4.)+vec3(0.,.36,.62))); a.g*=.45; b.g*=.45; return mix(a,b,f)*exp(-max(20.-abs(p.x),0.)*.10); }
     void main(){ vec4 w=uIVP*vec4(vUv*2.-1.,1.,1.); vec3 rd=normalize(w.xyz/w.w-cameraPosition); float mt=min(sceneDist(rd),190.); if(rd.y<0.)mt=min(mt,-cameraPosition.y/rd.y); const int N=18; float j=fract(ign(gl_FragCoord.xy)+uJit*7.236); vec3 L=vec3(0.); float Tr=1.,pt=0.;
      for(int i=0;i<N;i++){ float u=(float(i)+j)/float(N); float t=mt*u*u; float dt=mt*2.*u/float(N); vec3 p=cameraPosition+rd*t; float n=texture(uNoise,p*vec3(.021,.045,.021)+vec3(uTime*.012,0.,uTime*.02)).r; float n2=texture(uNoise,p*vec3(.07,.13,.07)+vec3(0.,uTime*.02,0.)).r;
       float d=.0032+.030*exp(-max(p.y,0.)/2.6)*smoothstep(.30,.75,n*.65+n2*.35)+.005*exp(-p.y/16.)*n; float al=1.-exp(-d*dt);
       vec3 s=vec3(.075,.045,.13)+neon(p)*.16*exp(-p.y/28.)+vec3(.9,.28,.14)*.16*pow(max(dot(rd,normalize(SUN)),0.),4.);
       for(int k=0;k<MAXL;k++){ if(uLCol[k].x<=0.)continue; vec3 l=uLPos[k].xyz-p; s+=uLCol[k]*.045/(dot(l,l)+uLPos[k].w*uLPos[k].w*1.5+6.); }
       vec3 c=(uCarInv*vec4(p,1.)).xyz; float f=-c.z-2.; if(f>0.&&f<45.){ float cw=.5+f*.17; float yy=(c.y-.5+f*.012)/(.35+f*.10); for(int q=-1;q<=1;q+=2){float xx=(c.x-float(q)*.66)/cw; s+=vec3(.7,.88,1.)*exp(-(xx*xx+yy*yy)*1.8)*exp(-f/13.)*uLamp*1.5/(.5+f*.10);} }
       float b=c.z-2.; if(b>0.&&b<9.)s+=uLamp*vec3(1.,.03,.04)*exp(-b*.7)*exp(-(c.x*c.x*.7+(c.y-.65)*(c.y-.65)*2.))*1.3;
       L+=Tr*al*s; Tr*=1.-al; }
      gl_FragColor=vec4(L,1.-Tr); }` }));
  const fogS = new THREE.Scene(); fogQ.frustumCulled = false; fogS.add(fogQ);

  const tmpI = new THREE.Matrix4(); let on = true, first = true;
  const api = {
    lights: [], events: all,
    update(p, stage) {
      on = stage > 2; solidG.visible = volG.visible = puffM.visible = sparkM.visible = on; const s = p.s, LL = []; api.lights = LL;
      if (on) {
        for (const b of all) {
          const a = s - b.s, m = b.mesh, u = m.material.uniforms, life = b.big ? 9 : 2.6; m.visible = a > 0 && a < life; if (!m.visible) continue;
          const g = 1 - Math.exp(-a * (b.big ? 5.2 : 7.5)), r = b.R * (.16 + .84 * g) * (1 + .07 * a), y = r * .42 + (b.big ? 1.0 : 1.5) * a + (b.up || 0) * g; u.uR.value = r;
          u.uM.value.makeTranslation(b.x, y, -b.d + (b.big ? 0 : 0)); u.uMI.value.copy(u.uM.value).invert(); u.uB.value.setScalar(r * 1.5); u.uBc.value.set(0, 0, 0); u.uSeed.value.copy(b.seed); u.uDens.value = 11 / r;
          u.uHeat.value = b.big ? 1.65 - .67 * smooth(.02, .6, a) - .06 * smooth(1.2, 1.7, a) + .03 * fbm1(s * 6, b.x) : lerp(1.7, .92, smooth(0, .24, a)) * lerp(1, .38, smooth(.3, 1.3, a));
          u.uErode.value = b.big ? 0 : .9 * smooth(.7, 2.6, a) - .12 * (1 - smooth(0, .15, a)); u.uRoll.value = a * (b.big ? 1.9 : 2.3); u.uPunch.value = b.big ? 1 : 0; u.uTint.value.setScalar(b.big ? .92 : 1);
          const fl = 1 + .22 * fbm1(s * 17, b.x + 40); const I = b.big ? b.R * 34 * g * fl : b.R * b.R * (30 * Math.exp(-a * 9) + 13 * Math.exp(-a * 2.1) * fl) * smooth(0, .02, a);
          LL.push({ pos: new THREE.Vector3(b.x, Math.max(1.5, y * .8), -b.d), r: r * .55, i: I, col: [1, lerp(.42, .62, Math.exp(-a * 7)), lerp(.11, .34, Math.exp(-a * 7))] });
        }
        const bn = p.burn ?? burn(s), tu = trail.material.uniforms; trail.visible = bn > .01; if (trail.visible) { tu.uM.value.copy(p.car.mat); tu.uMI.value.copy(p.car.mat).invert(); const len = lerp(7.5, 10.5, smooth(7.8, 8.3, s)); tu.uLen.value = len; tu.uB.value.set(2.1, 1.75, (len + 4.6) / 2); tu.uBc.value.set(0, 1.75, (len + 4.6) / 2 - 2.6); tu.uHeat.value = bn; tu.uRoll.value = (p.flow ?? dist(s)) * .42; tu.uDens.value = 3.6; tu.uSeed.value.set(.3, .1, .7); tu.uTint.value.setScalar(.9);
          const q = new THREE.Vector3(0, 1.25, 2.7).applyMatrix4(p.car.mat); LL.push({ pos: q, r: .9, i: 42 * bn * (1 + .3 * fbm1(s * 40, 9)), col: [1, .42, .12] }); }
        for (const g of grounds) { const a = s - g.s; g.m.visible = a > 0 && a < 4; if (!g.m.visible) continue; const u = g.m.material.uniforms; u.uM.value.makeTranslation(g.x, 0, -g.d); u.uMI.value.copy(u.uM.value).invert(); u.uB.value.set(g.w, g.h, g.w); u.uBc.value.set(0, g.h, 0); u.uHeat.value = smooth(0, .3, a) * .95; u.uDens.value = 2.6; u.uSeed.value.copy(g.seed); }
      }
      if (p.lights) LL.push(...p.lights);
      const cp = p.cam.pos, w = (l) => l.i / (Math.min(l.pos.distanceToSquared(cp), l.pos.distanceToSquared(p.car.pos)) + 60); LL.sort((a, b) => w(b) - w(a));
      for (let i = 0; i < MAXL; i++) { const l = LL[i]; if (l) { U.uLPos.value[i].set(l.pos.x, l.pos.y, l.pos.z, l.r); U.uLCol.value[i].set(l.col[0] * l.i, l.col[1] * l.i, l.col[2] * l.i); } else U.uLCol.value[i].set(0, 0, 0); }
      const cam = p.cam.pos; all.forEach((b) => { b.mesh.renderOrder = -Math.hypot(b.x - cam.x, -b.d - cam.z); }); trail.renderOrder = -Math.hypot(p.car.pos.x - cam.x, p.car.pos.z + 2 - cam.z); grounds.forEach((g) => { g.m.renderOrder = -Math.hypot(g.x - cam.x, -g.d - cam.z); });
    },
    mount(scene, v) { if (first) { scene.add(solidG); first = false; } if (v) scene.add(volG); else volS.add(volG); trail.visible = trail.visible && !v; },
    render(r, cam, which) { if (!on) return; if (which !== 'sparks') r.render(volS, cam); if (which !== 'vol') r.render(sparkS, cam); },
    fog(post, cam) { fogQ.material.uniforms.uIVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert(); post.r.render(fogS, cam); },
  };
  if (game) {
    const ring = (mesh, names, lo, n) => ({ g: mesh.geometry, names, lo, n, i: 0 }), pn = [['iA', 4], ['iB', 4], ['iC', 4], ['iD', 4]], sn = [['iA', 4], ['iB', 4], ['iC', 4], ['iG', 2]], dn = [['iA', 4], ['iB', 4], ['iR', 4], ['iS', 2]];
    const put = (r, row) => { const k = r.lo + r.i; r.i = (r.i + 1) % r.n; let o = 0; for (const [nm, sz] of r.names) { const a = r.g.attributes[nm]; for (let j = 0; j < sz; j++) a.array[k * sz + j] = row[o + j]; o += sz; a.lo = Math.min(a.lo ?? 1e9, k); a.hi = Math.max(a.hi ?? -1, k); } };
    const rp = [ring(puffM, pn, 0, NP), ring(puffM, pn, NP, NP)], rs = ring(sparkM, sn, 0, NS), rd = debM.map((m) => ring(m, dn, 0, ND));
    [...rp, rs, ...rd].forEach((r) => r.names.forEach(([n]) => r.g.attributes[n].setUsage(THREE.DynamicDrawUsage)));
    toP = (r) => put(rp[r[15] === 1 ? 1 : 0], r); toS = (r) => put(rs, r); toD = (k, d) => put(rd[k], [...d.p, d.s, ...d.v, d.size, ...d.ax, d.w, d.hot, k]);
    let pi = 0;
    Object.assign(api, { puff, spark,
      blast(x, z, r, s) { const b = all[pi]; pi = (pi + 1) % POOL; Object.assign(b, { x, d: -z, R: r, s }); b.seed.set(R(), R(), R()); emitBlast(b); },
      flush() { for (const r of [rp[0], rs, ...rd]) for (const [n, sz] of r.names) { const a = r.g.attributes[n]; if (a.hi >= 0) { a.clearUpdateRanges(); a.addUpdateRange(a.lo * sz, (a.hi - a.lo + 1) * sz); a.needsUpdate = true; a.lo = 1e9; a.hi = -1; } } },
      shift(dz) { all.forEach((b) => { b.d -= dz; }); for (const r of [rp[0], rs, ...rd]) { const a = r.g.attributes.iA; for (let i = 2; i < a.array.length; i += 4) a.array[i] += dz; a.lo = 0; a.hi = a.count - 1; } },
      clear() { all.forEach((b) => { b.s = none; }); for (const r of [rp[0], rs, ...rd]) { const a = r.g.attributes.iA; for (let i = 3; i < a.array.length; i += 4) a.array[i] = none; a.lo = 0; a.hi = a.count - 1; } } });
  }
  return api;
}
