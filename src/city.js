import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, lerp } from './util.js';
import { shader, GLSL, additive } from './shared.js';

export const Z0 = 160, Z1 = -1750, ROAD = 9.2;
const CY = [0.05, 0.85, 1.0], MG = [1.0, 0.08, 0.62], OR = [1.0, 0.36, 0.05], VI = [0.42, 0.18, 1.0];
const ACC = [CY, CY, MG, MG, OR, OR, VI];

let MM = ''; // 'modelMatrix*' when the city is tiled; empty keeps the film bit-identical
/* ---------- towers ---------- */
function prism(poly, levels, trim = 1) {
  const P = [], N = [], UV = [], F = [], n = poly.length;
  const ring = (l) => poly.map(([x, z]) => {
    const c = Math.cos(l.tw || 0), s = Math.sin(l.tw || 0), sx = l.sx ?? l.s, sz = l.sz ?? l.s;
    return [(x * c - z * s) * sx + (l.x || 0), l.y, (x * s + z * c) * sz + (l.z || 0)];
  });
  const put = (a, b, c, d, uva, fl) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0]; const L = Math.hypot(nx, ny, nz) || 1;
    nx /= L; ny /= L; nz /= L;
    for (const [q, w] of [[a, uva[0]], [b, uva[1]], [c, uva[2]], [a, uva[0]], [c, uva[2]], [d, uva[3]]]) { P.push(...q); N.push(nx, ny, nz); UV.push(...w); F.push(...fl); }
  };
  for (let k = 0; k < levels.length - 1; k++) {
    const A = ring(levels[k]), B = ring(levels[k + 1]);
    if (levels[k].y === levels[k + 1].y) continue;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, len = Math.hypot(A[j][0] - A[i][0], A[j][2] - A[i][2]);
      put(A[j], A[i], B[i], B[j], [[1, A[j][1]], [0, A[i][1]], [0, B[i][1]], [1, B[j][1]]], [len, trim]);
    }
  }
  const T = ring(levels[levels.length - 1]);
  for (let i = 1; i < n - 1; i++) { const a = T[0], b = T[i + 1], c = T[i]; put(a, b, c, c, [[0, 1], [0, 1], [0, 1], [0, 1]], [0, 2]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aF', new THREE.Float32BufferAttribute(F, 2));
  return g;
}
const sq = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]];
const ngon = (n, r = 0.54, o = 0) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.28318 + o) * r, Math.sin((i / n) * 6.28318 + o) * r]);
const cham = [[-.5, -.32], [-.32, -.5], [.32, -.5], [.5, -.32], [.5, .32], [.32, .5], [-.32, .5], [-.5, .32]];
const mg = mergeGeometries;
const ARCH = [
  () => mg([prism(sq, [{ y: 0, s: 1 }, { y: 0.55, s: 1 }]), prism(sq, [{ y: 0.55, s: 0.8, x: .05 }, { y: 0.82, s: 0.8, x: .05 }]), prism(sq, [{ y: 0.82, s: 0.52, x: .1 }, { y: 1, s: 0.52, x: .1 }]), prism(sq, [{ y: 1, s: .03 }, { y: 1.14, s: .012 }], 3)]),
  () => mg([prism(ngon(6), [{ y: 0, s: 1 }, { y: 0.9, s: 0.92 }]), prism(ngon(6), [{ y: 0.9, s: 0.7 }, { y: 1, s: 0.62 }])]),
  () => mg([prism(cham, [{ y: 0, s: 1 }, { y: 0.35, s: .96 }, { y: 0.8, s: 0.72 }, { y: 1, s: 0.30, x: .12 }]), prism(ngon(6), [{ y: .98, s: .05, x: .12 }, { y: 1.2, s: .01, x: .12 }], 3)]),
  () => mg([prism(ngon(20, .5), [{ y: 0, s: 1 }, { y: .72, s: 1 }], 0), prism(ngon(20, .5), [{ y: .72, s: 1.1 }, { y: .75, s: 1.1 }], 3), prism(ngon(20, .5), [{ y: .75, s: .86 }, { y: 1, s: .80 }], 0)]),
  () => mg([prism(sq, [{ y: 0, sx: .42, sz: 1, x: -.28 }, { y: 1, sx: .42, sz: .9, x: -.28 }]), prism(sq, [{ y: 0, sx: .42, sz: .9, x: .28 }, { y: .84, sx: .42, sz: .9, x: .28 }]), prism(sq, [{ y: .6, sx: .2, sz: .4 }, { y: .66, sx: .2, sz: .4 }], 3)]),
  () => prism(sq, Array.from({ length: 25 }, (_, i) => ({ y: i / 24, s: lerp(.92, .7, i / 24), tw: (i / 24) * 1.5 }))),
];
const facade = () => shader({
  vertexShader: /* glsl */`
   attribute vec2 aF; attribute vec3 aAcc; attribute vec4 aSt;
   varying vec3 vW,vN,vAcc; varying vec2 vUv,vF; varying vec4 vSt; varying vec3 vDim;
   void main(){ vec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
    vDim=sc; vec4 w=${MM}instanceMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(instanceMatrix)*(normal/(sc*sc)));
    vUv=uv; vF=aF; vAcc=aAcc; vSt=aSt; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: GLSL + /* glsl */`
   varying vec3 vW,vN,vAcc; varying vec2 vUv,vF; varying vec4 vSt; varying vec3 vDim;
   // parallax interior: trace the view ray into a box room behind the glass
   vec3 room(vec2 f,vec3 dT,vec2 sz,float dep,float rs,vec3 lc){
    vec3 o=vec3(f*sz,0.),d=vec3(dT.xy,max(dT.z,.04)); vec3 far=vec3(d.x>0.?sz.x:0.,d.y>0.?sz.y:0.,dep);
    vec3 t=(far-o)/(d+vec3(1e-4)*sign(d+1e-6)); float tm=min(t.x,min(t.y,t.z)); vec3 h=o+d*tm; vec2 q; float k;
    if(tm==t.z){ q=h.xy; float sh=step(.86,fract(q.y*1.9))*step(q.y,sz.y*.75); float it=step(.35,h21(floor(vec2(q.x*4.5,q.y*1.9))+rs))*step(fract(q.y*1.9),.35+.4*h21(floor(vec2(q.x*4.5,q.y*1.9))+rs+3.)); k=.55+.35*sh; vec3 g=.5+.5*cos(6.283*(h21(floor(vec2(q.x*4.5,q.y*1.9))+rs+8.)+vec3(0.,.33,.67))); return lc*(k*mix(vec3(1.),g,.55*it*step(q.y,sz.y*.75)))*(.45+.55*q.y/sz.y); }
    if(tm==t.y){ if(d.y>0.){ float tb=step(.42,abs(fract(h.x*.55)-.5))*step(.2,fract(h.z*.6)); return lc*(.35+3.2*tb); } return lc*.16*(1.-.5*h.z/dep); }
    return lc*(.34+.25*h.y/sz.y)*(1.-.35*h.z/dep); }
   void main(){
    vec3 n=normalize(vN),v=normalize(vW-cameraPosition);
    vec3 tg=normalize(vec3(-n.z,0.,n.x)+1e-6); vec3 dT=vec3(dot(v,tg),v.y,-dot(v,n)); { vec2 du=vec2(dFdx(vUv.x),dFdy(vUv.x)); vec2 dw=vec2(dot(dFdx(vW),tg),dot(dFdy(vW),tg)); if(dot(du,dw)<0.)dT.x=-dT.x; }
    float U=vUv.x*vF.x*.5*(vDim.x+vDim.z), V=vUv.y*vDim.y, FL=vF.x*.5*(vDim.x+vDim.z);
    float dU=fwidth(U), dV=fwidth(V); float seed=vSt.x, style=vSt.y;
    vec3 r=reflect(v,n); r.y=abs(r.y);
    float fr=.06+.7*pow(clamp(1.-dot(-v,n),0.,1.),4.);
    vec3 base=mix(vec3(.016,.02,.034),vec3(.03,.022,.04),h11(seed*7.));
    vec3 col=base*(vec3(.16,.13,.34)+.8*max(dot(n,normalize(SUN+vec3(0,.2,0))),0.)*vec3(1.,.4,.25));
    { float pj=smoothstep(.0,.05,abs(fract(U/1.45)-.5)*1.45)*smoothstep(0.,.05,abs(fract(V/3.7)-.5)*3.7); float nk=1.-smoothstep(30.,90.,distance(vW,cameraPosition)); base*=mix(1.,.45+.55*pj+.35*h21(floor(vec2(U/1.45,V/3.7)))-.15,nk); col=base*(vec3(.16,.13,.34)+.8*max(dot(n,normalize(SUN+vec3(0,.2,0))),0.)*vec3(1.,.4,.25)); }
    col+=skyColor(r)*fr*.55;
    col+=base*blast(vW,n,.25)*2.2;
    vec3 em=vec3(0.);
    if(vF.y<1.5){
     float fh=mix(3.4,4.4,h11(seed*3.1)), ww=mix(1.3,2.6,h11(seed*5.3)); fh*=.92;
     vec2 g=vec2(U/ww,V/fh), id=floor(g), f=fract(g);
     vec2 fw=vec2(dU/ww,dV/fh); float px=max(fw.x,fw.y);
     float lit=vSt.z;
     float hh=h31(vec3(id,seed*13.)); float rowh=h21(vec2(id.y,seed*3.));
     float on=step(1.-lit*(.45+1.1*rowh),hh);
     vec2 a=max(fw,.02);
     float win=smoothstep(.10,.10+a.x,f.x)*(1.-smoothstep(.90-a.x,.90,f.x))*smoothstep(.22,.22+a.y,f.y)*(1.-smoothstep(.84-a.y,.84,f.y));
     vec3 warm=mix(vec3(1.,.56,.24),vec3(1.,.80,.55),h21(id+seed)), cool=mix(vec3(.35,.75,1.),vec3(.75,.88,1.),h21(id-seed));
     vec3 wc=mix(warm,cool,step(.5+.3*sin(seed*40.),h11(seed*17.+floor(id.y/5.)))); wc=mix(wc,vAcc,step(.86,h21(id*1.7+seed)));
     float inner=.55+.45*f.y; // light falls off toward the floor
     float bright=pow(h21(id*2.3+seed),2.)*1.5+.12;
     float mull=1.-.75*(1.-smoothstep(.0,.05+a.x,abs(f.x-.5)-.012));
     float nearK=1.-smoothstep(45.,110.,distance(vW,cameraPosition));
     if(nearK>.01&&on*win>.01){ vec3 rm=room(f,dT,vec2(ww,fh),3.8,h21(id+seed),vec3(1.)); wc*=mix(vec3(1.),rm*1.5,nearK); win*=mix(1.,mull,nearK); 
      float bl2=step(.55,h21(id+seed+5.))*step(1.-h21(id+seed+6.)*.7,f.y)*nearK; wc=mix(wc,vec3(.35,.33,.36)*(.8+.2*step(.5,fract(f.y*22.))),bl2*.8); }
     float det=on*win*inner*bright, avg=lit*.55*.34;
     em+=wc*mix(det,avg,smoothstep(.35,1.1,px))*.95;
     // horizontal neon courses
     float every=floor(mix(5.,14.,h11(seed*9.))); float band=abs(V-floor(V/(fh*every)+.5)*fh*every);
     float bw=max(dV,.001);
     float bl=(1.-smoothstep(.10,.10+bw,band))*min(1.,.22/bw)*step(.35,h11(seed*21.));
     em+=vAcc*bl*2.6; em+=vAcc*exp(-band*.75)*.05*step(.35,h11(seed*21.));
     // vertical corner tubes
     if(vF.y>.5){ float e=min(U,FL-U), ew=max(dU,.001);
      float pulse=.75+.25*sin(V*.05-uTime*2.+seed*30.);
      float on2=step(.42,h11(seed*31.));
      em+=vAcc*(1.-smoothstep(.14,.14+ew,e))*min(1.,.3/ew)*3.4*pulse*on2; em+=vAcc*exp(-e*.55)*.09*on2; }
     // media facade: slow generative LED wall
     if(style>.72&&FL>8.&&V>14.&&V<vDim.y*.62){
      vec2 q=vec2(U,V)*.11; float w1=sin(q.x*2.+uTime*1.4+sin(q.y*1.7-uTime)*2.), w2=sin(q.y*3.-uTime*2.2+w1*1.3);
      vec3 c2=vAcc.gbr; vec3 led=mix(vAcc,c2,.5+.5*w1)*(.12+.88*smoothstep(-.2,1.,w2));
      vec2 lp=fract(vec2(U,V)*1.6); float dotm=smoothstep(.48,.2,length(lp-.5)); dotm=mix(dotm,.45,smoothstep(.2,.7,dU*1.6));
      float inset=smoothstep(1.2,1.6,min(U,FL-U)); em=mix(em,led*dotm*1.5,inset*.92); }
     // street-level arcade
     if(V<7.){ float cid=floor(U/5.2); vec2 sf=vec2(fract(U/5.2),V/4.9); vec3 sc=mix(warm,mix(vAcc,vec3(1.),.35),step(.62,h21(vec2(cid,seed))));
      float sw=dU/5.2; float open=step(.18,h21(vec2(cid,seed*4.)));
      float gl=smoothstep(.05,.05+sw,sf.x)*(1.-smoothstep(.95-sw,.95,sf.x))*smoothstep(.10,.12,sf.y)*(1.-smoothstep(.80,.82,sf.y));
      float mu=smoothstep(.0,.014+sw,abs(fract(sf.x*4.)-.5)*.25-.004); 
      vec3 rm=room(vec2(sf.x,sf.y),dT,vec2(5.2,4.9),6.5,cid*3.7+seed*50.,sc); 
      // passers-by as dark silhouettes against the shop light
      float px0=.2+.6*h21(vec2(cid,seed*8.)); float pd=length(vec2((sf.x-px0)*5.2,(sf.y-.33)*4.9)*vec2(2.6,.72)); float hd=length(vec2((sf.x-px0)*5.2,(sf.y-.33)*4.9-1.02)); float per=min(smoothstep(.55,.66,pd),smoothstep(.13,.17,hd));
      em=rm*gl*mu*open*mix(.12,1.,per)*(.35+.75*h21(vec2(cid,seed*2.)))*.95;
      // fascia sign strip
      float fs=step(.85,sf.y)*step(sf.y,1.06)*step(.08,sf.x)*step(sf.x,.92); vec2 fg=vec2(sf.x*26.,(sf.y-.85)*4.9*4.); float gly=step(.42,h21(floor(vec2(fg.x*1.,fg.y*1.))+cid*7.+seed))*step(.18,fract(fg.x))*step(.22,fg.y)*step(fg.y,3.2)*step(.25,h11(floor(fg.x/4.)+cid));
      em+=mix(vAcc.brg,vAcc,step(.4,h11(cid+seed*9.)))*fs*(.10+gly*1.7);
      em+=vAcc*(1.-smoothstep(.07,.12,abs(V-5.6)))*2.8; em+=vAcc*exp(-abs(V-5.6)*1.6)*.10; }
     em+=vAcc*exp(-V/22.)*.035;
    } else if(vF.y>2.5){ em+=vAcc*2.2; }
    col+=em; gl_FragColor=vec4(haze(col,vW),1.);
   }`,
});

/* ---------- merged street furniture ---------- */
export function paintGeo(g, base, em) {
  g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, b = new Float32Array(n * 3), e = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { b.set(base, i * 3); e.set(em, i * 3); }
  g.setAttribute('aBase', new THREE.BufferAttribute(b, 3)); g.setAttribute('aEm', new THREE.BufferAttribute(e, 3)); g.deleteAttribute('uv'); return g;
}
export const box = (w, h, d, x, y, z, base, em = [0, 0, 0], rot) => { const g = new THREE.BoxGeometry(w, h, d); if (rot) g.rotateZ(rot); g.translate(x, y, z); return paintGeo(g, base, em); };
const metal = [0.035, 0.038, 0.05], mul = (c, k) => c.map((v) => v * k);
export const structMat = () => shader({
  vertexShader: /* glsl */`attribute vec3 aBase,aEm; varying vec3 vW,vN,vB,vE;
   void main(){ mat4 m=modelMatrix;
   #ifdef USE_INSTANCING
    m=m*instanceMatrix;
   #endif
   vec4 w=m*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(m)*normal); vB=aBase; vE=aEm; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: GLSL + /* glsl */`varying vec3 vW,vN,vB,vE;
   void main(){ vec3 n=normalize(vN),v=normalize(vW-cameraPosition); vec3 r=reflect(v,n); r.y=abs(r.y);
    vec3 c=vB*(vec3(.35,.28,.6)*(.6+.4*n.y)+1.2*max(dot(n,normalize(SUN)),0.)*vec3(1.,.4,.2))+vB*blast(vW,n,.2)*1.6;
    c+=skyColor(r)*(.04+.4*pow(clamp(1.-dot(-v,n),0.,1.),4.)); c+=vE; gl_FragColor=vec4(haze(c,vW),1.); }`,
});

/* ---------- holograms ---------- */
const SIGNS = [
  { t: 'NEON BAY', s: 'WATERFRONT DISTRICT', c: CY }, { t: 'ラーメン', s: 'OPEN 24H', c: OR }, { t: 'SKYLINE', s: 'SECTOR 07 ▸▸', c: MG }, { t: '未来都市', s: 'FUTURE CITY', c: CY },
  { t: 'PULSE FM', s: '108.8 LIVE', c: MG }, { t: 'ORBIT BAR', s: 'LEVEL 90', c: OR }, { t: 'MOONRISE', s: 'HOTEL + BATHS', c: VI }, { t: 'NOODLE LAB', s: 'HOT / FAST / LOUD', c: CY },
];
const VERT = [{ t: 'ホテル', c: MG }, { t: '電脳街', c: CY }, { t: 'カラオケ', c: OR }, { t: '夜市', c: MG }, { t: '寿司', c: OR }, { t: '薬局', c: CY }, { t: 'ゲーム', c: VI }, { t: '酒場', c: MG }];
function signAtlas() {
  const S = 2048, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.textAlign = 'center'; g.textBaseline = 'middle';
  const F = '"Avenir Next Condensed","Hiragino Sans","Arial Narrow",sans-serif', rects = [], vr = [];
  const css = (c, a = 1) => `rgba(${c.map((v) => Math.round(255 * Math.min(1, Math.sqrt(v)))).join(',')},${a})`;
  SIGNS.forEach((q, i) => { // 1024 x 320
    const x = (i % 2) * 1024, y = Math.floor(i / 2) * 320; g.save(); g.beginPath(); g.rect(x, y, 1024, 320); g.clip();
    const gr = g.createLinearGradient(x, y, x, y + 320); gr.addColorStop(0, css(q.c, .22)); gr.addColorStop(1, css(q.c, .05)); g.fillStyle = gr; g.fillRect(x + 14, y + 14, 996, 292);
    g.strokeStyle = css(q.c); g.lineWidth = 7; g.strokeRect(x + 20, y + 20, 984, 280); g.lineWidth = 20;
    for (const [cx, cy, sx, sy] of [[20, 20, 1, 1], [1004, 20, -1, 1], [20, 300, 1, -1], [1004, 300, -1, -1]]) { g.beginPath(); g.moveTo(x + cx + 60 * sx, y + cy); g.lineTo(x + cx, y + cy); g.lineTo(x + cx, y + cy + 60 * sy); g.stroke(); }
    let fs = 178; g.font = `800 ${fs}px ${F}`; while (g.measureText(q.t).width > 900) { fs -= 6; g.font = `800 ${fs}px ${F}`; }
    g.shadowColor = css(q.c); g.shadowBlur = 40; g.fillStyle = css(q.c); g.fillText(q.t, x + 512, y + 135); g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.78)'; g.fillText(q.t, x + 512, y + 135);
    g.font = `600 50px ${F}`; g.fillStyle = css(q.c); g.fillText(q.s, x + 512, y + 254); g.restore(); rects.push([x / S, 1 - (y + 320) / S, 1024 / S, 320 / S]);
  });
  VERT.forEach((q, i) => { // 256 x 768
    const x = i * 256, y = 1280; g.save(); g.beginPath(); g.rect(x, y, 256, 768); g.clip();
    g.fillStyle = css(q.c, .16); g.fillRect(x + 14, y + 14, 228, 740); g.strokeStyle = css(q.c); g.lineWidth = 9; g.strokeRect(x + 20, y + 20, 216, 728);
    const ch = [...q.t], st = 690 / ch.length, fs = Math.min(190, st * .95); g.font = `800 ${fs}px ${F}`; g.shadowColor = css(q.c);
    ch.forEach((k, j) => { const cy = y + 40 + st * (j + .5); g.shadowBlur = 34; g.fillStyle = css(q.c); g.fillText(k, x + 128, cy); g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.72)'; g.fillText(k, x + 128, cy); });
    g.restore(); vr.push([x / S, 1 - (y + 768) / S, 256 / S, 768 / S]);
  });
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; tx.generateMipmaps = true; tx.minFilter = THREE.LinearMipmapLinearFilter;
  return { tx, rects, vr };
}
const holoMat = (tx) => shader({
  uniforms: { uTex: { value: tx } }, ...additive, side: THREE.DoubleSide,
  vertexShader: /* glsl */`attribute vec4 aRect; attribute vec4 aH; varying vec2 vUv,vP; varying vec4 vR,vH; varying vec3 vW;
   void main(){ vP=uv; vR=aRect; vH=aH; vec4 w=${MM}instanceMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
  fragmentShader: GLSL + /* glsl */`uniform sampler2D uTex; varying vec2 vP; varying vec4 vR,vH; varying vec3 vW;
   vec3 tx(vec2 p){p=clamp(p,.004,.996);return texture2D(uTex,vR.xy+p*vR.zw).rgb;}
   void main(){ vec2 p=vP; if(!gl_FrontFacing)p.x=1.-p.x; float sd=vH.x;
    float gt=floor(uTime*11.+sd*50.); float gl=step(.93,h11(gt+sd*9.));
    float row=floor(p.y*18.); p.x+=gl*(h21(vec2(row,gt))-.5)*.10;
    float ab=.0035+.010*gl; vec3 c=vec3(tx(p+vec2(ab,0)).r,tx(p).g,tx(p-vec2(ab,0)).b);
    float hM=vH.y; float sl=.72+.28*sin(p.y*hM*26.-uTime*9.); float a=fwidth(p.y*hM*26.); sl=mix(sl,.72,smoothstep(1.,3.,a));
    float sweep=.35*exp(-81.*(fract(p.y-uTime*.35+sd)-.5)*(fract(p.y-uTime*.35+sd)-.5));
    float fl=.9+.1*sin(uTime*37.+sd*90.);
    c*=(sl+sweep)*fl*vH.z;
    float d=distance(vW,cameraPosition); c*=exp(-d/520.); 
    gl_FragColor=vec4(c,0.); }`,
});

export function buildCity({ tile = false } = {}) { // tile: clip to one exact period so copies can be chained
  MM = tile ? 'modelMatrix*' : ''; const R = rng(90210), city = new THREE.Group();
  const mats = facade(), per = ARCH.map(() => []);
  for (const side of [-1, 1]) {
    for (let col = 0; col < 5; col++) {
      let z = Z0 + 40;
      const X = [33, 66, 108, 165, 250][col], step = [25, 31, 40, 54, 78][col];
      while (z > Z1 - 60) {
        z -= step * R.range(0.85, 1.35);
        if (R() < 0.08) continue; if (tile && (z > Z0 - 12 || z < Z1 + 12)) continue;
        const w = R.range(14, 22) * (1 + col * 0.22), d = R.range(14, 23) * (1 + col * 0.22);
        let h = [R.range(26, 92), R.range(50, 150), R.range(80, 210), R.range(110, 280), R.range(130, 330)][col];
        if (col < 2 && R() < 0.12) h *= 1.7;
        const a = col === 0 ? R.pick([0, 0, 1, 2, 3, 4, 5]) : R.pick([0, 1, 2, 2, 3, 4, 5]);
        per[a].push({ x: side * (X + R.range(-3, 5) * (1 + col * .5)), z, w, d, h, ry: a === 0 || a === 4 ? (R() < .5 ? 0 : Math.PI / 2) : R.range(0, 6.28), acc: R.pick(ACC), st: [R(), R(), R.range(0.2, 0.62), R()] });
      }
    }
  }
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  ARCH.forEach((f, i) => {
    const g = f(), L = per[i], m = new THREE.InstancedMesh(g, mats, L.length), acc = new Float32Array(L.length * 3), st = new Float32Array(L.length * 4);
    L.forEach((b, k) => { M.compose(new THREE.Vector3(b.x, 0, b.z), q.setFromAxisAngle(Y, b.ry), new THREE.Vector3(b.w, b.h, b.d)); m.setMatrixAt(k, M); acc.set(b.acc, k * 3); st.set(b.st, k * 4); });
    g.setAttribute('aAcc', new THREE.InstancedBufferAttribute(acc, 3)); g.setAttribute('aSt', new THREE.InstancedBufferAttribute(st, 4));
    m.frustumCulled = false; city.add(m);
  });

  /* street furniture */
  const sm = structMat(), len = Z0 - Z1, zc = (Z0 + Z1) / 2, G = [];
  for (const s of [-1, 1]) {
    G.push(box(0.42, 0.62, len, s * (ROAD + .3), .31, zc, metal), box(0.5, 0.07, len, s * (ROAD + .3), .66, zc, metal));
    G.push(box(0.05, 0.055, len, s * (ROAD + .06), .50, zc, metal, mul(s < 0 ? MG : CY, 3.0)));
    G.push(box(0.03, 0.03, len, s * (ROAD + .07), .10, zc, metal, mul(OR, 1.0)));
  }
  const inst = (geos, list) => { const m = new THREE.InstancedMesh(mergeGeometries(geos), sm, list.length); list.forEach((p, i) => { M.compose(new THREE.Vector3(p[0], 0, p[1]), q.setFromAxisAngle(Y, p[2] || 0), new THREE.Vector3(1, 1, 1)); m.setMatrixAt(i, M); }); m.frustumCulled = false; city.add(m); };
  const fur = new THREE.Mesh(mergeGeometries(G), sm); fur.frustumCulled = false; city.add(fur);
  // barrier fins: near-field speed cue
  { const L = []; for (let z = Z0; z > Z1; z -= 4) { L.push([ROAD + .3, z, 0], [-ROAD - .3, z, Math.PI]); } inst([box(.10, .42, .16, .16, .9, 0, metal), box(.05, .06, .17, .13, 1.10, 0, metal, [1.6, .5, .1])], L); }
  // curved lamp masts
  { const g = [box(.16, 8.2, .16, 0, 4.1, 0, metal)];
    for (let i = 0; i < 6; i++) { const a = i / 6 * 1.45; g.push(box(.14, .62, .14, -(1 - Math.cos(a)) * 2.3, 8.2 + Math.sin(a) * 1.9, 0, metal, [0, 0, 0], a)); }
    g.push(box(2.3, .07, .22, -3.0, 10.0, 0, metal), box(2.0, .035, .15, -3.0, 9.95, 0, metal, [3.6, 2.7, 1.9]), box(.05, 5, .05, -.10, 3.2, 0, metal, mul(CY, 1.6)));
    const L = []; for (let z = Z0 - 6; z > Z1; z -= 26) { L.push([ROAD + 1.3, z, 0], [-ROAD - 1.3, z - 13, Math.PI]); } inst(g, L); }
  // light gates
  const gates = [[], [], []]; { let i = 0; for (let z = 20; z > Z1; z -= 76) { gates[i % 3].push([0, z]); i++; } }
  [CY, MG, OR].forEach((c, k) => {
    const pts = [[-11.6, 0], [-11.6, 7.2], [-8.8, 10.2], [8.8, 10.2], [11.6, 7.2], [11.6, 0]], g = [];
    for (let i = 0; i < 5; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], L = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0);
      g.push(box(L + .3, .7, 1.1, (x0 + x1) / 2, (y0 + y1) / 2, 0, metal, [0, 0, 0], a), box(L, .09, .10, (x0 + x1) / 2, (y0 + y1) / 2, .57, metal, mul(c, 3.6), a));
      g.push(box(L, .09, .10, (x0 + x1) / 2, (y0 + y1) / 2, -.57, metal, mul(c, 3.6), a)); }
    inst(g, gates[k]);
  });
  // sky bridges linking towers
  { const L = []; for (let z = -120; z > Z1; z -= 236) L.push([0, z + R.range(-20, 20)]);
    inst([box(70, 3.4, 5, 0, 31, 0, metal), box(70, .14, .1, 0, 32.6, 2.55, metal, mul(MG, 2.6)), box(70, 1.1, .05, 0, 31, 2.55, metal, [.55, .42, .25]), box(70, 1.1, .05, 0, 31, -2.55, metal, [.55, .42, .25]), box(70, .14, .1, 0, 29.4, 2.55, metal, mul(CY, 2.4)), box(70, .14, .1, 0, 29.4, -2.55, metal, mul(CY, 2.4))], L); }

  /* holographic signs */
  const at = signAtlas(), H = [];
  const add = (x, y, z, w, h, ry, rect, k) => H.push({ x, y, z, w, h, ry, rect, k });
  for (let z = 60, i = 0; z > Z1; z -= 38, i++) {
    const s = i % 2 ? 1 : -1;
    add(s * R.range(17, 20), R.range(9, 19), z, 13, 4.06, s * -R.range(.25, .6), at.rects[i % 8], 2.0);
    add(-s * R.range(15.5, 18), R.range(9, 15), z - 15, 3.4, 10.2, s * R.range(.1, .5), at.vr[(i * 3 + 1) % 8], 2.0);
    if (i % 3 === 0) add(s * R.range(26, 34), R.range(38, 58), z - 8, 34, 10.6, s * -.35, at.rects[(i + 3) % 8], 1.5);
  }
  for (const [k, l] of gates.entries()) l.forEach(([, z], i) => add(i % 2 ? -4.2 : 4.2, 8.3, z + .9, 7.4, 2.31, 0, at.rects[(i * 3 + k * 2) % 8], 1.7));
  { const g = new THREE.PlaneGeometry(1, 1), n = H.length, a = new Float32Array(n * 4), b = new Float32Array(n * 4), m = new THREE.InstancedMesh(g, holoMat(at.tx), n);
    H.forEach((h, i) => { M.compose(new THREE.Vector3(h.x, h.y, h.z), q.setFromAxisAngle(Y, h.ry), new THREE.Vector3(h.w, h.h, 1)); m.setMatrixAt(i, M); a.set(h.rect, i * 4); b.set([R(), h.h, h.k, 0], i * 4); });
    g.setAttribute('aRect', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aH', new THREE.InstancedBufferAttribute(b, 4)); m.frustumCulled = false; m.renderOrder = 5; city.add(m); }
  // volumetric-looking wire globes and rings floating between towers
  { const mat = shader({ ...additive, side: THREE.DoubleSide,
      vertexShader: `attribute vec3 aAcc; varying vec3 vP,vW,vA,vN; void main(){vP=position;vA=aAcc;vec4 w=${MM}instanceMatrix*vec4(position,1.);vW=w.xyz;vN=normalize(mat3(instanceMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: GLSL + /* glsl */`varying vec3 vP,vW,vA,vN; void main(){ vec3 p=normalize(vP); float lo=atan(p.z,p.x)+uTime*.35, la=asin(p.y);
       vec2 g=vec2(lo*12./3.14159,la*12./3.14159), f=abs(fract(g)-.5), w=fwidth(g); w.x=min(w.x,.5);
       float l=max(smoothstep(.5-.03-w.x,.5,f.x),smoothstep(.5-.03-w.y,.5,f.y))*.5; float rim=pow(clamp(1.-abs(dot(normalize(vN),normalize(vW-cameraPosition))),0.,1.),3.);
       float land=smoothstep(.5,.56,fbm(p.xy*2.6+p.zx*1.9+7.)); float s=.7+.3*sin(vW.y*7.-uTime*7.);
       gl_FragColor=vec4(vA*(l*.8+rim*.9+land*.22)*s*exp(-distance(vW,cameraPosition)/480.),0.);}` });
    const g = new THREE.SphereGeometry(1, 48, 32), L = [[-30, 34, -170, 11, CY], [31, 40, -330, 13, MG], [-32, 36, -520, 12, OR], [30, 38, -640, 12, CY], [-34, 44, -820, 15, MG], [34, 44, -1040, 15, CY]];
    const m = new THREE.InstancedMesh(g, mat, L.length), a = new Float32Array(L.length * 3); L.forEach((l, i) => { M.compose(new THREE.Vector3(l[0], l[1], l[2]), q.identity(), new THREE.Vector3(l[3], l[3], l[3])); m.setMatrixAt(i, M); a.set(l[4], i * 3); });
    g.setAttribute('aAcc', new THREE.InstancedBufferAttribute(a, 3)); m.frustumCulled = false; city.add(m); }

  /* airborne traffic: position is a closed-form function of time */
  { const g = mergeGeometries([box(1.7, .5, 4.2, 0, 0, 0, metal), box(1.5, .14, .1, 0, 0, 2.15, metal, [3.4, .12, .06]), box(1.5, .14, .1, 0, 0, -2.15, metal, [3, 3, 3.4]), box(1.2, .06, 3, 0, -.3, 0, metal, mul(CY, 1.4))]);
    const n = 150, a = new Float32Array(n * 4), b = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const lane = R.pick([0, 1, 2, 3]); a.set([[-19, 20, -46, 49][lane] + R.range(-1.4, 1.4), [24, 27, 58, 64][lane] + R.range(-1, 1), R.range(0, 1900), (lane % 2 ? 1 : -1) * R.range(24, 38)], i * 4); b.set([R(), 0], i * 2); }
    const ig = new THREE.InstancedBufferGeometry().copy(g); ig.instanceCount = n; ig.setAttribute('aT', new THREE.InstancedBufferAttribute(a, 4));
    const m = structMat(); m.vertexShader = /* glsl */`attribute vec3 aBase,aEm; attribute vec4 aT; uniform float uTime; varying vec3 vW,vN,vB,vE;
      void main(){ float d=sign(aT.w); vec3 p=position; p.xz*=d>0.?-1.:1.; float z=mod(aT.z+aT.w*uTime,1900.)-1750.; vec3 w=p+vec3(aT.x,aT.y+sin(uTime+aT.z)*.3,z); ${MM && 'w=(modelMatrix*vec4(w,1.)).xyz;'} vW=w; vN=normal*vec3(d>0.?-1.:1.,1.,d>0.?-1.:1.); vB=aBase; vE=aEm; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`;
    const me = new THREE.Mesh(ig, m); me.frustumCulled = false; city.add(me); }

  /* sky */
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2600, 48, 24), shader({ side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){vD=position; vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); gl_Position=p;}',
    fragmentShader: GLSL + /* glsl */`varying vec3 vD; void main(){ vec3 d=normalize(vD); vec3 c=skyColor(d);
      if(d.y>0.){ vec2 p=d.xz/(d.y+.10); float n=fbm(p*vec2(.7,1.5)+vec2(uTime*.004,3.)); float n2=fbm(p*vec2(1.7,4.)+9.);
       float cl=smoothstep(.42,.78,n*.72+n2*.34)*smoothstep(.0,.10,d.y)*(1.-smoothstep(.45,.9,d.y));
       float s=pow(dot(normalize(d.xz),normalize(SUN.xz))*.5+.5,3.);
       vec3 cc=mix(vec3(.045,.03,.11),vec3(1.15,.26,.20),s*exp(-d.y*3.2)); c=mix(c,cc,cl*.72);
       vec3 q=floor(d*230.); float st=step(.9975,h31(q))*smoothstep(.25,.6,d.y)*(1.-cl); c+=st*vec3(.5,.6,.9)*h31(q+3.); }
      gl_FragColor=vec4(c,1.);}` }));
  sky.frustumCulled = false; sky.renderOrder = -10; city.add(sky); city.userData.sky = sky;
  return city;
}

/* ---------- wet highway ---------- */
export function buildRoad() {
  const uRefl = { value: null }, uTM = { value: new THREE.Matrix4() }, uHead = { value: 1 }, uScorch = { value: new THREE.Vector4(0, 0, 0, 0) };
  const m = shader({
    uniforms: { uRefl, uTM, uHead, uScorch },
    vertexShader: 'uniform mat4 uTM; varying vec4 vR; varying vec3 vW; void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vR=uTM*w;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: GLSL + /* glsl */`uniform sampler2D uRefl; uniform mat4 uCarInv; uniform float uHead; varying vec4 vR; varying vec3 vW;
     // soft shadow of the car body: slab test against a rounded box, in car space
     float carShadow(vec3 L){ vec3 o=(uCarInv*vec4(vW,1.)).xyz, d=(uCarInv*vec4(L,1.)).xyz-o; vec3 h=vec3(.86,.42,2.12); o.y-=.60;
      vec3 a=(-h-o)/d,b=(h-o)/d,mn=min(a,b),mx=max(a,b); float t0=max(max(mn.x,mn.y),mn.z),t1=min(min(mx.x,mx.y),mx.z);
      return 1.-smoothstep(-.02,.10,t1-max(t0,0.))*step(0.,t1); }
     void main(){
      vec3 v=vW-cameraPosition; float dist=length(v); v/=dist; vec2 p=vW.xz; float ax=abs(p.x);
      float onr=1.-smoothstep(${ROAD.toFixed(1)},${(ROAD + 0.1).toFixed(1)},ax);
      float fp=fwidth(p.x)+fwidth(p.y);
      float gr=mix(h21(floor(p*85.)),.5,smoothstep(.006,.03,fp));
      float pud=fbm(p*vec2(.34,.075)+4.); float fine=fbm(p*vec2(2.1,.6)+31.);
      float wet=smoothstep(.40,.60,pud+.18*(fine-.5)); wet=max(wet,.75*(1.-onr));
      // faint wheel ruts hold more water
      float lane=abs(fract(p.x/4.4)-.5)*4.4; wet=max(wet,.55*smoothstep(.45,.1,abs(lane-1.25))*onr);
      vec3 alb=mix(vec3(.044,.045,.052),vec3(.018,.019,.023),wet)*(.7+.6*gr)*(.8+.4*fine);
      // markings
      float aa=fp*.7+.004; float mk=0.;
      float dash=step(fract(p.y/12.),.42); float l0=abs(ax-4.4);
      mk=max(mk,(1.-smoothstep(.065,.065+aa,l0))*dash); mk=max(mk,(1.-smoothstep(.05,.05+aa,abs(ax-.14))));
      mk=max(mk,(1.-smoothstep(.07,.07+aa,abs(ax-8.65)))); mk*=onr*(.55+.45*smoothstep(.25,.5,fine));
      vec3 mkc=mix(vec3(.55,.56,.6),vec3(.62,.36,.05),step(ax,.6)); alb=mix(alb,mkc*.55,mk);
      // cat's-eye studs, glow for the eye and the reflections
      vec2 sp=vec2(ax-4.4,mod(p.y,12.)-8.5); float stud=(1.-smoothstep(.05,.05+aa,max(abs(sp.x),abs(sp.y)*.6)))*onr;
      // tiles off the highway
      if(ax>${(ROAD + .5).toFixed(1)}){ vec2 tq=abs(fract(p/3.)-.5); float ta=fp/3.; alb*=1.-.5*smoothstep(.485-ta,.495,max(tq.x,tq.y)); }
      // surface normal
      float e=.03; vec2 wq=p*vec2(6.,2.4); float n0=vn(wq),nx=vn(wq+vec2(.25,0.)),nz=vn(wq+vec2(0.,.25));
      vec2 bump=vec2(n0-nx,n0-nz); float rough=mix(.75,.10,wet); vec3 n=normalize(vec3(bump.x*rough*.22,1.,bump.y*rough*.22));
      vec3 dif=vec3(.20,.13,.30)+vec3(.05,.03,.03)*exp(-max(ax-8.,0.)*.1); vec3 spec=vec3(0.);
      float ao; { vec3 c=(uCarInv*vec4(vW,1.)).xyz; vec2 q=abs(c.xz)-vec2(.62,1.95); float d=length(max(q,0.))+min(max(q.x,q.y),0.); ao=smoothstep(-.12,.55,d); ao=mix(1.,ao,step(length(c.xz),6.)); }
      vec3 R=reflect(v,n);
      for(int i=0;i<MAXL;i++){ if(uLCol[i].x<=0.)continue; vec3 L=uLPos[i].xyz-vW; float d2=dot(L,L); vec3 l=L*inversesqrt(d2);
       float sh=dist<90.?carShadow(uLPos[i].xyz):1.; float at=1./(d2+uLPos[i].w*uLPos[i].w); dif+=uLCol[i]*max(l.y+.05,0.)*at*sh;
       vec3 hv=normalize(l-v); float nh=max(dot(n,hv),0.); spec+=uLCol[i]*at*pow(nh,mix(60.,340.,wet))*mix(.5,2.2,wet)*sh; }
      // head and tail light pools
      { vec3 c=(uCarInv*vec4(vW,1.)).xyz; float f=-c.z-2.2; if(f>0.&&f<70.){ for(int s=-1;s<=1;s+=2){ float w=.5+f*.16; float g=exp(-((c.x-float(s)*.66)/w)*((c.x-float(s)*.66)/w)*1.6)*exp(-f/17.)*smoothstep(.2,3.2,f)/(.6+f*.06); dif+=vec3(.75,.9,1.)*g*2.8*uHead; } }
       float r=c.z-2.1; if(r>-.2&&r<8.){ float g=exp(-(c.x/(1.0+r*.35))*(c.x/(1.0+r*.35)))*exp(-max(r,0.)/1.5)*smoothstep(-.2,.3,r); dif+=vec3(1.,.02,.03)*g*3.2; } }
      dif*=mix(.12,1.,ao);
      vec3 col=alb*dif*1.4;
      float cs=clamp(-v.y,0.,1.); float fr=.035+.965*pow(1.-cs,4.2); fr=max(fr,.075); fr*=mix(.62,1.,wet)*(1.-.35*mk);
      vec3 rc=vec3(0.);
      if(uPass<.5){
       vec2 uv=vR.xy/vR.w; vec2 dv=bump*vec2(.05,.10)*mix(.55,.16,wet)*(1./(1.+dist*.035)); uv+=dv;
       float sprd=mix(.085,.012,wet), lod=mix(3.6,.5,wet); float w=0.;
       for(int i=0;i<7;i++){ float o=(float(i)+fract(uJit+h21(gl_FragCoord.xy)))/7.-.5; float k=1.-abs(o)*1.2; vec2 q=uv+vec2((h21(gl_FragCoord.xy+float(i))-.5)*sprd*.10,o*sprd*1.6);
        rc+=min(textureLod(uRefl,clamp(q,.002,.998),lod).rgb,vec3(14.))*k; w+=k; } rc/=w;
      } else { vec3 r2=reflect(v,vec3(0,1,0)); rc=skyColor(r2)*.7; rc+=vec3(.12,.05,.16)*exp(-r2.y*5.); }
      col+=rc*fr*1.05; col+=spec*(.05+.5*fr);
      col+=stud*vec3(1.6,.75,.2);
      gl_FragColor=vec4(haze(col,vW),1.); }`,
  });
  const g = new THREE.PlaneGeometry(900, Z0 - Z1 + 1400, 1, 1); g.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(g, m); mesh.position.set(0, 0, (Z0 + Z1) / 2 - 100); mesh.frustumCulled = false;
  return { mesh, uRefl, uTM, uHead };
}
