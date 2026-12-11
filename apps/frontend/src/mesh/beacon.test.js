// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createBeacon, packPoints, unpackPoints, mergeTrail, KEEP_S } from './beacon';

const A = 'aaaaaaaaaaaaaaaa';
const B = 'bbbbbbbbbbbbbbbb';
const mem = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };

// Two phones joined by a fake radio, sharing one fake clock.
function pairUp() {
  const world = { t: 1_800_000_000_000, inRange: true, wire: [] };
  const phones = {};
  const make = (fp) => {
    const gps = { lat: 40, lng: -105 };
    const fix = () => ({ coords: { latitude: gps.lat, longitude: gps.lng, accuracy: 5 } });
    let watcher = null;
    const engine = createBeacon({
      send: async (to, frames) => {
        if (!world.inRange) throw new Error('Peer not in range');
        for (const f of frames) { world.wire.push(f); expect(f.length).toBeLessThanOrEqual(180); await phones[to].engine.receive(f); }
      },
      getFp: async () => fp,
      storage: mem(),
      geo: {
        getCurrentPosition: (ok) => ok(fix()),
        watchPosition: (ok) => { watcher = ok; return 1; },
        clearWatch: () => { watcher = null; },
      },
      now: () => world.t,
    });
    return { engine, move: (dLat) => { gps.lat += dLat; world.t += 30000; watcher?.(fix()); }, watching: () => !!watcher };
  };
  phones[A] = make(A);
  phones[B] = make(B);
  return { world, a: phones[A], b: phones[B] };
}

async function handshake({ a, b }) {
  await a.engine.invite(B);
  await b.engine.accept(A);
  const codes = [a.engine.state().pending[B].code, b.engine.state().pending[A].code];
  a.engine.confirm(B);
  b.engine.confirm(A);
  return codes;
}

describe('beacon', () => {
  it('pairs with matching codes and the same key', async () => {
    const p = pairUp();
    const [ca, cb] = await handshake(p);
    expect(ca).toMatch(/^\d{6}$/);
    expect(ca).toBe(cb);
    expect(p.a.engine.state().pairs[B].key).toBe(p.b.engine.state().pairs[A].key);
  });

  it('sends nothing until sharing is switched on', async () => {
    const p = pairUp();
    await handshake(p);
    p.b.engine.seen(A); p.a.engine.seen(B);
    p.a.move(0.001);
    await p.a.engine.tick();
    expect(p.b.engine.state().pairs[A].trail).toHaveLength(0);
    expect(p.a.watching()).toBe(false);
  });

  it('delivers the trail, then fills the gap after being out of range', async () => {
    const p = pairUp();
    await handshake(p);
    p.a.engine.share(B, 2);
    p.a.engine.seen(B);
    await p.a.engine.tick();
    const trail = () => p.b.engine.state().pairs[A].trail;
    expect(trail()).toHaveLength(1);

    p.world.inRange = false;
    for (let i = 0; i < 25; i += 1) p.a.move(0.001);
    p.a.engine.seen(B);
    await p.a.engine.tick();
    expect(trail()).toHaveLength(1);                 // last known location stays

    p.world.inRange = true;
    p.a.engine.seen(B);
    await p.a.engine.tick();
    expect(trail()).toHaveLength(26);
    expect(trail().at(-1)[1]).toBeCloseTo(40.025, 5);
  });

  it('stops sending when sharing stops or expires', async () => {
    const p = pairUp();
    await handshake(p);
    p.a.engine.share(B, 1);
    p.a.engine.seen(B);
    await p.a.engine.tick();
    p.world.t += 2 * 3600000;
    p.a.engine.seen(B);
    await p.a.engine.tick();
    expect(p.a.watching()).toBe(false);
    expect(p.b.engine.state().pairs[A].trail).toHaveLength(1);
  });

  it('ignores tampered frames and never puts coordinates on the wire in the clear', async () => {
    const p = pairUp();
    await handshake(p);
    p.a.engine.share(B, 1);
    p.a.engine.seen(B);
    await p.a.engine.tick();
    const sent = p.world.wire.at(-1);
    const plain = packPoints(p.a.engine.state().mine);
    expect(Buffer.from(sent).includes(Buffer.from(plain.subarray(4, 12)))).toBe(false);
    const bad = Uint8Array.from(sent);
    bad[bad.length - 1] ^= 1;
    p.b.engine.clearTrails();
    await p.b.engine.receive(bad);
    expect(p.b.engine.state().pairs[A].trail).toHaveLength(0);
  });

  it('stopAll (the notification button) ends sharing with everyone and releases the GPS', async () => {
    const p = pairUp();
    await handshake(p);
    p.a.engine.share(B, 8);
    expect(p.a.watching()).toBe(true);
    p.a.engine.stopAll();
    expect(p.a.watching()).toBe(false);
    expect(p.a.engine.state().pairs[B].until).toBe(0);
  });

  it('keeps the time a fix was taken, so ones replayed after a screen-off gap land in order', () => {
    const t0 = 1_800_000_000_000;
    let watcher = null;
    const engine = createBeacon({
      send: async () => {}, getFp: async () => A, storage: mem(), now: () => t0 + 600_000,
      geo: { getCurrentPosition: () => {}, watchPosition: (ok) => { watcher = ok; return 1; }, clearWatch: () => {} },
    });
    engine.state().pairs[B] = { key: 'k', until: t0 + 3_600_000, cursor: 0, trail: [] };
    engine.tick();
    // three fixes taken 9, 6 and 3 minutes ago, delivered together now
    for (const ageMin of [9, 6, 3]) watcher({ coords: { latitude: 40 + ageMin / 1000, longitude: -105, accuracy: 5 }, timestamp: t0 + 600_000 - ageMin * 60_000 });
    expect(engine.state().mine.map((m) => m[0])).toEqual([1_800_000_060, 1_800_000_240, 1_800_000_420]);
  });

  it('round-trips points and drops day-old ones', () => {
    const pts = [[1_800_000_000, -33.86882, 151.20929, 12]];
    expect(unpackPoints(packPoints(pts))).toEqual(pts);
    expect(mergeTrail(pts, [], pts[0][0] + KEEP_S + 1)).toEqual([]);
  });
});
