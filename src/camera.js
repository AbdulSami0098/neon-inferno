// Camera direction. Every shot is a pure function of film time t and the car pose.
import * as THREE from 'three';
import { smooth, smoother, lerp, spline, fbm1, clamp } from './util.js';
import { EVENTS, FIRE_D, dist, lateral, worldTime } from './story.js';
const m = new THREE.Matrix4(), V = (x, y, z) => new THREE.Vector3(x, y, z);
export function look(pos, tgt, fov, extra = {}, roll = 0) {
  m.lookAt(pos, tgt, V(Math.sin(roll), Math.cos(roll), 0));
  const quat = new THREE.Quaternion().setFromRotationMatrix(m);
  if (extra.shake) { const k = extra.shake, f = extra.sf ?? 15, u = extra.u; quat.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(fbm1(u * f, 11) * k * 0.034, fbm1(u * f, 12) * k * 0.030, fbm1(u * f * .8, 13) * k * 0.03))); pos.x += fbm1(u * f, 14) * k * 0.10; pos.y = Math.max(0.12, pos.y + fbm1(u * f, 15) * k * 0.10); }
  return { pos, quat, fov, focus: extra.focus ?? pos.distanceTo(tgt), ap: 0.012, ...extra };
}
// blast energy felt by the camera
function kick(s, pos) { let k = 0; for (const e of EVENTS) { const a = s - e.s; if (a > 0 && a < 1.2) k += Math.exp(-a * 4.2) * e.R * 5.5 / (8 + Math.hypot(e.x - pos.x, -e.d - pos.z)); } return Math.min(k, 1.9); }
export const S4 = { d: dist(worldTime(9.66)) + .4, x: 1.95 }; // the car's flank clears the lens at 9.66 s

export function cameraAt(t, s, car) {
  const c = car.pos;
  if (t < 3) { // 1: low chase. Starts tight on the rear quarter, car pulls away as it accelerates
    const u = t / 3, back = spline([[0, 4.3], [0.9, 5.4], [2.1, 6.6], [3, 7.6]])(t), x = lerp(2.7, -1.0, smoother(0, 2.7, t)), y = spline([[0, 0.36], [1.2, 0.55], [3, 0.85]])(t);
    const lag = lateral(s - 0.22);
    const pos = V(lag + x, y, c.z + back), tgt = V(lerp(c.x + 0.2, c.x * 0.7, u), lerp(0.75, 1.35, smooth(0, 2.4, t)), c.z - lerp(1.0, 9, u));
    return look(pos, tgt, spline([[0, 38], [1.4, 46], [3, 56]])(t), { shake: 0.10 + 0.20 * u, u: s, sf: 9, focus: back + 0.5, ap: 0.02 }, lerp(-0.03, 0.025, smoother(0.2, 2.8, t)));
  }
  if (t < 6) { // 2: side tracking inside the barrier, front-quarter to rear-quarter
    const u = (t - 3) / 3, lead = spline([[3, -4.6], [4.1, -1.2], [5.0, 1.2], [6, 5.0]])(t), y = spline([[3, 0.62], [4.4, 1.0], [6, 1.45]])(t);
    const pos = V(lerp(7.4, 8.3, smooth(0, .6, u)), y, c.z + lead);
    const tgt = V(c.x - 1.6, lerp(0.95, 1.5, smooth(.1, .8, u)), c.z + lerp(1.2, -2.2, smoother(0, 1, u)));
    return look(pos, tgt, spline([[3, 36], [4.4, 43], [6, 44]])(t), { shake: 0.16 + kick(s, pos), u: s, focus: Math.hypot(pos.x - c.x, pos.z - c.z), ap: 0.010 }, 0.02 * Math.sin(u * 5));
  }
  if (t < 8) { // 3: high-to-low chase straight at the fireball, following the car in
    const u = (t - 6) / 2, back = spline([[6, 9.6], [7.0, 7.2], [7.6, 6.2], [8, 6.6]])(t);
    const pos = V(lerp(-2.4, 0.9, smoother(0, .85, u)) + lateral(s - 0.15), spline([[6, 2.5], [7.1, 1.15], [8, 0.85]])(t), c.z + back);
    const tgt = V(lerp(c.x, 0, .6), spline([[6, 1.8], [6.9, 3.2], [7.5, 2.3], [8, 1.3]])(t), c.z - 14);
    const near = smooth(6.35, 6.5, s) * Math.exp(-Math.max(0, s - 6.45) * 1.8) * 1.5 + smooth(7.0, 7.7, s) * 0.75;
    return look(pos, tgt, spline([[6, 46], [7.3, 54], [8, 64]])(t), { shake: 0.2 + near, u: s, focus: back, ap: 0.008, exp: lerp(1, .80, smooth(6.5, 7.5, s)), flash: smooth(7.86, 8.0, t) * .5 + Math.exp(-Math.pow((s - 6.47) / .05, 2)) * .05 }, lerp(0.05, -0.02, u));
  }
  // 4: planted on the wet road, facing the fire
  const pass = smooth(9.50, 9.72, t), cz = -S4.d, push = (t - 8) * 0.35;
  const pos = V(S4.x, 0.36 + push * .06, cz - push * .5);
  const follow = smoother(9.36, 9.80, t); // short whip as it goes by
  const tgt = V(lerp(.30, 0.25, follow), lerp(1.30, 1.75, follow), cz + 14);
  const near = Math.exp(-Math.pow((t - 9.66) / 0.085, 2));
  return look(pos, tgt, spline([[8, 31], [8.5, 27], [9.3, 25], [9.66, 42], [10, 44]])(t), { shake: 0.05 + near * 1.3 + 0.35 * smooth(9.45, 9.6, t) * (1 - smooth(9.7, 10, t)), u: t, sf: 13, focus: clamp(Math.abs(c.z - pos.z) - 2, 2.2, 30), ap: 0.014, exp: .95, flash: (1 - smoother(8, 8.16, t)) * .8 }, lerp(-0.05, 0.015, follow));
}
