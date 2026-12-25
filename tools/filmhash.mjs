// Fingerprints film frames. `--save` stores them, a plain run compares: proves shared-code edits did not alter the film.
import { open } from './browser.mjs'; import fs from 'node:fs'; import { createHash } from 'node:crypto';
const { p, url, close } = await open(); await p.goto(url + '?headless'); await p.waitForFunction('window.__ready');
const h = {}; for (const t of [0.5, 2.5, 3.4, 4.7, 5.9, 6.9, 7.8, 8.6, 9.6]) { const d = await p.evaluate((t) => { const e = __engine; if (e.w !== 640) e.size(640, 360); e.render(t, { n: 4 }); return e.r.domElement.toDataURL('image/png'); }, t); h[t] = createHash('sha1').update(d).digest('hex'); }
await close(); const f = 'tools/.filmhash.json';
if (process.argv[2] === '--save') { fs.writeFileSync(f, JSON.stringify(h)); console.log('saved'); } else { const o = JSON.parse(fs.readFileSync(f)); const bad = Object.keys(h).filter((k) => h[k] !== o[k]); console.log(bad.length ? 'CHANGED at ' + bad : 'film unchanged'); process.exit(bad.length ? 1 : 0); }
