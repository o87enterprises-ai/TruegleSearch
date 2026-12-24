const V = require('../services/VibeFilter');
const post = (title, extra = {}) => ({ platform: 'Reddit', id: title, title, ...extra });

test('politics, wars and bad news are blocked by whole word', () => {
  for (const t of ['Trump says X', 'Ukraine war update', 'Senate passes bill', 'Gaza ceasefire talks', 'Man killed in shooting']) {
    expect(V.blockedReason(post(t))).not.toBe('');
  }
});

test('humor and animal posts pass', () => {
  for (const t of ['Cat fails to jump', 'Dog reunites with owner', 'Stand up comedy night', 'Planet Fitness lunk alarm', 'Satisfying pressure wash', 'Morning #CatsOfMastodon']) {
    expect(V.blockedReason(post(t))).toBe('');
  }
});

test('anything not clearly fun is left out, without near-miss words counting as politics', () => {
  for (const t of ['Trumpet player wows the crowd', 'Warcraft cosplay', 'MongoDB security patch released']) {
    expect(V.blockedReason(post(t))).toBe('not-fun');
  }
});

test('Rumble and Truth Social are not part of Vibes at all', () => {
  const p = post('Funny cat', { platform: 'Rumble' });
  expect(V.apply({ results: [p], platforms: { rumble: [p] } })).toEqual({ results: [], platforms: { rumble: [] } });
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
