// Records what the Fire Stick's WebView focuses as the remote keys are pressed. Run on the laptop.
// node tvtrace.mjs <adb.exe path> <ip:5555>      (test mode: node tvtrace.mjs cdp <port>)
import { execFileSync } from 'node:child_process';
const [adb, dev] = process.argv.slice(2);
const TEST = adb === 'cdp';
let port = 9222;
const sh = (...a) => execFileSync(adb, ['-s', dev, ...a], { encoding: 'utf8' });
if (TEST) port = +dev;
else {
  const socks = sh('shell', 'cat', '/proc/net/unix').split('\n').map((l) => l.trim().split(/\s+/).pop()).filter((n) => n && n.startsWith('@webview_devtools_remote_'));
  if (!socks.length) { console.log('NO WEBVIEW DEBUG SOCKET: open Truegle on the Fire Stick first, then rerun.'); process.exit(1); }
  sh('forward', `tcp:${port}`, `localabstract:${socks[0].slice(1)}`);
}
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const page = targets.find((t) => t.type === 'page' && !/devtools/.test(t.url));
if (!page) { console.log('no page target', JSON.stringify(targets.map((t) => [t.type, t.url]))); process.exit(1); }
console.log('page:', page.url);
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await cdp('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.result?.value;
const KEYS = { D: ['KEYCODE_DPAD_DOWN', 'ArrowDown', 40], U: ['KEYCODE_DPAD_UP', 'ArrowUp', 38], L: ['KEYCODE_DPAD_LEFT', 'ArrowLeft', 37], R: ['KEYCODE_DPAD_RIGHT', 'ArrowRight', 39], E: ['KEYCODE_DPAD_CENTER', 'Enter', 13] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function press(k) {
  const [code, key, vk] = KEYS[k];
  if (TEST) { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, windowsVirtualKeyCode: vk }); }
  else sh('shell', 'input', 'keyevent', code);
  await sleep(k === 'E' ? 3500 : 450);
}
const STATE = `(() => { const a = document.activeElement, f = document.querySelector('[data-landing-feed-frame]');
  let h = a && a.parentElement; while (h && !(h.scrollWidth > h.clientWidth + 5 && /auto|scroll/.test(getComputedStyle(h).overflowX))) h = h.parentElement;
  const r = a && a.getBoundingClientRect();
  return JSON.stringify({ v: Math.round(innerWidth) + 'x' + Math.round(innerHeight) + '@' + devicePixelRatio, tv: document.documentElement.classList.contains('tv'), ver: window.__APP_VERSION__ || null,
    at: !a ? 'none' : a.tagName.toLowerCase() + (a.hasAttribute('data-tv-region') ? '[REGION]' : '') + ' "' + (a.getAttribute('aria-label') || a.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 24) + '"',
    xy: r ? Math.round(r.left) + ',' + Math.round(r.top) : null, hs: h ? Math.round(h.scrollLeft) + '/' + (h.scrollWidth - h.clientWidth) : null,
    feedTop: f ? Math.round(f.scrollTop) : null, cards: document.querySelectorAll('[data-feed-card-wrap]').length, winY: Math.round(scrollY) }); })()`;
const st = async () => JSON.parse(await ev(STATE));
const log = async (tag) => { const s = await st(); console.log(tag.padEnd(10), JSON.stringify(s)); return s; };
await log('start');
for (let i = 0; i < 40 && !/Viral/.test((await st()).at); i++) await press('D');
await log('at Viral');
for (let i = 0; i < 8 && !/"Creators/.test((await st()).at); i++) await press('L');
await log('at Creators');
await press('E'); await log('after OK');
for (const k of 'DDDRRRRRDDD') { await press(k); await log(k); }
console.log('DONE');
ws.close(); process.exit(0);
