// Synthesises the soundtrack from the film's own timeline, then muxes it into the MP4.
// Everything is generated: no samples. Same code in, same waveform out.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import ffmpeg from 'ffmpeg-static'; import * as THREE from 'three';
import { DUR, CUTS, worldTime, rate, speed, dist, lateral, carPose, EVENTS, FIRE_D, shotOf } from '../src/story.js';
import { cameraAt } from '../src/camera.js'; import { rng, lerp, clamp, smooth, spline, fbm1 } from '../src/util.js';
const SR = 48000, N = DUR * SR, TAU = Math.PI * 2, CR = 200, NC = N / CR + 2;
const dry = [new Float64Array(N), new Float64Array(N)], wet = new Float64Array(N);
const noise = (seed) => { const r = rng(seed); return () => r() * 2 - 1; };
const svf = () => { let a = 0, b = 0; return (x, f, q) => { const g = Math.tan(Math.PI * Math.min(f, 20000) / SR), k = 1 / q, h = 1 / (1 + g * (g + k)), v3 = x - b, v1 = h * (a + g * v3), v2 = b + g * v1; a = 2 * v1 - a; b = 2 * v2 - b; return { l: v2, b: v1 * k, h: x - k * v1 - v2 }; }; };
const mix = (i, x, pan, rev = .2) => { if (i < 0 || i >= N) return; const a = (clamp(pan, -1, 1) + 1) * Math.PI / 4; dry[0][i] += x * Math.cos(a); dry[1][i] += x * Math.sin(a); wet[i] += x * rev; };

/* listener and car, sampled from the real camera */
const C = Array.from({ length: NC }, (_, k) => { const t = Math.min(k * CR / SR, DUR - 1e-4), s = worldTime(t), car = carPose(s), cam = cameraAt(t, s, car); return { t, s, pos: car.pos.clone(), cam, r: rate(t), shot: shotOf(t) }; });
const pan = (p, cam) => { const v = p.clone().sub(cam.pos), d = v.length(); v.applyQuaternion(cam.quat.clone().invert()); return { d, p: clamp(v.x / Math.max(d, 1.5), -1, 1) * .8 }; };
C.forEach((c) => Object.assign(c, pan(c.pos, c.cam)));
C.forEach((c, k) => { const a = C[Math.max(0, k - 2)], b = C[Math.min(NC - 1, k + 2)]; const j = a.shot === c.shot ? a : c, q = b.shot === c.shot ? b : c; c.vr = q === j ? 0 : (q.d - j.d) / Math.max(1e-4, q.t - j.t); c.dop = 343 / (343 + clamp(c.vr, -90, 90)); });
const at = (key, i) => { const u = i / CR, k = Math.floor(u), f = u - k, a = C[k], b = C[k + 1]; return a.shot === b.shot ? lerp(a[key], b[key], f) : a[key]; };

/* engine: eight-cylinder, gear changes under acceleration, lift-off crackle */
const SH = [[-2, 0], [.85, 1], [1.95, 2], [3.2, 3], [6.55, 4]]; // upshift times
const rpmK = [spline([[-2, 3000], [0, 3400], [.25, 5200], [.85, 9000]]), spline([[.85, 5300], [1.95, 9000]]), spline([[1.95, 5500], [3.2, 8800]]), spline([[3.2, 5800], [3.8, 7600], [4.25, 5900], [4.8, 7900], [5.25, 6100], [6.1, 7900], [6.55, 8800]]), spline([[6.55, 5900], [7.7, 9100], [12, 9300]])];
const gear = (s) => { let g = 0; for (const [a, b] of SH) if (s >= a) g = b; return g; };
{ const n = noise(1), f1 = svf(), f2 = svf(), f3 = svf(), fl = svf(); let ph = 0, rpm = 3400; const rc = rng(9); let pop = 0;
  for (let i = 0; i < N; i++) { const s = at('s', i), r = at('r', i), g = gear(s), since = s - SH[g][0], cut = g ? 1 - Math.exp(-Math.max(0, since) * 34) : 1; const slow = Math.pow(r, .62);
    rpm += (rpmK[g](s) - rpm) * .0016; const f = rpm / 60 * 4 * at('dop', i) * slow * (1 + .004 * fbm1(s * 40, 3)); ph += f / SR;
    let x = 0; for (let h = 1; h <= 9; h++) x += Math.sin(TAU * ph * h * .5 + h * h * .7) * [0, .55, 1, .42, .72, .3, .45, .2, .28, .14][h]; // half orders give the growl
    x += (Math.sin(TAU * ph * .25) * .5 + Math.sin(TAU * ph * .75) * .35);
    x = Math.tanh(x * 1.5 + n() * .22 * (.6 + .4 * Math.sin(TAU * ph)));
    if (g && since > .01 && since < .16 && rc() < .0011) pop = 1; pop *= .9955; x = x * cut + n() * pop * 1.1;
    const open = lerp(900, 5200, clamp(r * 1.1)); const b = f1(x, 190 + f * .35, .8), c = f2(x, 1500 * slow, 1.1), e = f3(x, 3300 * slow, 1.6); let y = fl(b.b * .9 + c.b * .85 + e.b * .4 + b.l * .7, open, .7).l;
    const t = i / SR, d = at('d', i), sh = Math.floor(shotOf(t)); const gain = 2.6 / (d + 1.6) * [1.35, 1.1, 1.2, 1.25][sh] * (1 - .45 * smooth(7.55, 7.85, t) * (t < 8 ? 1 : 0));
    mix(i, y * gain * .62 * smooth(0, .06, t), at('p', i), .16); } }

/* road: wet tyre hiss, wind, swerve slides */
{ const n = noise(2), n2 = noise(3), a = svf(), b = svf(), c = svf(), q = svf(), wa = svf(), wb = svf();
  for (let i = 0; i < N; i++) { const s = at('s', i), r = at('r', i), t = i / SR, v = speed(s) / 60, d = at('d', i), k = 2.4 / (d + 2);
    const hiss = a(n(), 4200 * Math.pow(r, .5), .6).b * .30 * v * k, wind = b(n2(), (260 + 420 * v) * Math.pow(r, .4), .7);
    const h = .03, acc = Math.abs((lateral(s + h) - 2 * lateral(s) + lateral(s - h)) / (h * h)), sl = smooth(14, 60, acc) * smooth(3.2, 3.5, s) * (1 - smooth(5.7, 6, s)); const nn = n();
    const sq = c(nn, 980 + 130 * fbm1(s * 9, 4), 14).b * .5 + q(nn, 1530 + 160 * fbm1(s * 11, 5), 11).b * .28;
    mix(i, hiss + sq * sl * k * .55, at('p', i), .12); const buf = t < 6 || t >= 8 ? .10 : .16; dry[0][i] += wa(wind.b + wind.l * .5, 1800, .7).l * buf * v; dry[1][i] += wb(wind.b * .8 - wind.l * .5, 1700, .7).l * buf * v; } }
/* light gates and masts whipping past the lens */
{ const n = noise(4); let last = null; for (let k = 1; k < NC; k++) { const a = C[k - 1], b = C[k]; if (a.shot !== b.shot || b.t > 7.6) continue; for (const [z0, step, big] of [[20, 76, 1], [154, 26, .32]]) { const ia = Math.floor((z0 - a.cam.pos.z) / step), ib = Math.floor((z0 - b.cam.pos.z) / step); if (ib > ia) { const c = Math.round(b.t * SR), f = svf(), w = big === 1 ? .11 : .05; for (let j = -w * 2 * SR; j < w * 3 * SR; j++) { const u = j / SR, e = Math.exp(-(u * u) / (w * w * (u > 0 ? 1.4 : .5))); mix(Math.round(c + j), f(n(), 900 * Math.exp(-u * 5) + 200, 1).b * e * big * .34, u * 6 * (b.shot === 1 ? -1 : .4), .3); } } } } }

/* blasts */
const filmT = (s) => s; // every detonation happens before the slow motion
function blast(e, seed) { const t0 = filmT(e.s), c = C[Math.round((t0 + .03) * SR / CR)], P = new THREE.Vector3(e.x, 2, -e.d), { d, p } = pan(P, c.cam); const start = Math.round((t0 + d / 343 * .5) * SR), g = Math.min(1.25, .35 + e.R / 9) * 15 / (d + 9) * (e.big ? 3.1 : 1), R = rng(seed), n = noise(seed + 1), lo = svf(), mid = svf(), hi = svf(), dur = e.big ? 2.6 : 1.9, len = dur * SR; let ph = 0, crack = 0;
  const f0 = R.range(82, 104) * (e.big ? .8 : 1) * (e.R < 3 ? 1.35 : 1);
  for (let j = 0; j < len; j++) { const a = j / SR, i = start + j; if (i >= N) break; ph += (24 + f0 * Math.exp(-a * 9)) / SR; const w = n();
    const sub = Math.sin(TAU * ph) * Math.exp(-a * 3) * 1.1, body = lo(w, 210 + 2600 * Math.exp(-a * 5), .8).l * Math.exp(-a * 2.6) * 2.7, snap = hi(w, 2600, .6).h * Math.exp(-a * 42) * 1.5, tear = mid(w, 620 + 900 * Math.exp(-a * 10), 1.1).b * Math.exp(-a * 3.6) * 1.7 * (.7 + .5 * Math.sin(a * 140 + 5 * fbm1(a * 30, seed)));
    if (a > .18 && R() < .0009 * Math.exp(-a * 1.8)) crack = R.range(.3, 1); crack *= .994; // debris landing
    let x = Math.tanh((sub + body + tear) * 1.35) + snap + hi(w * crack, 3100, 2).b * .28;
    // the camera races away from it: re-pan as the shot moves
    const k = C[Math.min(NC - 1, Math.floor(i / CR))], q = j % 480 === 0 ? (blast.q = pan(P, k.cam)) : blast.q; const at2 = (d + 9) / (Math.max(q.d, d * .6) + 9);
    const cutAway = i / SR >= 8 ? .35 : 1; mix(i, x * g * .80 * lerp(1, at2, smooth(.1, .7, a)) * cutAway * (1 - smooth(dur - .3, dur, a)), lerp(p, q.p, smooth(0, .3, a)) * .75, .42); } }
EVENTS.forEach((e, i) => blast(e, 100 + i * 7));
[{ s: 6.42, x: -9.5, R: 7 }, { s: 6.5, x: 10, R: 7 }, { s: 6.6, x: 0, R: 13 }, { s: 6.72, x: 2, R: 10 }, { s: 6.96, x: 12, R: 8 }].forEach((e, i) => blast({ ...e, d: FIRE_D, big: true }, 300 + i * 11));

/* the great fire: roar that grows, swallows the car, then turns deep in slow motion */
{ const mk = (sd) => ({ n: noise(sd), a: svf(), b: svf(), c: svf(), p: svf() }), ch = [mk(20), mk(21)], R = rng(77); const pop = [0, 0];
  for (let i = 0; i < N; i++) { const t = i / SR; if (t < 6.45) continue; const s = at('s', i), r = at('r', i); let lvl;
    if (t < 8) { const d = Math.max(0, FIRE_D - 16 - dist(s)); lvl = smooth(6.45, 6.9, t) * 9 / (d + 8); } else lvl = lerp(.62, .5, smooth(8.2, 9.2, t)) * (1 - .12 * smooth(9.8, 10, t));
    const k = Math.pow(r, .55); ch.forEach((q, c) => { const w = q.n(), fl = 1 + .55 * fbm1(s * 9, 30 + c) + .3 * fbm1(s * 31, 33 + c); if (R() < .0006 * lvl) pop[c] = R.range(.2, .9); pop[c] *= .985;
      const x = q.a(w, 170 * k + 60, .9).l * 2.3 + q.b(w, 620 * k, .8).b * .75 + q.c(w, 2400 * k, .8).b * .20 + q.p(w * pop[c], 2700, 3).b * .7; dry[c][i] += Math.tanh(x * fl * 1.2) * lvl * .52; wet[i] += x * lvl * .05; }); } }
/* cuts and slow motion: riser into the fire, sub drop, time ramp, fly-by */
{ const n = noise(40), a = svf(), b = svf(), c2 = svf(); let ph = 0, pb = 0; const FP = 9.655;
  for (let i = 0; i < N; i++) { const t = i / SR; let x = 0;
    if (t > 7.0 && t < 8) { const u = t - 7; x += a(n(), 300 + 4200 * u * u * u, 2.2).b * u * u * u * .55; }
    if (t >= 7.98 && t < 9.6) { const u = t - 7.98; ph += (26 + 62 * Math.exp(-u * 3.4)) / SR; x += Math.sin(TAU * ph) * Math.exp(-u * 1.5) * smooth(0, .015, u) * .95; }
    if (t > 9.05 && t < FP) { const u = (t - 9.05) / (FP - 9.05); x += b(n(), 200 + 2600 * u * u * u, 1.6).b * u * u * .5; }
    mix(i, x, 0, .3);
    if (t > 9.35) { const u = t - FP, e = Math.exp(-Math.pow(u / (u < 0 ? .075 : .17), 2)); pb += (u < 0 ? 118 : 118 * Math.exp(-u * 3)) / SR; const w = c2(n(), u < 0 ? 1900 : 300 + 1600 * Math.exp(-u * 11), .8); mix(i, Math.tanh((w.b + w.l * .9 + Math.sin(TAU * pb) * .5) * 1.4) * e * .95, clamp(.1 + u * 7, -.2, .95), .35); } } }
/* city bed */
{ const n = noise(50), a = svf(), b = svf(); let p1 = 0; for (let i = 0; i < N; i++) { const t = i / SR, g = (1 - smooth(6.6, 7.4, t)) * smooth(0, .4, t); if (g <= 0) break; p1 += 60 / SR; const h = (Math.sin(TAU * p1) + .5 * Math.sin(TAU * p1 * 2) + .3 * Math.sin(TAU * p1 * 3.01)) * .010, w = n(); dry[0][i] += (h + a(w, 420, .7).l * .035) * g; dry[1][i] += (h + b(-w, 390, .7).l * .035) * g; } }

/* street reverb: eight-line feedback network */
{ const L = [1557, 1867, 2203, 2539, 2887, 3271, 3643, 4099], B = L.map((l) => new Float64Array(l)), P = L.map(() => 0), lp = L.map(() => 0); let hp = 0, hx = 0;
  for (let i = 0; i < N; i++) { hp = .985 * (hp + wet[i] - hx); hx = wet[i]; const o = B.map((b, k) => b[P[k]]), m = o.reduce((a, b) => a + b, 0) * .25; let l = 0, r = 0; for (let k = 0; k < 8; k++) { lp[k] += (o[k] - m - lp[k]) * .42; B[k][P[k]] = hp + lp[k] * .80; P[k] = (P[k] + 1) % L[k]; if (k % 2) l += o[k] * (k & 2 ? 1 : -1); else r += o[k] * (k & 2 ? 1 : -1); } dry[0][i] += l * .26; dry[1][i] += r * .26; } }

/* master: glue compression, look-ahead limiter, fades */
{ let env = 0; const G = new Float64Array(N); for (let i = 0; i < N; i++) { const p = Math.max(Math.abs(dry[0][i]), Math.abs(dry[1][i])) * 1.0; env += (p - env) * (p > env ? .003 : .00012); G[i] = env > .42 ? Math.pow(env / .42, -.42) : 1; }
  const LA = 240, lim = new Float64Array(N); let g = 1; for (let i = 0; i < N; i++) { const j = Math.min(N - 1, i + LA), pk = Math.max(Math.abs(dry[0][j] * G[j]), Math.abs(dry[1][j] * G[j])) * 1.25, want = pk > .84 ? .84 / pk : 1; g = want < g ? g + (want - g) * .025 : g + (want - g) * .00018; lim[i] = g; }
  const buf = Buffer.alloc(44 + N * 4); buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
  let bad = 0; for (let i = 0; i < N; i++) { const f = Math.min(1, i / 600) * (1 - smooth(9.90, 10, i / SR)); for (let c = 0; c < 2; c++) { let x = dry[c][i] * G[i] * 1.25 * lim[i] * f; if (!Number.isFinite(x)) { bad++; x = 0; } x = Math.abs(x) > .8 ? Math.sign(x) * (.8 + .13 * Math.tanh((Math.abs(x) - .8) / .13)) : x; buf.writeInt16LE(Math.round(x * .80 * 32767), 44 + i * 4 + c * 2); } }
  if (bad) throw new Error(bad + ' bad samples'); fs.writeFileSync('public/neon-inferno.wav', buf); }
const mp4 = 'public/neon-inferno.mp4'; if (fs.existsSync(mp4)) { const tmp = 'public/.mux.mp4'; execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', mp4, '-i', 'public/neon-inferno.wav', '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '320k', '-t', '10', '-movflags', '+faststart', tmp]); fs.renameSync(tmp, mp4); console.log('sound added to', mp4); }
