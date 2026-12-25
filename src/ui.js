// Preview page: live WebGL timeline with scrubber, plus the exported MP4 for comparison.
import { Engine } from './engine.js';
import { CUTS, DUR, FPS, worldTime, rate } from './story.js';
const SHOTS = ['Chase', 'Under fire', 'Into the fireball', 'Burst out'];
const KEYS = { 'Chase': '0–3 s', 'Under fire': '3–6 s', 'Into the fireball': '6–8 s', 'Burst out': '8–10 s' };
const N = DUR * FPS;
export function start(canvas) {
  const $ = (s) => document.querySelector(s), stage = $('#stage'), bar = $('#bar'), head = $('#head'), msg = $('#msg'), video = $('#film'), snd = $('#snd');
  let f = 0, playing = false, live = true, eng = null, dirty = true, refine = 0, last = 0, acc = 0, size = 0, ema = 0, loop = true;
  $('#marks').innerHTML = SHOTS.map((n, i) => `<button data-f="${CUTS[i] * FPS}" style="left:${CUTS[i] * 10}%;width:${(CUTS[i + 1] - CUTS[i]) * 10}%"><b>${n}</b><span>${KEYS[n]}</span></button>`).join('');
  const fmt = (x) => `${(x / FPS).toFixed(2)} s`;
  const paint = () => { head.style.left = `${(f / (N - 1)) * 100}%`; bar.setAttribute('aria-valuenow', f); bar.setAttribute('aria-valuetext', fmt(f)); $('#time').textContent = fmt(f); $('#frame').textContent = `frame ${String(f).padStart(3, '0')} / ${N - 1}`; const r = rate(f / FPS); $('#rate').textContent = r > .99 ? 'real time' : `${Math.round(r * 100)}% speed`;
    document.querySelectorAll('#marks button').forEach((b, i) => b.classList.toggle('on', f >= CUTS[i] * FPS && f < CUTS[i + 1] * FPS)); $('#play').textContent = playing ? 'Pause' : 'Play'; };
  const go = (x) => { f = Math.max(0, Math.min(N - 1, Math.round(x))); dirty = true; refine = 0; if (!live) video.currentTime = f / FPS + 1e-3; paint(); };
  const setPlay = (p) => { playing = p; last = performance.now(); acc = 0; dirty = true; refine = 0; if (live && p && f >= N - 1) f = 0; if (live && p) { snd.currentTime = f / FPS; snd.play().catch(() => {}); } else snd.pause(); if (!live) p ? video.play() : video.pause(); paint(); };
  const setMode = (l) => { if (playing) setPlay(false); live = l; $('#live').setAttribute('aria-pressed', l); $('#mp4').setAttribute('aria-pressed', !l); canvas.hidden = !l; video.hidden = l; $('#quality').disabled = !l; if (!l) { video.currentTime = f / FPS; if (playing) video.play(); } else video.pause(); dirty = true; refine = 0; };
  const fit = (w) => { if (size !== w) { size = w; eng.size(w, Math.round(w * 9 / 16), { vol: .5 }); } };
  function tick(now) {
    requestAnimationFrame(tick); if (!eng) return;
    if (!live) { if (playing) { f = Math.min(N - 1, Math.round(video.currentTime * FPS)); if (video.ended) { if (loop) { video.currentTime = 0; video.play(); } else setPlay(false); } paint(); } return; }
    const q = $('#quality').value, pw = q === 'auto' ? (ema > 34 ? 640 : 960) : +q;
    if (playing) { // clock only picks which frame to draw; each frame is a pure function of its index
      const dt = now - last; last = now; acc += dt; ema = ema ? ema * .94 + dt * .06 : dt; const k = Math.floor(acc / (1000 / FPS)); if (!k) return; acc -= k * 1000 / FPS; f += k;
      if (!snd.paused && snd.readyState > 2) f = Math.max(0, Math.floor(snd.currentTime * FPS)); // the soundtrack is the master clock
      if (f >= N || snd.ended) { if (loop) { f = 0; snd.currentTime = 0; snd.play().catch(() => {}); } else { f = N - 1; setPlay(false); } } fit(pw); eng.render(f / FPS, { n: 1, steps: 18, frame: f }); $('#fps').textContent = `${Math.min(60, 1000 / ema).toFixed(0)} fps, ${size}p wide`.replace('p wide', ' px'); paint();
    } else if (dirty) { fit(1280); eng.render(f / FPS, { n: 1, steps: 22, frame: f }); dirty = false; refine = now + 160; }
    else if (refine && now > refine) { refine = 0; fit(1600); eng.render(f / FPS, { n: 16, steps: 30, frame: f }); $('#fps').textContent = 'still, 16 samples'; }
  }
  const at = (e) => { const r = bar.getBoundingClientRect(); return ((e.clientX - r.left) / r.width) * (N - 1); };
  bar.addEventListener('pointerdown', (e) => { if (playing) setPlay(false); bar.setPointerCapture(e.pointerId); go(at(e)); }); bar.addEventListener('pointermove', (e) => { if (bar.hasPointerCapture(e.pointerId)) go(at(e)); });
  $('#marks').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { setPlay(false); go(+b.dataset.f); } });
  $('#play').onclick = () => setPlay(!playing); $('#prev').onclick = () => { setPlay(false); go(f - 1); }; $('#next').onclick = () => { setPlay(false); go(f + 1); }; $('#live').onclick = () => setMode(true); $('#mp4').onclick = () => setMode(false); $('#loop').onchange = (e) => { loop = e.target.checked; }; $('#sound').onchange = (e) => { snd.muted = video.muted = !e.target.checked; }; $('#full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen());
  addEventListener('keydown', (e) => { if (e.target.matches('select')) return; const m = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (m) { e.preventDefault(); setPlay(false); go(f + m * (e.shiftKey ? 10 : 1)); } else if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); setPlay(!playing); } else if (/^[1-4]$/.test(e.key)) { setPlay(false); go(CUTS[+e.key - 1] * FPS); } else if (e.key === 'Home') go(0); else if (e.key === 'End') go(N - 1); });
  video.addEventListener('error', () => { $('#mp4').disabled = true; $('#mp4').title = 'Run "npm run export" first'; }, true);
  const h = +new URLSearchParams(location.search).get('t'); if (h) f = Math.min(N - 1, Math.round(h * FPS)); paint();
  setTimeout(() => { try { eng = new Engine(canvas); window.__engine = eng; msg.hidden = true; requestAnimationFrame(tick); } catch (e) { msg.textContent = 'This page needs WebGL 2 with hardware acceleration. The MP4 still plays.'; console.error(e); setMode(false); } }, 60);
}
