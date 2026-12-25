import * as THREE from 'three';
import { U } from './shared.js';
const HF = THREE.HalfFloatType;
const vs = 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const raw = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });
export class Post {
  constructor(r) {
    this.r = r; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.sc = new THREE.Scene();
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.sc.add(this.q);
    const v = (x) => ({ value: x });
    this.comp = raw(/* glsl */`varying vec2 vUv; uniform sampler2D tS,tV; uniform sampler2D uDepth; uniform mat4 uIVP,uP1,uCarD; uniform vec2 uVR; uniform float uTaps,uNear,uFar,uTime,uJit;
      float lz(float z){z=z*2.-1.;return 2.*uNear*uFar/(uFar+uNear-z*(uFar-uNear));}
      float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      vec4 vol(vec2 uv){ // depth-aware upsample of the half-res volumetrics
        float zc=lz(texture2D(uDepth,uv).r); vec2 p=uv*uVR-.5,f=fract(p),b=floor(p); vec4 s=vec4(0.); float w=0.;
        for(int j=0;j<2;j++)for(int i=0;i<2;i++){ vec2 o=vec2(i,j),c=(b+o+.5)/uVR; float z=lz(texture2D(uDepth,c).r);
          float k=mix(1.-f.x,f.x,o.x)*mix(1.-f.y,f.y,o.y)/(.02+abs(z-zc)/zc)+1e-5; s+=texture2D(tV,c)*k; w+=k; } return s/w; }
      void main(){ vec2 uv=vUv; vec4 V=vol(uv);
        // heat shimmer around fire
        float hot=smoothstep(.15,2.5,V.r-V.b); vec2 sh=vec2(h(floor(uv*vec2(160.,90.))+floor(uTime*60.))-.5,h(floor(uv*vec2(160.,90.))+9.+floor(uTime*60.))-.5);
        vec4 c0=texture2D(tS,uv); float z=texture2D(uDepth,uv).r; vec4 wp=uIVP*vec4(vec3(uv,z)*2.-1.,1.); wp/=wp.w;
        float car=step(c0.a,.5); if(car>.5)wp=uCarD*wp; vec4 q=uP1*vec4(wp.xyz,1.); vec2 vel=(q.xy/q.w*.5+.5-uv); vel*=min(1.,.10/max(length(vel),1e-5));
        vec3 s=vec3(0.); float w=0.; float j=h(gl_FragCoord.xy+uJit*91.);
        for(int i=0;i<16;i++){ if(float(i)>=uTaps)break; vec2 u=uv+vel*((float(i)+j)/uTaps-.5); vec4 c=texture2D(tS,u); float k=(abs(step(c.a,.5)-car)<.5)?1.:.0; s+=c.rgb*k; w+=k; }
        s=w>0.?s/w:c0.rgb;
        gl_FragColor=vec4(s*(1.-V.a)+V.rgb,c0.a); }`,
      { tS: v(null), tV: v(null), uDepth: U.uDepth, uIVP: v(new THREE.Matrix4()), uP1: v(new THREE.Matrix4()), uCarD: v(new THREE.Matrix4()), uVR: v(new THREE.Vector2()), uTaps: v(6), uNear: U.uNear, uFar: U.uFar, uTime: U.uTime, uJit: U.uJit });
    this.add = raw('varying vec2 vUv; uniform sampler2D tS; uniform float uW; void main(){ vec3 c=texture2D(tS,vUv).rgb; c=min(max(c,0.),vec3(600.)); gl_FragColor=vec4(c*uW,1.);}', { tS: v(null), uW: v(1) },
      { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.down = raw(/* glsl */`varying vec2 vUv; uniform sampler2D tS; uniform vec2 uT; uniform float uF;
      vec3 g(vec2 o){vec3 c=texture2D(tS,vUv+o*uT).rgb; if(uF>.5){float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.55,2.2,l); c/=1.+l*.16;} return c;}
      void main(){ vec3 s=g(vec2(0))*4.; s+=(g(vec2(-1,-1))+g(vec2(1,-1))+g(vec2(-1,1))+g(vec2(1,1)))*2.; s+=g(vec2(-2,0))+g(vec2(2,0))+g(vec2(0,-2))+g(vec2(0,2)); gl_FragColor=vec4(s/16.,1.);}`, { tS: v(null), uT: v(new THREE.Vector2()), uF: v(0) });
    this.up = raw(/* glsl */`varying vec2 vUv; uniform sampler2D tS,tB; uniform vec2 uT; uniform float uK;
      void main(){ vec3 s=vec3(0.); for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){float k=(2.-abs(float(i)))*(2.-abs(float(j)));s+=texture2D(tS,vUv+vec2(i,j)*uT).rgb*k;} gl_FragColor=vec4(texture2D(tB,vUv).rgb+s/16.*uK,1.);}`, { tS: v(null), tB: v(null), uT: v(new THREE.Vector2()), uK: v(1) });
    this.streak = raw(/* glsl */`varying vec2 vUv; uniform sampler2D tS; uniform float uT; void main(){ vec3 s=vec3(0.); float w=0.; for(int i=-14;i<=14;i++){float x=float(i);float k=exp(-abs(x)*.16);s+=texture2D(tS,vUv+vec2(x*uT,0.)).rgb*k;w+=k;} gl_FragColor=vec4(s/w,1.);}`, { tS: v(null), uT: v(0) });
    this.fin = raw(/* glsl */`varying vec2 vUv; uniform sampler2D tA,tB,tK; uniform float uExp,uFrame,uFlash,uBloom,uFade; uniform vec2 uPx;
      float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      vec3 aces(vec3 v){ const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
        v=a*v; v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081); return clamp(b*v,0.,1.);}
      void main(){ vec2 c=vUv-.5; float r2=dot(c,c); vec2 ca=c*r2*.010;
        vec3 s=vec3(texture2D(tA,vUv-ca).r,texture2D(tA,vUv).g,texture2D(tA,vUv+ca).b);
        s+=texture2D(tB,vUv).rgb*uBloom; s+=texture2D(tK,vUv).rgb*vec3(.55,.75,1.25)*.05;
        s*=uExp; s*=mix(1.,.42,smoothstep(.10,.62,r2)); s*=1.+uFlash*vec3(3.2,2.3,1.4);
        s=aces(s*1.05); s=mix(s,s*s*(3.-2.*s),.22);
        float l=dot(s,vec3(.2126,.7152,.0722)); s=mix(vec3(l),s,1.08); s+=vec3(.004,.002,.010)*(1.-l);
        s=clamp(s,0.,1.); s=mix(12.92*s,1.055*pow(s,vec3(1./2.4))-.055,step(.0031308,s));
        float g=h(gl_FragCoord.xy+fract(uFrame*.61803)*vec2(517.,911.))+h(gl_FragCoord.yx+fract(uFrame*.754877)*vec2(311.,173.))-1.; s+=g*.016*(1.1-l);
        gl_FragColor=vec4(s*uFade,1.);}`, { tA: v(null), tB: v(null), tK: v(null), uExp: v(1), uFrame: v(0), uFlash: v(0), uBloom: v(0.46), uFade: v(1), uPx: v(new THREE.Vector2()) });
  }
  size(w, h, opt) {
    this.dispose?.(); const rt = (a, b, o = {}) => new THREE.WebGLRenderTarget(Math.max(2, Math.round(a)), Math.max(2, Math.round(b)), { type: HF, depthBuffer: false, ...o });
    this.scene = rt(w, h, { depthBuffer: true, samples: opt.msaa || 0 }); this.scene.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.refl = rt(w * .5, h * .5, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.vol = rt(w * opt.vol, h * opt.vol); this.compRT = rt(w, h); this.acc = rt(w, h);
    this.mips = []; let a = w / 2, b = h / 2; for (let i = 0; i < 7; i++) { this.mips.push([rt(a, b), rt(a, b)]); a /= 2; b /= 2; }
    this.sk = rt(w / 4, h / 8);
    const all = [this.scene, this.refl, this.vol, this.compRT, this.acc, this.sk, ...this.mips.flat()];
    this.dispose = () => { this.scene.depthTexture.dispose(); all.forEach((x) => x.dispose()); };
    this.w = w; this.h = h;
  }
  pass(m, rt) { this.q.material = m; this.r.setRenderTarget(rt); this.r.render(this.sc, this.cam); }
  bloomAndFinish(target = null) {
    const M = this.mips; let src = this.acc;
    M.forEach(([a], i) => { this.down.uniforms.tS.value = src.texture; this.down.uniforms.uT.value.set(1 / src.width, 1 / src.height); this.down.uniforms.uF.value = i === 0 ? 1 : 0; this.pass(this.down, a); src = a; });
    this.streak.uniforms.tS.value = M[2][0].texture; this.streak.uniforms.uT.value = 2.2 / M[2][0].width; this.pass(this.streak, this.sk);
    let up = M[M.length - 1][0];
    for (let i = M.length - 2; i >= 0; i--) { this.up.uniforms.tS.value = up.texture; this.up.uniforms.tB.value = M[i][0].texture; this.up.uniforms.uT.value.set(1 / up.width, 1 / up.height); this.up.uniforms.uK.value = 0.82; this.pass(this.up, M[i][1]); up = M[i][1]; }
    const f = this.fin.uniforms; f.tA.value = this.acc.texture; f.tB.value = up.texture; f.tK.value = this.sk.texture; this.pass(this.fin, target);
  }
}
