/* Casting, end to end: a "phone" and a "TV" in two separate browsers with no Truegle app on either,
 * talking through the real relay (apps/backend/routes/typing.js).
 *
 *   node scripts/verify-cast.mjs
 */
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { launchChromium, openApp, until, testContext } from './lib/browser.mjs';

const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const express = require('express');
const relay = express();
const seen = [];
relay.use((req, res, next) => {
  res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' });
  if (req.method === 'OPTIONS') return res.end();
  return next();
});
relay.use(express.json());
relay.use((req, res, next) => { if (req.method === 'POST') seen.push(JSON.stringify(req.body)); next(); });
relay.use('/api/type', require('./routes/typing'));
const relayServer = await new Promise((ok) => { const s = relay.listen(0, () => ok(s)); });
const RELAY = `http://localhost:${relayServer.address().port}`;

const ok = []; const bad = [];
const check = (c, l, d = '') => (c ? ok : bad).push(`${c ? 'PASS' : 'FAIL'} ${l}${d ? ` — ${d}` : ''}`);
const PORT = 5317;
process.env.VITE_BACKEND_URL = RELAY;
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const BASE = `http://localhost:${PORT}`;
const browser = await launchChromium();

const vids = ['CastAAAAA01', 'CastAAAAA02', 'CastAAAAA03', 'CastAAAAA04', 'CastAAAAA05', 'CastAAAAA06'];
const rows = vids.map((v, i) => ({
  id: v, platform: 'YouTube', title: `Cast clip ${i + 1}`, url: `https://www.youtube.com/watch?v=${v}`, permalink: `https://www.youtube.com/watch?v=${v}`,
  snippet: null, author: 'x', subreddit: null, date: '2026-01-01T00:00:00Z', score: null, comments: null, thumbnail: `https://i.ytimg.com/vi/${v}/hqdefault.jpg`, flair: null,
}));
async function screen({ fresh = false, ...options }) {
  const c = await testContext(browser, { reducedMotion: 'no-preference', ...options });
  await c.addInitScript((isFresh) => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    if (isFresh) return; // every offer still waiting to pop up, as for a real visitor
    localStorage.setItem('truegle_app_offer_dismissed_at', String(Date.now()));
    localStorage.setItem('truegle_install_dismissed_at', String(Date.now()));
    localStorage.setItem('truegle_swipe_hint_seen_v2', '1');
    localStorage.setItem('truegle_tutorials', JSON.stringify({ dismissed: {}, neverShowAgain: true, lastSeen: null, hintsOptIn: false }));
  }, fresh);
  // A stand-in clip: it counts up from its start, and obeys pause and seek.
  await c.route('https://www.youtube-nocookie.com/embed/**', (r) => r.fulfill({ contentType: 'text/html', body: `<body style="background:#234"><script>
    let t = Number(new URLSearchParams(location.search).get('start') || 0), st = 1;
    const say = () => parent.postMessage(JSON.stringify({ event: 'infoDelivery', info: { currentTime: t, duration: 300, playerState: st, muted: false } }), '*');
    setInterval(() => { if (st === 1) t += 0.5; say(); }, 500);
    addEventListener('message', (e) => { let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.func === 'pauseVideo') st = 2; if (m.func === 'playVideo') st = 1; if (m.func === 'seekTo') t = m.args[0];
      if (m.func === 'testEnd') st = 0; say(); });</script>` }));
  await c.route(/^https?:\/\/[^/]+\/api\/(?!type\/)/, (r) => r.fulfill({
    contentType: 'application/json',
    body: /social\/feed/.test(r.request().url()) ? JSON.stringify({ query: '', results: rows, platforms: { community: rows }, nextCursor: {}, errors: {} }) : '{}',
  }));
  c.setDefaultTimeout(6000);
  const page = await c.newPage();
  page.on('pageerror', (e) => check(false, 'no page error', e.message));
  return { c, page };
}
const yes = (fn, what, timeout = 12000) => until(fn, { what, timeout }).then(() => true, () => false);
const has = (page, sel) => yes(() => page.locator(sel).count().then((n) => n > 0), sel);
const clip = (v) => `[data-mini] iframe[src*="${v}"], [data-player-root] iframe[src*="${v}"]`;
const shot = (page, name) => (process.env.CAST_SHOTS ? page.screenshot({ path: `${process.env.CAST_SHOTS}/${name}.png` }) : null);

async function run() {
// A TV's own browser: nothing installed, the address typed in.
const tv = await screen({ fresh: true, viewport: { width: 1920, height: 1080 }, userAgent: 'Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 WebAppManager' });
await tv.page.goto(`${BASE}/tv`);
check(await has(tv.page, '[data-cast-code]'), 'truegle.info/tv in a TV browser shows a code, nothing installed');
check(await yes(() => tv.page.locator('[data-cast-tv]').innerText().then((t) => t.includes('Waiting')), 'the TV to listen'), 'the TV waits for a phone');
const code = (await tv.page.locator('[data-cast-code]').innerText()).replace(/\s/g, '');
await shot(tv.page, 'tv-code');

// A phone's own browser.
const phone = await screen({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
await openApp(phone.page, `${BASE}/`);
await phone.page.locator('[data-cast-button]').tap();
await shot(phone.page, 'phone-sheet');
await phone.page.locator('[data-cast-sheet] input').fill('ABCDEFGH');
await phone.page.locator('[data-cast-sheet] form button').tap();
check(await has(phone.page, '[data-cast-sheet] [role="alert"]'), 'a wrong code says no TV answered');
await phone.page.locator('[data-cast-sheet] input').fill(code);
await phone.page.locator('[data-cast-sheet] form button').tap();
check(await has(phone.page, '[data-cast-button="on"]'), 'the right code connects');
check(await yes(() => tv.page.locator('[data-cast-tv]').count().then((n) => n === 0), 'the code to go'), 'the TV puts its code away');
await tv.page.waitForTimeout(7000); // the offers wait 6 s before they open
check(await tv.page.locator('[role="dialog"]').count() === 0, 'no offer pops up over what is being cast');

// The page.
const centred = (page) => page.evaluate(() => {
  const m = innerHeight / 2;
  return [...document.querySelectorAll('[data-feed-post]')].find((e) => { const r = e.getBoundingClientRect(); return r.top <= m && r.bottom >= m; })?.dataset.feedPost || '';
});
await has(phone.page, '[data-feed-post]'); await has(tv.page, '[data-feed-post]');
await phone.page.locator(`[data-feed-post$="${vids[3]}"]`).evaluate((e) => e.scrollIntoView({ block: 'center' }));
check(await yes(() => centred(tv.page).then((p) => p.endsWith(vids[3])), 'the TV to follow'), 'the TV follows the landing page to the same post');
await shot(tv.page, 'tv-follow');
check(await phone.page.locator('[data-feed-inline] iframe').count() === 0, 'the phone does not play it as well');

// A clip.
const first = phone.page.locator('[data-feed-card-wrap]').first();
await first.evaluate((e) => e.scrollIntoView({ block: 'center' }));
await phone.page.waitForTimeout(500);
await first.locator('[data-feed-action="play-center"]').tap();
check(await has(tv.page, clip(vids[0])), 'tapping a clip on the phone plays it on the TV');
check(await yes(() => tv.page.locator(clip(vids[0])).first().boundingBox().then((b) => b && b.width > 1500), 'a big picture'), '…filling the TV');
check(await has(phone.page, '[data-cast-screen]') && await phone.page.locator('iframe').count() === 0, '…while the phone turns into the remote');
await shot(phone.page, 'phone-remote'); await shot(tv.page, 'tv-clip');

const state = (page) => page.evaluate(() => new Promise((done) => {
  const f = document.querySelector('[data-player-root] iframe');
  const on = (e) => { if (f && e.source === f.contentWindow) { removeEventListener('message', on); done(JSON.parse(e.data).info); } };
  addEventListener('message', on); setTimeout(() => done({}), 3000);
}));
const press = (name) => phone.page.locator(`[data-player-root] button[aria-label="${name}"]:visible`).last().tap();
await tv.page.waitForTimeout(1500);
await press('Pause');
check(await yes(() => state(tv.page).then((s) => s.playerState === 2), 'pause'), 'pause on the phone pauses the TV');
await press('Play');
check(await yes(() => state(tv.page).then((s) => s.playerState === 1), 'play'), 'play resumes it');
const t0 = (await state(tv.page)).currentTime;
await press('Forward 10 seconds on the TV');
check(await yes(() => state(tv.page).then((s) => s.currentTime > t0 + 9), 'the jump'), '+10 jumps ahead on the TV');
await press('Next');
check(await has(tv.page, clip(vids[1])), 'Next on the phone moves the TV to the next feed clip');

const cdp = await phone.c.newCDPSession(phone.page);
const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y ? [{ x: 40, y }] : [] });
await touch('touchStart', 560); for (let i = 1; i <= 10; i += 1) { await phone.page.waitForTimeout(25); await touch('touchMove', 560 - i * 30); } // a finger's speed: any faster and Chrome glides on, eating the next tap
await phone.page.waitForTimeout(80); await touch('touchEnd');
check(await has(tv.page, clip(vids[2])), 'swiping up on the phone does too');

await tv.page.locator('[data-player-root] iframe').first().evaluate((f) => f.contentWindow.postMessage(JSON.stringify({ func: 'testEnd' }), '*'));
check(await has(tv.page, clip(vids[3])), 'a clip that ends on the TV goes on to the next by itself');
check(await yes(() => phone.page.locator('[data-player-root]').innerText().then((t) => t.includes('Cast clip 4')), 'the phone to catch up'), '…and the phone catches up');
await phone.page.waitForTimeout(700);
check(await tv.page.locator(clip(vids[3])).count() === 1, '…without starting it over');

// Closing, moving about, stopping.
await phone.page.locator('[data-feed-fullscreen-close]').tap();
check(await yes(() => tv.page.locator('[data-player-root] iframe').count().then((n) => n === 0), 'the clip to close'), 'closing the clip on the phone returns the TV to the page');
await phone.page.evaluate(() => { history.pushState({}, '', '/about'); dispatchEvent(new PopStateEvent('popstate')); });
check(await yes(() => new URL(tv.page.url()).pathname === '/about', 'the TV to change page'), 'the TV follows to another page');
await phone.page.evaluate(() => { history.pushState({}, '', '/settings'); dispatchEvent(new PopStateEvent('popstate')); });
await phone.page.waitForTimeout(1500);
check(new URL(tv.page.url()).pathname === '/about', 'Settings stays on the phone');
check(seen.length > 5 && !seen.some((b) => /youtube|Cast clip|about/i.test(b)), 'the relay only ever saw scrambled messages', `${seen.length} messages`);

await tv.page.reload();
await has(tv.page, '[data-cast-button]');
await phone.page.evaluate(() => { history.pushState({}, '', '/'); dispatchEvent(new PopStateEvent('popstate')); });
check(await yes(() => new URL(tv.page.url()).pathname === '/', 'the TV back on /', 20000), 'a restarted TV is picked up again with no new code');
await phone.page.locator('[data-cast-button]').tap();
await phone.page.locator('[data-cast-sheet] [data-cast-stop]').tap();
check(await has(phone.page, '[data-cast-button="off"]'), 'Stop casting ends it');
await phone.page.locator('[data-cast-button]').tap();
await phone.page.locator('[data-cast-again]').tap();
check(await has(phone.page, '[data-cast-button="on"]'), 'next time it is one tap');

// The QR code, and the TV's address opened on a phone by mistake.
const other = await screen({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
await other.page.goto(`${BASE}/cast#${code}`);
check(await has(other.page, '[data-cast-button="on"]'), 'the QR code links an iPhone browser in one step');
await other.page.goto(`${BASE}/tv`);
check(await yes(() => other.page.getByText('This page is for the TV').count().then((n) => n > 0), 'the question'), 'opening /tv on a phone asks first');

}
await run().catch((e) => check(false, 'the run finished', e.message.split('\n').slice(0, 2).join(' ')));
console.log([...ok, ...bad].join('\n'));
console.log(`\n${ok.length} passed, ${bad.length} failed`);
await browser.close(); await server.close(); relayServer.closeAllConnections?.(); relayServer.close();
process.exit(bad.length ? 1 : 0);
