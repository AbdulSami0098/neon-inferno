// Original sports car. The body is an implicit surface sculpted from design curves
// (plan, side profile, fender crowns, boolean intakes and arches), meshed with
// surface nets and shaded with analytic normals. No imported model.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { spline, clamp, smooth } from './util.js';

export const AXF = -1.36, AXR = 1.36, RF = 0.355, RR = 0.375, TRACKF = 0.83, TRACKR = 0.82;

const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };
const smin = (a, b, k) => -smax(-a, -b, k);
const rbox = (x, y, z, hx, hy, hz, r) => {
  const a = Math.abs(x) - hx + r, b = Math.abs(y) - hy + r, c = Math.abs(z) - hz + r;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r;
};
const G = (x, s) => Math.exp(-(x * x) / (s * s));

const deck = spline([[-2.32, 0.40], [-2.1, 0.50], [-1.75, 0.585], [-1.3, 0.665], [-0.8, 0.745], [-0.3, 0.80], [0.5, 0.83], [1.2, 0.86], [1.7, 0.865], [2.05, 0.885], [2.3, 0.93]]);
const plan = spline([[-2.32, 0.80], [-2.0, 0.90], [-1.36, 0.965], [-0.7, 0.93], [0.0, 0.905], [0.6, 0.94], [1.36, 1.0], [1.9, 0.975], [2.3, 0.90]]);
const roof = spline([[-1.05, 0.66], [-0.75, 0.80], [-0.35, 0.965], [0.0, 1.065], [0.3, 1.105], [0.6, 1.09], [1.0, 1.02], [1.5, 0.915], [2.0, 0.82]]);
const roofW = spline([[-1.05, 0.56], [-0.5, 0.66], [0.2, 0.68], [0.8, 0.62], [1.4, 0.48], [2.0, 0.34]]);

function hull(x, y, z) {
  const W0 = plan(z);
  let top = deck(z) - 0.05 * (x / 0.9) ** 2;
  top += 0.185 * G(z + 1.33, 0.56) * G(Math.min(x - 0.76, 0), 0.23);
  top += 0.095 * G(z - 1.34, 0.62) * G(Math.min(x - 0.80, 0), 0.24);
  top -= 0.03 * G(x - 0.3, 0.16) * smooth(-2.1, -1.5, z) * (1 - smooth(-1.0, -0.6, z)); // hood channels
  let w = W0;
  w -= 0.085 * clamp((0.40 - y) / 0.28) ** 1.6;
  w -= 0.17 * clamp((y - 0.62) / 0.34) ** 2;
  const scoop = smooth(-0.85, 0.55, z) * (1 - smooth(0.78, 1.0, z));
  w -= 0.105 * scoop * G(y - 0.42 - 0.05 * z, 0.13);          // concave door
  w += 0.026 * G(y - (0.615 + 0.035 * z), 0.035) * smooth(-1.0, 0.0, z); // shoulder crease
  const df = Math.hypot(z - AXF, y - RF), dr = Math.hypot(z - AXR, y - RR);
  w += 0.022 * G(df - 0.425, 0.045) + 0.026 * G(dr - 0.44, 0.045);  // arch lips
  const xn = x / 0.95;
  const zf = -2.32 + 0.34 * Math.pow(xn, 2.6) + 0.30 * clamp((0.40 - y) / 0.28) ** 1.3;
  const zr = 2.26 - 0.13 * Math.pow(xn, 3) - 0.20 * clamp((0.52 - y) / 0.36) - 0.05 * smooth(0.60, 0.64, y) * (1 - smooth(0.755, 0.79, y));
  let f = smax((y - top) * 0.97, x - w, 0.10);
  f = smax(f, (zf - z) * 0.85, 0.10);
  f = smax(f, z - zr, 0.05);
  f = smax(f, 0.135 - y, 0.05);
  return f;
}
function cuts(x, y, z) {
  let c = 9;
  const cyl = (za, yc, r, xi) => Math.max(Math.hypot(z - za, y - yc) - r, xi - x);
  c = Math.min(c, cyl(AXF, RF + 0.005, 0.392, 0.56), cyl(AXR, RR + 0.005, 0.412, 0.54));
  { // front corner intakes, raked
    const yy = y - 0.285 - (x - 0.58) * 0.22;
    c = Math.min(c, rbox(x - 0.60, yy, z + 2.12, 0.20, 0.062, 0.30, 0.03));
  }
  c = Math.min(c, rbox(x, y - 0.235, z + 2.15, 0.30, 0.036, 0.34, 0.02));
  c = Math.min(c, rbox(x - 0.33 - (z + 1.2) * 0.18, y - 0.70, z + 1.17, 0.085, 0.085, 0.17, 0.03)); // hood vents
  { // side intake
    const zz = z - 0.80 + (y - 0.5) * 0.55;
    c = Math.min(c, rbox(x - 0.93, y - 0.50, zz, 0.15, 0.115, 0.105, 0.04));
  }
  c = Math.min(c, rbox(x, y - 0.20, z - 2.2, 0.60, 0.13, 0.42, 0.03));   // diffuser tunnel
  c = Math.min(c, rbox(x - 0.33, y - 0.515, z - 2.2, 0.40, 0.045, 0.16, 0.02)); // rear grille
  return c;
}
const bodyF = (x, y, z) => { x = Math.abs(x); return smax(hull(x, y, z), -cuts(x, y, z), 0.022); };
const canopyF = (x, y, z) => {
  x = Math.abs(x);
  const w = roofW(z) * (1 - 0.36 * clamp((y - 0.72) / 0.36, -0.3, 1.3));
  let f = smax((y - (roof(z) - 0.09 * (x / 0.5) ** 2)) * 0.9, x - w, 0.13);
  f = smax(f, 0.60 - y, 0.02);
  return smax(f, z - 2.02, 0.04);
};
const trimF = (x, y, z) => {
  x = Math.abs(x);
  const zf = -2.20 + 0.34 * Math.pow(x / 0.97, 2.6);
  let f = Math.max(rbox(x, y - 0.115, z + 1.98, 0.93, 0.013, 0.46, 0.01), zf - z);          // splitter
  f = Math.min(f, rbox(x - 0.90 - 0.02 * z, y - 0.125, z - 0.0, 0.065, 0.016, 0.98, 0.012)); // sills
  f = Math.min(f, rbox(x - 0.965, y - 0.17, z - 0.80, 0.012, 0.055, 0.14, 0.01));            // sill winglet
  for (const fx of [0.0, 0.2, 0.4]) f = Math.min(f, rbox(x - fx, y - 0.21, z - 2.05, 0.009, 0.09, 0.2, 0.006)); // diffuser fins
  f = Math.min(f, rbox(x, y - 0.33 + (z - 2.0) * -0.2, z - 1.95, 0.6, 0.012, 0.22, 0.008));
  // camera mirrors
  const mx = x - 0.90, my = y - 0.875, mz = z + 0.36;
  const pod = (Math.hypot(mx / 0.085, my / 0.032, mz / 0.10) - 1) * 0.032;
  const arm = rbox(x - 0.78, y - 0.845 - (x - 0.78) * 0.2, z + 0.34, 0.12, 0.009, 0.03, 0.008);
  f = Math.min(f, smin(pod, arm, 0.03));
  return f;
};

function surfaceNets(F, lo, hi, h) {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
  const V = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) V[id(i, j, k)] = F(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const vi = new Int32Array(nx * ny * nz).fill(-1), P = [], N = [], I = [];
  const c = new Float64Array(8), e = h * 0.45;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0;
    for (let q = 0; q < 8; q++) { c[q] = V[id(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]; if (c[q] < 0) m |= 1 << q; }
    if (m === 0 || m === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let a = 0; a < 8; a++) for (let ax = 0; ax < 3; ax++) {
      const b = a | (1 << ax); if (b === a) continue;
      if ((c[a] < 0) === (c[b] < 0)) continue;
      const t = c[a] / (c[a] - c[b]);
      sx += (a & 1) + (ax === 0 ? t : 0); sy += ((a >> 1) & 1) + (ax === 1 ? t : 0); sz += (a >> 2) + (ax === 2 ? t : 0); n++;
    }
    let x = lo[0] + (i + sx / n) * h, y = lo[1] + (j + sy / n) * h, z = lo[2] + (k + sz / n) * h, gx, gy, gz;
    for (let it = 0; it < 2; it++) {
      gx = (F(x + e, y, z) - F(x - e, y, z)) / (2 * e); gy = (F(x, y + e, z) - F(x, y - e, z)) / (2 * e); gz = (F(x, y, z + e) - F(x, y, z - e)) / (2 * e);
      const g2 = gx * gx + gy * gy + gz * gz + 1e-9, s = clamp(F(x, y, z) / g2, -h * 0.5, h * 0.5);
      if (it === 0) { x -= gx * s; y -= gy * s; z -= gz * s; }
    }
    const L = Math.hypot(gx, gy, gz) || 1;
    vi[id(i, j, k)] = P.length / 3; P.push(x, y, z); N.push(gx / L, gy / L, gz / L);
  }
  const quad = (a, b, c2, d, flip) => { if (flip) I.push(a, c2, b, b, c2, d); else I.push(a, b, c2, b, d, c2); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = V[id(i, j, k)] < 0;
    if (s !== V[id(i + 1, j, k)] < 0) quad(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j - 1, k)], vi[id(i, j, k)], !s);
    if (s !== V[id(i, j + 1, k)] < 0) quad(vi[id(i - 1, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k - 1)], vi[id(i, j, k)], !s);
    if (s !== V[id(i, j, k + 1)] < 0) quad(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i - 1, j, k)], vi[id(i, j, k)], !s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setIndex(I);
  return g;
}

// Every car material writes alpha 0 so post knows which pixels move with the car.
export function tag(m, vs = '', fs = {}, key = '') {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, fs.uniforms || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vL; varying vec3 vLN; ${vs ? 'attribute float aRec; varying float vRec;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvL=position; vLN=normal; ${vs}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vL; varying vec3 vLN; ${vs ? 'varying float vRec;' : ''}\n${fs.pre || ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${fs.color || ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${fs.metal || ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${fs.emit || ''}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${fs.phys || ''}`)
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a=0.;');
  };
  m.customProgramCacheKey = () => 'car' + key;
  return m;
}

export function buildCar() {
  const car = new THREE.Group();
  const uHeat = { value: 0 }, uBrake = { value: 0 }, uPaint = { value: new THREE.Color() }, uLive = { value: 1 };
  const h = 0.0165;
  const bodyG = surfaceNets(bodyF, [-1.06, 0.08, -2.42], [1.06, 1.06, 2.36], h);
  { // recess flag: vertices that sit inside the un-cut hull are intake/arch interiors
    const p = bodyG.attributes.position, r = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) r[i] = smooth(-0.008, -0.03, hull(Math.abs(p.getX(i)), p.getY(i), p.getZ(i)));
    for (let i = 0; i < p.count; i++) { const v = -hull(Math.abs(p.getX(i)), p.getY(i), p.getZ(i)); r[i] = clamp((v - 0.010) / 0.014); }
    bodyG.setAttribute('aRec', new THREE.BufferAttribute(r, 1));
  }
  const pre = /* glsl */`
   uniform float uHeat,uBrake; uniform vec3 uPaint; float gCarbon,gGap,gPx;
   float ln(float d,float w){float a=gPx;return 1.-smoothstep(w,w+a+.0008,abs(d));}
   float bx(vec2 p,vec2 c,vec2 h){vec2 q=abs(p-c)-h;return max(q.x,q.y);}`;
  const body = tag(new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.6, roughness: 0.27, clearcoat: 1, clearcoatRoughness: 0.045, envMapIntensity: 1.0 }),
    'vRec=aRec;', {
      uniforms: { uHeat, uBrake, uPaint, uLive }, pre: pre + 'uniform float uLive;',
      color: /* glsl */`
       vec3 L=vL; float ax=abs(L.x); gPx=length(fwidth(vL))*.6; // derivatives outside every branch
       gCarbon=max(vRec,1.-smoothstep(.215,.222,L.y+.012*sin(L.z*1.3)));
       // rear fascia and nose lamp housings are gloss black
       float fas=step(2.02,L.z)*(1.-smoothstep(.775,.780,L.y))*step(.44,L.y); gCarbon=max(gCarbon,fas);
       float lampY=.505+.20*(L.z+2.12)-.02*ax; float hous=(1.-smoothstep(.030,.033,abs(L.y-lampY-.018*smoothstep(.5,.9,ax))))*smoothstep(.40,.42,ax)*(1.-smoothstep(-1.80,-1.79,L.z));
       gCarbon=max(gCarbon,hous);
       gGap=0.;
       bool side=abs(vLN.x)>.55;
       if(side){ // door shut lines
         float rear=.60-.42*(L.y-.42); float fr=-.62+.10*(L.y-.42);
         if(L.y>.235&&L.z>fr-.02&&L.z<rear+.02){gGap=max(ln(L.z-fr,.0028),ln(L.z-rear,.0028));gGap=max(gGap,ln(L.y-.243,.0028)*step(fr,L.z)*step(L.z,rear));}
       }else if(vLN.y>.3){
         float hx=.60-.10*smoothstep(-1.4,-2.1,L.z); if(L.z<-.80&&L.z>-1.98)gGap=max(gGap,ln(ax-hx,.0026)); if(ax<hx)gGap=max(gGap,ln(L.z+1.98-.10*ax*ax,.0026));
         if(L.z>1.15&&ax<.68)gGap=max(gGap,ln(L.z-1.18-.05*ax,.0026)); if(L.z>1.18&&L.z<2.1)gGap=max(gGap,ln(ax-.68,.0026));
       }
       gGap*=1.-gCarbon;
       vec3 paint=uPaint; 
       float stripe=smoothstep(.052,.050,abs(ax-.0))*0.;
       diffuseColor.rgb=mix(paint,vec3(.012,.013,.016),gCarbon);
       diffuseColor.rgb*=1.-.94*gGap;
       roughnessFactor=mix(roughnessFactor,.42,gCarbon);`,
      metal: 'metalnessFactor=mix(metalnessFactor,.1,max(gCarbon,gGap));',
      phys: 'material.clearcoat*=1.-max(vRec*.9,gGap*.9);',
      emit: /* glsl */`
       // rear light blade: full width, with a brighter hooked end
       float rb=0.; float rl=0.;
       if(L.z>1.95){ float yb=.700; rb=(1.-smoothstep(.0085,.0125,abs(L.y-yb)))*step(ax,.90);
         float hook=(1.-smoothstep(.008,.012,abs(ax-(.80+.25*(L.y-.70)))))*step(.615,L.y)*step(L.y,.712); rb=max(rb,hook);
         rl=exp(-abs(L.y-yb)*22.)*.25; }
       totalEmissiveRadiance+=vec3(1.,.018,.03)*(rb*(9.+9.*uBrake)+rl*(1.+uBrake))*step(1.95,L.z);
       totalEmissiveRadiance+=vec3(1.,.28,.25)*rb*1.2;
       // front blades
       float fb=(1.-smoothstep(.007,.011,abs(L.y-lampY-.012-.018*smoothstep(.5,.9,ax))))*smoothstep(.43,.45,ax)*(1.-smoothstep(-1.84,-1.83,L.z))*step(L.z,-1.7);
       float dot3=0.; for(int i=0;i<3;i++){float cx=.52+.095*float(i);dot3=max(dot3,1.-smoothstep(.030,.034,length(vec2((ax-cx),(L.y-lampY+.012)*1.9))));}
       dot3*=step(L.z,-1.75);
       totalEmissiveRadiance+=vec3(.75,.93,1.)*(fb*4.2+dot3*5.5);
       // side marker sliver along the sill
       float sm=(1.-smoothstep(.003,.0055,abs(L.y-.228)))*smoothstep(-.5,.1,L.z)*(1.-smoothstep(.55,.62,L.z))*step(.5,abs(vLN.x));
       totalEmissiveRadiance+=vec3(1.,.10,.05)*sm*2.5;
       totalEmissiveRadiance+=vec3(1.,.22,.03)*uHeat*vRec*step(1.6,L.z)*.6; totalEmissiveRadiance*=uLive;`,
    }, 'body');
  const bodyM = new THREE.Mesh(bodyG, body); car.add(bodyM);

  const canG = surfaceNets(canopyF, [-0.8, 0.56, -1.15], [0.8, 1.16, 2.1], h);
  const glass = tag(new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.0, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.15 }), '', {
    uniforms: { uHeat, uBrake, uPaint }, pre,
    color: /* glsl */`
      vec3 L=vL; float ax=abs(L.x); gPx=length(fwidth(vL))*.6;
      // body-colour arch sweeping from the A-pillar over the door glass into the tail
      float rl=.80+.285*sin(clamp((L.z+.98)/2.9,0.,1.)*3.14159*.86);
      float edge=mix(.60,.255,smoothstep(-.95,.15,L.z)); edge=mix(edge,.30,smoothstep(.5,1.6,L.z));
      float arch=smoothstep(.0,.004,ax-edge)*(1.-smoothstep(.0,.004,ax-edge-.10-.05*smoothstep(.2,1.4,L.z)));
      arch=max(arch,smoothstep(.62,.624,L.z-.35*(1.02-L.y))*step(edge,ax)); // C-pillar
      gCarbon=1.-arch;
      float lou=0.; if(L.z>.72&&ax<edge){float q=fract(L.z*7.5);lou=smoothstep(.0,.06,q)*(1.-smoothstep(.30,.36,q));}
      gGap=ln(ax-edge,.003)+ln(L.z+.02-.12*(L.y-.9),.004)*step(edge+.1,ax)*0.;
      diffuseColor.rgb=mix(uPaint,vec3(.004,.005,.007),gCarbon)*(1.-.9*clamp(gGap,0.,1.));
      diffuseColor.rgb+=vec3(.012)*lou;
      roughnessFactor=mix(.27,mix(.04,.35,lou),gCarbon);`,
    metal: 'metalnessFactor=mix(.6,0.,gCarbon);',
  }, 'glass');
  car.add(new THREE.Mesh(canG, glass));

  const carbon = tag(new THREE.MeshPhysicalMaterial({ color: 0x0b0c0f, metalness: 0.2, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.15 }), '', {}, 'carbon');
  car.add(new THREE.Mesh(surfaceNets(trimF, [-1.06, 0.07, -2.42], [1.06, 0.95, 2.34], 0.0135), carbon));

  // cavity filler so arches and tunnels never show daylight
  const inner = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.34, 3.9), tag(new THREE.MeshStandardMaterial({ color: 0x020203, roughness: 0.9 }), '', {}, 'in'));
  inner.position.set(0, 0.34, 0); car.add(inner);
  // twin centre exhausts
  const pipeG = new THREE.LatheGeometry([[0.036, 0], [0.044, 0], [0.046, 0.12], [0.036, 0.12], [0.034, 0.02]].map((p) => new THREE.Vector2(...p)), 28);
  pipeG.rotateX(Math.PI / 2);
  const steel = tag(new THREE.MeshStandardMaterial({ color: 0x8d8f96, metalness: 1, roughness: 0.25 }), '', {}, 'steel');
  for (const s of [-1, 1]) { const m = new THREE.Mesh(pipeG, steel); m.position.set(s * 0.07, 0.42, 2.0); car.add(m); }

  // wheels
  const rubber = tag(new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.62 }), '', {}, 'rub');
  const rimM = tag(new THREE.MeshPhysicalMaterial({ color: 0x8f949e, metalness: 1, roughness: 0.28, clearcoat: 0.7 }), '', {}, 'rim');
  const lipM = tag(new THREE.MeshStandardMaterial({ color: 0xb9bdc6, metalness: 1, roughness: 0.18 }), '', {}, 'lip');
  const discM = tag(new THREE.MeshStandardMaterial({ color: 0x6a6460, metalness: 0.9, roughness: 0.4, emissive: 0xff3606, emissiveIntensity: 0.0 }), '', {}, 'disc');
  const calM = tag(new THREE.MeshStandardMaterial({ color: 0xff5a08, metalness: 0.2, roughness: 0.35 }), '', {}, 'cal');
  const V = (a) => a.map((p) => new THREE.Vector2(p[0], p[1]));
  const wheels = [];
  const mk = (x, z, r, w) => {
    const steer = new THREE.Group(); steer.position.set(x, r, z);
    const side = Math.sign(x), spin = new THREE.Group(); steer.add(spin);
    const ri = r * 0.735, hw = w / 2;
    const lathe = (pts, n = 72) => { const g = new THREE.LatheGeometry(V(pts), n); g.rotateZ(-Math.PI / 2); return g; };
    const tire = lathe([[ri, -hw * 0.86], [ri + 0.012, -hw * 0.97], [r * 0.9, -hw], [r * 0.975, -hw * 0.9], [r, -hw * 0.72], [r, -hw * 0.40], [r - 0.007, -hw * 0.38], [r - 0.007, -hw * 0.32], [r, -hw * 0.30], [r, hw * 0.30], [r - 0.007, hw * 0.32], [r - 0.007, hw * 0.38], [r, hw * 0.40], [r, hw * 0.72], [r * 0.975, hw * 0.9], [r * 0.9, hw], [ri + 0.012, hw * 0.97], [ri, hw * 0.86]]);
    spin.add(new THREE.Mesh(tire, rubber));
    const barrel = lathe([[ri * 0.97, -hw * 0.86], [ri * 0.93, -hw * 0.6], [ri * 0.9, 0], [ri * 0.93, hw * 0.7], [ri * 0.97, hw * 0.88]]);
    const bm = new THREE.Mesh(barrel, rimM.clone()); bm.material.side = THREE.DoubleSide; bm.material.onBeforeCompile = rimM.onBeforeCompile; bm.material.customProgramCacheKey = () => 'carrimD';
    spin.add(bm);
    spin.add(new THREE.Mesh(lathe([[ri * 0.955, hw * 0.80 * side], [ri * 0.985, hw * 0.93 * side], [ri * 1.01, hw * 0.93 * side], [ri * 1.015, hw * 0.8 * side]].sort((a, b) => (a[1] - b[1]) * 1)), lipM));
    // ten slim blades in five V pairs
    const blade = [];
    for (let i = 0; i < 10; i++) {
      const s = new THREE.Shape(); const L = ri * 0.965;
      s.moveTo(0.028, -0.017); s.lineTo(L, -0.011); s.lineTo(L, 0.011); s.lineTo(0.028, 0.017);
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, steps: 1 });
      const p = g.attributes.position; // dish: spokes sweep outboard toward the rim
      for (let q = 0; q < p.count; q++) p.setZ(q, p.getZ(q) + 0.045 * (p.getX(q) / L) ** 2);
      g.computeVertexNormals();
      const a = (Math.floor(i / 2) / 5) * Math.PI * 2 + (i % 2 ? 0.17 : -0.17);
      g.rotateZ(a); g.rotateY(side * Math.PI / 2); g.translate(side * (hw * 0.93 - 0.072), 0, 0); blade.push(g);
    }
    spin.add(new THREE.Mesh(mergeGeometries(blade), rimM));
    const hub = lathe([[0, 0], [0.045, 0], [0.05, 0.02], [0.05, 0.05]].map((p) => [p[0], side * (hw * 0.93 - 0.012 - p[1])]).sort((a, b) => a[1] - b[1]), 24);
    spin.add(new THREE.Mesh(hub, lipM));
    const disc = lathe([[0.07, -0.014], [ri * 0.80, -0.014], [ri * 0.80, 0.014], [0.07, 0.014]], 48); disc.translate(side * hw * 0.10, 0, 0);
    spin.add(new THREE.Mesh(disc, discM));
    const calG = new THREE.TorusGeometry(ri * 0.72, 0.035, 10, 16, 0.95); calG.rotateY(Math.PI / 2); calG.scale(1.5, 1, 1);
    const cal = new THREE.Mesh(calG, calM); cal.rotation.x = z < 0 ? 2.6 : 0.4; cal.position.x = side * hw * 0.12; steer.add(cal);
    car.add(steer); wheels.push({ steer, spin, r, front: z < 0 });
  };
  mk(-TRACKF, AXF, RF, 0.255); mk(TRACKF, AXF, RF, 0.255); mk(-TRACKR, AXR, RR, 0.315); mk(TRACKR, AXR, RR, 0.315);
  uPaint.value.set('#c9d2dc');
  return { group: car, wheels, uHeat, uBrake, uPaint, discM, uLive };
}
