/* A creator page shows 50 uploads at a time and only fetches older ones when
 * reached; its search box covers the whole channel.
 *
 * Run it:  node scripts/verify-creator-catalog.mjs
 */
import { createServer } from 'vite';
import { launchChromium, openApp, until, testContext } from './lib/browser.mjs';

const ok = []; const bad = [];
const check = (c, l, e = '') => (c ? ok : bad).push(`${c ? 'PASS' : 'FAIL'} ${l}${e ? ` — ${e}` : ''}`);

const PORT = 5241;
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await launchChromium();

const video = (i) => {
  const id = `cat${String(i).padStart(8, '0')}`;
  return { videoId: id, url: `https://www.youtube.com/watch?v=${id}`, title: i === 119 ? 'The very first upload' : `Episode ${i}`, published: '2020-01-01T00:00:00Z', thumbnail: null };
};
const ALL = Array.from({ length: 120 }, (_, i) => video(i));

for (const [name, viewport] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  const ctx = await testContext(browser, { viewport });
  await ctx.addInitScript("localStorage.setItem('truegle_install_dismissed_at', String(Date.now()));"
    + "localStorage.setItem('truegle_swipe_hint_seen', '1');");
  let pagesFetched = 0;
  await ctx.route('**/api/**', (r) => {
    const u = new URL(r.request().url());
    const json = (o) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
    if (u.pathname.endsWith('/videos/all')) {
      pagesFetched += 1;
      // Like the server: 50 per page, `pages` of them, from an offset.
      const from = Number((u.searchParams.get('pageToken') || 'db-0').slice(3));
      const to = from + 50 * Number(u.searchParams.get('pages') || 1);
      return json({ videos: ALL.slice(from, to), nextPageToken: to < ALL.length ? `db-${to}` : null });
    }
    return json({ success: true, videos: ALL.slice(0, 12), results: [], data: [] });
  });
  for (const h of ['**/*youtube*.com/**', '**/*.ytimg.com/**']) await ctx.route(h, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }));

  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await openApp(page, `http://localhost:${PORT}/creator/jaymez`);
  const catalog = page.locator('[data-creator-catalog]');
  const cells = catalog.locator('[data-video-cell]');
  await until(async () => await cells.count() === 50, { what: 'the first 50' });
  await page.waitForTimeout(1000);
  check(pagesFetched === 1, `${name}: opening the page shows 50 and costs one fetch`, `fetches=${pagesFetched}`);
  const more = catalog.getByRole('button', { name: 'Load 50 more' });
  await more.dispatchEvent('click');
  await until(async () => await cells.count() === 100, { what: 'the next 50' });
  check(pagesFetched === 2, `${name}: Load 50 more fetches one more page`);

  const box = catalog.locator('input[type="search"]');
  await box.fill('first upload');
  await until(async () => await cells.count() === 1, { what: 'the search to reach the oldest' });
  check(pagesFetched === 3, `${name}: search finds the oldest upload`);
  await catalog.locator('[data-video-cell]').first().dispatchEvent('click');
  await until(async () => /cat00000119/.test(await page.locator('iframe[src*="youtube"]').first().getAttribute('src').catch(() => '')), { what: 'the old video to play' });
  check(true, `${name}: and it plays`);

  await box.fill('');
  await until(async () => /120 videos/.test(await catalog.innerText()), { what: 'the full count' });
  await catalog.scrollIntoViewIfNeeded();
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/creator-${name}.png` });
  check(!errs.length, `${name}: no page errors`, errs.join('; '));
  await ctx.close();
}

await browser.close(); await server.close();
console.log([...ok, ...bad].join('\n'));
process.exit(bad.length ? 1 : 0);
