import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { viralOrder, formatViews, drawReels } from './reelsDraw';

// Owner, 2026-12-13: Reels can be "most viral first", MIXED — clips with a real
// view count first, most viewed first; clips with none (TikTok) follow.
describe('viralOrder', () => {
  const clip = (id, views) => ({ id, ...(views === undefined ? {} : { views }) });
  it('puts counted clips first by views, then uncounted ones in their own order', () => {
    const out = viralOrder([clip('tt1'), clip('a', 100), clip('tt2'), clip('b', 5000), clip('c', 100)]);
    expect(out.map((x) => x.id)).toEqual(['b', 'a', 'c', 'tt1', 'tt2']);
  });
  it('a real zero is counted (and last among the counted), never mistaken for "no count"', () => {
    const out = viralOrder([clip('none'), clip('zero', 0), clip('some', 9)]);
    expect(out.map((x) => x.id)).toEqual(['some', 'zero', 'none']);
  });
  it('does not mutate its input', () => {
    const input = [clip('x'), clip('y', 1)];
    viralOrder(input);
    expect(input.map((x) => x.id)).toEqual(['x', 'y']);
  });
});

describe('formatViews', () => {
  it('abbreviates real counts and refuses anything else', () => {
    expect(formatViews(950)).toBe('950');
    expect(formatViews(1234)).toBe('1.2K');
    expect(formatViews(3_400_000)).toBe('3.4M');
    expect(formatViews(2_000_000_000)).toBe('2B');
    expect(formatViews(undefined)).toBeNull();
    expect(formatViews(null)).toBeNull();
    expect(formatViews(-5)).toBeNull();
    expect(formatViews(NaN)).toBeNull();
  });
});

describe('drawReels viral', () => {
  let calls;
  beforeEach(() => {
    calls = [];
    globalThis.localStorage?.clear?.();
    globalThis.fetch = vi.fn(async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ url, body });
      if (String(url).endsWith('/api/search')) {
        return { ok: true, json: async () => ({ results: [
          { url: 'https://www.youtube.com/watch?v=lowviewsAAA1', title: 'low #shorts', duration: '0:20', views: 1200 },
          { url: 'https://www.youtube.com/watch?v=topviewsBBB2', title: 'top #shorts', duration: '0:20', views: 3_400_000 },
        ] }) };
      }
      if (String(url).endsWith('/api/media/titles')) {
        const titles = {}; for (const u of body.urls) titles[u] = { title: 't', width: 100, height: 200 };
        return { ok: true, json: async () => ({ titles }) };
      }
      return { ok: true, json: async () => ({ results: [{ permalink: 'https://www.tiktok.com/@a/video/7000000000000000001', title: 'tt', author: 'a' }] }) };
    });
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('asks YouTube for the most viewed of the month and lists counted Shorts first, TikTok after', async () => {
    const rows = await drawReels('funny', { viral: true });
    const search = calls.find((c) => String(c.url).endsWith('/api/search'));
    expect(search.body.filters).toMatchObject({ sortBy: 'views', dateRange: 'month', category: 'videos' });
    const yt = rows.filter((r) => typeof r.views === 'number');
    expect(yt.map((r) => r.views)).toEqual([3_400_000, 1200]);
    expect(rows.slice(0, yt.length)).toEqual(yt); // counted clips lead
    const tiktok = rows.filter((r) => r.views === undefined);
    expect(tiktok.length).toBeGreaterThan(0);     // mixed: uncounted ones still appear
    expect(tiktok.every((r) => !('views' in r) || r.views === undefined)).toBe(true);
  });

  it('without viral it asks for the normal order', async () => {
    await drawReels('funny', { viral: false });
    const search = calls.find((c) => String(c.url).endsWith('/api/search'));
    expect(search.body.filters.sortBy).toBeUndefined();
    expect(search.body.filters.dateRange).toBe('any');
  });
});
