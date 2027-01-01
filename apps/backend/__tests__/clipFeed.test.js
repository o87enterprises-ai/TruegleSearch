// CLIPS ONLY: the default feed is posts that play in the card (services/ClipFeed.js).
jest.mock('axios');
jest.mock('../services/feed/PublicSocialSource', () => ({ ...jest.requireActual('../services/feed/PublicSocialSource'), fetchPublicSocial: jest.fn() }));
const axios = require('axios');
const { fetchPublicSocial } = require('../services/feed/PublicSocialSource');
const Clip = require('../services/ClipFeed');

const toot = (id, type = 'video') => ({
  id, content: '<p>Cat &amp; box</p>', url: `https://mastodon.social/@a${id}/${id}`, account: { acct: `a${id}` },
  media_attachments: [{ type, url: 'https://files.mastodon.social/v.mp4', preview_url: 'https://x.test/p.jpg', meta: { small: { width: 9, height: 16 } } }],
});

beforeEach(() => jest.clearAllMocks());

test('keeps what plays in the card and drops the rest', () => {
  const plays = ['https://www.youtube.com/watch?v=abcdefghijk', 'https://youtube.com/shorts/abcdefghijk',
    'https://www.tiktok.com/@a/video/123', 'https://www.instagram.com/reel/Abc', 'https://www.facebook.com/p/videos/title/123/',
    'https://rumble.com/v6abc-title.html', 'https://files.catbox.moe/a.mp4'];
  const not = ['https://x.com/a/status/1', 'https://www.reddit.com/r/a/comments/1/t/', 'https://i.redd.it/a.jpg',
    'https://www.instagram.com/p/Abc', 'https://youtube.com/@channel', 'https://evil.test/?u=a.mp4'];
  plays.forEach((url) => expect([url, Clip.isClip({ url })]).toEqual([url, true]));
  not.forEach((url) => expect([url, Clip.isClip({ url })]).toEqual([url, false]));
  const out = Clip.apply({ results: [{ url: plays[0] }, { url: not[0] }], platforms: { x: [{ url: not[0] }] }, cursor: { x: 2 } });
  expect(out).toEqual({ results: [{ url: plays[0] }], platforms: { x: [] }, cursor: { x: 2 } });
});

test('a request for only text networks is left alone', () => {
  expect(Clip.wanted(true, ['reddit'])).toBe(false);
  expect(Clip.wanted(undefined, ['tiktok'])).toBe(false);
  expect(Clip.wanted(true, ['tiktok', 'reddit'])).toBe(true);
  expect(Clip.wanted(true, ['tiktok'], 'election news')).toBe(false); // typed searches are never narrowed
  expect(Clip.wanted(true, ['tiktok'], 'satisfying')).toBe(true);
  expect(Clip.lanes(['tiktok', 'reddit', 'x', 'funvideo'])).toEqual(['tiktok', 'funvideo']);
});

test('Mastodon posts carry the attached file; photos are dropped', async () => {
  axios.get.mockResolvedValue({ data: [toot(1), toot(2, 'image')] });
  const r = await Clip.fetchClips('mastodon', 20, undefined);
  expect(r.items).toHaveLength(1);
  expect(r.items[0]).toMatchObject({ kind: 'video', src: 'https://files.mastodon.social/v.mp4', vertical: true, title: 'Cat & box' });
  expect(r.next).toBe(2);
});

test('Bluesky plays the uploaded file and keeps the adult label', () => {
  const p = { uri: 'at://did:plc:a/app.bsky.feed.post/k1', author: { did: 'did:plc:a', handle: 'a.test' }, record: { text: 'hi' }, likeCount: 12,
    labels: [{ val: 'porn' }], embed: { $type: 'app.bsky.embed.video#view', cid: 'baf', aspectRatio: { width: 9, height: 16 } } };
  const c = Clip.blueskyClip(p);
  expect(c.src).toContain('getBlob?did=did%3Aplc%3Aa&cid=baf');
  expect(c).toMatchObject({ kind: 'video', vertical: true, nsfw: true, url: 'https://bsky.app/profile/a.test/post/k1' });
  expect(Clip.blueskyClip({ ...p, embed: undefined })).toBeNull();
  expect(Clip.blueskyClip({ ...p, likeCount: 2 })).toBeNull();
  expect(Clip.blueskyClip({ ...p, record: { text: 'new vid 🔞' } })).toBeNull();
  expect(Clip.blueskyClip({ ...p, record: { text: "I'm live on Twitch" } })).toBeNull();
  expect(Clip.blueskyClip({ ...p, author: { ...p.author, labels: [{ val: '!no-unauthenticated' }] } })).toBeNull();
});

test('an empty subject keeps the scroll alive; one failed lookup costs only itself; all failing throws', async () => {
  fetchPublicSocial.mockResolvedValue({ items: [] });
  expect(await Clip.fetchClips('tiktok', 20, 3)).toEqual({ items: [], next: 4 });
  axios.get.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce({ data: [toot(1)] });
  expect((await Clip.fetchClips('mastodon', 20, 1)).items).toHaveLength(1);
  axios.get.mockRejectedValue(new Error('down'));
  await expect(Clip.fetchClips('mastodon', 20, 1)).rejects.toThrow('down');
});

test('each page of scrolling asks for different subjects', async () => {
  fetchPublicSocial.mockResolvedValue({ items: [] });
  await Clip.fetchClips('tiktok', 20, 1); await Clip.fetchClips('tiktok', 20, 2);
  expect(new Set(fetchPublicSocial.mock.calls.map(([a]) => a.topic)).size).toBe(4);
});

// Typed searches must keep finding things: the public Bluesky host refuses searchPosts.
test('a typed Bluesky search asks the host that answers it', async () => {
  const { buildFeedPayload } = require('../routes/social');
  fetchPublicSocial.mockResolvedValue({ items: [] });
  axios.get.mockResolvedValue({ data: { posts: [{ uri: 'at://a/b/k1', author: { handle: 'a.test' }, record: { text: 'cats' } }] } });
  const r = await buildFeedPayload({ q: 'cats', requestedPlatforms: ['bluesky'], cur: {}, limit: 10, allowAdult: false });
  expect(r.results).toHaveLength(1);
  expect(axios.get.mock.calls[0][0]).toMatch(/^https:\/\/api\.bsky\.app\/xrpc\/app\.bsky\.feed\.searchPosts/);
});

test('swearing stays out of the default feed', () => {
  const { blockedReason } = require('../services/VibeFilter');
  expect(blockedReason({ title: 'I live for this shit' })).toBeTruthy();
  expect(blockedReason({ title: 'Shih tzu puppy' })).toBeFalsy();
});
