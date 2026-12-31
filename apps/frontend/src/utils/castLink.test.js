import { describe, expect, it } from 'vitest';
import { castPage, fitQueue, slim } from './castLink';

const clip = (i, extra) => ({ kind: 'youtube', src: `https://www.youtube-nocookie.com/embed/${i}`, title: `Clip ${i}`, ...extra });

describe('what may be cast', () => {
  it('sends public pages only', () => {
    expect(castPage('/')).toBe('/');
    expect(castPage('/?tv=1&cast=1')).toBe('/');
    expect(castPage('/search?q=cats')).toBe('/search?q=cats');
    for (const p of ['/chat', '/settings', '/nearby', '/feed/callback?code=x', '/auth/login', '/s/abc', '//evil.example/', 'https://evil.example/', 'javascript:alert(1)']) {
      expect(castPage(p)).toBe('');
    }
  });

  it('only frames https sources, and drops what the TV does not need', () => {
    expect(slim(clip(1, { playToken: 3, secret: 'x' }))).toEqual(clip(1));
    for (const src of ['javascript:alert(1)', 'data:text/html,x', 'blob:https://truegle.info/1', 'tglocal:1', 'http://a.example/']) {
      expect(slim(clip(1, { src }))).toBeNull();
    }
    expect(slim(null)).toBeNull();
  });

  it('keeps a long feed inside one relay message', () => {
    const m = fitQueue({ play: clip(0) }, Array.from({ length: 200 }, (_, i) => clip(i, { title: 'é'.repeat(200) })));
    expect(m.q.length).toBeGreaterThan(3);
    const bytes = new TextEncoder().encode(JSON.stringify({ ...m, s: 'abcdefgh', n: Date.now() })).length + 28;
    expect(Math.ceil((bytes * 4) / 3)).toBeLessThanOrEqual(4096);
  });
});
