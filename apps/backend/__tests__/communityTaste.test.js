const C = require('../services/CommunityTaste');

const post = (id, extra) => ({ id, platform: 'tiktok', url: `u/${id}`, title: '', author: '', ...extra });
const row = (o) => ({ page_url: null, channel: null, title: null, ups: 0, downs: 0, ...o });

test('likes move a post up, a clear rejection drops it, other lanes are untouched', () => {
  const t = C.build([row({ page_url: 'u/c', ups: 4 }), row({ channel: 'Spam', downs: 6, ups: 1 })]);
  const list = [post('a'), post('b', { author: 'spam' }), post('c')];
  const news = [{ id: 'n', platform: 'news', url: 'u/c' }];
  const out = C.apply({ results: list, platforms: { tiktok: list, news } }, t);
  expect(out.platforms.tiktok.map((p) => p.id)).toEqual(['c', 'a']);
  expect(out.results.map((p) => p.id)).toEqual(['c', 'a']);
  expect(out.platforms.news).toBe(news);
});

test('a few dislikes only move a post down', () => {
  const t = C.build([row({ page_url: 'u/a', downs: 4 })]);
  const out = C.apply({ platforms: { tiktok: [post('a'), post('b')] } }, t);
  expect(out.platforms.tiktok.map((p) => p.id)).toEqual(['b', 'a']);
});

test('a word becomes a seed only when liked on three videos', () => {
  const liked = (n) => Array.from({ length: n }, () => row({ title: 'skateboard trick', ups: 2 }));
  expect(C.build(liked(2)).seeds).toEqual([]);
  expect(C.build(liked(3)).seeds).toContain('skateboard');
});
