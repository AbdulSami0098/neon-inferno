// Frame-exact MP4 export. Every frame is rendered from t = i/60, piped as raw RGBA to ffmpeg.
// node tools/export.mjs [--w 1920] [--n 24] [--steps 34] [--from 0] [--to 600] [--every 1] [--out file.mp4]
import { open } from './browser.mjs'; import http from 'node:http'; import { spawn } from 'node:child_process'; import ffmpeg from 'ffmpeg-static'; import { once } from 'node:events';
const a = { w: 1920, n: 24, steps: 34, from: 0, to: 600, every: 1, crf: 15, out: 'public/neon-inferno.mp4' }; for (let i = 2; i < process.argv.length; i += 2) { const k = process.argv[i].slice(2); a[k] = isNaN(+process.argv[i + 1]) ? process.argv[i + 1] : +process.argv[i + 1]; }
const h = Math.round(a.w * 9 / 16), fps = 60 / a.every;
const ff = spawn(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${a.w}x${h}`, '-r', String(fps), '-i', '-', '-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', String(a.crf), '-profile:v', 'high', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', '-r', String(fps), a.out], { stdio: ['pipe', 'inherit', 'inherit'] });
const srv = http.createServer(async (q, r) => { r.setHeader('Access-Control-Allow-Origin', '*'); r.setHeader('Access-Control-Allow-Headers', '*'); if (q.method !== 'POST') return r.end(); const c = []; for await (const x of q) c.push(x); if (!ff.stdin.write(Buffer.concat(c))) await once(ff.stdin, 'drain'); r.end('ok'); }).listen(0); await once(srv, 'listening');
const { p, url, close } = await open(); await p.goto(url + '?headless'); await p.waitForFunction('window.__ready', null, { timeout: 60000 });
await p.evaluate(([w, h, port]) => { const e = __engine; e.size(w, h, { vol: .5 }); const g = e.r.getContext(), b = new Uint8Array(w * h * 4);
  window.__f = async (i, o) => { e.render(i / 60, { n: o.n, steps: o.steps, frame: i }); g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, b); await fetch(`http://localhost:${port}/`, { method: 'POST', body: b }); }; }, [a.w, h, srv.address().port]);
const t0 = Date.now(); let k = 0, N = Math.ceil((a.to - a.from) / a.every);
for (let i = a.from; i < a.to; i += a.every) { await p.evaluate(([i, o]) => __f(i, o), [i, a]); if (++k % 60 === 0) console.log(`${k}/${N}  ${((Date.now() - t0) / k).toFixed(0)} ms/frame`); }
ff.stdin.end(); await once(ff, 'close'); srv.close(); await close(); if (a.out === 'public/neon-inferno.mp4' && a.from === 0 && a.to === 600) await import('./sound.mjs');
console.log('wrote', a.out, `${((Date.now() - t0) / 1000).toFixed(0)} s`);
