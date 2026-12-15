/**
 * Top-feed cache, stale-while-revalidate (2026-12-15). Nothing pre-builds the cache at 6 AM any more
 * (GitHub Actions is billing-locked for good), so the day's first visitor must not wait for a scrape:
 * an earlier day's copy is served at once and rebuilt in the background. The real cache; only the
 * database is stubbed.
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

const TopFeedCache = require('../services/TopFeedCache');

const HOUR = 60 * 60 * 1000;
const posts = (tag, n = 12) => ({ results: Array.from({ length: n }, (_, i) => ({ id: `${tag}${i}`, title: `${tag} ${i}` })), errors: {} });
const KEY = 'k-top';
// 2026-12-15 20:00 UTC = noon Pacific: well after the 6 AM turnover.
const NOON = Date.UTC(2026, 11, 15, 20, 0, 0);
const flush = async () => { for (let i = 0; i < 5; i += 1) await new Promise((r) => setImmediate(r)); };

beforeEach(() => {
  TopFeedCache.__memory.clear(); TopFeedCache.__inflight.clear(); TopFeedCache.__resetTable(); mockRows.clear();
});

test("yesterday's copy is served instantly and rebuilt in the background; the next request is a hit", async () => {
  await TopFeedCache.write(KEY, posts('old'), { now: NOON - 26 * HOUR });
  let release; const gate = new Promise((r) => { release = r; });
  const build = jest.fn(async () => { await gate; return posts('new'); });

  const first = await TopFeedCache.serve(KEY, build, { now: NOON });
  expect(first.cache).toBe('stale');
  expect(first.payload.results[0].id).toBe('old0');   // answered without waiting for the build
  expect(build).toHaveBeenCalledTimes(1);

  release(); await flush();                            // the background build finishes
  const second = await TopFeedCache.serve(KEY, build, { now: NOON });
  expect(second.cache).toBe('hit');
  expect(second.payload.results[0].id).toBe('new0');
  expect(build).toHaveBeenCalledTimes(1);              // no second build
});

test('visitors who arrive during the rebuild share it: one build, all served the old copy', async () => {
  await TopFeedCache.write(KEY, posts('old'), { now: NOON - 26 * HOUR });
  let release; const gate = new Promise((r) => { release = r; });
  const build = jest.fn(async () => { await gate; return posts('new'); });

  const answers = await Promise.all([1, 2, 3, 4].map(() => TopFeedCache.serve(KEY, build, { now: NOON })));
  expect(answers.map((a) => a.cache)).toEqual(['stale', 'stale', 'stale', 'stale']);
  expect(build).toHaveBeenCalledTimes(1);
  release(); await flush();
});

test('a copy older than 48 hours is NOT shown instantly: the visitor waits for a live build', async () => {
  await TopFeedCache.write(KEY, posts('ancient'), { now: NOON - 60 * HOUR });
  const build = jest.fn(async () => posts('new'));
  const r = await TopFeedCache.serve(KEY, build, { now: NOON });
  expect(r.cache).toBe('miss');
  expect(r.payload.results[0].id).toBe('new0');
});

test('a failing background build is harmless: the old copy keeps serving and the next request retries', async () => {
  await TopFeedCache.write(KEY, posts('old'), { now: NOON - 26 * HOUR });
  const build = jest.fn().mockRejectedValueOnce(new Error('upstream down')).mockResolvedValueOnce(posts('new'));

  expect((await TopFeedCache.serve(KEY, build, { now: NOON })).cache).toBe('stale');
  await flush();                                       // the failure is swallowed (no unhandled rejection)
  expect(TopFeedCache.__inflight.size).toBe(0);

  const again = await TopFeedCache.serve(KEY, build, { now: NOON });
  expect(again.cache).toBe('stale');                   // still the old copy, and it tries again
  await flush();
  expect((await TopFeedCache.serve(KEY, build, { now: NOON })).cache).toBe('hit');
  expect(build).toHaveBeenCalledTimes(2);
});

test('a thin background build is not stored: yesterday stays until a good one arrives', async () => {
  await TopFeedCache.write(KEY, posts('old'), { now: NOON - 26 * HOUR });
  const build = jest.fn(async () => posts('thin', 3));
  await TopFeedCache.serve(KEY, build, { now: NOON });
  await flush();
  const r = await TopFeedCache.serve(KEY, build, { now: NOON });
  expect(r.cache).toBe('stale');
  expect(r.payload.results[0].id).toBe('old0');
});

test('with nothing cached at all, the first visitor still gets a live build (unchanged)', async () => {
  const build = jest.fn(async () => posts('new'));
  const r = await TopFeedCache.serve(KEY, build, { now: NOON });
  expect(r.cache).toBe('miss');
  expect(build).toHaveBeenCalledTimes(1);
});
