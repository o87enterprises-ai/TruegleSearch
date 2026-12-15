/* Share a WHOLE playlist from the Tube "Lists" category (owner, 2026-12-15).
 *
 *  1. Every saved list in Lists has a Share button, beside Play / Shuffle / List / Queue.
 *  2. Pressing it makes ONE link for that list only — the encrypted short link
 *     (#move=<id>.<key>) — and copies it (no share sheet on desktop Chromium), saying so.
 *  3. A friend opening that link is asked "Add “<name>” to your lists?" with the real
 *     video count, and Import adds exactly that list.
 *  4. A hostile link (javascript: address, junk rows) imports only the safe rows.
 *
 * The API is stubbed at the browser: POST /api/move keeps the ciphertext, GET /api/move/:id
 * hands it back, so the REAL encrypt → link → fetch → decrypt → import path runs.
 *
 * Run it:  node scripts/verify-list-share.mjs
 */
import { createServer } from 'vite';
import { launchChromium, openApp, until, testContext } from './lib/browser.mjs';

const ok = []; const bad = [];
const check = (c, l, d = '') => (c ? ok : bad).push(`${c ? 'PASS' : 'FAIL'} ${l}${d ? ` — ${d}` : ''}`);

const PORT = 5297;
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const BASE = `http://localhost:${PORT}`;
const browser = await launchChromium();
const ctx = await testContext(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ['clipboard-read', 'clipboard-write'] });

const SAVED = [
  { id: 'saved1', name: 'Road trip mix', createdAt: Date.now(), items: [
    { key: null, src: 'https://www.youtube-nocookie.com/embed/roadAAAAAA1', kind: 'youtube', title: 'Road song one', pageUrl: 'https://www.youtube.com/watch?v=roadAAAAAA1', poster: '', channel: 'A' },
    { key: null, src: 'https://www.youtube-nocookie.com/embed/roadBBBBBB2', kind: 'youtube', title: 'Road song two', pageUrl: 'https://www.youtube.com/watch?v=roadBBBBBB2', poster: '', channel: 'B' },
    { key: null, src: 'tglocal:abc123', kind: 'video', title: 'My own file', pageUrl: '', poster: '', channel: '' },
  ] },
  { id: 'saved2', name: 'Gym songs', createdAt: Date.now(), items: [
    { key: null, src: 'https://www.youtube-nocookie.com/embed/gymAAAAAAA1', kind: 'youtube', title: 'Gym one', pageUrl: '', poster: '', channel: '' },
  ] },
];
await ctx.addInitScript(`localStorage.setItem('truegle_tutorials', JSON.stringify({ dismissed: {}, neverShowAgain: true, lastSeen: null, hintsOptIn: false }));
  localStorage.setItem('truegle_install_dismissed_at', String(Date.now()));
  if (!localStorage.getItem('truegle_playlists_v1')) localStorage.setItem('truegle_playlists_v1', ${JSON.stringify(JSON.stringify(SAVED))});`);

const stored = new Map();
let posts = 0;
await ctx.route(/^https?:\/\/[^/]+\/api\//, (r) => {
  const u = new URL(r.request().url());
  const json = (o, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(o) });
  if (u.pathname === '/api/move' && r.request().method() === 'POST') {
    posts += 1;
    const id = `abcdefgh${String(posts).padStart(4, '0')}`;
    stored.set(id, JSON.parse(r.request().postData() || '{}').blob);
    return json({ id });
  }
  const m = /^\/api\/move\/([A-Za-z0-9_-]{12})$/.exec(u.pathname);
  if (m) return stored.has(m[1]) ? json({ blob: stored.get(m[1]) }) : json({ error: 'nope' }, 404);
  if (u.pathname === '/api/creators/playlists/search') return json({ playlists: [] });
  return json({ success: true, data: [], results: [], videos: [] });
});
for (const h of ['**/*youtube*.com/**', '**/*.ytimg.com/**']) await ctx.route(h, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));

const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
// string form: this file is linted as node, the code runs in the page
const lists = () => page.evaluate("JSON.parse(localStorage.getItem('truegle_playlists_v1') || '[]')");
try {
  await openApp(page, `${BASE}/tube`);
  const bar = page.locator('[aria-label="Search input"]:visible');
  await until(() => bar.count(), { what: 'the Tube bar' });
  await page.locator('[data-tube-scope-bar] button', { hasText: 'Lists' }).first().click();
  await bar.first().click(); await bar.first().fill('road'); await bar.first().press('Enter');
  const saved = page.locator('[data-tube-grid] [data-list-actions="saved"]');
  await until(() => saved.count(), { what: 'your saved lists', timeout: 8000 });

  // ── 1. a Share button on every saved list ──────────────────────────────
  check(await saved.count() === 2 && await page.locator('[data-tube-grid] [data-list-actions="saved"] [data-list-share]').count() === 2,
    'every saved list in Lists has a Share button', `${await saved.count()} lists`);

  // ── 2. one press → one link for that list, copied, and it says so ──────
  const road = saved.first();
  await road.locator('[data-list-share]').click();
  await until(() => page.locator('[data-tube-grid] [data-list-message]').count(), { what: 'the copied note', timeout: 6000 }).catch(() => {});
  const note = ((await page.locator('[data-tube-grid] [data-list-message]').first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ');
  check(/Link copied/.test(note) && /Road trip mix/.test(note), 'Share copies the link and says which list', note);
  check(/1 file from this device can’t be shared/.test(note), '…and says the local file stayed behind', note);
  const link = await page.evaluate(() => navigator.clipboard.readText());
  check(/^https?:\/\/[^/]+\/#move=abcdefgh\d{4}\.[A-Za-z0-9_-]+$/.test(link), 'the link is the encrypted short link (key in the #fragment)', link);
  check(posts === 1, 'ONE link was made, for ONE list', `${posts} link(s)`);

  // ── 3. a friend opens it ───────────────────────────────────────────────
  const friend = await ctx.newPage();
  const ferrs = []; friend.on('pageerror', (e) => ferrs.push(e.message));
  await friend.addInitScript('localStorage.setItem("truegle_playlists_v1", "[]")');
  await friend.addInitScript(`localStorage.setItem('truegle_tutorials', JSON.stringify({ dismissed: {}, neverShowAgain: true, lastSeen: null, hintsOptIn: false })); localStorage.setItem('truegle_install_dismissed_at', String(Date.now()));`);
  // the init script above would reseed on every load; make the friend's device genuinely empty
  await friend.goto(`${BASE}/tube#${link.split('#')[1]}`, { waitUntil: 'domcontentloaded' });
  const dialog = friend.locator('[role="dialog"]');
  await until(() => dialog.count(), { what: 'the import question', timeout: 10000 });
  const text = ((await dialog.innerText()) || '').replace(/\s+/g, ' ');
  check(/Add “Road trip mix” to your lists\?/.test(text), 'the friend is asked about THIS list by name', text);
  check(/2 saved videos/.test(text), '…with the real number of videos that will arrive (the local file is not counted)', text);
  await dialog.getByRole('button', { name: 'Import' }).click();
  const got = await lists();
  check(got.length === 1 && got[0].name === 'Road trip mix' && got[0].items.length === 2, 'Import adds exactly that list, two videos', JSON.stringify(got.map((l) => [l.name, l.items.length])));
  check(!got[0].items.some((i) => String(i.src).startsWith('tglocal:')), '…and no file from the sender\'s device');
  await friend.close();

  // ── 4. a hostile link is data, never trusted ───────────────────────────
  const hostile = { v: 1, guide: null, lists: [{ id: 'evil', n: 'Totally fine', i: [
    ['javascript:alert(1)', 'video', 'bad', '', '', '', 0],
    ['https://ok.test/v.mp4', 'video', 'good', 'javascript:alert(2)', 'data:image/png;base64,AAAA', '', 0],
    null, 'junk', 42,
  ] }] };
  // a code is deflated; build one in the page where CompressionStream exists
  const code = await page.evaluate(async (j) => {
    const bytes = new TextEncoder().encode(j);
    const out = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const u = new Uint8Array(await new Response(out).arrayBuffer());
    let s = ''; u.forEach((c) => { s += String.fromCharCode(c); });
    return `TG1.${btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
  }, JSON.stringify(hostile));
  const evil = await ctx.newPage();
  const eerrs = []; evil.on('pageerror', (e) => eerrs.push(e.message));
  await evil.goto(`${BASE}/tube#profile=${code}`, { waitUntil: 'domcontentloaded' });
  const d2 = evil.locator('[role="dialog"]');
  await until(() => d2.count(), { what: 'the import question for the hostile link', timeout: 10000 });
  check(/1 saved video\b/.test(((await d2.innerText()) || '').replace(/\s+/g, ' ')), 'the dialog counts only the one safe row');
  await d2.getByRole('button', { name: 'Import' }).click();
  const after = (await lists()).find((l) => l.origin === 'profile:evil');
  check(!!after && after.items.length === 1 && after.items[0].src === 'https://ok.test/v.mp4' && after.items[0].pageUrl === '' && after.items[0].poster === '',
    'only the safe row was stored; javascript: and data: addresses were stripped', JSON.stringify(after?.items));
  check(eerrs.length === 0 && ferrs.length === 0, 'neither import threw', [...eerrs, ...ferrs].join(' | ') || 'clean');
  await evil.close();

  check(errs.length === 0, 'nothing threw on the sender\'s page', errs.join(' | ') || 'clean');
} catch (e) { check(false, 'the run completed', String(e.message).split('\n')[0]); }
await ctx.close(); await browser.close(); await server.close();
console.log(ok.concat(bad).join('\n')); console.log(`\n${ok.length} passed, ${bad.length} failed`);
process.exit(bad.length ? 1 : 0);
