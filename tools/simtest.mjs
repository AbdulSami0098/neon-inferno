// Fairness and difficulty over many seeded runs. The bot plays like a person: it notices a mark after a
// reaction time, then heads for the nearest spot clear of the next impacts, preferring one that suits the wave after.
import { Sim } from '../src/game/sim.js'; import { bot } from './bot.mjs';
const play = (seed, brain, cap) => { const s = new Sim(seed); s.arm(); let k = 0, a = 0; while (s.alive && s.time < cap) { if (k++ % 2 === 0) a = brain(s); s.step(1 / 120, a); } return s; };
const run = (n, name, b, cap) => { const r = Array.from({ length: n }, (_, i) => play(i + 1, b, cap)), t = r.map((s) => s.time).sort((a, b) => a - b); console.log(name.padEnd(16), `median ${t[n >> 1].toFixed(0)} s  worst 10% ${t[Math.floor(n * .1)].toFixed(0)} s  survived ${cap} s: ${r.filter((s) => s.alive).length}/${n}  avg score ${Math.round(r.reduce((a, s) => a + s.score, 0) / n)}  held ${(r.reduce((a, s) => a + (s.held || 0), 0) / n).toFixed(0)}`); return r.filter((s) => s.alive).length / n; };
run(100, 'no input', () => 0, 60); run(100, 'hold left', () => -1, 60);
const top = run(60, 'react 0.05 s', bot(.05), 300); run(80, 'react 0.25 s', bot(.25), 300); run(80, 'react 0.40 s', bot(.4), 300); run(80, 'react 0.55 s', bot(.55), 300);
