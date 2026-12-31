/* Owner, 2026-12-31: "i tried to click into a reddit post that was obscured by a
 * prompt and was unable to… when stream is selected it autoplays in order… if you
 * press the next or last track buttons in full screen it progresses one clip at a
 * time." On the landing page AND /feed, at phone size, with stub platforms.
 *
 * Run it:  npm run feedstream:test
 */
import { createServer } from 'vite';
import { launchChromium, openApp, until, testContext } from './lib/browser.mjs';

const ok = []; const bad = [];
const check = (c, l, e = '') => (c ? ok : bad).push(`${c ? 'PASS' : 'FAIL'} ${l}${e ? ` — ${e}` : ''}`);
const PORT = 5347;
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const BASE = `http://localhost:${PORT}`;
const browser = await launchChromium();

const yt = (n) => `StreamAAA0${n}`;
const video = (n) => ({ platform: 'YouTube', id: yt(n), title: `Clip ${n}`, author: 'a', url: `https://www.youtube.com/watch?v=${yt(n)}`, permalink: `https://www.youtube.com/watch?v=${yt(n)}`, thumbnail: null });
const post = (n) => ({ platform: 'Reddit', id: `post0${n}`, title: `Post ${n}`, author: 'a', url: `https://www.reddit.com/r/test/comments/post0${n}/x/`, permalink: `https://www.reddit.com/r/test/comments/post0${n}/x/`, thumbnail: null });
// V1 V2 P1 V3 P2 V4
const ROWS = [video(1), video(2), post(1), video(3), post(2), video(4)];

async function run(path) {
  const c = await testContext(browser, { reducedMotion: 'no-preference', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
  await c.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    localStorage.setItem('truegle_app_offer_dismissed_at', String(Date.now()));
    localStorage.setItem('truegle_swipe_hint_seen_v2', '1');
    localStorage.setItem('truegle_tutorials', JSON.stringify({ dismissed: {}, neverShowAgain: true }));
  });
  // Plays until told {test:'end'}; "stuck" never starts and shows a prompt.
  let stuck = '';
  const taps = [];
  await c.exposeFunction('__tap', (w) => { taps.push(w); });
  await c.route('https://www.youtube-nocookie.com/embed/**', (r) => {
    const isStuck = !!stuck && r.request().url().includes(stuck);
    return r.fulfill({ contentType: 'text/html', body: `<body style="margin:0"><button style="position:fixed;inset:0;width:100%" onclick="parent.postMessage({tapped:'yt'},'*')">I understand</button><script>
      let over = false; const say = (s) => parent.postMessage(JSON.stringify({ event: 'infoDelivery', info: { currentTime: 5, duration: 300, playerState: s, muted: false } }), '*');
      addEventListener('message', (e) => { if (e.data === 'end') { over = true; say(0); say(0); } });
      setInterval(() => { if (!over) say(${isStuck ? -1 : 1}); }, 200);</script>` });
  });
  await c.route('https://www.redditmedia.com/**', (r) => r.fulfill({ contentType: 'text/html',
    // Where the real embed puts its spoiler "View" button (measured 2026-12-31).
    body: '<body style="margin:0;height:618px"><button style="position:absolute;top:289px;left:35%;width:30%;height:32px" onclick="parent.postMessage({tapped:\'reddit\'},\'*\')">View post</button>' }));
  await c.route(/^https?:\/\/[^/]+\/api\//, (r) => r.fulfill({ contentType: 'application/json',
    body: /social\/feed/.test(r.request().url()) ? JSON.stringify({ query: '', results: ROWS, platforms: { community: ROWS }, nextCursor: {}, errors: {} }) : '{}' }));
  await c.addInitScript(() => addEventListener('message', (e) => { if (e.data?.tapped) window.__tap(e.data.tapped); }));
  const pg = await c.newPage();
  const tag = path === '/' ? 'landing:' : '/feed:';
  const card = (r) => pg.locator(`[data-feed-post="${r.permalink}"]`);
  const load = async () => { await openApp(pg, `${BASE}${path}`); await until(() => card(ROWS[5]).count(), { what: 'the cards' }); };
  const playing = () => pg.evaluate(() => { const s = document.querySelector('[data-player-root] iframe')?.src || ''; return (/(?:StreamAAA|post)0\d/.exec(s) || [''])[0].replace('StreamAAA0', 'V').replace('post0', 'P'); });
  const lands = async (want) => { await until(async () => await playing() === want, { what: want, timeout: 6000 }).catch(() => {}); await pg.waitForTimeout(500); return playing(); };
  const step = async (want, label, act) => { await act(); const got = await lands(want); check(got === want, `${tag} ${label}`, `${got} (want ${want})`); };
  const end = () => pg.evaluate(() => document.querySelector('[data-player-root] iframe').contentWindow.postMessage('end', '*'));
  const next = () => pg.locator('[data-player-root] button[aria-label="Next"]').last().tap();
  const prev = () => pg.locator('[data-player-root] button[aria-label="Previous"]').last().tap();
  // Cards grow and shrink as the clip moves between them, so settle on the one asked for.
  const centre = async (r) => {
    for (let i = 0; i < 8 && !(await card(r).locator('[data-feed-inline]').count()); i += 1) {
      await card(r).evaluate((e) => e.scrollIntoView({ block: 'center' })); await pg.waitForTimeout(500);
    }
    await card(r).evaluate((e) => e.scrollIntoView({ block: 'center' })); await pg.waitForTimeout(400);
  };
  const tapped = (who) => until(() => taps.includes(who), { what: `${who} tapped`, timeout: 2500 }).then(() => true, () => false);

  // ── a prompt inside a post ──
  await load();
  await centre(ROWS[2]);
  const inline = card(ROWS[2]).locator('[data-feed-inline="reddit"]');
  await until(() => inline.count(), { what: 'the post in its card' });
  await pg.waitForTimeout(500);
  const b = await inline.boundingBox();
  check(b.height > 340, `${tag} a post's box in its card is tall enough to show its prompt`, `${Math.round(b.height)}px`);
  await pg.touchscreen.tap(b.x + b.width / 2, b.y + 305);
  check(await tapped('reddit'), `${tag} one tap on a post in its card reaches the post's own button`);
  taps.length = 0;
  await inline.locator('[data-feed-inline-full]').tap();
  await lands('P1'); await pg.waitForTimeout(500);
  check(await pg.evaluate(() => !!document.fullscreenElement), `${tag} the post's full-screen button still opens our player`);
  const f = await pg.locator('[data-player-root] iframe').boundingBox();
  check(f.height > 340, `${tag} …and in full screen`, `${Math.round(f.height)}px`);
  await pg.touchscreen.tap(195, f.y + 305);
  check(await tapped('reddit'), `${tag} one tap on a post in full screen reaches the post's own button`);
  check(await pg.locator('[data-post-pause]').count() === 0, `${tag} a post opened to read is never moved on by itself`);
  const cdp = await c.newCDPSession(pg);
  const swipe = async (from, to) => {
    const at = (y) => [{ x: 20, y }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
    for (let i = 1; i <= 6; i += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + ((to - from) * i) / 6) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await step('V3', 'swiping at the edge of a post still goes to the next clip', () => swipe(560, 250));

  // ── a video asking for something before it starts ──
  taps.length = 0; stuck = yt(2);
  await load();
  await centre(ROWS[1]);
  await until(() => card(ROWS[1]).locator('[data-feed-inline]').count(), { what: 'the stuck clip' });
  await pg.waitForTimeout(6500);
  const s = await card(ROWS[1]).locator('[data-feed-inline]').boundingBox();
  await pg.touchscreen.tap(s.x + s.width / 2, s.y + s.height / 2);
  check(await tapped('yt'), `${tag} a clip that is asking something in its card can be answered`);
  taps.length = 0;
  await card(ROWS[1]).locator('[data-feed-inline-full]').tap();
  await lands('V2'); await pg.waitForTimeout(6000);
  await pg.touchscreen.tap(195, 400);
  check(await tapped('yt'), `${tag} …and in full screen, with one tap`);
  stuck = '';

  // ── Stream ──
  await load();
  await centre(ROWS[0]);
  await step('V1', 'Stream starts on the clip it was pressed on', () => card(ROWS[0]).locator('[data-feed-action="stream"]').tap());
  await step('V2', 'when a clip ends the next one plays', end);
  await step('V3', '…and the next video after that, past a post that never ends', end);
  await step('P1', 'Previous goes back exactly one', prev);
  await step('V2', '…and one more', prev);
  await step('P1', 'Next goes forward exactly one', next);
  await step('V3', '…and one more', next);
  await step('P2', '…and one more', next);
  check(await pg.locator('[data-post-pause]').count() === 1, `${tag} a post in a stream says when the next video comes`);
  await step('V4', '…and moves on to it', () => pg.waitForTimeout(15500));

  // ── Stream from the middle: Previous walks up the feed ──
  await load();
  await centre(ROWS[3]);
  await step('V3', 'Stream from the middle of the feed', () => card(ROWS[3]).locator('[data-feed-action="stream"]').tap());
  await step('P1', 'Previous is the one above it in the feed', prev);
  await step('V2', '…then the one above that', prev);
  await c.close();
}
await Promise.all(['/feed', '/'].map((p) => run(p).catch((e) => bad.push(`FAIL ${p} threw: ${e.message}`))));
console.log([...ok, ...bad].join('\n')); console.log(`\n${ok.length} passed, ${bad.length} failed`);
await browser.close(); await server.close();
process.exit(bad.length ? 1 : 0);
