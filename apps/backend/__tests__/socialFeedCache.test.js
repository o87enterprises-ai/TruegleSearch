/**
 * POST /api/social/feed through the top-posts cache: the real route and the real
 * cache; only the network (axios) and the database are stubbed.
 */
const mockRows = new Map();
jest.mock('../db/connection', () => ({
  query: jest.fn(async (sql, params) => {
    const s = sql.trim();
    if (/^SELECT/i.test(s)) { const r = mockRows.get(params[0]); return { rows: r ? [{ epoch: r.epoch, partial: r.partial, built_at: new Date(r.builtAt).toISOString(), payload: r.payload }] : [] }; }
    if (/^INSERT INTO feed_cache/i.test(s)) mockRows.set(params[0], { epoch: params[1], partial: params[2], builtAt: params[3], payload: JSON.parse(params[4]) });
    return {};
  }),
}));
jest.mock('axios');
const axios = require('axios');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'test-only';
process.env.GOOGLE_API_KEY = process.env.GOOGLE_API_KEY || 'test-only';
process.env.GOOGLE_SEARCH_ENGINE_ID = process.env.GOOGLE_SEARCH_ENGINE_ID || 'test-only';

const express = require('express');
const request = require('supertest');
const TopFeedCache = require('../services/TopFeedCache');

const app = () => { const a = express(); a.use(express.json()); a.use('/api/social', require('../routes/social')); return a; };

// A Reddit that answers with a healthy page of posts.
const redditPage = (n = 12) => ({
  data: { data: { after: 't3_next', children: Array.from({ length: n }, (_, i) => ({ data: { id: `r${i}`, title: `Reddit post ${i}`, permalink: `/r/x/comments/r${i}/`, created_utc: 1700000000 + i } })) } },
});
const redditCalls = () => axios.get.mock.calls.filter(([u]) => String(u).includes('reddit.com')).length;

// Each case starts with an empty server guard: its cached answers would otherwise
// carry from one case to the next (services/feed/ServerGuard.js).
beforeEach(() => {
  require('../services/feed/ServerGuard').shared.reset();
  TopFeedCache.__memory.clear(); TopFeedCache.__inflight.clear(); TopFeedCache.__resetTable(); mockRows.clear();
  axios.get.mockReset();
  axios.get.mockImplementation((url) => (String(url).includes('reddit.com') ? Promise.resolve(redditPage()) : Promise.reject(new Error(`unexpected upstream: ${url}`))));
});

const top = { platforms: ['reddit'], limit: 20 };

test('the first request scrapes; the identical second one is a cache hit with no upstream calls', async () => {
  const a = await request(app()).post('/api/social/feed').send(top);
  expect(a.status).toBe(200);
  expect(a.headers['x-truegle-cache']).toBe('miss');
  expect(a.body.results.length).toBeGreaterThanOrEqual(8);
  const callsAfterFirst = redditCalls();
  expect(callsAfterFirst).toBeGreaterThan(0);

  const b = await request(app()).post('/api/social/feed').send(top);
  expect(b.headers['x-truegle-cache']).toBe('hit');
  expect(redditCalls()).toBe(callsAfterFirst); // nothing new was fetched
  expect(b.body.results.map((r) => r.id)).toEqual(a.body.results.map((r) => r.id));
  expect(b.body.nextCursor).toEqual(a.body.nextCursor);
});

test('a hit survives a cold start: the database serves it to a fresh instance', async () => {
  await request(app()).post('/api/social/feed').send(top);
  const calls = redditCalls();
  TopFeedCache.__memory.clear();
  const r = await request(app()).post('/api/social/feed').send(top);
  expect(r.headers['x-truegle-cache']).toBe('hit');
  expect(redditCalls()).toBe(calls);
});

test('the next page (its cursor) is cached separately from the first', async () => {
  const first = await request(app()).post('/api/social/feed').send(top);
  const page2 = { ...top, cursor: first.body.nextCursor };
  const a = await request(app()).post('/api/social/feed').send(page2);
  expect(a.headers['x-truegle-cache']).toBe('miss');
  const b = await request(app()).post('/api/social/feed').send(page2);
  expect(b.headers['x-truegle-cache']).toBe('hit');
});

test('things that must stay live are never cached: a typed search, a narrowed lane, other sources', async () => {
  const typed = await request(app()).post('/api/social/feed').send({ ...top, query: 'raspberry pi' });
  expect(typed.headers['x-truegle-cache']).toBe('bypass');
  const nonSocial = await request(app()).post('/api/social/feed').send({ platforms: ['github', 'hackernews'], limit: 20 });
  expect(nonSocial.headers['x-truegle-cache']).toBe('bypass');
  for (const narrowed of [{ query: 'raspberry pi' }, { creator: 'someone' }, { kind: 'short' }, { filters: { dateRange: 'day' } }, { cursor: { creators: 'junk' } }]) {
    const r = await request(app()).post('/api/social/feed').send({ platforms: ['creators'], limit: 20, ...narrowed });
    expect(r.headers['x-truegle-cache']).toBe('bypass');
  }
  expect(mockRows.size).toBe(0);
});

// THE AGGREGATE TOP (owner, 2026-12-15): social networks + other lanes in one request.
// Only the social half is cached; the other lanes are always live.
test('a mixed request caches its social half only, and the other lanes stay live', async () => {
  const mixed = { platforms: ['reddit', 'github'], limit: 20 };
  const a = await request(app()).post('/api/social/feed').send(mixed);
  expect(a.headers['x-truegle-cache']).toBe('split-miss');
  expect(mockRows.size).toBe(1); // the reddit half, under the same key a reddit-only request uses
  const b = await request(app()).post('/api/social/feed').send(mixed);
  expect(b.headers['x-truegle-cache']).toBe('split-hit');
  const solo = await request(app()).post('/api/social/feed').send(top);
  expect(solo.headers['x-truegle-cache']).toBe('hit');
  // Every lane keeps its own cursor: the social half's must not be wiped by the live half's nulls.
  expect(b.body.nextCursor.reddit).toBe('t3_next');
  expect(b.body.platforms.reddit.length).toBeGreaterThanOrEqual(8);
});

// THE VIDEO LANES (owner, 2026-12-30): the day's videos live in the database, not re-fetched per device.
describe('video lanes in Top', () => {
  const NewsVideos = require('../services/NewsVideoService');
  const aggregate = { platforms: ['reddit', 'newsvideo', 'marketsvideo'], limit: 20 };
  const videos = (kind, n = 3) => ({ items: Array.from({ length: n }, (_, i) => ({ url: `https://www.youtube.com/watch?v=${kind.padEnd(10, '_').slice(0, 10)}${i}`, title: `${kind} video ${i}`, channel: 'C', at: 1700000000000 + i, thumbnail: 't' })) });
  let answers;
  const social = require('../routes/social');
  const ask = (body = aggregate) => request(app()).post('/api/social/feed').send(body);
  let lane;
  beforeEach(() => {
    answers = { news: 3, markets: 3 };
    NewsVideos.__cache.clear(); NewsVideos.__outletCache.at = 0; NewsVideos.__outletCache.value = null;
    lane = jest.spyOn(require('../services/SearchService').prototype, 'performSearch').mockImplementation(async (q) => {
      const kind = /market|stock/i.test(q) ? 'markets' : 'news';
      if (answers[kind] === 'fail') throw new Error('index down');
      return videos(kind, answers[kind]).items.map((v) => ({ ...v, date: new Date().toISOString() }));
    });
  });
  afterEach(() => lane.mockRestore());

  test('a server that just restarted answers the whole Top request from the database, asking nobody', async () => {
    expect(social.buildFeedPayload).toBeDefined();
    const a = await ask();
    expect(a.headers['x-truegle-lanes']).toBe('newsvideo=miss;marketsvideo=miss');
    expect(a.body.platforms.marketsvideo).toHaveLength(3);
    const searches = lane.mock.calls.length; const reddit = redditCalls();
    TopFeedCache.__memory.clear(); NewsVideos.__cache.clear();
    const b = await ask();
    expect(b.headers['x-truegle-cache']).toBe('split-hit');
    expect(b.headers['x-truegle-lanes']).toBe('newsvideo=hit;marketsvideo=hit');
    expect(b.body).toEqual(a.body);
    expect(lane.mock.calls.length).toBe(searches);
    expect(redditCalls()).toBe(reddit);
    // The Markets tab on its own reads the same stored lane.
    expect((await ask({ platforms: ['marketsvideo'], limit: 20 })).headers['x-truegle-cache']).toBe('hit');
  });

  test('a lane over two hours old is served at once and rebuilt behind the reader', async () => {
    await ask({ platforms: ['marketsvideo'], limit: 20 });
    TopFeedCache.__memory.clear(); NewsVideos.__cache.clear();
    for (const row of mockRows.values()) row.builtAt -= 3 * 60 * 60 * 1000;
    answers.markets = 5;
    const old = await ask({ platforms: ['marketsvideo'], limit: 20 });
    expect(old.headers['x-truegle-cache']).toBe('stale');
    expect(old.body.platforms.marketsvideo).toHaveLength(3);
    await Promise.all(TopFeedCache.__inflight.values());
    await new Promise((r) => setTimeout(r, 50));
    const next = await ask({ platforms: ['marketsvideo'], limit: 20 });
    expect(next.headers['x-truegle-cache']).toBe('hit');
    expect(next.body.platforms.marketsvideo).toHaveLength(5);
  });

  test('a lane that fails is not stored and does not cost the others', async () => {
    answers.markets = 'fail';
    const a = await ask();
    expect(a.status).toBe(200);
    expect(a.headers['x-truegle-lanes']).toBe('newsvideo=miss;marketsvideo=thin');
    expect(a.body.errors.marketsvideo).toBeTruthy();
    expect(a.body.platforms.newsvideo).toHaveLength(3);
    answers.markets = 3;
    expect((await ask()).headers['x-truegle-lanes']).toBe('newsvideo=hit;marketsvideo=miss');
  });
});

describe('vibes (owner, 2026-12-15): light-hearted social posts only', () => {
  const mixedPage = () => ({
    data: { data: { after: null, children: [
      ...Array.from({ length: 9 }, (_, i) => ({ data: { id: `ok${i}`, title: `Dog learns to skateboard ${i}`, subreddit: 'funny', permalink: `/r/funny/comments/ok${i}/`, created_utc: 1700000000 + i } })),
      { data: { id: 'p1', title: 'Trump signs new order', subreddit: 'pics', permalink: '/r/pics/comments/p1/', created_utc: 1700000100 } },
      { data: { id: 'p2', title: 'A lovely sunset', subreddit: 'politics', permalink: '/r/politics/comments/p2/', created_utc: 1700000101 } },
    ] } },
  });
  beforeEach(() => { axios.get.mockImplementation((url) => (String(url).includes('reddit.com') ? Promise.resolve(mixedPage()) : Promise.reject(new Error('x')))); });

  test('politics is dropped from the social lane, and Vibes is cached apart from the plain feed', async () => {
    const plain = await request(app()).post('/api/social/feed').send(top);
    expect(plain.body.results.map((r) => r.id)).toEqual(expect.arrayContaining(['p1', 'p2']));
    const lit = await request(app()).post('/api/social/feed').send({ ...top, vibes: true });
    expect(lit.headers['x-truegle-cache']).toBe('miss'); // its own key, not the plain feed's hit
    const ids = lit.body.results.map((r) => r.id);
    expect(ids).not.toContain('p1');
    expect(ids).not.toContain('p2');
    expect(ids.filter((i) => i.startsWith('ok')).length).toBe(9);
    expect(lit.body.platforms.reddit.map((r) => r.id)).not.toContain('p1');
    // The cached payload itself is untouched; the filter runs per request, after the cache.
    const again = await request(app()).post('/api/social/feed').send({ ...top, vibes: true });
    expect(again.headers['x-truegle-cache']).toBe('hit');
  });

  test('Vibes never touches the non-social lanes', async () => {
    const VibeFilter = require('../services/VibeFilter');
    const payload = {
      results: [{ platform: 'News', id: 'n1', title: 'Trump signs new order' }, { platform: 'Reddit', id: 'r1', title: 'Trump rally' }],
      platforms: { news: [{ platform: 'News', id: 'n1', title: 'Trump signs new order' }], reddit: [{ platform: 'Reddit', id: 'r1', title: 'Trump rally' }], creators: [{ platform: 'Creators', id: 'c1', title: 'War stories' }] },
    };
    const out = VibeFilter.apply(payload);
    expect(out.platforms.news).toHaveLength(1);
    expect(out.platforms.creators).toHaveLength(1);
    expect(out.platforms.reddit).toHaveLength(0);
    expect(out.results.map((r) => r.id)).toEqual(['n1']);
    expect(payload.platforms.reddit).toHaveLength(1); // input never mutated
  });
});

test('a thin answer is served as-is and is not cached', async () => {
  axios.get.mockImplementation((url) => (String(url).includes('reddit.com') ? Promise.resolve(redditPage(2)) : Promise.reject(new Error('x'))));
  const a = await request(app()).post('/api/social/feed').send(top);
  expect(a.headers['x-truegle-cache']).toBe('thin');
  expect(mockRows.size).toBe(0);
});

describe('language: one cached build, filtered per visitor', () => {
  const mixed = () => ({
    data: { data: { after: null, children: [
      ...Array.from({ length: 6 }, (_, i) => ({ data: { id: `en${i}`, title: `The best clip of the week you have to watch ${i}`, permalink: `/r/x/comments/en${i}/`, created_utc: 1700000000 + i } })),
      ...Array.from({ length: 6 }, (_, i) => ({ data: { id: `es${i}`, title: `Los mejores momentos de la semana que no te puedes perder ${i}`, permalink: `/r/x/comments/es${i}/`, created_utc: 1700000100 + i } })),
    ] } },
  });
  beforeEach(() => { axios.get.mockImplementation((url) => (String(url).includes('reddit.com') ? Promise.resolve(mixed()) : Promise.reject(new Error('x')))); });
  const ids = (body) => body.results.map((r) => r.id);

  test('Local shows only the visitor\'s language; Global shows all, theirs first; both from ONE scrape', async () => {
    const en = await request(app()).post('/api/social/feed').send({ ...top, lang: 'en-US', langMode: 'local' });
    expect(en.headers['x-truegle-cache']).toBe('miss');
    expect(ids(en.body).every((id) => id.startsWith('en'))).toBe(true);
    expect(ids(en.body)).toHaveLength(6);
    const calls = redditCalls();

    const es = await request(app()).post('/api/social/feed').send({ ...top, lang: 'es', langMode: 'local' });
    expect(es.headers['x-truegle-cache']).toBe('hit'); // same cached build
    expect(ids(es.body).every((id) => id.startsWith('es'))).toBe(true);
    expect(es.body.platforms.reddit.every((r) => r.id.startsWith('es'))).toBe(true);

    const g = await request(app()).post('/api/social/feed').send({ ...top, lang: 'es', langMode: 'global' });
    expect(ids(g.body)).toHaveLength(12);
    expect(ids(g.body).slice(0, 6).every((id) => id.startsWith('es'))).toBe(true);
    expect(redditCalls()).toBe(calls); // no extra scraping for any of them
  });

  test('no language sent = the old behaviour, unfiltered', async () => {
    const r = await request(app()).post('/api/social/feed').send(top);
    expect(ids(r.body)).toHaveLength(12);
  });
});
