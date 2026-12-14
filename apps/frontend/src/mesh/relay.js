// Store-and-forward relay for Nearby (openspec/changes/add-nearby-relay).
//
// A phone that meets another hands over the envelopes the other has not seen; the receiver shows
// what is for it (a broadcast, or addressed to its fingerprint) and carries the rest onward. No
// server, no account. Everything outside the engine is injected so three phones can be wired
// together in a test.
//
// Wire (JSON, <= 180 bytes): { t:'r', f:sender fp, i:id, o:origin fp, d?:destination fp, h:hops so far, a:created (epoch s), x:text }
// `f` lets the receiver remember who already has an envelope so it is never sent back.

export const MAX_HOPS = 6;
export const TTL_S = 24 * 3600;
export const MAX_STORED = 200;
export const MAX_PER_ORIGIN = 20;
export const SPRAY = 8;            // distinct phones one phone hands one envelope to
export const PER_MEETING = 5;      // envelopes sent per sync with one phone
export const MAX_TEXT_BYTES = 56;  // keeps the longest (addressed) envelope under 180 bytes
const MAX_SEEN = 1000;
const FUTURE_SLACK_S = 300;
const STORE = 'truegle_relay';
const FP_RE = /^[0-9a-f]{16}$/;
const ID_RE = /^[0-9a-z]{8}$/;

const enc = new TextEncoder();
const byteLen = (s) => enc.encode(s).length;
export const fitText = (s, max = MAX_TEXT_BYTES) => {
  let t = Array.from(String(s || '')).filter((c) => c.charCodeAt(0) >= 32).join('').trim();
  while (t && byteLen(t) > max) t = t.slice(0, -1);
  return t;
};
const newId = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');

export function createRelay({ send, getFp, storage, now = Date.now, id = newId }) {
  let saved;
  try { saved = JSON.parse(storage.getItem(STORE)); } catch { /* start empty */ }
  const data = { items: {}, seen: [], ...saved };   // items: id -> { p:{i,o,d,h,a,x}, got, sent:{fp:1}, fwd }
  const seen = new Set(data.seen);
  const listeners = new Set();
  const syncing = new Set();
  let version = 0;
  let me = null;

  const nowS = () => Math.floor(now() / 1000);
  const changed = () => { version += 1; listeners.forEach((f) => f()); };
  const save = () => {
    data.seen = [...seen].slice(-MAX_SEEN);
    try { storage.setItem(STORE, JSON.stringify(data)); } catch { /* storage full */ }
    changed();
  };
  const myFp = async () => { me = me || await getFp(); return me; };
  const expired = (p) => nowS() - p.a > TTL_S;

  const prune = () => {
    for (const [k, it] of Object.entries(data.items)) if (expired(it.p)) delete data.items[k];
    const byOrigin = {};
    Object.values(data.items).sort((a, b) => b.p.a - a.p.a).forEach((it) => {
      byOrigin[it.p.o] = (byOrigin[it.p.o] || 0) + 1;
      if (byOrigin[it.p.o] > MAX_PER_ORIGIN) delete data.items[it.p.i];
    });
    const all = Object.values(data.items).sort((a, b) => b.p.a - a.p.a);
    all.slice(MAX_STORED).forEach((it) => { delete data.items[it.p.i]; });
  };

  const valid = (p) => p && typeof p === 'object'
    && ID_RE.test(p.i || '') && FP_RE.test(p.o || '')
    && (p.d === undefined || p.d === '' || FP_RE.test(p.d))
    && Number.isInteger(p.h) && p.h >= 0 && p.h <= MAX_HOPS
    && Number.isInteger(p.a) && typeof p.x === 'string' && byteLen(p.x) <= MAX_TEXT_BYTES && p.x.length > 0;

  const add = (p, fwd) => {
    seen.add(p.i);
    data.items[p.i] = { p, got: nowS(), sent: {}, fwd };
    prune();
    save();
  };

  /** Post a broadcast (no `dest`) or an addressed envelope. Returns the id, or '' if empty. */
  const post = async (text, dest = '') => {
    const x = fitText(text);
    if (!x) return '';
    const p = { i: id(), o: await myFp(), ...(dest ? { d: dest } : {}), h: 0, a: nowS(), x };
    add(p, true);
    return p.i;
  };

  /** An envelope arrived from a phone. Returns 'new', 'dup' or 'bad'. */
  const receive = async (w) => {
    if (!w || w.t !== 'r') return 'bad';
    const p = { i: w.i, o: w.o, ...(w.d ? { d: w.d } : {}), h: w.h, a: w.a, x: w.x };
    if (!valid(p) || expired(p) || p.a - nowS() > FUTURE_SLACK_S) return 'bad';
    const from = FP_RE.test(w.f || '') ? w.f : '';
    if (seen.has(p.i)) { if (from && data.items[p.i]) data.items[p.i].sent[from] = 1; return 'dup'; }
    const mine = await myFp();
    if (p.o === mine) { seen.add(p.i); return 'dup'; }
    add(p, p.d !== mine && p.h < MAX_HOPS); // addressed to me: keep to show, never forward
    if (from) data.items[p.i].sent[from] = 1; // they have it: never send it back
    return 'new';
  };

  /** Hand a phone we just met the envelopes it has not got. */
  const sync = async (peer) => {
    if (!FP_RE.test(peer) || syncing.has(peer)) return;
    prune();
    const todo = Object.values(data.items)
      .filter((it) => it.fwd && !it.sent[peer] && it.p.o !== peer && it.p.h < MAX_HOPS && Object.keys(it.sent).length < SPRAY)
      .sort((a, b) => (b.p.d === peer) - (a.p.d === peer) || b.p.a - a.p.a)
      .slice(0, PER_MEETING);
    if (!todo.length) return;
    syncing.add(peer);
    try {
      const f = await myFp();
      for (const it of todo) {
        try { await send(peer, { t: 'r', f, ...it.p, h: it.p.h + 1 }); } catch { break; } // out of range: retry next meeting
        it.sent[peer] = 1;
        if (it.p.d === peer) it.fwd = false; // reached its addressee
      }
      save();
    } finally { syncing.delete(peer); }
  };

  const board = async () => {
    const mine = await myFp();
    return Object.values(data.items)
      .filter((it) => !expired(it.p) && (!it.p.d || it.p.d === mine))
      .map((it) => ({ id: it.p.i, from: it.p.o, text: it.p.x, at: it.p.a, hops: it.p.h, mine: it.p.o === mine, to: it.p.d || '' }))
      .sort((a, b) => b.at - a.at);
  };

  return {
    subscribe: (f) => { listeners.add(f); return () => listeners.delete(f); },
    version: () => version,
    post, receive, sync, board,
    /** Remove everything shown here (what other phones carry is theirs). */
    clear: () => { data.items = {}; save(); },
    stored: () => Object.keys(data.items).length,
  };
}
