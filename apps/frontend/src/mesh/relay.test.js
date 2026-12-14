// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createRelay, MAX_HOPS, MAX_PER_ORIGIN, SPRAY, TTL_S, PER_MEETING, MAX_TEXT_BYTES } from './relay';

const fp = (c) => c.repeat(16);
const A = fp('a'); const B = fp('b'); const C = fp('c');
const mem = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; };

// Phones joined by a fake radio that only carries between phones currently "in range".
function world(names) {
  const w = { t: 1_800_000_000_000, links: new Set(), wire: [], phones: {} };
  const link = (a, b) => w.links.add([a, b].sort().join());
  const unlink = (a, b) => w.links.delete([a, b].sort().join());
  names.forEach((f) => {
    const relay = createRelay({
      getFp: async () => f,
      storage: mem(),
      now: () => w.t,
      send: async (to, pkt) => {
        if (!w.links.has([f, to].sort().join())) throw new Error('Peer not in range');
        const s = JSON.stringify(pkt);
        expect(new TextEncoder().encode(s).length).toBeLessThanOrEqual(180);
        w.wire.push(pkt);
        await w.phones[to].receive(JSON.parse(s));
      },
    });
    w.phones[f] = relay;
  });
  return { w, link, unlink };
}

describe('relay', () => {
  it('carries a broadcast across a gap: A -> B, then B -> C (A and C never meet)', async () => {
    const { w, link, unlink } = world([A, B, C]);
    await w.phones[A].post('3 injured, Elm St shelter, need water');
    link(A, B);
    await w.phones[A].sync(B);
    unlink(A, B);
    link(B, C);
    await w.phones[B].sync(C);
    const seenByC = await w.phones[C].board();
    expect(seenByC).toHaveLength(1);
    expect(seenByC[0]).toMatchObject({ from: A, hops: 2, mine: false });
  });

  it('never loops: an id a phone has seen is ignored and not re-forwarded', async () => {
    const { w, link } = world([A, B, C]);
    link(A, B); link(B, C); link(A, C);
    await w.phones[A].post('hello');
    await w.phones[A].sync(B);
    await w.phones[B].sync(A);   // back to the origin: ignored
    await w.phones[B].sync(C);
    await w.phones[C].sync(B);   // back to the sender: ignored
    await w.phones[C].sync(A);   // already got it from A? no: C->A, A is the origin, never sent
    expect((await w.phones[A].board())).toHaveLength(1);
    expect(w.wire.filter((p) => p.o === A).length).toBe(2); // A->B and B->C only
  });

  it('stops at the hop limit but still shows the message', async () => {
    const names = Array.from({ length: MAX_HOPS + 2 }, (_, i) => (i + 16).toString(16).repeat(8));
    const { w, link } = world(names);
    await w.phones[names[0]].post('far away');
    for (let i = 0; i < names.length - 1; i += 1) { link(names[i], names[i + 1]); await w.phones[names[i]].sync(names[i + 1]); }
    expect(await w.phones[names[MAX_HOPS]].board()).toHaveLength(1);      // 6th hop: shown
    expect(await w.phones[names[MAX_HOPS + 1]].board()).toHaveLength(0);  // 7th: never sent
  });

  it('delivers addressed envelopes only to the addressee; strangers carry them unread', async () => {
    const { w, link, unlink } = world([A, B, C]);
    await w.phones[A].post('for C only', C);
    link(A, B); await w.phones[A].sync(B); unlink(A, B);
    expect(await w.phones[B].board()).toHaveLength(0);   // B carries it but never shows it
    expect(w.phones[B].stored()).toBe(1);
    link(B, C); await w.phones[B].sync(C);
    expect(await w.phones[C].board()).toHaveLength(1);
  });

  it('does not forward what is addressed to me, and stops sending once the addressee has it', async () => {
    const { w, link } = world([A, B, C]);
    link(A, B); link(A, C);
    await w.phones[A].post('for B', B);
    await w.phones[A].sync(C);              // C carries it
    await w.phones[A].sync(B);              // B is the addressee
    link(B, C);
    await w.phones[B].sync(C);              // B does not pass on mail addressed to itself
    expect(w.wire.filter((p) => p.d === B && p.h === 2)).toHaveLength(0);
  });

  it('keeps going from where it left off when the peer is out of range, then fills in', async () => {
    const { w, link } = world([A, B]);
    await w.phones[A].post('one'); await w.phones[A].post('two');
    await w.phones[A].sync(B);               // not linked: nothing arrives
    expect(await w.phones[B].board()).toHaveLength(0);
    link(A, B);
    await w.phones[A].sync(B);
    expect(await w.phones[B].board()).toHaveLength(2);
  });

  it('limits what one meeting sends, and how many phones get one envelope (spray)', async () => {
    const many = Array.from({ length: SPRAY + 2 }, (_, i) => `${(i + 10).toString(16).padStart(2, '0')}`.repeat(8));
    const { w, link } = world([A, ...many]);
    for (let i = 0; i < PER_MEETING + 3; i += 1) await w.phones[A].post(`m${i}`);
    link(A, many[0]);
    await w.phones[A].sync(many[0]);
    expect(await w.phones[many[0]].board()).toHaveLength(PER_MEETING);
    const { w: w2, link: link2 } = world([A, ...many]);
    await w2.phones[A].post('spray');
    for (const m of many) { link2(A, m); await w2.phones[A].sync(m); }
    const got = (await Promise.all(many.map((m) => w2.phones[m].board()))).filter((b) => b.length).length;
    expect(got).toBe(SPRAY);
  });

  it('caps what one origin can store, drops expired, rejects bad and future-dated packets', async () => {
    const { w } = world([A, B]);
    for (let i = 0; i < MAX_PER_ORIGIN + 5; i += 1) {
      w.t += 1000;
      await w.phones[B].receive({ t: 'r', i: `x${String(i).padStart(7, '0')}`, o: A, h: 1, a: Math.floor(w.t / 1000), x: `n${i}` });
    }
    expect(w.phones[B].stored()).toBe(MAX_PER_ORIGIN);
    const nowS = Math.floor(w.t / 1000);
    expect(await w.phones[B].receive({ t: 'r', i: 'zzzzzzzz', o: A, h: 1, a: nowS - TTL_S - 5, x: 'old' })).toBe('bad');
    expect(await w.phones[B].receive({ t: 'r', i: 'yyyyyyyy', o: A, h: 1, a: nowS + 3600, x: 'future' })).toBe('bad');
    expect(await w.phones[B].receive({ t: 'r', i: 'wwwwwwww', o: 'nope', h: 1, a: nowS, x: 'bad origin' })).toBe('bad');
    expect(await w.phones[B].receive({ t: 'r', i: 'vvvvvvvv', o: A, h: 99, a: nowS, x: 'too many hops' })).toBe('bad');
    expect(await w.phones[B].receive({ t: 'r', i: 'uuuuuuuu', o: A, h: 1, a: nowS, x: 'x'.repeat(MAX_TEXT_BYTES + 1) })).toBe('bad');
    expect(await w.phones[B].receive({ t: 'zz' })).toBe('bad');
    w.t += (TTL_S + 1) * 1000;
    expect(await w.phones[B].board()).toHaveLength(0);
  });

  it('trims the text to fit one Bluetooth write, even with emoji', async () => {
    const { w, link } = world([A, B]);
    link(A, B);
    await w.phones[A].post('🚑'.repeat(60), B);   // asserts <= 180 bytes inside the fake radio
    await w.phones[A].sync(B);
    const got = await w.phones[B].board();
    expect(new TextEncoder().encode(got[0].text).length).toBeLessThanOrEqual(MAX_TEXT_BYTES);
  });
});
