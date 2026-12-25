// Game rules only: no graphics, no DOM. Seeded, so a run can be replayed and tested.
import { rng, clamp, lerp, smooth } from '../util.js';
export const HALF = 7.75;             // furthest the car's centre can go before the barrier
export const SLOTS = [-7.2, -3.6, 0, 3.6, 7.2];
export const KILL_X = 2.15, KILL_Z = 3.6, KILL_T = 0.22; // blast core against the car body
export const AHEAD = 5;               // missiles land this far in front of the car's centre
const GX = 32, CELL = (HALF * 2) / (GX - 1);
// Which positions can still be reached alive? Spreads a set of cells through time past every pending blast.
export function escape(shots, x, t, speed, hold = 0, pad = .3) {
  let set = new Uint8Array(GX); set[Math.round((x + HALF) / CELL)] = 1; const end = Math.max(t, ...shots.map((m) => m.hit ? t : m.born + m.T)) + KILL_T, dt = .04; let carry = 0, u = t;
  while (u < end) { u += dt; carry += u - t > hold ? speed * dt : 0; const n = Math.floor(carry / CELL); carry -= n * CELL;
    for (let k = 0; k < n; k++) { const q = set.slice(); for (let i = 0; i < GX; i++) if (set[i]) { if (i) q[i - 1] = 1; if (i < GX - 1) q[i + 1] = 1; } set = q; }
    for (const m of shots) { const h = m.hit || m.born + m.T; if (u >= h - dt && u - dt <= h + KILL_T) for (let i = 0; i < GX; i++) if (Math.abs(i * CELL - HALF - m.x) < KILL_X + pad) set[i] = 0; } }
  return set.reduce((a, b) => a + b, 0); }
export class Sim {
  constructor(seed = 1, on = {}) { this.R = rng(seed); this.on = on; this.reset(); }
  reset() { Object.assign(this, { t: 0, x: 0, vx: 0, dist: 0, v: 40, score: 0, mult: 1, multT: 0, dodged: 0, close: 0, alive: true, armed: false, shots: [], next: 2.2, safe: 2, id: 0, steer: 0, gx: 0, gvx: 0, scrape: 0, time: 0 }); }
  arm() { this.armed = true; this.time = 0; this.next = 2.4; }
  fire(x, delay = 0, track = false, extra = 0) { const T = this.flight + extra; this.shots.push({ id: this.id++, x: clamp(x, -7.6, 7.6), born: this.t + delay, T, track, hit: 0, launched: false, dz: 0, side: this.R.sign() }); }
  get flight() { return lerp(1.75, 1.12, smooth(0, 110, this.time)) - .2 * smooth(120, 480, this.time); }
  pattern() { const R = this.R, k = this.time, here = SLOTS.reduce((b, s, i) => (Math.abs(s - this.x) < Math.abs(SLOTS[b] - this.x) ? i : b), 0);
    const opts = [['aim', 3]]; if (k > 9) opts.push(['pair', 3]); if (k > 20) opts.push(['wall3', 3]); if (k > 34) opts.push(['sweep', 1.6]); if (k > 45) opts.push(['track', 2]); if (k > 60) opts.push(['wall4', 2.6]);
    let r = R() * opts.reduce((a, o) => a + o[1], 0), name = 'aim'; for (const [n, w] of opts) { if ((r -= w) <= 0) { name = n; break; } }
    const near = (c, d) => [0, 1, 2, 3, 4].filter((i) => Math.abs(i - c) <= d);
    if (name === 'aim') { this.fire(this.x + R.range(-.5, .5)); this.safe = here; }
    else if (name === 'track') { this.fire(this.x, 0, true); this.safe = here; }
    else if (name === 'pair') { const d = here === 0 ? 1 : here === 4 ? -1 : R.sign(); this.fire(SLOTS[here]); this.fire(SLOTS[here + d], .07); this.safe = here; }
    else if (name === 'sweep') { const dir = this.x > 0 ? 1 : -1; // rolls in from the far side, your own edge stays open
      for (let i = 0; i < 4; i++) this.fire(SLOTS[dir > 0 ? i : 4 - i], 0, false, i * .17); this.safe = dir > 0 ? 4 : 0; this.next += .45; }
    else { const gaps = near(here, 2).filter((i) => name === 'wall3' || Math.abs(i - this.safe) <= 2), gap = R.pick(gaps.length ? gaps : [here]); let open = [gap]; if (name === 'wall3') open.push(gap === 0 ? 1 : gap === 4 ? 3 : gap + R.sign()); SLOTS.forEach((s, i) => { if (!open.includes(i)) this.fire(s, R() * .05); }); this.safe = gap; }
    return name; }
  step(dt, input) { if (!this.alive) return; this.t += dt; if (this.armed) this.time += dt;
    this.v = lerp(40, 74, smooth(0, 170, this.time)); this.dist += this.v * dt;
    // steering: quick to bite, quick to settle
    this.steer += (clamp(input, -1, 1) - this.steer) * (1 - Math.exp(-dt * 13)); const vmax = lerp(12.5, 17, smooth(0, 120, this.time));
    this.vx += (this.steer * vmax - this.vx) * (1 - Math.exp(-dt * 11)); this.x += this.vx * dt; this.scrape = 0;
    if (Math.abs(this.x) > HALF) { this.x = Math.sign(this.x) * HALF; if (Math.abs(this.vx) > 1) this.scrape = 1; this.vx = 0; }
    // gunship shadows the car, drifting to line up
    const want = clamp(this.x * .75 + Math.sin(this.t * .7) * 3.2, -8.5, 8.5); this.gvx += ((want - this.gx) * 5 - this.gvx * 3.6) * dt; this.gx += this.gvx * dt;
    if (this.armed) { this.score += this.v * dt * .5 * this.mult; if (this.multT > 0 && (this.multT -= dt) <= 0) this.mult = 1;
      this.next -= dt; if (this.next <= 0) { const had = this.shots.length, vmax = lerp(12.5, 17, smooth(0, 120, this.time)); this.next += lerp(2.0, .82, smooth(0, 120, this.time)) * this.R.range(.85, 1.2); const name = this.pattern(), added = this.shots.slice(had);
        // never fire a salvo a person could not dodge: .28 s to react, then 62% of full steering speed
        if (this.shots.some((m) => m.track && !m.hit) && (had || name !== 'track') || !escape(this.shots, this.x, this.t, vmax * .62, .28)) { this.shots.length = had; this.next = .2; this.held = (this.held || 0) + added.length; }
        else if (name === 'track') this.next += .6; } }
    for (const m of this.shots) { const a = this.t - m.born; if (a < 0) continue;
      if (!m.launched) { m.launched = true; m.gone = this.dist; this.on.launch?.(m); }
      if (!m.hit) { if (m.track && a < m.T - .62) m.x = clamp(m.x + clamp(this.x - m.x, -11 * dt, 11 * dt), -7.6, 7.6);
        // the mark sits on the road where the car will be at impact
        if (m.at === undefined) m.at = this.dist + this.v * m.T + AHEAD; m.dz = m.at - this.dist;
        if (a >= m.T) { m.hit = this.t; m.minX = 99; this.on.blast?.(m); } }
      else { m.dz = m.at - this.dist; const dx = Math.abs(m.x - this.x); if (Math.abs(m.dz) < 7) m.minX = Math.min(m.minX, dx);
        if (this.t - m.hit < KILL_T && dx < KILL_X && Math.abs(m.dz) < KILL_Z) { this.alive = false; this.on.dead?.(m); return; }
        if (!m.done && m.dz < -5) { m.done = true; this.dodged++; this.score += 50 * this.mult; const close = m.minX < 3.05; if (close) { this.close++; this.mult = Math.min(5, this.mult + 1); this.multT = 7; this.score += 100 * this.mult; } this.on.dodge?.(m, close); } } }
    this.shots = this.shots.filter((m) => !m.done); }
}
