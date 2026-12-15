/**
 * Sharing a list with another person (owner, 2026-12-15): what travels, and what a
 * stranger's link is allowed to do on arrival. Real code; only the network is stubbed.
 */
import { describe, it, expect, beforeEach, beforeAll, vi } from 'vitest';
import { Blob as NodeBlob } from 'node:buffer';

vi.mock('../services/api', () => ({ default: { post: vi.fn(async () => { throw new Error('offline'); }), get: vi.fn() } }));

import { exportProfile, readProfile, applyProfile, previewProfile, cleanList, listShareInfo, bestProfileLink, snapshot } from './profileShare';
import { createPlaylist, playlists, deletePlaylist } from './playlists';

const yt = (n) => ({ src: `https://www.youtube-nocookie.com/embed/vid${n}`, kind: 'youtube', title: `Video ${n}`, pageUrl: `https://www.youtube.com/watch?v=vid${n}`, poster: `https://i.ytimg.com/vi/vid${n}/hq.jpg`, channel: 'Chan' });

// jsdom's Blob has no .stream() (every real browser does, and exportProfile needs it).
beforeAll(() => { globalThis.Blob = NodeBlob; });

beforeEach(() => { [...playlists()].forEach((p) => deletePlaylist(p.id)); });

describe('one list, start to finish', () => {
  it('shares only the chosen list, and a friend gets an equal copy', async () => {
    const a = createPlaylist('Road trip', [yt(1), yt(2), yt(3)]);
    createPlaylist('Private stuff', [yt(9)]);
    const snap = snapshot(a);
    expect(snap.lists.map((l) => l.n)).toEqual(['Road trip']);
    expect(snap.guide).toBeNull();             // a single-list share never carries the guide unlock

    const code = await exportProfile(a);
    const data = await readProfile(code);
    [...playlists()].forEach((p) => deletePlaylist(p.id)); // "the friend's device"
    expect(applyProfile(data)).toBe(1);
    const got = playlists();
    expect(got).toHaveLength(1);
    expect(got[0].name).toBe('Road trip');
    expect(got[0].items.map((i) => i.title)).toEqual(['Video 1', 'Video 2', 'Video 3']);
  });

  it('opening the same link twice refreshes the list instead of copying it', async () => {
    const a = createPlaylist('Mix', [yt(1)]);
    const data = await readProfile(await exportProfile(a));
    [...playlists()].forEach((p) => deletePlaylist(p.id));
    applyProfile(data); applyProfile(data);
    expect(playlists()).toHaveLength(1);
  });

  it('with the server down, the link is still self-contained', async () => {
    const a = createPlaylist('Offline', [yt(1)]);
    const link = await bestProfileLink(a);
    expect(link).toContain('#profile=TG1.');
  });
});

describe('what stays behind', () => {
  it('files from this device (tglocal:) never travel and are counted', () => {
    const list = { items: [{ src: 'tglocal:abc' }, { src: 'https://x.test/a.mp4' }, { src: 'tglocal:def' }] };
    expect(listShareInfo(list)).toEqual({ shareable: 1, local: 2 });
    expect(listShareInfo({ items: [{ src: 'tglocal:abc' }] }).shareable).toBe(0);
    expect(listShareInfo(null)).toEqual({ shareable: 0, local: 0 });
  });
});

describe('a stranger\'s link is data, never trusted', () => {
  const hostile = {
    v: 1,
    guide: 12345,
    lists: [{
      id: 'x', n: 'Evil',
      i: [
        ['javascript:alert(1)', 'video', 'js', '', '', '', 0],
        ['data:text/html,<script>1</script>', 'embed', 'data', '', '', '', 0],
        ['https://ok.test/v.mp4', 'video', 'fine', 'javascript:alert(2)', 'data:image/png;base64,AAAA', 'c', 1],
        null, 'oops', 7, [],
        ['tglocal:from-sender', 'video', 'local', '', '', '', 0],
        ['https://ok.test/b.mp4', 'NOT A KIND!!', 't'.repeat(5000), '', '', 'c'.repeat(5000), 0],
      ],
    }, { id: 9, n: { not: 'a string' }, i: 'nope' }, null, 'junk'],
  };

  it('keeps only web addresses and drops everything malformed without throwing', () => {
    const l = cleanList(hostile.lists[0]);
    expect(l.items.map((i) => i.src)).toEqual(['https://ok.test/v.mp4', 'https://ok.test/b.mp4']);
    expect(l.items[0].pageUrl).toBe('');       // javascript: removed
    expect(l.items[0].poster).toBe('');        // data: removed
    expect(l.items[0].vertical).toBe(true);
    expect(l.items[1].kind).toBeUndefined();   // junk kind dropped
    expect(l.items[1].title.length).toBe(200); // clamped
    expect(l.items[1].channel.length).toBe(100);
  });

  it('applyProfile and previewProfile survive it and import only the one good list', () => {
    expect(previewProfile(hostile)).toEqual([{ name: 'Evil', count: 2 }]);
    expect(applyProfile(hostile)).toBe(1);
    const stored = playlists()[0];
    expect(stored.items.every((i) => /^https?:\/\//.test(i.src))).toBe(true);
  });

  it('caps the size of a list and of an import', () => {
    const big = { v: 1, lists: Array.from({ length: 80 }, (_, n) => ({ id: `l${n}`, n: `L${n}`, i: Array.from({ length: 500 }, (__, k) => [`https://x.test/${n}/${k}`, 'video', 't', '', '', '', 0]) })) };
    expect(cleanList(big.lists[0]).items).toHaveLength(300);
    expect(previewProfile(big)).toHaveLength(50);
  });
});
