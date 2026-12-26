import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { formatViews, drawReels } from './reelsDraw';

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

describe('drawReels', () => {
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

  it('asks for the normal order', async () => {
    await drawReels('funny');
    const search = calls.find((c) => String(c.url).endsWith('/api/search'));
    expect(search.body.filters.sortBy).toBeUndefined();
    expect(search.body.filters.dateRange).toBe('any');
  });
});
