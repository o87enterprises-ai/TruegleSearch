/**
 * CLIPS ONLY (owner, 2027-01-01): the default feed is an endless scroll of posts that
 * play in the card. Two halves, like Vibes:
 *   1. SOURCES: with nothing typed, each network below is asked for clips, a new
 *      subject every page (fetchClips).
 *   2. A FILTER (apply), after the cache, for every response: only playable rows remain.
 *
 * Mastodon, Bluesky and Lemmy hand over the video file itself (`kind`/`src`, which the
 * card trusts as is). The rest are links the player already embeds.
 * Reddit, X, Pinterest and Truth Social never say which posts hold a video, so they
 * are not asked; opening one of their own pills turns Clips off for that request.
 */
const axios = require('axios');
const { fetchPublicSocial } = require('./feed/PublicSocialSource');
const { isLivestream } = require('./NewsVideos');

const TIMEOUT = 6000;
const HEADERS = { 'User-Agent': 'TruegleSearch/1.0' };
const { CLIP_NETWORKS, FALLBACK_SEEDS } = require('../config/topFeed');
const NO_CLIPS = new Set(['reddit', 'x', 'pinterest', 'truthsocial', 'hackernews', 'github', 'news']);

// Each page of scrolling moves along this list; a full lap goes one search page deeper.
const SUBJECTS = ['funny cats', 'satisfying', 'dance', 'cute puppies', 'diy', 'stand up comedy',
  'funny fails', 'cars', 'baby animals', 'magician', 'cooking', 'skateboarding', 'pottery',
  'wholesome', 'parkour', 'woodworking', 'trick shot', 'funny dogs', 'street performer',
  'nature wildlife', 'painting art', 'gymnastics', 'lego build', 'juggling'];
const TAGS = ['CatsOfMastodon', 'dance', 'DogsOfMastodon', 'satisfying', 'woodworking', 'birds', 'funny',
  'skateboarding', 'animation', 'nature', 'diy', 'pottery', 'wildlife', 'juggling', 'cute', 'cooking',
  'trains', 'lego', 'robotics', 'ocean'];
const COMMUNITIES = ['oddlysatisfying', 'aww', 'nextfuckinglevel', 'mademesmile', 'gifs', 'BeAmazed', 'funny', 'cat'];
const MAX_PAGE = 48;
const PER_AUTHOR = 2; // one busy account must not fill a page
// Bluesky and Mastodon posts are unreviewed, so they need a little more than a clean title:
// no adult markers anywhere in the text or the name, and no "I'm live now" adverts.
const MIN_LIKES = 10;
const UNFIT = /🔞|(?:^|\W)18\s?\+|\b(?:nsfw|xxx|onlyfans|fansly|horny|sexy|kink\w*|fetish|nudes?|naked|lewd|thirst ?trap|bulge|milf|twitch|livestream\w*|live stream\w*|gone live|now playing|i'?m live)\b/i;
const fit = (...words) => !UNFIT.test(words.filter(Boolean).join(' '));

const at = (list, n) => list[((n % list.length) + list.length) % list.length];
const get = (url) => axios.get(url, { timeout: TIMEOUT, headers: HEADERS }).then((r) => r.data);
const plain = (html) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();

/** Several lookups at once, one of each in turn. Throws only when every one failed. */
async function mix(jobs) {
  const settled = await Promise.allSettled(jobs);
  if (settled.length && settled.every((r) => r.status === 'rejected')) throw settled[0].reason;
  const groups = settled.map((r) => (r.status === 'fulfilled' ? r.value : []));
  const out = []; const ids = new Set(); const authors = new Map();
  for (let i = 0; groups.some((g) => i < g.length); i += 1) {
    for (const p of groups.map((g) => g[i]).filter(Boolean)) {
      const n = authors.get(p.author) || 0;
      if (ids.has(p.id) || (p.author && n >= PER_AUTHOR)) continue;
      ids.add(p.id); authors.set(p.author, n + 1); out.push(p);
    }
  }
  return out;
}

function mastodonClip(t) {
  const m = (t?.media_attachments || []).find((a) => (a.type === 'video' || a.type === 'gifv') && /^https:/.test(a.url || ''));
  if (!m) return null;
  const size = m.meta?.small || {};
  const text = plain(t.content);
  if (!fit(text, t.account?.acct, t.account?.display_name, t.spoiler_text)) return null;
  return {
    id: String(t.id), platform: 'Mastodon', kind: 'video', src: m.url, vertical: size.height > size.width,
    lang: t.language || null, title: text.slice(0, 200) || 'Video on Mastodon', snippet: null,
    url: t.url || t.uri, permalink: t.url || t.uri, author: t.account?.acct ? `@${t.account.acct}` : null, subreddit: null,
    date: t.created_at || null, score: t.favourites_count ?? null, comments: t.replies_count ?? null,
    thumbnail: m.preview_url || null, flair: null, nsfw: !!t.sensitive,
  };
}

const ADULT = new Set(['porn', 'sexual', 'nudity', 'graphic-media', 'gore']);
function blueskyClip(p) {
  const e = p?.embed;
  const handle = p?.author?.handle;
  if (!/^app\.bsky\.embed\.video/.test(e?.$type || '') || !e.cid || !handle) return null;
  if (!(p.likeCount >= MIN_LIKES) || !fit(p.record?.text, handle, p.author.displayName)) return null;
  const marks = [...(p.labels || []), ...(p.author.labels || [])].map((l) => String(l?.val || '').toLowerCase());
  if (marks.includes('!no-unauthenticated')) return null; // asked not to be shown to signed-out visitors
  const url = `https://bsky.app/profile/${handle}/post/${String(p.uri).split('/').pop()}`;
  const ratio = e.aspectRatio || {};
  return {
    id: String(p.uri), platform: 'Bluesky', kind: 'video', vertical: ratio.height > ratio.width,
    // The uploaded mp4 itself: the playlist beside it needs an HLS player most browsers lack.
    src: `https://bsky.social/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(p.author.did)}&cid=${encodeURIComponent(e.cid)}`,
    lang: p.record?.langs?.[0] || null, title: String(p.record?.text || '').slice(0, 200) || 'Video on Bluesky', snippet: null,
    url, permalink: url, author: `@${handle}`, subreddit: null, date: p.record?.createdAt || p.indexedAt || null,
    score: p.likeCount ?? null, comments: p.replyCount ?? null, thumbnail: e.thumbnail || null, flair: null,
    nsfw: marks.some((m) => ADULT.has(m)),
  };
}

function lemmyClip(v) {
  const link = String(v?.post?.url || '').replace(/\.gifv(?=$|\?)/i, '.mp4');
  const file = /^https:\/\/.+\.(mp4|webm)(\?|$)/i.test(link);
  if (!file && !YOUTUBE.test(link)) return null;
  return {
    id: String(v.post.id), platform: 'Lemmy', ...(file ? { kind: 'video', src: link } : {}),
    title: v.post.name, snippet: null, url: link, permalink: v.post.ap_id,
    author: v.creator?.name ? `@${v.creator.name}` : null, subreddit: v.community?.name ? `c/${v.community.name}` : null,
    date: v.post.published || null, score: v.counts?.score ?? null, comments: v.counts?.comments ?? null,
    thumbnail: v.post.thumbnail_url || null, flair: null, nsfw: !!(v.post.nsfw || v.community?.nsfw),
  };
}

const searched = (platform, n) => fetchPublicSocial({
  platform, topic: at(SUBJECTS, n), limit: 12, cursor: Math.floor(n / SUBJECTS.length) + 1,
}).then((r) => r.items);
const mastodon = (n) => get(`https://mastodon.social/api/v1/timelines/tag/${at(TAGS, n)}?only_media=true&limit=40`)
  .then((rows) => rows.map(mastodonClip).filter(Boolean));
const bluesky = (n) => get(`https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?${new URLSearchParams({
  q: at(SUBJECTS, n), sort: 'top', limit: '100',
})}`).then((d) => (d.posts || []).map(blueskyClip).filter(Boolean));
const lemmy = (n) => get(`https://lemmy.world/api/v3/post/list?${new URLSearchParams({
  community_name: at(COMMUNITIES, n), sort: 'Active', limit: '50', page: String(Math.floor(n / COMMUNITIES.length) + 1),
})}`).then((d) => (d.posts || []).map(lemmyClip).filter(Boolean));

// Searches per page, and where each network starts in the list, so one page mixes subjects.
// Kept small where the answer comes from our own 1 GB search box.
const PLANS = {
  tiktok: { ask: (n) => searched('tiktok', n), per: 2, from: 0 },
  facebook: { ask: (n) => searched('facebook', n), per: 1, from: 8 },
  rumble: { ask: (n) => searched('rumble', n), per: 1, from: 17 },
  bluesky: { ask: bluesky, per: 3, from: 3, laps: SUBJECTS.length },
  mastodon: { ask: mastodon, per: 2, from: 0, laps: TAGS.length },
  lemmy: { ask: lemmy, per: 2, from: 0 },
};

/**
 * One page of clips from one network. `next` stays set while there are subjects left:
 * an empty page is only one subject with no clips.
 * @param {(seed: string) => Promise<{items: object[]}>} sharedReels Instagram links shared on Bluesky
 */
async function fetchClips(platform, limit, cursor, sharedReels) {
  const page = Number.isInteger(cursor) && cursor > 0 ? cursor : 1;
  const plan = platform === 'instagram'
    ? { ask: (n) => sharedReels(at(SUBJECTS, n)).then((r) => r.items), per: 2, from: 12, laps: SUBJECTS.length }
    : PLANS[platform];
  const first = (page - 1) * plan.per;
  const items = await mix(Array.from({ length: plan.per }, (_, i) => plan.ask(plan.from + first + i)));
  const more = page < MAX_PAGE && (!plan.laps || first + plan.per < plan.laps);
  return { items: items.filter(isClip).slice(0, limit), next: more ? page + 1 : null };
}

// ── the filter ─────────────────────────────────────────────────────────────
const YOUTUBE = /^https?:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)[\w-]{11}/i;
const PLAYS = [YOUTUBE,
  /^https?:\/\/(?:www\.|m\.)?tiktok\.com\/@[^/]+\/video\/\d+/i,
  /^https?:\/\/(?:www\.)?instagram\.com\/(?:[^/]+\/)?(?:reel|reels|tv)\/[\w-]+/i,
  /^https?:\/\/(?:www\.|m\.|web\.)?facebook\.com\/(?:reel\/\d|watch\/?\?v=\d|[^/]+\/videos\/)/i,
  /^https?:\/\/(?:www\.)?rumble\.com\/(?:embed\/)?v[a-z0-9]+/i,
  /^https?:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?\d+/i,
  /^https:\/\/[^?#]+\.(?:mp4|webm)(?:[?#]|$)/i];
function isClip(post) {
  if (!post || isLivestream(String(post.title || ''))) return false;
  if (post.src && post.kind) return post.kind !== 'audio';
  return [post.permalink, post.url].some((u) => PLAYS.some((re) => re.test(u || '')));
}

/** Clips applies to this request: asked for, nothing typed (a person can search for anything), and a source can answer. */
const wanted = (clips, platforms, q = '') => clips === true && (!q || FALLBACK_SEEDS.includes(q)) && Array.isArray(platforms)
  && !platforms.includes('all') && platforms.some((p) => !NO_CLIPS.has(p));
const lanes = (platforms) => platforms.filter((p) => !NO_CLIPS.has(p));

/** A new payload holding only what plays in the card. */
function apply(payload) {
  const keep = (list) => (Array.isArray(list) ? list.filter(isClip) : list);
  return {
    ...payload,
    results: keep(payload.results),
    platforms: Object.fromEntries(Object.entries(payload.platforms || {}).map(([k, v]) => [k, keep(v)])),
  };
}

module.exports = { fetchClips, isClip, apply, wanted, lanes, CLIP_NETWORKS, SUBJECTS, mastodonClip, blueskyClip, lemmyClip };
