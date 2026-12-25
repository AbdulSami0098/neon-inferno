import * as THREE from 'three'; import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paintGeo, box, structMat } from '../city.js'; import { shader, GLSL, additive } from '../shared.js'; import { KILL_X } from './sim.js';
// alpha 0: these keep pace with the car, so motion blur treats them like the car, not the street
const moving = () => { const m = structMat(); m.fragmentShader = m.fragmentShader.replace('gl_FragColor=vec4(haze(c,vW),1.);', 'gl_FragColor=vec4(haze(c,vW),0.);'); return m; };
const DK = [.10, .10, .13], MD = [.24, .24, .30], NO = [0, 0, 0];
export function gunship() {
  const G = [], add = (g, b = DK, e = NO) => G.push(paintGeo(g, b, e));
  const hull = (r0, r1, l, z, sx, sy, y = 0, b = DK) => { const g = new THREE.CylinderGeometry(r0, r1, l, 6); g.rotateX(Math.PI / 2); g.scale(sx, sy, 1); g.translate(0, y, z); add(g, b); };
  hull(1.5, .45, 3.4, 3.4, 1.15, .5); hull(1.5, 1.5, 3.6, -.1, 1.15, .52); hull(.7, 1.5, 3.2, -3.5, 1.15, .52, .05); hull(.8, .35, 3.4, 1.6, .8, .45, .62, [.015, .017, .025]);
  G.push(box(1.9, .10, .12, 0, .02, 4.62, DK, [7, .35, .2]), box(.5, .3, .5, 0, -.72, 3.4, MD, [2.5, .1, .08]));
  for (const s of [-1, 1]) {
    const w = new THREE.Shape([[0, 1.9], [4.6, .3], [5.0, -1.5], [0, -2.4]].map((p) => new THREE.Vector2(p[0] * s, p[1]))), g = new THREE.ExtrudeGeometry(w, { depth: .16, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.rotateZ(s * .10); add(g.toNonIndexed ? g : g, MD);
    for (const [x, z, r] of [[4.7, .7, 1.25], [3.0, -3.0, .95]]) { const t = new THREE.TorusGeometry(r, .2, 8, 28); t.rotateX(Math.PI / 2); t.scale(1, 1.8, 1); t.translate(s * x, .35, z); add(t, MD);
      const d = new THREE.CylinderGeometry(r * .82, r * .7, .12, 28); d.translate(s * x, .02, z); add(d, DK, [.25, 1.9, 2.6]); G.push(box(.12, .5, r * 1.9, s * x, .35, z, DK), box(.06, .06, r * 1.5, s * (x + r + .15), .4, z, DK, [.2, 2.4, 3])); }
    G.push(box(.75, .55, 2.2, s * 2.1, -.45, .8, DK), box(.55, .35, .06, s * 2.1, -.45, 1.93, DK, [3.4, .9, .1]), box(.1, 1.5, 1.5, s * 1.0, .9, -4.1, MD, NO, s * -.35), box(.12, .08, 1.2, s * 1.25, 1.62, -4.1, DK, [4, .1, .5], s * -.35));
  }
  const m = new THREE.Mesh(mergeGeometries(G), moving()); m.frustumCulled = false; return m;
}
export function missileGeo() { const b = (r0, r1, l, z, base, e = NO) => { const g = new THREE.CylinderGeometry(r0, r1, l, 12); g.rotateX(Math.PI / 2); g.translate(0, 0, z); return paintGeo(g, base, e); };
  const G = [b(.14, .14, 1.5, 0, [.5, .5, .55]), b(0, .14, .4, -.95, [.5, .08, .05], [1.4, .1, .06]), b(.12, .08, .14, .8, DK, [9, 4.6, 1.6])]; for (let i = 0; i < 4; i++) { const g = new THREE.BoxGeometry(.5, .03, .34); g.rotateZ(i * Math.PI / 2 + .78); g.translate(Math.cos(i * 1.5708 + .78) * .2, Math.sin(i * 1.5708 + .78) * .2, .55); G.push(paintGeo(g, [.35, .35, .4], NO)); } return { g: mergeGeometries(G), m: moving() }; }
// Painted target: a road decal with chevrons running back to the player, plus a thin column so it reads from far away
export function markers(n) {
  const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2); const cg = new THREE.CylinderGeometry(KILL_X * .94, KILL_X * .94, 1, 40, 1, true); cg.translate(0, .5, 0); const L = 34;
  const V = 'uniform mat4 uCarInv; varying vec2 vP; varying vec3 vW; void main(){ vP=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }';
  return Array.from({ length: n }, () => { const u = { uK: { value: 0 }, uT: { value: 0 } };
    const decal = new THREE.Mesh(pg, shader({ ...additive, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: u, vertexShader: V, fragmentShader: GLSL + /* glsl */`uniform float uK,uT; varying vec2 vP; varying vec3 vW; void main(){ if(uPass>.5)discard; vec2 p=vec2((vP.x-.5)*${(KILL_X * 2.3).toFixed(2)},(1.-vP.y)*${L}.-${(KILL_X * 1.15).toFixed(2)}); float r=length(p),R=${KILL_X.toFixed(2)},a=fwidth(r)+.03; vec3 c=mix(vec3(1.,.05,.03),vec3(1.,.42,.05),uT);
       float ring=1.-smoothstep(.09,.09+a,abs(r-R+.12)); float s=mix(R,.35,uK); float in2=1.-smoothstep(.05,.05+a,abs(r-s)); float fill=step(r,R)*(.16+.55*uK*uK*(.6+.4*sin(uTime*mix(14.,46.,uK)))); float an=atan(p.y,p.x)+uTime*1.6; float tick=step(.72,fract(an*4./3.14159))*(1.-smoothstep(.12,.12+a,abs(r-R*.72)));
       float along=smoothstep(R,R+1.,p.y)*(1.-smoothstep(10.,${L - 5}.,p.y)); float edge=1.-smoothstep(.04,.06+a,abs(abs(p.x)-R*.93)); float ch=step(.62,fract((p.y+abs(p.x)*.8)*.32+uTime*1.8))*step(abs(p.x),R*.86);
       float v=ring*1.6+in2*1.5+fill+tick+along*(edge*.8+ch*.17); gl_FragColor=vec4(c*v*(1.1+1.6*uK)*smoothstep(0.,.12,uK+.02),0.); }` }));
    decal.scale.set(KILL_X * 2.3, 1, L); const col = new THREE.Mesh(cg, shader({ ...additive, side: THREE.DoubleSide, uniforms: u, vertexShader: V, fragmentShader: GLSL + /* glsl */`uniform float uK,uT; varying vec2 vP; varying vec3 vW; void main(){ float h=vP.y; float b=pow(1.-h,2.4); float l=.55+.45*step(.5,fract(h*7.-uTime*2.2)); vec3 c=mix(vec3(1.,.05,.04),vec3(1.,.42,.05),uT); gl_FragColor=vec4(c*b*l*(.30+.75*uK)*smoothstep(0.,.12,uK+.02),0.); }` }));
    decal.renderOrder = col.renderOrder = 8; decal.frustumCulled = col.frustumCulled = false; const g = new THREE.Group(); g.add(decal, col); decal.position.set(0, .035, L / 2 - KILL_X * 1.15); col.scale.y = 5; g.visible = false; return { g, u }; });
}
export function laser() { const g = new THREE.CylinderGeometry(.022, .022, 1, 6); g.translate(0, .5, 0); g.rotateX(Math.PI / 2); return { g, m: shader({ ...additive, vertexShader: 'varying float vK; void main(){ vK=uv.y; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }', fragmentShader: GLSL + 'varying float vK; void main(){ gl_FragColor=vec4(vec3(2.2,.08,.06)*(.35+.65*step(.4,fract(vK*30.-uTime*6.))),0.); }' }) }; }
