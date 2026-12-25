// Renders frames out of order and checks that the same t always yields the same pixels (tolerance: 1/255 GPU rounding).
import { open } from './browser.mjs';
const { p, url, close } = await open(); await p.goto(url + '?headless'); await p.waitForFunction('window.__ready');
const r = await p.evaluate(async () => { const e = __engine; e.size(640, 360); const g = e.r.getContext(), out = [];
  const h = async (t, n) => { e.render(t, { n }); const b = new Uint8Array(640 * 360 * 4); g.readPixels(0, 0, 640, 360, g.RGBA, g.UNSIGNED_BYTE, b); return b; };
  for (const n of [1, 4]) { const T = [0.7, 3.4, 5.7, 7.3, 8.9], A = []; for (const t of T) A.push(await h(t, n)); for (const i of [3, 0, 4, 2, 1]) { const b = await h(T[i], n); let d = 0, mx = 0; for (let k = 0; k < b.length; k++) if (b[k] !== A[i][k]) { d++; mx = Math.max(mx, Math.abs(b[k] - A[i][k])); } out.push([n, T[i], d, mx]); } } return out; });
let bad = 0; for (const [n, t, d, mx] of r) { if (mx > 1) bad++; console.log(`n=${n} t=${t} differing bytes: ${d} / 921600, max diff ${mx}/255`); } console.log(bad ? 'FAIL' : 'PASS'); await close(); process.exit(bad ? 1 : 0);
