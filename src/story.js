// The film as pure functions. film time t (0..10) -> world time s -> car, wheels, events.
import * as THREE from 'three';
import { spline, smooth, smoother, lerp, clamp, fbm1 } from './util.js';
import { RF, RR } from './car.js';

export const DUR = 10, FPS = 60, SHUTTER = 0.5 / FPS;
export const CUTS = [0, 3, 6, 8, 10];
export const shotOf = (t) => (t < 3 ? 0 : t < 6 ? 1 : t < 8 ? 2 : 3);

// Playback rate: real time until 8 s, then slow motion with a ramp back up as the car leaves.
const S8 = 7.905;
const rateK = spline([[8, 0.34], [8.32, 0.30], [8.52, 0.15], [9.26, 0.135], [9.42, 0.24], [9.62, 0.80], [9.74, 0.9], [10, 0.5]]);
export const rate = (t) => (t < 8 ? 1 : rateK(t));
const NT = 2000, ST = new Float64Array(NT + 1);
{ let s = S8; ST[0] = s; for (let i = 1; i <= NT; i++) { s += rateK(8 + ((i - 0.5) / NT) * 2) * (2 / NT); ST[i] = s; } }
export function worldTime(t) { if (t < 8) return t; const u = clamp((t - 8) / 2) * NT, i = Math.min(NT - 1, Math.floor(u)); return lerp(ST[i], ST[i + 1], u - i); }

export const speed = spline([[-2, 24], [0, 27], [1, 36], [3, 50], [4.5, 47], [6, 50], [7.7, 63], [12, 63]]);
const DS = 1 / 480, S_MIN = -2, S_MAX = 11, ND = Math.round((S_MAX - S_MIN) / DS), DT = new Float64Array(ND + 1);
{ let d = 0; for (let i = 1; i <= ND; i++) { d += speed(S_MIN + (i - 0.5) * DS) * DS; DT[i] = d; } const o = DT[Math.round(-S_MIN / DS)]; for (let i = 0; i <= ND; i++) DT[i] -= o; }
export function dist(s) { const u = clamp((s - S_MIN) / DS, 0, ND - 1e-6), i = Math.floor(u); return lerp(DT[i], DT[i + 1], u - i); }

// lateral position: weave between blasts
const K = [[-2, 1.6], [0.2, 1.9], [2.6, -1.4], [3.3, 0.9], [3.95, -2.6], [4.65, 2.3], [5.3, -2.3], [6.0, 0.3], [6.7, -0.4], [7.6, 0.0], [12, 0]];
export function lateral(s) { if (s <= K[0][0]) return K[0][1]; for (let i = 0; i < K.length - 1; i++) if (s <= K[i + 1][0]) return lerp(K[i][1], K[i + 1][1], smoother(K[i][0], K[i + 1][0], s)); return 0; }

export const FIRE_D = dist(7.62) + 17;   // centre of the great fireball
export const FIRE_IN = 7.62;
export const burn = (s) => smooth(7.62, 7.8, s) * lerp(1, 0.55, smooth(8.2, 9.0, s));

const E = new THREE.Euler(0, 0, 0, 'YXZ');
export function carPose(s, out = {}) {
  const h = 0.02, x = lateral(s), v = speed(s);
  const vx = (lateral(s + h) - lateral(s - h)) / (2 * h), axx = (lateral(s + h) - 2 * x + lateral(s - h)) / (h * h);
  const az = (speed(s + 0.05) - speed(s - 0.05)) / 0.1;
  const slide = smooth(3.2, 3.8, s) * (1 - smooth(5.6, 6.1, s));
  const yaw = -Math.atan2(vx, v) * (1 + 1.5 * slide) - axx * 0.0011 * slide;
  let jolt = 0, jr = 0;
  for (const e of EVENTS) { const a = s - e.s; if (a > 0 && a < 0.8) { const k = Math.exp(-a * 6) * e.jolt; jolt += k * Math.sin(a * 34) * 0.035; jr += k * Math.sin(a * 27) * 0.03 * -Math.sign(e.x - x || 1); } }
  const rumble = fbm1(s * 13, 2) * 0.0035;
  out.pos = (out.pos || new THREE.Vector3()).set(x, Math.max(0, jolt * 0.6) + 0.0, -dist(s));
  E.set(clamp(az * 0.0016, -0.012, 0.022) + jolt * 0.25 + rumble * 0.5, yaw, clamp(axx * 0.0007, -0.05, 0.05) + jr + rumble * 0.4);
  out.quat = (out.quat || new THREE.Quaternion()).setFromEuler(E);
  out.mat = (out.mat || new THREE.Matrix4()).compose(out.pos, out.quat, ONE);
  out.spinF = -dist(s) / RF; out.spinR = -dist(s) / RR;
  out.steer = clamp(-axx * 0.0032 + yaw * -0.55 * slide, -0.42, 0.42);
  out.x = x; out.v = v; out.s = s;
  return out;
}
const ONE = new THREE.Vector3(1, 1, 1);

// Blast schedule. d = metres down the road, x = lateral, R = fireball radius.
const at = (s, lead) => dist(s) + lead;
export const EVENTS = [
  { s: 3.12, x: -12.5, d: at(3.12, 13), R: 6.2, jolt: 0.6 },
  { s: 3.46, x: 1.9, d: at(3.46, 24), R: 1.5, jolt: 1.0 },
  { s: 3.86, x: -13.5, d: at(3.86, 12), R: 7.4, jolt: 0.8 },
  { s: 4.24, x: -6.6, d: at(4.24, 21), R: 5.0, jolt: 1.1 },
  { s: 4.60, x: -15.0, d: at(4.6, 10), R: 8.0, jolt: 0.7 },
  { s: 4.86, x: 2.0, d: at(4.86, 24), R: 1.6, jolt: 1.1 },
  { s: 5.18, x: -11.5, d: at(5.18, 14), R: 7.0, jolt: 0.9 },
  { s: 5.56, x: -14.0, d: at(5.56, 13), R: 8.4, jolt: 0.8 },
  { s: 5.86, x: 10.5, d: at(5.86, 34), R: 6.0, jolt: 0.6 },
];
