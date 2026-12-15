/* The /get page puts the right install first for each kind of device.
 *
 *  1. A Fire Stick, an Android phone, an iPhone and a Windows PC each get their own recommended card.
 *  2. The TV card carries the real APK address; the Android card the real download link.
 *  3. ?device= shows another device's steps (open on a laptop, copy the Fire Stick address).
 *  4. Every device card is there; nothing overflows sideways on a phone.
 *
 * Run it:  node scripts/verify-get-page.mjs
 */
import { createServer } from 'vite';
import { launchChromium, openApp, testContext } from './lib/browser.mjs';

const ok = []; const bad = [];
const check = (c, l, d = '') => (c ? ok : bad).push(`${c ? 'PASS' : 'FAIL'} ${l}${d ? ` — ${d}` : ''}`);
const PORT = 5297;
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const BASE = `http://localhost:${PORT}`;
const browser = await launchChromium();
const APK = 'https://github.com/o87enterprises-ai/TruegleSearch/releases/latest/download/truegle.apk';

const UA = {
  firestick: 'Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7233) AppleWebKit/537.36 Silk/120.0 like Chrome/120.0 Safari/537.36',
  pixel: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
  win: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36',
};

async function visit(ua, query = '', viewport = { width: 1280, height: 900 }) {
  const ctx = await testContext(browser, { userAgent: ua, viewport });
  await ctx.addInitScript(`localStorage.setItem('truegle_tutorials', JSON.stringify({ dismissed: {}, neverShowAgain: true, lastSeen: null, hintsOptIn: false }));
    localStorage.setItem('truegle_install_dismissed_at', String(Date.now()));`);
  await ctx.route(/^https?:\/\/[^/]+\/api\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"data":[]}' }));
  const page = await ctx.newPage();
  await openApp(page, `${BASE}/get${query}`);
  await page.waitForSelector('[data-get-truegle]', { timeout: 15000 });
  await page.waitForTimeout(600);
  return { ctx, page };
}
const rec = (page) => page.locator('[data-recommended]').getAttribute('data-recommended');

{
  const { ctx, page } = await visit(UA.firestick);
  check(await rec(page) === 'tv', 'Fire Stick gets the TV card first');
  const txt = await page.locator('[data-recommended]').innerText();
  check(/Downloader/.test(txt) && /Install unknown apps/.test(txt), 'TV card has the Downloader steps');
  check((await page.locator('[data-recommended]').innerHTML()).includes('truegle.apk') || await page.getByText(APK).count() > 0, 'TV card shows the real APK address', APK);
  await ctx.close();
}
{
  const { ctx, page } = await visit(UA.pixel);
  check(await rec(page) === 'android', 'Android phone gets the Android card first');
  const href = await page.locator('[data-apk-download] a[download]').first().getAttribute('href');
  check(href === APK, 'Android card links to the real APK', href);
  await ctx.close();
}
{
  const { ctx, page } = await visit(UA.iphone, '', { width: 390, height: 844 });
  check(await rec(page) === 'ios', 'iPhone gets the iOS card first');
  check(await page.locator('[data-ios-download]').count() === 1, 'iPhone card shows Add to Home Screen steps');
  const over = await page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth');
  check(over <= 1, 'nothing overflows sideways on a phone', `${over}px`);
  await ctx.close();
}
{
  const { ctx, page } = await visit(UA.win);
  check(await rec(page) === 'windows', 'Windows PC gets the computer card first');
  check(!/download.*desktop|\.exe|\.msi/i.test(await page.locator('[data-recommended]').innerText()), 'no download link for an installer that is not published');
  check(await page.locator('[data-device-card]').count() === 7, 'every device has a card', String(await page.locator('[data-device-card]').count()));
  await ctx.close();
}
{
  const { ctx, page } = await visit(UA.win, '?device=tv');
  check(await rec(page) === 'tv', '?device=tv shows the Fire TV steps on a laptop');
  check((await page.locator('[data-recommended]').innerText()).includes('Show mine'), 'and offers a way back to your own device');
  await ctx.close();
}
{
  const { ctx, page } = await visit(UA.win, '?device=<script>');
  check(await rec(page) === 'windows', 'an unknown ?device= is ignored');
  await ctx.close();
}

await browser.close(); await server.close();
console.log([...ok, ...bad].join('\n'));
console.log(`\n${ok.length} passed, ${bad.length} failed`);
process.exit(bad.length ? 1 : 0);
