import * as THREE from 'three';
import { U } from './shared.js';
import { Post } from './post.js';
import { buildCar } from './car.js';
import { buildCity, buildRoad } from './city.js';
import { halton } from './util.js';
import * as story from './story.js';
import { cameraAt } from './camera.js';
import { buildFX } from './fx.js';

export class Engine {
  constructor(canvas, { game = false } = {}) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    r.setPixelRatio(1); r.toneMapping = THREE.NoToneMapping; r.autoClear = false; r.info.autoReset = false;
    this.scene = new THREE.Scene(); this.car = buildCar(); this.city = buildCity({ tile: game }); this.road = buildRoad();
    this.scene.add(this.city, this.road.mesh, this.car.group);
    this.fx = buildFX(this, game);
    this.lights = Array.from({ length: 4 }, () => { const l = new THREE.PointLight(0xffffff, 0, 0, 2); this.scene.add(l); return l; });
    // dusk key from the horizon plus a cool overhead fill standing in for the lamp canopy
    const key = new THREE.DirectionalLight(0xff8a55, 1.5); key.position.set(3, 1.1, -10); const fill = new THREE.HemisphereLight(0x8fa0ff, 0x24122c, 0.55); this.scene.add(key, fill);
    this.cubeRT = new THREE.WebGLCubeRenderTarget(192, { type: THREE.HalfFloatType });
    this.cube = new THREE.CubeCamera(0.3, 2800, this.cubeRT); this.pm = new THREE.PMREMGenerator(r); this.envRT = null;
    this.cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 3000); this.cam.matrixAutoUpdate = false; this.vc = new THREE.PerspectiveCamera(); this.vc.matrixAutoUpdate = false;
    this.post = new Post(r); this.stage = 3;
  }
  size(w, h, { msaa = 0, vol = 0.5 } = {}) { this.r.setSize(w, h, false); this.post.size(w, h, { msaa, vol }); this.w = w; this.h = h; }
  pose(t, camOverride) { // all state for film time t
    const s = story.worldTime(t), car = story.carPose(s), cam = camOverride ? camOverride(t, s, car) : cameraAt(t, s, car);
    return { t, s, car, cam };
  }
  setCam(c, st) {
    c.fov = st.fov; c.aspect = this.w / this.h; c.near = 0.1; c.far = 3000; c.updateProjectionMatrix();
    c.position.copy(st.pos); c.quaternion.copy(st.quat); c.updateMatrix(); c.updateMatrixWorld(true); c.matrixWorldInverse.copy(c.matrixWorld).invert();
  }
  apply(p) {
    const { car } = p, C = this.car; C.group.matrixAutoUpdate = false; C.group.matrix.copy(car.mat); C.group.matrixWorldNeedsUpdate = true;
    for (const w of C.wheels) { w.spin.rotation.x = w.front ? car.spinF : car.spinR; w.steer.rotation.y = w.front ? car.steer : 0; }
    U.uTime.value = p.s; U.uCar.value.copy(car.mat); U.uCarInv.value.copy(car.mat).invert(); U.uCarPos.value.copy(car.pos);
    this.fx.update(p, this.stage);
    const L = [...this.fx.lights].map((l) => ({ l, k: l.i / (l.pos.distanceToSquared(car.pos) + 9) })).sort((a, b) => b.k - a.k);
    this.lights.forEach((pl, i) => { const q = L[i]; if (q && q.l.i > 0) { pl.position.copy(q.l.pos); pl.color.setRGB(...q.l.col); pl.intensity = q.l.i * 1.5; } else pl.intensity = 0; });
  }
  env(p) {
    U.uPass.value = 2; U.uUseDepth.value = 0; U.uSteps.value = 14; U.uJit.value = 0.5; this.car.group.visible = false;
    this.cube.position.copy(p.car.pos).add(new THREE.Vector3(0, 0.75, 0)); this.fx.mount(this.scene, true);
    this.r.autoClear = true; this.cube.update(this.r, this.scene); this.r.autoClear = false;
    this.fx.mount(this.scene, false); this.car.group.visible = true;
    this.envRT = this.pm.fromCubemap(this.cubeRT.texture, this.envRT); this.scene.environment = this.envRT.texture; this.scene.environmentIntensity = 2.0;
  }
  reflection() {
    const r = this.r, c = this.cam, v = this.vc, P = this.post;
    const e = c.matrixWorld.elements, pos = new THREE.Vector3(e[12], -e[13], e[14]), fwd = new THREE.Vector3(-e[8], e[9], -e[10]), up = new THREE.Vector3(e[4], -e[5], e[6]);
    // Built by hand: v.lookAt() would read last frame's matrixWorld and leak state between frames.
    v.position.copy(pos); v.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, pos.clone().add(fwd), up)); v.updateMatrix(); v.matrixWorld.copy(v.matrix); v.matrixWorldInverse.copy(v.matrixWorld).invert();
    v.projectionMatrix.copy(c.projectionMatrix); v.projectionMatrixInverse.copy(c.projectionMatrixInverse); v.near = c.near; v.far = c.far; v.matrixWorldAutoUpdate = false;
    this.road.uTM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    U.uPass.value = 1; U.uUseDepth.value = 0; this.road.mesh.visible = false;
    r.setRenderTarget(P.refl); r.clear(); r.render(this.scene, v); this.fx.render(r, v); this.road.mesh.visible = true; this.road.uRefl.value = P.refl.texture;
  }
  // Render film time t. n sub-frames spread over a 180-degree shutter give true motion blur, AA and depth of field.
  render(t, { n = 1, camOverride = null, steps = 30, envEvery = true, target = null, frame = null, end = null, shutter = story.SHUTTER } = {}) {
    const r = this.r, P = this.post; frame ??= Math.round(t * story.FPS); const shot = story.shotOf(t);
    const p0 = this.pose(t, camOverride); this.apply(p0); if (envEvery || !this.envRT) this.env(p0);
    r.setRenderTarget(P.acc); r.setClearColor(0, 0); r.clear();
    const dt = shutter / n; U.uSub.value = n;
    for (let i = 0; i < n; i++) {
      const tj = Math.min(t + (i + 0.5) * dt, end ?? story.CUTS[shot + 1] - 1e-5), p = this.pose(tj, camOverride); this.apply(p);
      const c = this.cam; this.setCam(c, p.cam); const vp1 = new THREE.Matrix4();
      { const q = this.pose(tj + dt, camOverride); const sv = c.matrixWorldInverse.clone(), sp = c.projectionMatrix.clone(); this.setCam(c, q.cam); vp1.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); P.comp.uniforms.uCarD.value.copy(q.car.mat).multiply(U.uCarInv.value); this.setCam(c, p.cam); U.uVP1.value.copy(vp1); U.uDt.value = q.s - p.s; }
      const ivp = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).invert();
      if (n > 1) { // lens + pixel jitter
        const jx = halton(i + 1, 2) - .5, jy = halton(i + 1, 3) - .5, a = halton(i + 1, 5) * 6.28318, rr = Math.sqrt(halton(i + 1, 7)) * (p.cam.ap ?? 0.012), ox = Math.cos(a) * rr, oy = Math.sin(a) * rr, F = p.cam.focus || 8, e = c.projectionMatrix.elements;
        c.position.add(new THREE.Vector3(ox, oy, 0).applyQuaternion(c.quaternion)); c.updateMatrix(); c.updateMatrixWorld(true); c.matrixWorldInverse.copy(c.matrixWorld).invert();
        e[8] += -e[0] * ox / F + jx * 2 / this.w; e[9] += -e[5] * oy / F + jy * 2 / this.h; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
      }
      U.uJit.value = (i + 0.5) / n; U.uSteps.value = Math.round(steps * .6); this.reflection();
      U.uPass.value = 0; U.uSteps.value = steps; r.setRenderTarget(P.scene); r.clear();
      const ck = this.inside; if (ck) { ck.visible = true; this.car.group.visible = false; } r.render(this.scene, c); if (ck) { ck.visible = false; this.car.group.visible = true; } // driver's view: cabin in the main pass only, reflections keep the car
      U.uDepth.value = P.scene.depthTexture; U.uUseDepth.value = 1; U.uRes.value.set(P.vol.width, P.vol.height);
      r.setRenderTarget(P.vol); r.setClearColor(0, 0); r.clear(); this.fx.fog(P, c, p); this.fx.render(r, c, 'vol');
      const u = P.comp.uniforms; u.tS.value = P.scene.texture; u.tV.value = P.vol.texture; u.uIVP.value.copy(ivp); u.uP1.value.copy(vp1); u.uVR.value.set(P.vol.width, P.vol.height); u.uTaps.value = n > 4 ? 5 : 11; P.pass(P.comp, P.compRT);
      U.uRes.value.set(P.w, P.h); this.fx.render(r, c, 'sparks');
      P.add.uniforms.tS.value = P.compRT.texture; P.add.uniforms.uW.value = 1 / n; P.pass(P.add, P.acc);
      U.uUseDepth.value = 0;
    }
    const f = P.fin.uniforms; f.uFrame.value = frame; f.uExp.value = p0.cam.exp ?? 1; f.uFlash.value = this.stage > 2 ? p0.cam.flash ?? 0 : 0; f.uFade.value = p0.cam.fade ?? 1;
    P.bloomAndFinish(target); r.setRenderTarget(null);
  }
}
