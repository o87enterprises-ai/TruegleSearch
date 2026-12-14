const FeedFilters = require('../services/FeedFilters');

const NOW = Date.parse('2026-11-17T12:00:00Z');
const ago = (ms) => new Date(NOW - ms).toISOString();
const H = 36e5; const D = 864e5;
const post = (id, date, score) => ({ id, date, score });
const mk = () => {
  const a = post('a', ago(0.5 * H), 5);
  const b = post('b', ago(3 * D), 500);
  const c = post('c', ago(40 * D), null);
  const d = post('d', null, 50);
  const e = post('e', ago(2 * H), 0);
  return { results: [a, b, c, d, e], platforms: { reddit: [b, a], creators: [c, d, e] } };
};
const ids = (l) => l.map((x) => x.id).join('');

test('normalize: junk becomes the defaults; order only counts when sorting', () => {
  expect(FeedFilters.normalize(undefined)).toEqual({ sortBy: 'relevance', order: 'desc', dateRange: 'any' });
  expect(FeedFilters.normalize({ sortBy: 'views', order: 'asc', dateRange: 'decade' })).toEqual({ sortBy: 'relevance', order: 'desc', dateRange: 'any' });
  expect(FeedFilters.normalize({ sortBy: 'relevance', order: 'asc' }).order).toBe('desc');
  expect(FeedFilters.normalize({ sortBy: 'date', order: 'asc', dateRange: 'week' })).toEqual({ sortBy: 'date', order: 'asc', dateRange: 'week' });
});

test('default filters return the payload itself', () => {
  const p = mk();
  expect(FeedFilters.apply(p, undefined, NOW)).toBe(p);
});

test('date range keeps only posts inside it and drops undated ones, in every list', () => {
  const out = FeedFilters.apply(mk(), { dateRange: 'day' }, NOW);
  expect(ids(out.results)).toBe('ae');
  expect(ids(out.platforms.reddit)).toBe('a');
  expect(ids(out.platforms.creators)).toBe('e');
  expect(ids(FeedFilters.apply(mk(), { dateRange: 'hour' }, NOW).results)).toBe('a');
  expect(ids(FeedFilters.apply(mk(), { dateRange: 'week' }, NOW).results)).toBe('abe');
  expect(ids(FeedFilters.apply(mk(), { dateRange: 'year' }, NOW).results)).toBe('abce');
});

test('sort by date: newest first, oldest first, undated always last', () => {
  expect(ids(FeedFilters.apply(mk(), { sortBy: 'date' }, NOW).results)).toBe('aebcd');
  expect(ids(FeedFilters.apply(mk(), { sortBy: 'date', order: 'asc' }, NOW).results)).toBe('cbeaD'.toLowerCase());
});

test('sort by popularity: highest first, a missing score is last (not 0), 0 is a real score', () => {
  expect(ids(FeedFilters.apply(mk(), { sortBy: 'popularity' }, NOW).results)).toBe('bdaec');
  expect(ids(FeedFilters.apply(mk(), { sortBy: 'popularity', order: 'asc' }, NOW).results)).toBe('eadbc');
});

test('never mutates the (cached) payload', () => {
  const p = mk();
  const before = JSON.stringify(p);
  FeedFilters.apply(p, { sortBy: 'date', order: 'asc', dateRange: 'week' }, NOW);
  expect(JSON.stringify(p)).toBe(before);
});

test('creatorsParams maps to the Creators lane (exact, before paging)', () => {
  expect(FeedFilters.creatorsParams(undefined)).toEqual({ since: 'any', order: 'mix' });
  expect(FeedFilters.creatorsParams({ sortBy: 'date', order: 'asc', dateRange: 'month' })).toEqual({ since: 'month', order: 'oldest' });
  expect(FeedFilters.creatorsParams({ sortBy: 'date' })).toEqual({ since: 'any', order: 'newest' });
  expect(FeedFilters.creatorsParams({ sortBy: 'popularity', dateRange: 'hour' })).toEqual({ since: 'hour', order: 'mix' });
});

describe('viral sort (owner, 2026-12-13): ranked first, fair across networks, unranked kept and marked', () => {
  const p = (id, platform, score) => ({ id, platform, score });
  const sample = () => {
    // Reddit scores are huge, Bluesky small: raw popularity would bury Bluesky.
    const reddit = [p('r1', 'reddit', 40000), p('r2', 'reddit', 9000), p('r3', 'reddit', 300), p('r4', 'reddit', 50)];
    const bsky = [p('b1', 'bluesky', 900), p('b2', 'bluesky', 120), p('b3', 'bluesky', 10), p('b4', 'bluesky', 3)];
    const tt = [p('t1', 'tiktok', null), p('t2', 'tiktok', null)];
    const lone = [p('m1', 'mastodon', 5)]; // a single number: thin evidence
    return [...tt, ...reddit, ...lone, ...bsky];
  };

  test('normalize keeps viral, and it only ever runs one way', () => {
    expect(FeedFilters.normalize({ sortBy: 'viral', order: 'asc' })).toEqual({ sortBy: 'viral', order: 'desc', dateRange: 'any' });
  });

  test('each network\'s best post leads, not the biggest raw number', () => {
    const out = FeedFilters.apply({ results: sample(), platforms: {} }, { sortBy: 'viral' }, NOW).results;
    const ids = out.map((x) => x.id);
    expect(ids.indexOf('b1')).toBeLessThan(ids.indexOf('r3')); // Bluesky #1 beats Reddit #3 despite 900 < 40000 …
    expect(ids.indexOf('r1')).toBeLessThan(ids.indexOf('r2'));  // … and within a network, order is by score
    expect(ids.indexOf('b1')).toBeLessThan(ids.indexOf('b2'));
  });

  test('one lone number does not outrank a network\'s real top post', () => {
    const ids = FeedFilters.apply({ results: sample(), platforms: {} }, { sortBy: 'viral' }, NOW).results.map((x) => x.id);
    expect(ids.indexOf('m1')).toBeGreaterThan(ids.indexOf('r1'));
    expect(ids.indexOf('m1')).toBeGreaterThan(ids.indexOf('b1'));
  });

  test('posts with no count are kept, after every ranked post, in their original order, marked false', () => {
    const out = FeedFilters.apply({ results: sample(), platforms: {} }, { sortBy: 'viral' }, NOW).results;
    expect(out.map((x) => x.id).slice(-2)).toEqual(['t1', 't2']);
    expect(out.filter((x) => x.viral === true).every((x) => typeof x.score === 'number')).toBe(true);
    expect(out.filter((x) => x.viral === false).map((x) => x.score)).toEqual([null, null]);
    expect(out).toHaveLength(sample().length); // nothing dropped (no date filter on)
  });

  test('never mutates its input and never invents a score', () => {
    const input = sample();
    const copy = JSON.stringify(input);
    FeedFilters.apply({ results: input, platforms: {} }, { sortBy: 'viral' }, NOW);
    expect(JSON.stringify(input)).toBe(copy);
  });
});
