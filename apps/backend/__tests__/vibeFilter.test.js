const V = require('../services/VibeFilter');
const post = (title, extra = {}) => ({ platform: 'Reddit', id: title, title, ...extra });

test('politics, wars and bad news are blocked by whole word', () => {
  for (const t of ['Trump says X', 'Ukraine war update', 'Senate passes bill', 'Gaza ceasefire talks', 'Man killed in shooting']) {
    expect(V.blockedReason(post(t))).not.toBe('');
  }
});

test('funny, wholesome and epic posts pass, including near-miss words', () => {
  for (const t of ['Cat fails to jump', 'Star Wars fan builds epic lightsaber', 'Trumpet player wows the crowd', 'Dog reunites with owner', 'Warcraft cosplay is incredible', 'Satisfying pressure wash']) {
    expect(V.blockedReason(post(t))).toBe('');
  }
});

test('political communities are blocked even when the title is innocent', () => {
  expect(V.blockedReason(post('A lovely sunset', { subreddit: 'r/politics' }))).toBe('community:politics');
  expect(V.blockedReason(post('Funny cat', { subreddit: 'r/funny' }))).toBe('');
});

test('only the social lanes are filtered; the input is not mutated', () => {
  const bad = post('Trump rally');
  const payload = { results: [bad], platforms: { reddit: [bad], news: [{ ...bad, platform: 'News' }], creators: [bad] } };
  const out = V.apply(payload);
  expect(out.platforms.reddit).toEqual([]);
  expect(out.platforms.news).toHaveLength(1);
  expect(out.platforms.creators).toHaveLength(1);
  expect(payload.platforms.reddit).toHaveLength(1);
});

test('seeds exist for social lanes and not for others', () => {
  expect(V.seedFor('reddit', 1)).toBeTruthy();
  expect(V.seedFor('tiktok', 2)).toBeTruthy();
  expect(V.seedFor('news', 1)).toBeNull();
});

test('Truth Social is not part of Vibes; Rumble goes through the word filter', () => {
  const p = post('Funny cat', { platform: 'Truth Social' });
  expect(V.apply({ results: [p], platforms: { truthsocial: [p] } })).toEqual({ results: [], platforms: { truthsocial: [] } });
  const bad = post('Epstein conspiracy', { platform: 'Rumble' });
  expect(V.apply({ results: [bad], platforms: { rumble: [bad] } }).results).toEqual([]);
});

test('picking Truth Social on its own turns Vibes off for that request', () => {
  expect(V.wanted(true, ['rumble'])).toBe(true);
  expect(V.wanted(true, ['truthsocial'])).toBe(false);
  expect(V.wanted(true, ['rumble', 'reddit'])).toBe(true);
  expect(V.wanted(true, ['reddit'])).toBe(true);
  expect(V.wanted(undefined, ['reddit'])).toBe(false);
});
