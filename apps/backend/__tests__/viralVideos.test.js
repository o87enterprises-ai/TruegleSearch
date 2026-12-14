const { viralVideos, DAILY_LOOKUPS } = require('../services/ViralVideos');

const video = (id, views) => ({ id, snippet: { title: `clip ${id}` }, statistics: { viewCount: String(views) } });
const fakeHttp = () => ({
  get: jest.fn(async (url) => ({
    data: { items: url.endsWith('/search') ? [{ id: { videoId: 'a' } }, { id: { videoId: 'b' } }] : [video('a', 5), video('b', 900)] },
  })),
});

test('most watched first, cached, and capped per day', async () => {
  const http = fakeHttp();
  const now = Date.parse('2026-12-05T00:00:00Z');
  const first = await viralVideos('Some  Topic', { key: 'k', http, now });
  expect(first.status).toBe('ok');
  expect(first.videos.map((v) => v.views)).toEqual([900, 5]);
  expect(await viralVideos('some topic', { key: 'k', http, now })).toBe(first);
  expect(http.get).toHaveBeenCalledTimes(2);

  for (let i = 1; i < DAILY_LOOKUPS; i += 1) await viralVideos(`topic ${i}`, { key: 'k', http, now });
  expect((await viralVideos('one more', { key: 'k', http, now })).status).toBe('daily_limit');
});

test('no key means no lookup', async () => {
  const http = fakeHttp();
  expect((await viralVideos('unseen topic', { http })).status).toBe('not_configured');
  expect(http.get).not.toHaveBeenCalled();
});
