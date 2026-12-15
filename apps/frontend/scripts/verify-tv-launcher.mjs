/* The Samsung / LG TV launcher page (apps/tv/ui/index.html) hands over to truegle.info when online,
 * and says so (then opens by itself) when the TV is offline.
 * Run it:  node scripts/verify-tv-launcher.mjs
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchChromium, testContext } from './lib/browser.mjs';

const ok = []; const bad = [];
const check = (c, l, d = '') => (c ? ok : bad).push(`${c ? 'PASS' : 'FAIL'} ${l}${d ? ` — ${d}` : ''}`);
const FILE = pathToFileURL(path.resolve(process.cwd(), '../tv/ui/index.html')).href;
const browser = await launchChromium();

{ // online: lands on the site in TV mode
  const ctx = await testContext(browser, { viewport: { width: 1920, height: 1080 } });
  await ctx.route('https://truegle.info/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>site</title>site' }));
  const page = await ctx.newPage();
  await page.goto(FILE);
  await page.waitForURL('https://truegle.info/**', { timeout: 10000 });
  check(page.url() === 'https://truegle.info/?tv=1', 'online: opens truegle.info in TV mode', page.url());
  check(await page.evaluate('history.length') <= 2, 'the launcher does not leave a history entry to trap Back', String(await page.evaluate('history.length')));
  await ctx.close();
}
{ // offline: explains, then opens by itself when the connection returns
  const ctx = await testContext(browser, { viewport: { width: 1920, height: 1080 } });
  await ctx.route('https://truegle.info/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: 'site' }));
  const page = await ctx.newPage();
  await ctx.setOffline(true);
  await page.goto(FILE).catch(() => {});
  await page.waitForTimeout(500);
  check(/No internet connection/.test(await page.locator('#t').innerText()), 'offline: says there is no connection');
  check(page.url().startsWith('file:'), 'offline: stays on the launcher instead of a browser error page');
  await ctx.setOffline(false);
  await page.waitForURL('https://truegle.info/**', { timeout: 10000 }).catch(() => {});
  check(page.url().startsWith('https://truegle.info/'), 'back online: opens by itself', page.url());
  await ctx.close();
}
await browser.close();
console.log([...ok, ...bad].join('\n'));
console.log(`\n${ok.length} passed, ${bad.length} failed`);
process.exit(bad.length ? 1 : 0);
