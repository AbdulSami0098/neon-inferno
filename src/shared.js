import * as THREE from 'three';
export const MAXL = 8;
// Uniform objects shared by reference across every custom material.
export const U = {
  uTime: { value: 0 },
  uLPos: { value: Array.from({ length: MAXL }, () => new THREE.Vector4()) }, // xyz, source radius
  uLCol: { value: Array.from({ length: MAXL }, () => new THREE.Vector3()) }, // radiant intensity
  uCar: { value: new THREE.Matrix4() },
  uCarInv: { value: new THREE.Matrix4() },
  uCarPos: { value: new THREE.Vector3() },
  uNoise: { value: null },
  uDepth: { value: null },
  uUseDepth: { value: 0 },
  uRes: { value: new THREE.Vector2(1, 1) },
  uNear: { value: 0.1 }, uFar: { value: 3000 },
  uJit: { value: 0 },
  uSteps: { value: 32 },
  uVP1: { value: new THREE.Matrix4() }, uDt: { value: 0 }, uSub: { value: 1 }, uLamp: { value: 1 }, // next sub-frame, so ribbons bridge the gap
  uPass: { value: 0 }, // 0 main, 1 planar reflection, 2 cubemap
};
export const GLSL = /* glsl */ `
#define MAXL ${MAXL}
uniform float uTime; uniform vec4 uLPos[MAXL]; uniform vec3 uLCol[MAXL];
uniform float uJit; uniform float uPass;
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float h31(vec3 q){q=fract(q*.1031);q+=dot(q,q.zyx+31.32);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.1;a*=.5;}return s;}
const vec3 SUN=vec3(.13,.045,-.99);
vec3 skyColor(vec3 d){
 float e=max(d.y,0.);
 float s=clamp(dot(normalize(d.xz+1e-5),normalize(SUN.xz))*.5+.5,0.,1.);
 vec3 hor=mix(vec3(.13,.07,.27),vec3(1.05,.30,.15),pow(s,3.5));
 vec3 mid=mix(vec3(.035,.035,.14),vec3(.30,.055,.25),pow(s,2.));
 vec3 c=mix(hor,mid,smoothstep(0.,.17,e));
 c=mix(c,vec3(.010,.016,.062),smoothstep(.08,.62,e));
 float g=clamp(dot(d,normalize(SUN)),0.,1.);
 c+=vec3(1.3,.42,.13)*pow(g,26.)*.55+vec3(2.2,.95,.35)*pow(g,420.)*.8;
 return c;
}
vec3 haze(vec3 col,vec3 wp){
 vec3 v=wp-cameraPosition; float d=length(v); vec3 dir=v/max(d,1e-3);
 float hh=max(.5*(wp.y+cameraPosition.y),0.);
 float od=d*(1./520.)*exp(-hh/170.);
 float f=1.-exp(-od*1.15);
 vec3 h=skyColor(normalize(vec3(dir.x,.03,dir.z)))*.62;
 h+=vec3(.05,.03,.10);
 return mix(col,h,f);
}
vec3 blast(vec3 wp,vec3 n,float wrap){
 vec3 s=vec3(0.);
 for(int i=0;i<MAXL;i++){ if(uLCol[i].x<=0.)continue;
  vec3 L=uLPos[i].xyz-wp; float d2=dot(L,L); L*=inversesqrt(d2);
  s+=uLCol[i]*max((dot(n,L)+wrap)/(1.+wrap),0.)/(d2+uLPos[i].w*uLPos[i].w);}
 return s;}
`;
// Blend factors that never touch dst alpha: scene alpha is the car/static motion-blur mask.
export const additive = {
  transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
};
export const premult = {
  transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
};
export const shader = (o) => new THREE.ShaderMaterial({ ...o, uniforms: { ...U, ...(o.uniforms || {}) } });
