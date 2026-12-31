// Casting: what the phone and the TV share. It rides on "Type from phone"
// (tvType.js): both sides derive a room and a key from an 8-character code the
// server never sees, so the relay passes on ciphertext it cannot read.
//
// Phone to TV uses the code's own room; the TV answers in a second room derived
// from the same code, because a room has exactly one listener.
import { BACKEND, deriveRoom, seal, open } from './tvType';

export const PHONE_KEY = 'truegle_cast_phone'; // the code of the TV this phone last cast to
export const TV_KEY = 'truegle_cast_tv';       // this TV's own code
export const PLAYER_EVENT = 'truegle:player';  // { seek } | { leave } for the player on screen

export const isTvMode = () => typeof document !== 'undefined' && document.documentElement.classList.contains('tv');
export const recall = (key) => { try { return localStorage.getItem(key) || ''; } catch { return ''; } };
export const remember = (key, value) => {
  try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); } catch { /* private mode */ }
};

/** This TV is somebody's cast screen: no pop-up may open over what they are showing on it. */
export const isCastScreen = () => isTvMode() && !!recall(TV_KEY);

// Where the clip on screen has got to. The player fills in `read`.
export const playhead = { read: () => ({ at: 0, dur: 0 }) };

export const deriveBoth = async (code) => {
  const [toTv, toPhone] = await Promise.all([deriveRoom(code), deriveRoom(`${code}<`)]);
  return { toTv, toPhone };
};

/** Listens to a room until the returned function is called. Messages arrive in order. */
export function listen({ room, key }, onMessage, onOpen) {
  let source;
  let timer;
  let done = false;
  let chain = Promise.resolve();
  const last = new Map(); // sender -> its newest message number, so nothing is replayed
  const go = () => {
    source = new EventSource(`${BACKEND}/api/type/${room}`);
    source.onopen = () => onOpen?.();
    source.onmessage = (e) => {
      chain = chain.then(async () => {
        const msg = await open(key, e.data);
        if (done || !msg || !(msg.n > (last.get(msg.s) || 0))) return;
        last.set(msg.s, msg.n);
        onMessage(msg);
      }).catch(() => { /* one bad message must not end the link */ });
    };
    // The browser reconnects by itself after a drop, but not after a refusal.
    source.onerror = () => { if (source.readyState === 2 && !done) { clearTimeout(timer); timer = setTimeout(go, 5000); } };
  };
  go();
  return () => { done = true; clearTimeout(timer); source.close(); };
}

/** Sends in order. Resolves to { n, ok }: ok is false when nobody was listening. */
export function sender({ room, key }) {
  const s = Math.random().toString(36).slice(2, 10);
  let n = 0;
  let chain = Promise.resolve();
  return (message) => {
    n = Math.max(Date.now(), n + 1);
    const mine = n;
    const run = async () => {
      try {
        const res = await fetch(`${BACKEND}/api/type/${room}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ blob: await seal(key, { ...message, s, n: mine }) }),
          signal: AbortSignal.timeout?.(8000),
        });
        return { n: mine, ok: res.ok };
      } catch { return { n: mine, ok: false }; }
    };
    const result = chain.then(run);
    chain = result;
    return result;
  };
}

const isHttps = (u) => { try { return new URL(u).protocol === 'https:'; } catch { return false; } };

/** A file on this device cannot be fetched by the TV. */
export const castable = (source) => !!source && isHttps(source.src);

const FIELDS = ['kind', 'src', 'title', 'pageUrl', 'poster', 'channel', 'vertical', 'live'];
/** The parts of a player source the TV needs, checked: the TV frames what this returns. */
export function slim(source) {
  if (!castable(source) || !/^[a-z]{2,20}$/i.test(source.kind || '')) return null;
  const out = {};
  for (const f of FIELDS) if (source[f] !== undefined && source[f] !== null) out[f] = source[f];
  if (typeof out.title === 'string') out.title = out.title.slice(0, 120);
  if (!isHttps(out.poster) || out.poster.length > 300) delete out.poster;
  if (!isHttps(out.pageUrl)) delete out.pageUrl;
  return out;
}

const ROOM_FOR = 2900; // bytes of JSON: the relay takes 4096 characters of sealed base64
const size = (v) => new TextEncoder().encode(JSON.stringify(v)).length;

/** As many of the upcoming clips as one message holds. */
export function fitQueue(message, sources) {
  const q = [];
  let used = size(message) + 80;
  for (const source of sources) {
    const item = slim(source);
    if (!item) continue;
    used += size(item) + 1;
    if (used > ROOM_FOR) break;
    q.push(item);
  }
  return { ...message, q };
}

// Pages a TV may be sent to. An allow-list on purpose: chat, settings, Nearby and
// sign-in pages stay on the phone, and so does anything added later.
const PAGES = /^\/(?:|feed|feed\/tube|tube|search|red|green|creators|creator\/[\w-]+|blog|blog\/[\w-]+|about|guide|get|developers|privacy|terms|transparency|de|es|fr|nl|pt)$/;
export function castPage(path) {
  try {
    const u = new URL(path, 'https://truegle.info');
    if (u.origin !== 'https://truegle.info' || !PAGES.test(u.pathname)) return '';
    u.searchParams.delete('tv');
    u.searchParams.delete('cast');
    const out = u.pathname + u.search;
    return out.length <= 1200 ? out : '';
  } catch { return ''; }
}

/** The place on the page this screen is looking at. */
export function whereAmI() {
  const middle = window.innerHeight / 2;
  let post;
  for (const el of document.querySelectorAll('[data-feed-post]')) {
    const r = el.getBoundingClientRect();
    if (r.top <= middle && r.bottom >= middle) { post = el.dataset.feedPost; break; }
  }
  const tab = document.querySelector('[data-feed-tab][aria-selected="true"]')?.dataset.feedTab;
  const room = document.documentElement.scrollHeight - window.innerHeight;
  return { post, tab, y: room > 0 ? Math.min(1, Math.round((window.scrollY / room) * 1000) / 1000) : 0 };
}

/** Brings this screen to the place the phone is looking at. Returns a cancel. */
export function goWhere({ post, tab, y }) {
  let timer;
  let tries = 0;
  const step = () => {
    const pill = tab && [...document.querySelectorAll('[data-feed-tab]')].find((el) => el.dataset.feedTab === tab);
    if (pill && pill.getAttribute('aria-selected') !== 'true') pill.click();
    if (!post) { window.scrollTo({ top: (y || 0) * (document.documentElement.scrollHeight - window.innerHeight), behavior: 'smooth' }); return; }
    const posts = [...document.querySelectorAll('[data-feed-post]')];
    const hit = posts.find((el) => el.dataset.feedPost === post);
    if (hit) { hit.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    // Not loaded here yet: the end of the list is what loads more.
    posts[posts.length - 1]?.scrollIntoView({ block: 'center' });
    tries += 1;
    if (tries < 12) timer = setTimeout(step, 900);
  };
  step();
  return () => clearTimeout(timer);
}
