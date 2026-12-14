// Friend beacons for Nearby: pair two phones, then send GPS points between them, encrypted,
// over Bluetooth. No server and no internet. See openspec/changes/add-nearby-location-beacons.
//
// Pairing (commit, key, reveal; ECDH P-256) ends with both phones showing a 6-digit code the two
// people compare face to face. The commitment stops a phone in the middle from picking keys until
// the codes happen to match. Data is AES-GCM with the sender's id as associated data.
//
// Frame (binary, <= 180 bytes): [0xB5][type][sender fp 8][body]
//   1 commit: sha256(pubA)   2 key: pubB   3 reveal: pubA   4 points: [iv 12][ciphertext]
// A point is 13 bytes: time u32 (s), lat i32 (1e-5 deg), lng i32, accuracy u8 (m).

const MAGIC = 0xb5;
const T = { COMMIT: 1, KEY: 2, REVEAL: 3, POINTS: 4 };
const PER_FRAME = 10;
const MAX_FRAMES = 20;              // per tick, so a long backfill goes out in pieces
export const KEEP_S = 24 * 3600;    // trails older than a day are dropped
const MAX_POINTS = 5000;
const MIN_MOVE_M = 10;
const HEARTBEAT_S = 60;             // standing still still says "I'm here"
const MAX_ACC_M = 100;
const IN_RANGE_MS = 20000;
const STORE = 'truegle_beacon';

const subtle = () => globalThis.crypto.subtle;
const hexToBytes = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));
const toHex = (u8) => Array.from(u8, (x) => x.toString(16).padStart(2, '0')).join('');
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const join = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  parts.forEach((p) => { out.set(p, o); o += p.length; });
  return out;
};
const sha256 = async (u8) => new Uint8Array(await subtle().digest('SHA-256', u8));
const frame = (type, fp, body) => join(Uint8Array.of(MAGIC, type), hexToBytes(fp), body);

export function metres(a, b) {
  const r = Math.PI / 180;
  const x = (b[2] - a[2]) * r * Math.cos(((a[1] + b[1]) / 2) * r);
  const y = (b[1] - a[1]) * r;
  return Math.hypot(x, y) * 6371000;
}

export function packPoints(points) {
  const out = new Uint8Array(points.length * 13);
  const v = new DataView(out.buffer);
  points.forEach(([t, lat, lng, acc], i) => {
    v.setUint32(i * 13, t);
    v.setInt32(i * 13 + 4, Math.round(lat * 1e5));
    v.setInt32(i * 13 + 8, Math.round(lng * 1e5));
    v.setUint8(i * 13 + 12, Math.min(255, Math.round(acc || 0)));
  });
  return out;
}

export function unpackPoints(u8) {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const out = [];
  for (let o = 0; o + 13 <= u8.length; o += 13) {
    out.push([v.getUint32(o), v.getInt32(o + 4) / 1e5, v.getInt32(o + 8) / 1e5, v.getUint8(o + 12)]);
  }
  return out;
}

/** Merge points into a trail: sorted by time, no repeats, nothing older than a day. */
export function mergeTrail(trail, points, nowS) {
  const byT = new Map(trail.map((p) => [p[0], p]));
  points.forEach((p) => {
    if (Math.abs(p[1]) <= 90 && Math.abs(p[2]) <= 180 && p[0] <= nowS + 600) byT.set(p[0], p);
  });
  return [...byT.values()].filter((p) => p[0] > nowS - KEEP_S).sort((a, b) => a[0] - b[0]).slice(-MAX_POINTS);
}

const newKeys = async () => {
  const kp = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  return { priv: kp.privateKey, pub: new Uint8Array(await subtle().exportKey('raw', kp.publicKey)) };
};

// The 6-digit code to compare, and the shared key, from the two public keys.
async function finish(priv, theirPub, pubA, pubB) {
  const other = await subtle().importKey('raw', theirPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await subtle().deriveBits({ name: 'ECDH', public: other }, priv, 256));
  const key = await sha256(join(shared, new TextEncoder().encode('truegle-loc-v1')));
  const h = await sha256(join(pubA, pubB));
  const code = String(new DataView(h.buffer).getUint32(0) % 1000000).padStart(6, '0');
  return { key: b64(key), code };
}

const aes = (key, use) => subtle().importKey('raw', unb64(key), 'AES-GCM', false, [use]);

export async function seal(key, fp, points) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: hexToBytes(fp) }, await aes(key, 'encrypt'), packPoints(points));
  return frame(T.POINTS, fp, join(iv, new Uint8Array(ct)));
}

/**
 * The engine. Everything outside it is injected, so two of them can be wired together in a test.
 *   send(peerFp, frames) -> resolves once the peer has the bytes; getFp() -> my fingerprint
 */
export function createBeacon({ send, getFp, storage, geo, now = Date.now, onActive = () => {} }) {
  let saved;
  try { saved = JSON.parse(storage.getItem(STORE)); } catch { /* start empty */ }
  const data = { pairs: {}, mine: [], ...saved };
  const pending = {};               // fp -> { stage, role, keys, commit, code, key }
  const seenAt = {};
  const sending = new Set();
  const listeners = new Set();
  let version = 0;
  let watch = null;
  let lastAsk = 0;
  let error = '';

  const nowS = () => Math.floor(now() / 1000);
  const changed = () => { version += 1; listeners.forEach((f) => f()); };
  const save = () => { try { storage.setItem(STORE, JSON.stringify(data)); } catch { /* storage full */ } changed(); };
  const sharingWith = () => Object.keys(data.pairs).filter((fp) => data.pairs[fp].until > now());

  const record = (pos, force = false) => {
    if (!sharingWith().length) return;
    const { latitude, longitude, accuracy } = pos.coords;
    if (accuracy > MAX_ACC_M && data.mine.length) return;
    // A fix keeps the time it was taken, so ones replayed after the screen was off land in order.
    const taken = pos.timestamp > 1e12 ? Math.floor(pos.timestamp / 1000) : nowS();
    const p = [Math.min(taken, nowS()), latitude, longitude, Math.round(accuracy || 0)];
    const last = data.mine[data.mine.length - 1];
    if (!force && last && metres(last, p) < MIN_MOVE_M && p[0] - last[0] < HEARTBEAT_S) return;
    data.mine = mergeTrail(data.mine, [p], nowS());
    error = '';
    save();
  };
  const geoFail = (e) => { error = e.code === 1 ? 'Location is blocked. Allow it in your phone settings.' : 'Waiting for a GPS fix. Go outside or near a window.'; changed(); };
  const GEO = { enableHighAccuracy: true, maximumAge: 15000, timeout: 60000 };
  const ask = (force) => geo?.getCurrentPosition((p) => record(p, force), geoFail, GEO);

  const syncWatch = () => {
    const want = sharingWith().length > 0;
    if (want && watch === null && geo) { watch = geo.watchPosition((p) => record(p), geoFail, GEO); onActive(true); }
    if (!want && watch !== null) { geo.clearWatch(watch); watch = null; onActive(false); }
  };

  const flush = async (fp) => {
    const pair = data.pairs[fp];
    if (!pair || !(pair.until > now()) || sending.has(fp) || !(now() - seenAt[fp] < IN_RANGE_MS)) return;
    const todo = data.mine.filter((p) => p[0] > pair.cursor).slice(0, PER_FRAME * MAX_FRAMES);
    if (!todo.length) return;
    sending.add(fp);
    try {
      const me = await getFp();
      const frames = [];
      for (let i = 0; i < todo.length; i += PER_FRAME) frames.push(await seal(pair.key, me, todo.slice(i, i + PER_FRAME)));
      await send(fp, frames);
      pair.cursor = todo[todo.length - 1][0];   // only moves on success, so gaps are re-sent
      save();
    } catch { /* out of range or radio busy: try again next tick */ } finally { sending.delete(fp); }
  };

  const tick = async () => {
    syncWatch();
    if (sharingWith().length && now() - lastAsk >= HEARTBEAT_S * 1000) { lastAsk = now(); ask(false); }
    await Promise.all(sharingWith().map(flush));
  };

  const invite = async (fp) => {
    const keys = await newKeys();
    pending[fp] = { role: 'a', stage: 'waiting', keys };
    changed();
    try { await send(fp, [frame(T.COMMIT, await getFp(), await sha256(keys.pub))]); }
    catch (e) { delete pending[fp]; changed(); throw e; }
  };

  const accept = async (fp) => {
    const p = pending[fp];
    if (!p || p.stage !== 'request') return;
    p.keys = await newKeys();
    p.stage = 'waiting';
    changed();
    try { await send(fp, [frame(T.KEY, await getFp(), p.keys.pub)]); }
    catch (e) { p.stage = 'request'; changed(); throw e; }
  };

  const receive = async (u8) => {
    if (!u8 || u8.length < 11 || u8[0] !== MAGIC) return;
    const type = u8[1];
    const fp = toHex(u8.subarray(2, 10));
    const body = u8.slice(10);
    const p = pending[fp];
    try {
      if (type === T.COMMIT && body.length === 32) {
        pending[fp] = { role: 'b', stage: 'request', commit: toHex(body) };
        changed();
      } else if (type === T.KEY && p?.role === 'a' && p.stage === 'waiting') {
        const done = await finish(p.keys.priv, body, p.keys.pub, body);
        await send(fp, [frame(T.REVEAL, await getFp(), p.keys.pub)]);
        Object.assign(p, done, { stage: 'code' });
        changed();
      } else if (type === T.REVEAL && p?.role === 'b' && p.stage === 'waiting') {
        if (toHex(await sha256(body)) !== p.commit) { delete pending[fp]; changed(); return; }
        Object.assign(p, await finish(p.keys.priv, body, body, p.keys.pub), { stage: 'code' });
        changed();
      } else if (type === T.POINTS && data.pairs[fp]) {
        const pair = data.pairs[fp];
        const plain = await subtle().decrypt(
          { name: 'AES-GCM', iv: body.subarray(0, 12), additionalData: hexToBytes(fp) },
          await aes(pair.key, 'decrypt'), body.subarray(12));
        pair.trail = mergeTrail(pair.trail, unpackPoints(new Uint8Array(plain)), nowS());
        save();
      }
    } catch { /* forged, corrupted, or out of range mid-handshake: ignore */ }
  };

  return {
    subscribe: (f) => { listeners.add(f); return () => listeners.delete(f); },
    version: () => version,
    state: () => ({ pairs: data.pairs, mine: data.mine, pending, error }),
    seen: (fp) => { seenAt[fp] = now(); },
    receive, tick, invite, accept,
    /** The two people have compared the codes and they match. */
    confirm: (fp) => {
      const p = pending[fp];
      if (p?.stage !== 'code') return;
      data.pairs[fp] = { trail: [], ...data.pairs[fp], key: p.key, until: 0, cursor: 0 };
      delete pending[fp];
      save();
    },
    cancel: (fp) => { delete pending[fp]; changed(); },
    /** Share my location with a paired contact for `hours` (0 stops). Never sends older history. */
    share: (fp, hours) => {
      const pair = data.pairs[fp];
      if (!pair) return;
      const was = pair.until > now();
      pair.until = hours ? now() + hours * 3600000 : 0;
      if (hours && !was) pair.cursor = nowS() - 1;
      save();
      syncWatch();
      if (hours) ask(true);
    },
    /** Stop sharing with everyone (the notification's "Stop sharing" button). */
    stopAll: () => { Object.values(data.pairs).forEach((p) => { p.until = 0; }); save(); syncWatch(); },
    unpair: (fp) => { delete data.pairs[fp]; delete pending[fp]; save(); syncWatch(); },
    clearTrails: () => { data.mine = []; Object.values(data.pairs).forEach((p) => { p.trail = []; }); save(); },
  };
}
