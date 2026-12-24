/* The free Post-Apocalyptic / Pioneer guide offer (landing page).
 *
 *   The guide is open to everyone (owner, 2026-12-24). Pinned:
 *     - the offer appears once, can be dismissed, and its button opens /guide
 *     - /guide opens the reader for a fresh visitor, with no gate
 *     - ?guide=1 on the 404 path goes there too
 *
 * Run it:  npm run guideoffer:test
 */
import { createServer } from 'vite';
import { launchChromium, until, testContext } from './lib/browser.mjs';

const ok = []; const bad = [];
const check = (c, l, e = '') => (c ? ok : bad).push(`${c ? 'PASS' : 'FAIL'} ${l}${e ? ` — ${e}` : ''}`);

const PORT = 5322;
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const G = await server.ssrLoadModule('/src/utils/guideAccess.js');

// ── the rules, without a browser ────────────────────────────────────────────
check(JSON.stringify(G.trailIntent('?play=1')) === '{"play":true,"guide":false}', '[rules] ?play=1 means play');
check(JSON.stringify(G.trailIntent('?guide=1')) === '{"play":false,"guide":true}', '[rules] ?guide=1 means the guide');
check(JSON.stringify(G.trailIntent('?play=2&guide=yes')) === '{"play":false,"guide":false}', '[rules] anything else means neither');
check(G.GUIDE_URL === '/guide', '[rules] the guide has its own address');
check(G.OFFER_DISMISS_KEY === 'truegle_install_dismissed_at', '[rules] the dismiss key is the one the test scripts already set');

// ── in the real app ─────────────────────────────────────────────────────────
const URL = `http://localhost:${PORT}`;
const NO_TUTORIAL = "localStorage.setItem('truegle_tutorials', JSON.stringify({ dismissed: {}, neverShowAgain: true, lastSeen: null, hintsOptIn: false }));";
const browser = await launchChromium();
const fresh = async (init = '') => {
  const ctx = await testContext(browser);
  await ctx.addInitScript(NO_TUTORIAL + init);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { if (!/Failed to fetch|NetworkError|Load failed/i.test(e.message)) console.log('pageerror:', e.message); });
  return { ctx, page };
};
const settle = (page) => page.waitForLoadState('domcontentloaded');

try {
  // 1. A fresh visitor: the guide offer comes, the install popup does not.
  { const { ctx, page } = await fresh();
    await page.goto(URL + '/', { waitUntil: 'domcontentloaded' });
    const shown = await until(() => page.locator('[data-guide-offer]').count(), { what: 'the guide offer', timeout: 40000 }).then(() => true).catch(() => false);
    check(shown, '[app] a fresh visitor is offered the guide on the landing page');
    check((await page.locator('[data-install-truegle]').count()) === 0, '[app] the install popup does not open by itself any more');
    check(/Post-Apocalyptic/i.test(await page.locator('[data-guide-offer]').innerText().catch(() => '')), '[app] the offer names the Post-Apocalyptic / Pioneer guide');
    check((await page.locator('[data-guide-read]').count()) === 1, '[app] the offer is one button: read it');
    await page.locator('[data-guide-read]').click();
    const opened = await until(() => page.locator('[aria-label="Close the encyclopedia"]').count(), { what: 'the reader', timeout: 20000 }).then(() => true).catch(() => false);
    check(opened && page.url().endsWith('/guide'), '[app] it opens the guide with no sign-in and no game', page.url());
    await ctx.close(); }

  // 4. Dismissed: not shown again.
  { const { ctx, page } = await fresh("localStorage.setItem('truegle_install_dismissed_at', String(Date.now()));");
    await page.goto(URL + '/', { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 9000));
    check((await page.locator('[data-guide-offer]').count()) === 0, '[app] a dismissed offer stays away');
    await ctx.close(); }

  // 5. Already holds the guide: not offered.
  { const { ctx, page } = await fresh("localStorage.setItem('truegle_vault_v1', 'guide');");
    await page.goto(URL + '/', { waitUntil: 'domcontentloaded' });
    await new Promise((r) => setTimeout(r, 9000));
    check((await page.locator('[data-guide-offer]').count()) === 0, '[app] somebody who already holds the guide is not offered it');
    await ctx.close(); }

  // 6. A fresh visitor on the old address gets the reader too.
  { const { ctx, page } = await fresh();
    await page.goto(URL + '/this-does-not-exist?guide=1', { waitUntil: 'domcontentloaded' });
    const reader = await until(() => page.locator('[aria-label="Close the encyclopedia"]').count(), { what: 'the reader', timeout: 20000 }).then(() => true).catch(() => false);
    check(reader, '[app] ?guide=1 opens the guide for anyone');
    await ctx.close(); }

  // 8. Install is still reachable from the menu event.
  { const { ctx, page } = await fresh("localStorage.setItem('truegle_install_dismissed_at', String(Date.now()));");
    await page.goto(URL + '/', { waitUntil: 'domcontentloaded' });
    await until(() => page.evaluate("document.body.innerText.length > 50"), { what: 'the page' });
    await page.evaluate("window.dispatchEvent(new Event('truegle:open-install'))");
    const inst = await until(() => page.locator('[data-install-truegle]').count(), { what: 'the install modal', timeout: 8000 }).then(() => true).catch(() => false);
    check(inst, '[app] the install steps still open from the menu');
    await ctx.close(); }
} finally {
  await browser.close();
  await server.close();
}

console.log(ok.join('\n')); console.log(bad.join('\n'));
console.log(`\n${ok.length} passed, ${bad.length} failed`);
process.exit(bad.length ? 1 : 0);
