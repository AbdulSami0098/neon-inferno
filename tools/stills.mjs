// node tools/stills.mjs <outdir> [--w 1280] [--n 12] [--stage 3] t1 t2 ...   or --cams for the car/city turntable
import { open } from './browser.mjs'; import fs from 'node:fs';
const a = process.argv.slice(2), opt = { w: 1280, n: 12, stage: 3, steps: 26 }, ts = []; let out = 'stills', cams = null;
for (let i = 0; i < a.length; i++) { if (a[i] === '--cams') cams = a[++i]; else if (a[i].startsWith('--')) opt[a[i].slice(2)] = +a[++i]; else if (isNaN(+a[i])) out = a[i]; else ts.push(+a[i]); }
fs.mkdirSync(out, { recursive: true }); const { p, url, close } = await open(); const t0 = Date.now();
await p.goto(url + '?headless'); await p.waitForFunction('window.__ready', null, { timeout: 60000 }); console.log('ready', Date.now() - t0, 'ms');
await p.evaluate((o) => { __engine.size(o.w, Math.round(o.w * 9 / 16), { vol: .5 }); __engine.stage = o.stage; }, opt);
const jobs = cams ? cams.split(';').map((c) => { const [name, t, ...v] = c.split(','); return { name, t: +t, v: v.map(Number) }; }) : ts.map((t) => ({ name: 't' + t.toFixed(2).padStart(5, '0'), t }));
for (const j of jobs) { const k = Date.now();
  const d = await p.evaluate(async ([j, o]) => { const e = __engine, V = THREE.Vector3; const cam = j.v ? (t, s, c) => __look(c.pos.clone().add(new V(j.v[0], j.v[1], j.v[2])), c.pos.clone().add(new V(j.v[3], j.v[4], j.v[5])), j.v[6], { ap: .006 }) : null;
    e.render(j.t, { n: o.n, steps: o.steps, camOverride: cam }); return e.r.domElement.toDataURL('image/jpeg', .92); }, [j, opt]);
  fs.writeFileSync(`${out}/${j.name}.jpg`, Buffer.from(d.split(',')[1], 'base64')); console.log(j.name, Date.now() - k, 'ms'); }
await close();
