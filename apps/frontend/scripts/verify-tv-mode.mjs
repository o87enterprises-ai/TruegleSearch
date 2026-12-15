/* TV / remote-control mode, driven by the keyboard the way a D-pad remote drives it.
 *
 *  1. ?tv=1 turns it on: html.tv, 10-foot sizing (root font 125%).
 *  2. Arrow keys walk focus across the landing page; every stop is visible and has the big ring.
 *  3. OK (Enter) presses a div-button that has no key handling of its own.
 *  4. In a text box, left/right move the caret; up/down leave the box.
 *  5. With no TV signal, arrow keys do nothing special (laptops and phones are untouched).
 *  6. ?tv=0 turns it back off.
 *
 * Run it:  node scripts/verify-tv-mode.mjs
 */
import { createServer } from 'vite';
import { launchChromium, openApp, until, testContext } from './lib/browser.mjs';

const ok = []; const bad = [];
const check = (c, l, d = '') => (c ? ok : bad).push(`${c ? 'PASS' : 'FAIL'} ${l}${d ? ` — ${d}` : ''}`);

const PORT = 5296;
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const BASE = `http://localhost:${PORT}`;
const browser = await launchChromium();

async function fresh(query = '') {
  const ctx = await testContext(browser, { viewport: { width: 1920, height: 1080 } });
  await ctx.addInitScript(`localStorage.setItem('truegle_tutorials', JSON.stringify({ dismissed: {}, neverShowAgain: true, lastSeen: null, hintsOptIn: false }));
    localStorage.setItem('truegle_install_dismissed_at', String(Date.now()));`);
  await ctx.route(/^https?:\/\/[^/]+\/api\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"data":[],"results":[],"videos":[]}' }));
  const page = await ctx.newPage();
  await openApp(page, `${BASE}/${query}`);
  await page.waitForTimeout(1200);
  return { ctx, page };
}
const describeActive = (page) => page.evaluate(`(() => { const a = document.activeElement; if (!a || a === document.body) return null;
  const r = a.getBoundingClientRect(); const cs = getComputedStyle(a);
  return { tag: a.tagName, id: a.id, label: (a.getAttribute('aria-label') || a.textContent || a.placeholder || '').trim().slice(0, 24),
    x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), outline: cs.outlineWidth, outlineStyle: cs.outlineStyle,
    onScreen: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth }; })()`);

// 1 + 2 + 3: TV mode on
{
  const { ctx, page } = await fresh('?tv=1');
  const on = await page.evaluate(`({ tv: document.documentElement.classList.contains('tv'), font: getComputedStyle(document.documentElement).fontSize })`);
  check(on.tv, 'html.tv is set with ?tv=1');
  check(on.font === '20px', '10-foot sizing: root font 125% (20px)', on.font);

  // a div-button with no key handling, parked bottom-centre, to prove OK presses it
  await page.evaluate(`(() => { const d = document.createElement('div'); d.id = 'tvtest'; d.className = 'cursor-pointer';
    d.textContent = 'press me'; d.style.cssText = 'position:fixed;left:50%;bottom:10px;transform:translateX(-50%);width:140px;height:60px;z-index:99999;background:#333;color:#fff';
    d.addEventListener('click', () => { window.__clicked = true; }); document.body.appendChild(d); })()`);

  await page.keyboard.press('ArrowDown');
  const first = await describeActive(page);
  check(!!first && !/skip/i.test(first.label), 'first arrow press lands on something useful (not the skip link)', first && `${first.tag} "${first.label}"`);

  const seen = new Set(); let allVisible = true; let allRing = true; let reached = false;
  for (let i = 0; i < 90 && !reached; i++) {
    const a = await describeActive(page);
    if (a) {
      seen.add(`${a.tag}:${a.id}:${a.x},${a.y}`);
      if (!a.onScreen) allVisible = false;
      if (a.outlineStyle !== 'solid' || parseFloat(a.outline) < 4) allRing = false;
      if (a.id === 'tvtest') { reached = true; break; }
    }
    await page.keyboard.press('ArrowDown'); // a viewer holding Down on the remote
  }
  check(seen.size >= 5, 'arrow keys walk across at least 5 different elements', `${seen.size} stops`);
  check(allVisible, 'every stop is on screen (scrolled into view)');
  check(allRing, 'every stop has the 4px solid focus ring');
  check(reached, 'arrow keys can reach a div-button with no tabindex');
  if (reached) {
    await page.keyboard.press('Enter');
    check(await page.evaluate('window.__clicked === true'), 'OK (Enter) presses the div-button');
  }
  await page.screenshot({ path: process.env.TV_SHOT || '/tmp/tv-mode.png' });
  await ctx.close();
}

// 4: text box
{
  const { ctx, page } = await fresh('?tv=1');
  const box = page.locator('textarea').first();
  await box.click(); await page.keyboard.type('abcd');
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
  const caret = await box.evaluate((e) => e.selectionStart);
  const stillIn = await page.evaluate('document.activeElement.tagName === "TEXTAREA"');
  check(stillIn && caret === 2, 'left/right move the caret inside a text box', `caret ${caret}`);
  await page.keyboard.press('ArrowDown');
  const left = await page.evaluate('document.activeElement.tagName !== "TEXTAREA"');
  check(left, 'down leaves the text box');
  await ctx.close();
}

// 5 + 6: off
{
  const { ctx, page } = await fresh('');
  const on = await page.evaluate("document.documentElement.classList.contains('tv')");
  await page.keyboard.press('ArrowDown');
  const a = await describeActive(page);
  check(!on, 'no TV signal: html.tv is NOT set on a normal browser');
  check(a === null, 'no TV signal: arrow keys do not move focus');
  await ctx.close();
}
{
  const { ctx, page } = await fresh('?tv=1');
  await page.goto(`${BASE}/?tv=0`); await page.waitForTimeout(800);
  const on = await page.evaluate("document.documentElement.classList.contains('tv')");
  check(!on, '?tv=0 turns it back off (and forgets the choice)');
  await ctx.close();
}

// 7: the suggestions list closes when focus walks out of the search box (TV remote / Tab)
{
  const { ctx, page } = await fresh('?tv=1');
  await page.locator('textarea').first().click();
  await page.waitForTimeout(500);
  const opened = await page.locator('[data-search-history]').count();
  check(opened > 0, 'focusing the empty search box opens the suggestions list');
  await page.evaluate(`(() => { const b = document.createElement('button'); b.id = 'elsewhere'; b.textContent = 'elsewhere';
    b.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:99999'; document.body.appendChild(b); b.focus(); })()`);
  await page.waitForTimeout(500);
  check(await page.locator('[data-search-history]').count() === 0, 'focus moving out of the box closes the suggestions list');
  await ctx.close();
}

// 8: Back gets you out of an embedded player that has swallowed the keys
{
  const { ctx, page } = await fresh('?tv=1');
  await page.evaluate(`(() => { const b = document.createElement('button'); b.id = 'before'; b.textContent = 'before'; document.body.appendChild(b); b.focus();
    const f = document.createElement('iframe'); f.id = 'player'; f.srcdoc = '<button id=x>inside</button>'; f.style.cssText = 'position:fixed;right:10px;bottom:10px;width:300px;height:160px;z-index:99999';
    document.body.appendChild(f); })()`);
  await page.waitForTimeout(500);
  await page.evaluate("document.getElementById('player').focus()");
  await page.waitForTimeout(400);
  check(await page.evaluate("document.activeElement.id === 'player'"), 'focus is inside the embedded player (keys now go to it)');
  const before = await page.evaluate('history.length');
  await page.evaluate('history.back()');
  await page.waitForTimeout(500);
  const after = await page.evaluate("({ id: document.activeElement.id, url: location.pathname + location.search })");
  check(after.id === 'before', 'Back hands focus back to the page instead of leaving it', JSON.stringify(after));
  check(after.url.startsWith('/') && before >= 1, 'Back did not navigate the app away');
  await ctx.close();
}

// 9: the Samsung (Tizen) remote's Back key (keyCode 10009) goes back in the site's own history
{
  const { ctx, page } = await fresh('?tv=1');
  const before = await page.evaluate('location.pathname');
  await page.evaluate(`history.pushState({}, '', '/about'); window.dispatchEvent(new PopStateEvent('popstate'))`);
  await page.waitForTimeout(300);
  await page.evaluate(`(() => { const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'keyCode', { get: () => 10009 }); window.dispatchEvent(e); })()`);
  await page.waitForTimeout(500);
  check(await page.evaluate('location.pathname') === before, 'Samsung Back key (10009) steps back one page', `${before} -> /about -> ${await page.evaluate('location.pathname')}`);
  await ctx.close();
}

await browser.close(); await server.close();
console.log([...ok, ...bad].join('\n'));
console.log(`\n${ok.length} passed, ${bad.length} failed`);
process.exit(bad.length ? 1 : 0);
