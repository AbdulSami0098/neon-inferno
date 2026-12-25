import { chromium } from 'playwright-core';
import { createServer } from 'vite';
export async function open(port = 5190 + (process.pid % 300)) {
  const srv = await createServer({ server: { port, strictPort: false, hmr: false, watch: null }, logLevel: 'error' }); await srv.listen();
  const url = srv.resolvedUrls.local[0];
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('console', (m) => { if (m.type() === 'error' || /THREE|shader|ERROR/i.test(m.text())) console.log('[page]', m.text().slice(0, 1800)); }); p.on('pageerror', (e) => console.log('[err]', e.message, e.stack?.slice(0, 500)));
  return { p, url, close: async () => { await b.close(); await srv.close(); } };
}
