/* Playable media in feed cards, in a real browser.
 *
 * The core invariant this whole feature rests on: SCROLLING PAST a card never
 * decodes its own video. Enlarging on focus is a CSS transform; the play
 * badge and the center play button are static overlays. That invariant does
 * NOT mean zero iframes ever, though — pressing play on the focused card
 * turns it into the app's ONE [data-player-slot], and the one shared media
 * node (mounted once in MiniPlayer, above <Routes>) docks directly into it.
 * So the real invariant, and what this suite actually enforces at every step,
 * is AT MOST ONE iframe anywhere on the page, and it only ever appears inside
 * the card that is both focused and actually playing.
 *
 * Also covers: the play badge on a playable card, the center play button
 * appearing only on the focused card, the tap-to-open action sheet's three
 * inline actions, a non-playable card being completely untouched, scrolling
 * the playing card out of focus HOLDING it, and the feed playing in the one
 * (Tube) player rather than a separate feed-only frame.
 *
 * SCROLLING NOTE: bringing a card into view is not enough to focus it —
 * Playwright's scrollIntoViewIfNeeded() only scrolls the minimum distance to
 * make an element merely visible, so a card already partly on screen (which
 * it usually is, on any reasonably tall feed) barely moves and never crosses
 * the mid-screen band useFeedFocus watches. `element.scrollIntoView({block:
 * 'center'})` is what actually centers it — the same call useFeedAutoplay's
 * advanceToNext() already makes for the identical reason.
 *
 * The API is stubbed at the browser, so this needs no backend and no network.
 *
 * Run it:  npm run feedplayable:test
 */
import { createServer } from 'vite';
import { launchChromium, openApp, until, testContext } from './lib/browser.mjs';

const ok = []; const bad = [];
const check = (c, l, e = '') => (c ? ok : bad).push(`${c ? 'PASS' : 'FAIL'} ${l}${e ? ` — ${e}` : ''}`);

const PORT = 5178;
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const BASE = `http://localhost:${PORT}`;
// The Feed's controls sit behind the Filters button; open it once per page load.
const openMenu = async (pg) => {
  if (!(await pg.locator('[data-feed-menu]').count())) await pg.click('[data-feed-menu-toggle]');
};
const browser = await launchChromium();

// A YouTube URL — real, recognisable shape, so getPlayable() classifies it as
// playable exactly the way it would classify a real post. A GitHub repo sits
// alongside it so the suite can also prove a NON-playable card is untouched.
//
// FILLER POSTS ABOVE AND BELOW BOTH, ENOUGH TO SCROLL. A 2-card feed is
// shorter than the viewport once the page chrome (logo, pill, mode selector,
// servers dropdown) is accounted for — the browser has nowhere left to
// scroll, and centering either card the normal way (element.scrollIntoView({
// block:'center'})) silently clamps to whatever the max scroll position
// already offers. Real feeds are long; this pads the stub to behave like one
// rather than testing an edge case nothing in production actually hits.
const filler = (n) => ({
  id: `f${n}`, platform: 'GitHub', title: `Filler post ${n}`,
  url: `https://github.com/example/filler-${n}`, permalink: `https://github.com/example/filler-${n}`,
  snippet: null, author: 'someone', subreddit: null, date: '2026-01-01T00:00:00Z',
  score: null, comments: null, thumbnail: null, flair: null,
});

const POSTS = [
  ...Array.from({ length: 4 }, (_, i) => filler(i)),
  {
    id: 'yt1', platform: 'Community', title: 'A playable video',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    permalink: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    snippet: null, author: 'someone', subreddit: null, date: '2026-01-01T00:00:00Z',
    score: null, comments: null, thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg', flair: null,
  },
  {
    id: 'gh1', platform: 'GitHub', title: 'A repo, not playable',
    url: 'https://github.com/example/repo', permalink: 'https://github.com/example/repo',
    snippet: 'not media', author: 'someone', subreddit: null, date: '2026-01-01T00:00:00Z',
    score: 10, comments: 2, thumbnail: null, flair: 'JavaScript',
  },
  ...Array.from({ length: 4 }, (_, i) => filler(i + 4)),
];

async function centerOn(locator) {
  await locator.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  // The observer reacts to a scroll/resize event via rAF, not synchronously —
  // give the same settle margin useFeedFocus's own effect uses (see its
  // header) before reading activeIndex-driven UI back out.
  await new Promise((r) => { setTimeout(r, 500); });
}

// Autoplay is off under reduced motion (the test default), so ask for motion here.
const ctx = await testContext(browser, { reducedMotion: 'no-preference' });
await ctx.route(/^https?:\/\/[^/]+\/api\//, async (route) => {
  const url = new URL(route.request().url());
  if (url.pathname === '/api/social/feed') {
    return route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({
        query: '', results: POSTS,
        // roundRobin() interleaves per-platform lanes in the order given here,
        // shuffled within each round — bucketing by real platform keeps that
        // shuffle from silently reordering the youtube/GitHub pair the rest
        // of this suite depends on being distinguishable from filler.
        platforms: {
          community: POSTS.filter((p) => p.platform === 'Community'),
          github: POSTS.filter((p) => p.platform === 'GitHub'),
        },
        nextCursor: {}, errors: {},
      }),
    });
  }
  return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
});
const page = await ctx.newPage();
// Feed now defaults the player to popped-out on a browser's FIRST-EVER visit
// (see FeedPage.jsx) — a real onboarding default, covered by feedpage:test.
// This suite is about a different thing: the centered-card / pop-out
// MECHANICS themselves (Stage 3), which only engage while docked in-page.
// Seeding the marker up front simulates a returning visitor whose
// preference is already "docked" — the state most of a session is actually
// in — so the assertions below test the mechanism, not the onboarding
// default that would otherwise short-circuit every one of them.
await page.addInitScript(() => {
  localStorage.setItem('truegle_feed_defaulted_pop_v1', '1');
});
const errs = [];
// The YouTube URL below is real — this suite stubs the app's own API
// (**/api/**) but has no way to intercept an <iframe> embed's own
// navigation, so once a card goes live the frame does try to reach
// youtube-nocookie.com for real. This sandbox has no outbound network, and
// separately Chromium throws "Access is denied for this document" from a
// blocked cross-origin document reading its OWN localStorage under
// third-party storage partitioning — neither has anything to do with this
// app's code, so it is the one page error filtered out here rather than
// silencing pageerror entirely.
page.on('pageerror', (e) => {
  if (/Access is denied for this document/i.test(e.message)) return;
  // Also YouTube's own embed script (not ours — the name appears nowhere in
  // src or our dependencies): when the sandbox half-loads the real embed it
  // sometimes throws "this.api.isExternalMethodAvailable is not a function".
  if (/isExternalMethodAvailable/.test(e.message)) return;
  errs.push(e.message);
});

await openApp(page, `${BASE}/feed`);
await until(() => page.locator('[data-feed-card-wrap]').count().then((n) => n > 0),
  { what: 'a playable card to render' });

// ── the badge, and the untouched non-playable card ──────────────────────────
check(await page.locator('[data-feed-card-wrap="youtube"]').count() === 1,
  'the playable post gets the wrapper chrome, keyed by its detected kind');
const wrapCount = await page.locator('[data-feed-card-wrap]').count();
check(wrapCount === 1, 'the GitHub post does NOT — one wrapper, not two', `${wrapCount} wrappers`);
check(await page.locator('a[href="https://github.com/example/repo"]').count() === 1,
  'the GitHub card is still a plain outbound link');

// ── the centred card plays IN PLACE, muted, with no player ──────────────────
const inline = '[data-feed-card-wrap="youtube"] [data-feed-inline] iframe';
await centerOn(page.locator('[data-feed-card-wrap="youtube"]'));
await until(() => page.locator(inline).count().then((n) => n === 1), { what: 'the centred card to autoplay' });
const inlineSrc = await page.locator(inline).getAttribute('src');
check(/autoplay=1/.test(inlineSrc) && /[?&]mute=1/.test(inlineSrc) && /playsinline=1/.test(inlineSrc),
  'centering a playable card starts it in the card, muted and inline', inlineSrc);
check(await page.locator('iframe').count() === 1 && await page.locator('[data-mini] iframe').count() === 0,
  'one iframe on the page, and no player popped out');
await page.locator('[data-feed-inline-sound]').click();
check(await page.locator('[data-feed-inline-sound="on"]').count() === 1, 'the sound button turns sound on');
await page.locator('[data-feed-card-wrap="youtube"] [data-feed-action="play"]').click();
await page.waitForTimeout(300);
check(await page.locator(inline).count() === 1 && await page.locator('[data-mini] iframe').count() === 0,
  'Play now keeps it in the card');

// The GitHub card, centered instead, must never grow a play button — it has
// none to show, focused or not.
await centerOn(page.locator('a[href="https://github.com/example/repo"]'));
await page.waitForTimeout(400);
check(await page.locator('[data-feed-action="play-center"]').count() === 0,
  'the non-playable card never grows a play button, even while it holds focus');

await page.mouse.wheel(0, 1); // a person's scroll: hands playback back to whatever is centred
await until(() => page.locator('iframe').count().then((n) => n === 0), { what: 'the video to stop once scrolled past' });
check(true, 'scrolling past a video stops it');

// ── the inline action row (replaced the tap-to-open sheet) ──────────────────
// Play now / Add to queue / Open link sit on the card itself, always visible —
// no modal in the way. Open link warns before leaving Truegle's network.
await centerOn(page.locator('[data-feed-card-wrap="youtube"]'));
await until(() => page.locator(inline).count().then((n) => n === 1), { what: 'it to start again once re-centered' });
check(await page.locator('[data-feed-card-actions]').count() === 0, 'there is no action sheet any more');
check(await page.locator('[data-feed-card-wrap="youtube"] [data-feed-action="play"]').count() === 1, 'the card shows Play now inline');
check(await page.locator('[data-feed-card-wrap="youtube"] [data-feed-action="queue"]').count() === 1, '…Add to queue inline');
check(await page.locator('[data-feed-card-wrap="youtube"] [data-feed-action="open-link"]').count() === 1, '…and Open link inline');
await page.click('[data-feed-card-wrap="youtube"] [data-feed-action="open-link"]');
await until(() => page.locator('[data-leaving-privacy-overlay]').count().then((n) => n === 1),
  { what: 'the leaving-Truegle overlay to open' });
check(true, 'Open link shows the leaving-Truegle overlay first');
await page.keyboard.press('Escape');
await until(() => page.locator('[data-leaving-privacy-overlay]').count().then((n) => n === 0),
  { what: 'Escape to close the overlay' });
check(true, 'Escape closes the overlay without leaving');

// ── Stream is the one that opens the player, and the card goes quiet ────────
await page.click('[data-feed-card-wrap="youtube"] [data-feed-action="stream"]');
await until(() => page.locator('[data-feed-card-wrap="youtube"][data-feed-live="yes"]').count().then((n) => n === 1),
  { what: 'the played card to become the live slot' });
await until(() => page.locator('iframe').count().then((n) => n === 1),
  { what: 'the one shared iframe to mount' });
check(await page.locator('iframe').count() === 1,
  'exactly one iframe exists anywhere on the page — never a second decoder');
// A Play press also asks for full screen (the old "Open in app"). Headless
// Chromium may grant it; step back out so the inline checks below read the
// inline player.
await page.waitForTimeout(400);
if (await page.evaluate(() => !!document.fullscreenElement)) {
  await page.evaluate(() => document.exitFullscreen?.());
  await page.waitForTimeout(300);
}
const rectOf = (sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
}, sel);

// ── ONE PLAYER: the feed plays in the Tube player ─────────────────────────
// "Use the tube player for the feed player as well." No separate feed deck,
// no fixed lens, no portrait-only frame — the same frame, search bar and
// transport every other page gets.
check(await page.locator('[data-player-deck="tube"]').count() > 0,
  'the feed plays on the one (Tube) player, not a separate feed deck',
  await page.locator('[data-player-root]').getAttribute('data-player-deck').catch(() => 'none'));
check(await page.locator('[data-player-lens]').count() === 0, 'there is no feed-only lens any more');
check(await page.locator('[data-mini] input[aria-label="Search the player"]').count() === 1,
  '…and it carries the Tube player\'s own search bar');
check(await page.locator('[data-mini] iframe').count() === 1,
  'the one iframe lives in the player frame');
check(await page.locator('[data-feed-card-wrap] iframe').count() === 0,
  '…never inside a card');
check(await page.locator('[data-feed-save]').count() === 1,
  'the feed\'s one-press save is still offered on the feed page');

// ── scrolling the playing card out of focus HOLDS it ───────────────────────
await centerOn(page.locator('a[href="https://github.com/example/repo"]'));
await page.waitForTimeout(400);
check(await page.locator('[data-feed-card-wrap="youtube"][data-feed-live="yes"]').count() === 1,
  'scrolling the playing card out of focus keeps it playing');
check(await page.locator('iframe').count() === 1,
  '…still exactly one iframe on the page, the same one, not torn down');

// ── the live card offers no play button of its own ──────────────────────────
await centerOn(page.locator('[data-feed-card-wrap="youtube"]'));
await page.waitForTimeout(400);
check(await page.locator('[data-feed-action="play-center"]').count() === 0,
  'the live card offers no centre play button, being already played');

// ── full screen still shows a picture ───────────────────────────────────────
await page.evaluate(() => document.querySelector('[data-player-root]')?.requestFullscreen?.());
await page.waitForTimeout(800);
check(await page.evaluate(() => !!document.fullscreenElement), 'the player goes full screen on request');
const fsPic = await rectOf('iframe');
check(!!fsPic && fsPic.height > 300,
  'FULL SCREEN SHOWS A PICTURE — not audio over a black screen',
  `${fsPic?.height}px tall`);
await page.evaluate(() => document.exitFullscreen?.());
await page.waitForTimeout(300);

// ── THE VIDEO IS IN `url`, NOT THE PERMALINK ────────────────────────────────
// Lemmy and Hacker News posts: the permalink is the discussion, the url is the
// video. The card showed Play (it tried both) while the Play button's cursor
// tried only the permalink — so the tap did nothing, or opened an empty full
// screen player. Real rows from the live feed had exactly this shape.
// A direct file that fails (video.twimg.com answers 403) sits first, so the
// same run also proves a dead clip is skipped rather than stalling the feed.
{
  const lemmy = (id, url, title) => ({
    id, platform: 'Lemmy', title, url, permalink: `https://lemmy.world/post/${id}`,
    snippet: null, author: 'someone', subreddit: null, date: '2026-01-01T00:00:00Z',
    score: 1, comments: 0, thumbnail: null, flair: null,
  });
  const rows = [
    ...Array.from({ length: 3 }, (_, i) => filler(20 + i)),
    lemmy('901', 'https://cdn.example.org/clip-gone.mp4', 'A dead direct file'),
    lemmy('902', 'https://youtu.be/dQw4w9WgXcQ', 'A YouTube link in a Lemmy post'),
    ...Array.from({ length: 3 }, (_, i) => filler(30 + i)),
  ];
  const c2 = await testContext(browser);
  await c2.route('https://cdn.example.org/**', (r) => r.fulfill({ status: 403, body: '' }));
  await c2.route(/^https?:\/\/[^/]+\/api\//, (route) => {
    if (new URL(route.request().url()).pathname === '/api/social/feed') {
      return route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({
          query: '', results: rows, platforms: { lemmy: rows.filter((p) => p.platform === 'Lemmy'), github: rows.filter((p) => p.platform === 'GitHub') },
          nextCursor: {}, errors: {},
        }),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  const p2 = await c2.newPage();
  await p2.addInitScript(() => localStorage.setItem('truegle_feed_defaulted_pop_v1', '1'));
  const errs2 = [];
  p2.on('pageerror', (e) => { if (!/Access is denied|isExternalMethodAvailable/.test(e.message)) errs2.push(e.message); });
  await openApp(p2, `${BASE}/feed`);
  await until(() => p2.locator('[data-feed-card-wrap="youtube"]').count().then((n) => n === 1),
    { what: 'the Lemmy YouTube card to render as playable' });

  await p2.locator('[data-feed-card-wrap="youtube"] [data-feed-action="stream"]').click();
  await until(() => p2.locator('[data-mini] iframe[src*="dQw4w9WgXcQ"]').count().then((n) => n === 1),
    { what: 'the Lemmy post\'s YouTube video to load in the player' }).catch(() => {});
  check(await p2.locator('[data-mini] iframe[src*="dQw4w9WgXcQ"]').count() === 1,
    'Play on a post whose video is in `url` (not the permalink) actually plays it');
  if (await p2.evaluate(() => !!document.fullscreenElement)) await p2.evaluate(() => document.exitFullscreen());

  await p2.locator('[data-feed-card-wrap="video"] [data-feed-action="stream"]').click();
  await until(() => p2.locator('[data-mini] iframe[src*="dQw4w9WgXcQ"]').count().then((n) => n === 1),
    { what: 'the dead file to be skipped', timeout: 8000 }).catch(() => {});
  check(await p2.locator('[data-mini] video').count() === 0
    && await p2.locator('[data-mini] iframe[src*="dQw4w9WgXcQ"]').count() === 1,
  'a direct file that fails to load is skipped — the run moves on to the next clip');
  check(errs2.length === 0, '…and nothing threw', errs2.join(' | ') || 'clean');
  await c2.close();
}

// ── A TAP STAYS ON TRUEGLE (owner, 2026-12-31) ──────────────────────────────
// Tapping a clip in its card opened YouTube, and its full screen could not swipe
// to the next post. The stub clip is one big link to YouTube, so any tap that
// reaches the frame would leave, and it reports itself 42 seconds in.
{
  const vids = ['TapAAAAAA01', 'TapAAAAAA02', 'TapAAAAAA03'];
  const rows = vids.map((v, i) => ({
    ...POSTS[4], id: v, title: `Tap clip ${i + 1}`,
    url: `https://www.youtube.com/watch?v=${v}`, permalink: `https://www.youtube.com/watch?v=${v}`,
    thumbnail: `https://i.ytimg.com/vi/${v}/hqdefault.jpg`,
  }));
  const c = await testContext(browser, { reducedMotion: 'no-preference', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });
  // The landing page keeps its feed closed for bots, and offers people the app.
  await c.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
    localStorage.setItem('truegle_app_offer_dismissed_at', String(Date.now()));
  });
  await c.route('https://www.youtube-nocookie.com/embed/**', (r) => r.fulfill({
    contentType: 'text/html',
    body: `<body style="margin:0"><a href="https://www.youtube.com/leave" target="_blank" style="position:fixed;inset:0">Watch on YouTube</a>
      <script>addEventListener('message', () => parent.postMessage(JSON.stringify({ event: 'infoDelivery', info: { currentTime: 42, duration: 300, playerState: 1, muted: false } }), '*'))</script>`,
  }));
  await c.route(/^https?:\/\/[^/]+\/api\//, (r) => r.fulfill({
    contentType: 'application/json',
    body: /social\/feed/.test(r.request().url())
      ? JSON.stringify({ query: '', results: rows, platforms: { community: rows }, nextCursor: {}, errors: {} }) : '{}',
  }));
  const pg = await c.newPage();
  await openApp(pg, `${BASE}/feed`);
  const card = (v) => `[data-feed-inline] iframe[src*="${v}"]`;
  const player = (v) => `[data-mini] iframe[src*="${v}"]`;
  const one = (sel, what) => until(() => pg.locator(sel).count().then((n) => n === 1), { what }).then(() => true, () => false);
  await until(() => pg.locator('[data-feed-card-wrap]').count().then((n) => n === 3), { what: 'the tap cards' });
  await centerOn(pg.locator('[data-feed-card-wrap]').first());
  await one(card(vids[0]), 'the first clip in its card');
  await one('[data-feed-inline-play="playing"]', 'it to play');

  await pg.locator('[data-feed-inline-rate="up"]').tap();
  check(await pg.locator('[data-feed-inline-rate="up"][aria-pressed="true"]').count() === 1, 'thumbs up works in the card');
  await pg.locator('[data-feed-inline-play]').tap();
  check(await one('[data-feed-inline-play="paused"]', 'pause'), 'pause works in the card');

  await pg.locator('[data-feed-inline-open]').tap({ position: { x: 120, y: 60 } });
  check(await one(player(vids[0]), 'the player') && await pg.evaluate(() => !!document.fullscreenElement),
    'tapping the paused clip opens it full screen in OUR player');
  check(/[?&]start=42\b/.test(await pg.locator(player(vids[0])).getAttribute('src')), '…from the second it had reached');
  check(await pg.locator('iframe').count() === 1, '…and the card lets go of it');
  const liked = pg.locator('[data-player-root] button[aria-label^="Remove like"]');
  check(await liked.count() === 1 && await liked.evaluate((e) => getComputedStyle(e.parentElement).opacity !== '0'),
    'the thumbs are on screen in full screen, and remember the one given in the card');

  // The hint sits over the picture for its first moments; a tap clears it.
  const cdp = await c.newCDPSession(pg);
  const swipeTo = async (from, to) => {
    const at = (y) => [{ x: 160, y }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
    // At a finger's speed: an instant swipe leaves the browser coasting, and it swallows the next tap.
    for (let i = 1; i <= 12; i += 1) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + ((to - from) * i) / 12) });
      await pg.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await swipeTo(560, 250);
  check(await one(player(vids[1]), 'the next clip'), 'swiping up plays the NEXT clip in the feed');
  await swipeTo(560, 250);
  check(await one(player(vids[2]), 'the third clip'), '…and the one after it');
  await swipeTo(250, 560);
  check(await one(player(vids[1]), 'the clip before'), 'swiping down goes back one');
  check(await pg.evaluate(() => JSON.parse(localStorage.getItem('truegle_player_queue_v2')).queue.length) === 0,
    '…without putting feed clips into the person\'s own queue');

  // One tap hands the picture to the platform for 3 s; the next lands ON the link.
  await pg.touchscreen.tap(160, 420);
  await pg.waitForTimeout(300);
  await pg.touchscreen.tap(160, 420);
  await pg.waitForTimeout(700);
  check(c.pages().length === 1 && pg.url().startsWith(BASE), 'even a tap that lands on YouTube\'s own link does not leave Truegle');

  await pg.locator('[data-feed-fullscreen-close]').tap();
  check(await one(card(vids[1]), 'the clip back in its card') && await pg.locator('[data-mini] iframe').count() === 0,
    'closing full screen puts the clip you swiped to back in ITS card, with no player left behind');
  check(/[?&]start=42\b/.test(await pg.locator(card(vids[1])).getAttribute('src')), '…carrying on from where it was');

  // The landing page has no player mounted until something plays.
  await pg.evaluate(() => localStorage.clear());
  await openApp(pg, `${BASE}/`);
  await until(() => pg.locator('[data-feed-card-wrap]').count().then((n) => n === 3), { what: 'the landing feed' });
  await centerOn(pg.locator('[data-feed-card-wrap]').first());
  await one(card(vids[0]), 'the clip in its landing card');
  await pg.locator('[data-feed-inline-full]').tap();
  check(await until(() => pg.evaluate(() => !!document.fullscreenElement), { what: 'full screen' }).then(() => true, () => false),
    'the landing page\'s clip goes full screen too');
  await swipeTo(560, 250);
  check(await one(player(vids[1]), 'the next landing clip'), '…and swipes to the next one');
  await pg.waitForTimeout(700); // a tap while the swipe is still gliding is swallowed by the browser
  await pg.locator('[data-feed-fullscreen-close]').tap();
  check(await one(card(vids[1]), 'the landing clip back in its card'), '…and closes back into the landing feed');
  await c.close();
}

// ── STREAM ON THE FEED (owner, 2026-11-08) ──────────────────────────────────
// Tube's Stream, on feed cards: start here and keep going through THIS feed,
// loading its next page as the run gets low. The scope is the feed on screen:
//   · All creators      → every creator
//   · one creator's chip → only that creator (the feed is isolated to them)
{
  const yt = (id) => `https://www.youtube.com/watch?v=${id}`;
  const row = (id, author, vid) => ({
    id, platform: 'Truegle Creators', title: `${author} ${id}`, url: yt(vid), permalink: yt(vid),
    snippet: null, author, subreddit: null, date: '2026-01-01T00:00:00Z',
    score: null, comments: null, thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`, flair: null,
  });
  // Page 1 and page 2 of each feed. Video ids are 11 chars.
  const ROLAND1 = [{ ...row('r1', 'Roland Martin', 'RolandRRR01'), isShort: true }, row('r2', 'Roland Martin', 'RolandRRR02'), row('r3', 'Roland Martin', 'RolandRRR03')];
  const ROLAND2 = [row('r4', 'Roland Martin', 'RolandRRR04'), row('r5', 'Roland Martin', 'RolandRRR05')];
  const BEMA1 = [row('b1', 'The BEMA Podcast', 'BemaBBBB001'), row('b2', 'The BEMA Podcast', 'BemaBBBB002'), row('b3', 'The BEMA Podcast', 'BemaBBBB003')];
  const BEMA2 = [row('b4', 'The BEMA Podcast', 'BemaBBBB004')];
  const bodies = [];

  const feedFor = (body) => {
    const page2 = !!body?.cursor?.creators;
    if (body?.creator === 'roland-martin') return { rows: page2 ? ROLAND2 : ROLAND1, next: page2 ? null : 'p2' };
    return { rows: page2 ? [...ROLAND2, ...BEMA2] : [...ROLAND1, ...BEMA1], next: page2 ? null : 'p2' };
  };
  const newCtx = async () => {
    const c = await testContext(browser);
    await c.route(/^https?:\/\/[^/]+\/api\//, (route) => {
      const u = new URL(route.request().url());
      if (u.pathname === '/api/social/feed') {
        const body = JSON.parse(route.request().postData() || '{}');
        bodies.push(body);
        const { rows, next } = feedFor(body);
        return route.fulfill({
          status: 200, contentType: 'application/json',
          body: JSON.stringify({ query: '', results: rows, platforms: { creators: rows }, nextCursor: { creators: next }, errors: {} }),
        });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    const pg = await c.newPage();
    await pg.addInitScript(() => localStorage.setItem('truegle_feed_defaulted_pop_v1', '1'));
    return { c, pg };
  };
  const playing = (pg, vid) => until(() => pg.locator(`[data-mini] iframe[src*="${vid}"]`).count().then((n) => n === 1),
    { what: `${vid} to play`, timeout: 8000 }).then(() => true).catch(() => false);
  const nextClip = (pg) => pg.click('[data-mini] [aria-label="Next"]');

  // 1. ALL CREATORS: Stream goes through every creator and pulls page 2 in.
  {
    const { c, pg } = await newCtx();
    const errsS = [];
    pg.on('pageerror', (e) => { if (!/Access is denied|isExternalMethodAvailable/.test(e.message)) errsS.push(e.message); });
    await openApp(pg, `${BASE}/feed?category=creators`);
    await until(() => pg.locator('[data-feed-card-wrap]').count().then((n) => n >= 3), { what: 'the creator cards' });
    check(await pg.locator('[data-feed-card-wrap] [data-feed-action="stream"]').count() > 0, 'a feed card offers Stream');
    // The Short badge: on the Short, and only on the Short.
    check(await pg.locator('[data-feed-short]').count() === 1, 'a Short carries a "Short" badge, and no other card does');
    check(await pg.locator('[data-feed-card-wrap]:has-text("Roland Martin r1") [data-feed-short]').count() === 1, '…on the right card');
    await pg.locator('[data-feed-card-wrap] [data-feed-action="stream"]').first().click();
    // Walk the run; collect which creators it visits and whether page 2 loaded.
    const seenAuthors = new Set();
    const ids = ['RolandRRR01', 'RolandRRR02', 'RolandRRR03', 'BemaBBBB001', 'BemaBBBB002', 'BemaBBBB003', 'RolandRRR04', 'RolandRRR05', 'BemaBBBB004'];
    for (let i = 0; i < 12; i += 1) {
      const live = await pg.evaluate((all) => all.find((v) => document.querySelector(`[data-mini] iframe[src*="${v}"]`)) || null, ids);
      if (live) seenAuthors.add(live.startsWith('Roland') ? 'Roland' : 'Bema');
      if (live === 'BemaBBBB004' || live === 'RolandRRR05') break;
      await nextClip(pg).catch(() => {});
      await new Promise((r) => { setTimeout(r, 400); });
    }
    check(seenAuthors.has('Roland') && seenAuthors.has('Bema'), 'Stream on the All-creators feed continues through EVERY creator', [...seenAuthors].join());
    check(bodies.some((b) => b.cursor?.creators === 'p2'), '…and loads the feed\'s next page as the run gets low, without scrolling');
    check(errsS.length === 0, '…and nothing threw', errsS.join(' | ') || 'clean');
    await c.close();
  }

  // 2. ONE CREATOR'S CHIP: Stream stays on that creator only.
  {
    bodies.length = 0;
    const { c, pg } = await newCtx();
    await openApp(pg, `${BASE}/feed?category=creators`);
    await openMenu(pg);
    await until(() => pg.locator('[data-creator-chip="roland-martin"]').count().then((n) => n === 1), { what: 'the creator chips' });
    await pg.click('[data-creator-chip="roland-martin"]');
    await until(() => bodies.some((b) => b.creator === 'roland-martin'), { what: 'the isolated feed request' });
    await until(() => pg.locator('[data-feed-card-wrap]:has-text("Roland Martin r1")').count().then((n) => n >= 1), { what: 'Roland\'s cards' });
    await pg.locator('[data-feed-card-wrap]:has-text("Roland Martin r1") [data-feed-action="stream"]').click();
    const visited = [];
    const ids = ['RolandRRR01', 'RolandRRR02', 'RolandRRR03', 'RolandRRR04', 'RolandRRR05', 'BemaBBBB001', 'BemaBBBB002', 'BemaBBBB003', 'BemaBBBB004'];
    const liveNow = () => pg.evaluate((all) => all.find((v) => document.querySelector(`[data-mini] iframe[src*="${v}"]`)) || null, ids);
    // Wait for the player to land on a clip that is not the previous one, so a
    // slow swap is never mistaken for a skipped clip.
    const settle = async (prev) => {
      for (let t = 0; t < 40; t += 1) { const l = await liveNow(); if (l && l !== prev) return l; await new Promise((r) => { setTimeout(r, 150); }); }
      return null;
    };
    let cur = await settle(null);
    for (let i = 0; i < 8 && cur; i += 1) {
      visited.push(cur);
      if (cur === 'RolandRRR05') break;
      await nextClip(pg).catch(() => {});
      cur = await settle(cur);
    }
    check(visited.join() === 'RolandRRR01,RolandRRR02,RolandRRR03,RolandRRR04,RolandRRR05', 'Stream on one creator\'s feed plays ONLY that creator, in order, page 2 included', visited.join());
    check(visited.includes('RolandRRR04'), '…including their next page, loaded as the run got low', visited.join());
    check(!bodies.some((b) => b.cursor?.creators && !b.creator), '…and never asks for the all-creators feed');
    await c.close();
  }
}

check(errs.length === 0, 'nothing threw', errs.join(' | ') || 'clean');

console.log([...ok, ...bad].join('\n'));
console.log(`\n${ok.length} passed, ${bad.length} failed`);
await browser.close();
await server.close();
process.exit(bad.length ? 1 : 0);
