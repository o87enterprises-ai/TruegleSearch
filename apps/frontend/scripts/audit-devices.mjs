/* Device-fit audit: opens the main pages at phone / tablet / laptop / desktop
 * sizes and reports horizontal overflow, tiny tap targets and the manifest
 * orientation lock. Screenshots go to $SHOTS_DIR when set.
 * Run:  node scripts/audit-devices.mjs
 */
import { createServer } from 'vite';
import { launchChromium, openApp, testContext } from './lib/browser.mjs';

const PORT = 5297;
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const BASE = `http://localhost:${PORT}`;
const browser = await launchChromium();

const DEVICES = [
  ['phone-portrait', { width: 390, height: 844, isMobile: true, hasTouch: true }],
  ['tablet-portrait', { width: 820, height: 1180, isMobile: true, hasTouch: true }],
  ['tablet-landscape', { width: 1180, height: 820, isMobile: true, hasTouch: true }],
  ['laptop', { width: 1366, height: 768 }],
  ['desktop', { width: 1920, height: 1080 }],
  ['tv-1080p', { width: 1920, height: 1080, tv: true }], // Fire TV / Android TV: remote mode, 125% type
];
const PAGES = ['/', '/search?q=test', '/feed', '/tube', '/tools', '/settings', '/get'];
const SHOTS = process.env.SHOTS_DIR;
let problems = 0;

for (const [name, d] of DEVICES) {
  const { isMobile, hasTouch, tv, ...viewport } = d;
  const ctx = await testContext(browser, { viewport, isMobile, hasTouch });
  await ctx.addInitScript(`localStorage.setItem('truegle_tutorials', JSON.stringify({ dismissed: {}, neverShowAgain: true, lastSeen: null, hintsOptIn: false }));
    localStorage.setItem('truegle_install_dismissed_at', String(Date.now()));${tv ? "localStorage.setItem('truegle_tv', '1');" : ''}`);
  await ctx.route(/^https?:\/\/[^/]+\/api\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [], results: [], videos: [] }) }));
  for (const path of PAGES) {
    const page = await ctx.newPage();
    try {
      await openApp(page, BASE + path);
      await page.waitForTimeout(1200);
      const r = await page.evaluate(`(() => {
        const de = document.documentElement; const vw = de.clientWidth;
        const wide = [...document.querySelectorAll('body *')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.right > vw + 2 && getComputedStyle(e).position !== 'fixed'; }).slice(0, 3).map((e) => (e.tagName + '.' + String(e.className).slice(0, 40)));
        return { sw: de.scrollWidth, vw, wide };
      })()`);
      const over = r.sw > r.vw + 2;
      if (over) problems++;
      if (hasTouch) { // iOS zooms the page into a focused field under 16px
        const small = await page.evaluate(`[...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=hidden]):not([type=button]):not([type=submit]):not([type=color]), select, textarea')].filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16 && e.getBoundingClientRect().width > 0).map((e) => e.tagName.toLowerCase() + ':' + (e.placeholder || e.getAttribute('aria-label') || e.name || '?').slice(0, 24))`);
        if (small.length) { problems++; console.log(`SMALL ${name.padEnd(17)} ${path.padEnd(16)} fields under 16px: ${small.join(', ')}`); }
      }
      console.log(`${over ? 'OVER' : 'ok  '} ${name.padEnd(17)} ${path.padEnd(16)} scrollW=${r.sw} viewW=${r.vw}${over ? ' ' + r.wide.join(' | ') : ''}`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}${path.replace(/[^a-z0-9]+/gi, '_')}.png` });
    } catch (e) { problems++; console.log(`ERR  ${name} ${path}: ${String(e.message).split('\n')[0]}`); }
    await page.close();
  }
  await ctx.close();
}
const m = await (await fetch(`${BASE}/manifest.webmanifest`)).json();
const locked = /portrait|landscape/.test(m.orientation || '');
if (locked) problems++;
console.log(`${locked ? 'LOCK' : 'ok  '} manifest orientation = ${m.orientation ?? '(unset)'}`);
await browser.close(); await server.close();
console.log(problems ? `${problems} problem(s)` : 'all clear');
process.exit(problems ? 1 : 0);
