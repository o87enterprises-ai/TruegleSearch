// TV / remote-control mode: Fire TV, Android TV, Google TV.
//
// A TV remote has a D-pad (arrows + OK) and nothing else: no touch, no mouse. The web app is built
// for pointing, so on a TV most of it would be unreachable. This mode does three things, and only
// when a TV is detected (phones, tablets and laptops never run any of it):
//   1. puts `html.tv` on the page, which index.css uses for a big focus ring and 10-foot sizing;
//   2. moves focus with the arrow keys to the nearest clickable thing in that direction;
//   3. makes OK (Enter) press whatever has focus, including div-buttons that have no key handling.
// If nothing is in the arrow's direction the page scrolls as normal.
//
// Force it for testing or odd devices: open any page with ?tv=1 (remembered) or ?tv=0 (forget).

const KEY = 'truegle_tv';

// Known TV user agents: Fire TV models are "AFT…", plus Android TV / Google TV / common smart-TV OSes.
const TV_UA = /\bAFT[A-Z0-9]+\b|Android TV|Google ?TV|BRAVIA|SMART-?TV|SmartTV|Tizen|Web0S|webOS|CrKey|AppleTV/i;

/** Pure: should TV mode be on? `stored` is the remembered '1' | '0' | null, `search` is location.search. */
export function detectTv({ ua = '', search = '', stored = null, anyPointerNone = false } = {}) {
  const q = new URLSearchParams(search).get('tv');
  if (q === '1') return true;
  if (q === '0') return false;
  if (stored === '1') return true;
  if (TV_UA.test(ua)) return true;
  // An Android device that reports no pointing device at all is driven by a remote.
  return /Android/i.test(ua) && anyPointerNone;
}

/**
 * Pure: pick the next rect to focus. `from` and each of `rects` are {left, top, right, bottom}.
 * Returns an index into `rects`, or -1 when nothing lies in that direction.
 */
export function pickNext(from, dir, rects) {
  const c = (r) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });
  const f = c(from);
  const horizontal = dir === 'left' || dir === 'right';
  let best = -1;
  let bestScore = Infinity;
  rects.forEach((r, i) => {
    const p = c(r);
    const along = horizontal ? (dir === 'right' ? p.x - f.x : f.x - p.x) : (dir === 'down' ? p.y - f.y : f.y - p.y);
    if (along <= 1) return; // behind or level with where we are
    // Sideways drift matters, but is free when the two boxes overlap on that axis.
    const overlap = horizontal
      ? Math.min(from.bottom, r.bottom) - Math.max(from.top, r.top) > 0
      : Math.min(from.right, r.right) - Math.max(from.left, r.left) > 0;
    const across = overlap ? 0 : horizontal ? Math.abs(p.y - f.y) : Math.abs(p.x - f.x);
    const score = along + 2 * across;
    if (score < bestScore) { bestScore = score; best = i; }
  });
  return best;
}

const DIRS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
const NATIVE = 'a[href],button,input,select,textarea,summary,[contenteditable="true"]';
const CANDIDATES = `${NATIVE},[tabindex],[role="button"],[role="link"],[role="tab"],[role="menuitem"],[role="option"],[role="switch"],[role="checkbox"],[class*="cursor-pointer"],[style*="cursor: pointer"]`;

const isEditable = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA)$/.test(el.tagName)) && !/^(checkbox|radio|button|submit|range|color|file)$/.test(el.type || '');

function visible(el) {
  if (el.disabled || el.closest('[hidden],[aria-hidden="true"],[inert]')) return false;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  return getComputedStyle(el).visibility !== 'hidden';
}

/** Everything the remote can land on, scoped to an open dialog when there is one. */
function focusables() {
  const scope = document.querySelector('dialog[open],[role="dialog"][aria-modal="true"]') || document;
  // "Skip to main content" links are for keyboard users; on a TV they are a useless first stop.
  const skipLink = (el) => el.matches('a[href^="#"]') && /^skip/i.test(el.textContent.trim());
  const all = [...scope.querySelectorAll(CANDIDATES)].filter((el) => el.getAttribute('tabindex') !== '-1' && !skipLink(el) && visible(el));
  // Prefer the innermost: drop a plain clickable wrapper when something clickable sits inside it.
  return all.filter((el) => el.matches(NATIVE) || !all.some((o) => o !== el && el.contains(o)));
}

function caretAtEdge(el, dir) {
  if (!isEditable(el)) return true;                 // checkbox, select… arrows have nothing to do inside
  if (el.isContentEditable) return false;
  if (el.selectionStart !== el.selectionEnd) return false;
  return dir === 'left' ? el.selectionStart === 0 : el.selectionStart === el.value.length;
}

function focusEl(el) {
  if (!el.matches(NATIVE) && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0'); // div-buttons
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function onKey(e) {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const active = document.activeElement;

  if (e.key === 'Enter') {
    // OK on a div-button: real buttons, links and fields already activate themselves.
    if (active && active !== document.body && !active.matches(NATIVE)) { e.preventDefault(); active.click(); }
    return;
  }

  // Samsung (Tizen) sends its remote's Back key as keyCode 10009 and nothing handles it for a website,
  // so walk the site's own history. At the first page, leave it alone so the TV closes the app.
  // (LG webOS needs nothing: it turns Back into normal history navigation by itself.)
  if (e.keyCode === 10009 || e.key === 'XF86Back') {
    if (window.history.length > 1) { e.preventDefault(); window.history.back(); }
    return;
  }

  const dir = DIRS[e.key];
  if (!dir) return;
  if (active?.tagName === 'IFRAME') return;                                     // an embedded player owns its keys
  if (active?.type === 'range' && (dir === 'left' || dir === 'right')) return;  // sliders use left/right
  if ((dir === 'left' || dir === 'right') && !caretAtEdge(active, dir)) return; // moving the caret in a text box

  const list = focusables();
  if (!list.length) return;
  if (!active || active === document.body) { e.preventDefault(); focusEl(list[0]); return; }

  const rects = list.map((el) => el.getBoundingClientRect());
  const i = pickNext(active.getBoundingClientRect(), dir, rects);
  if (i === -1) return;                                                         // nothing that way: let the page scroll
  e.preventDefault();
  focusEl(list[i]);
}

// An embedded player (YouTube etc.) is its own document: once focus is inside it, the page never
// sees another key, so the D-pad could not walk back out. The remote's Back button still reaches us
// (as history navigation), so we use it as the way out: when a frame takes focus we park one history
// entry; Back pops it, and we hand focus back to the page instead of leaving it.
function guardFrames() {
  let trapped = false;   // a sentinel history entry is parked
  let lastOutside = null;
  const onFocusIn = (e) => { if (e.target?.tagName !== 'IFRAME') lastOutside = e.target; };
  const onBlur = () => setTimeout(() => {
    const a = document.activeElement;
    if (a?.tagName === 'IFRAME' && !trapped) { trapped = true; history.pushState({ tvFrame: 1 }, ''); }
  }, 0);
  const onFocus = () => {                       // focus came back to the page by itself
    if (trapped && document.activeElement?.tagName !== 'IFRAME') { trapped = false; history.back(); }
  };
  const onPop = () => {
    if (!trapped) return;                       // an ordinary Back: let the app handle it
    trapped = false;
    const a = document.activeElement;
    if (a?.tagName === 'IFRAME') a.blur();
    const back = lastOutside && lastOutside.isConnected ? lastOutside : (a?.parentElement?.closest(CANDIDATES) || focusables()[0]);
    if (back) focusEl(back);
  };
  document.addEventListener('focusin', onFocusIn, true);
  window.addEventListener('blur', onBlur);
  window.addEventListener('focus', onFocus);
  window.addEventListener('popstate', onPop);
  return () => {
    document.removeEventListener('focusin', onFocusIn, true);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('focus', onFocus);
    window.removeEventListener('popstate', onPop);
  };
}

/** Starts TV mode if this is a TV. Returns a stop() function, or null when it is not a TV. */
export function initTvMode() {
  if (typeof window === 'undefined') return null;
  const search = window.location.search;
  const q = new URLSearchParams(search).get('tv');
  try {
    if (q === '1') localStorage.setItem(KEY, '1');
    if (q === '0') localStorage.removeItem(KEY);
  } catch { /* storage blocked: the query string still decides this visit */ }
  let stored = null;
  try { stored = localStorage.getItem(KEY); } catch { /* see above */ }

  const on = detectTv({
    ua: navigator.userAgent,
    search,
    stored,
    anyPointerNone: !!window.matchMedia?.('(any-pointer: none)').matches,
  });
  if (!on) return null;

  document.documentElement.classList.add('tv');
  window.addEventListener('keydown', onKey, true);
  const stopFrames = guardFrames();
  return () => {
    document.documentElement.classList.remove('tv');
    window.removeEventListener('keydown', onKey, true);
    stopFrames();
  };
}
