const express = require('express');
const router = express.Router();
const logger = require('../utils/logger');
const { query } = require('../db/connection');
const gateway = require('../services/YouTubeGateway');
const roster = require('../config/creatorsRoster');
const { annotateShorts, matchesKind } = require('../services/ShortsProbe');
const { MediaService } = require('../services/MediaService');
const catalog = require('../services/ChannelCatalog');

/*
 * Creator hub — YouTube channel feed proxy.
 *
 * YouTube publishes a FREE, no-API-key RSS feed per channel with the latest
 * ~15 uploads (youtube.com/feeds/videos.xml?channel_id=...). The browser can't
 * fetch it directly (the feed sends no CORS headers), so we proxy + parse it
 * here and hand back a small JSON list. Cached in-memory to stay well under any
 * rate limits and keep creator pages fast. Zero cost, zero credentials.
 */

const cache = new Map(); // channelId -> { at, videos }
const TTL_MS = 30 * 60 * 1000; // 30 min

/*
 * Resolve a channel HANDLE (@name) to its channelId, then hand back that
 * channel's feed. Searching for a channel gives us a name, not a UC… id, and
 * YouTube's RSS only speaks ids — so this is the missing step between "I found
 * the channel" and "show me their videos, newest first".
 *
 * Keyless: the channel page carries its own id in the markup. Only the id is
 * taken from that page, matched against the exact UC-id shape, and nothing
 * else from the response is used or echoed.
 */
const handleCache = new Map(); // handle -> { at, channelId }
const HANDLE_RE = /^[A-Za-z0-9._-]{2,60}$/;

router.get('/resolve', async (req, res) => {
  const handle = String(req.query.handle || '').replace(/^@+/, '').trim();
  if (!HANDLE_RE.test(handle)) return res.status(400).json({ error: 'bad_handle' });

  const hit = handleCache.get(handle.toLowerCase());
  if (hit && Date.now() - hit.at < TTL_MS) return res.json({ channelId: hit.channelId });

  try {
    // Data API first: channels.list?forHandle costs ONE quota unit and is a
    // documented contract, unlike reading an id out of page markup.
    const viaApi = await resolveViaDataApi(handle);
    if (viaApi) {
      handleCache.set(handle.toLowerCase(), { at: Date.now(), channelId: viaApi });
      return res.json({ channelId: viaApi });
    }
    // Keyless: read the id out of the channel page. `direct` returns null
    // rather than the captcha page when YouTube blocks the datacenter IP, so a
    // block falls through to the front-end pool instead of being parsed as
    // "this handle doesn't exist".
    const html = await gateway.direct(`https://www.youtube.com/@${encodeURIComponent(handle)}`);
    const id = html
      ? (/"channelId":"(UC[A-Za-z0-9_-]{20,30})"/.exec(html)
        || /channel\/(UC[A-Za-z0-9_-]{20,30})/.exec(html))?.[1]
      : await gateway.resolveHandle(handle);
    if (!id) return res.status(404).json({ error: 'not_found' });
    handleCache.set(handle.toLowerCase(), { at: Date.now(), channelId: id });
    return res.json({ channelId: id });
  } catch (err) {
    logger.warn('Handle resolve failed:', { handle, error: err.message });
    if (hit) return res.json({ channelId: hit.channelId, stale: true });
    return res.status(502).json({ error: 'resolve_failed' });
  }
});

/*
 * Channel ABOUT — name, bio and avatar for the creator card.
 *
 * channels.list?part=snippet costs ONE quota unit (search.list costs 100), so
 * this is affordable per page view even before the 6-hour cache. Without a key
 * it falls back to the channel page's own OpenGraph tags, which carry the same
 * three fields and need no credentials — the creator card should not go blank
 * just because a key is missing.
 */
const aboutCache = new Map(); // channelId -> { at, about }
const ABOUT_TTL_MS = 6 * 60 * 60 * 1000;

router.get('/:channelId/about', async (req, res) => {
  const { channelId } = req.params;
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(channelId)) return res.status(400).json({ error: 'bad_channel_id' });

  const hit = aboutCache.get(channelId);
  if (hit && Date.now() - hit.at < ABOUT_TTL_MS) return res.json(hit.about);

  try {
    let about = await aboutViaDataApi(channelId);
    if (!about) about = await aboutViaChannelPage(channelId);
    if (!about) throw new Error('no about');
    aboutCache.set(channelId, { at: Date.now(), about });
    return res.json(about);
  } catch (err) {
    logger.warn('Channel about failed:', { channelId, error: err.message });
    // Stale beats blank on a card that is mostly decoration.
    if (hit) return res.json({ ...hit.about, stale: true });
    return res.status(502).json({ error: 'about_failed' });
  }
});

async function aboutViaDataApi(channelId) {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return null;
  try {
    const url = 'https://www.googleapis.com/youtube/v3/channels'
      + `?part=snippet,statistics&id=${encodeURIComponent(channelId)}&key=${key}`;
    const r = await fetch(url);
    if (!r.ok) return null;
    const item = (await r.json())?.items?.[0];
    if (!item) return null;
    const t = item.snippet?.thumbnails || {};
    return {
      channelId,
      name: item.snippet?.title || null,
      bio: (item.snippet?.description || '').slice(0, 600) || null,
      avatar: (t.high || t.medium || t.default || {}).url || null,
      handle: item.snippet?.customUrl ? `@${item.snippet.customUrl.replace(/^@/, '')}` : null,
      subscribers: item.statistics?.hiddenSubscriberCount ? null : (item.statistics?.subscriberCount || null),
      source: 'api',
    };
  } catch {
    return null;
  }
}

// Keyless fallback: the channel page's own OpenGraph tags. Only these three
// values are read, and nothing from the page is echoed back verbatim beyond
// them — same rule as the id scrape in /resolve.
async function aboutViaChannelPage(channelId) {
  const html = await gateway.direct(`https://www.youtube.com/channel/${encodeURIComponent(channelId)}`);
  // Blocked or gone. The front-end pool carries the same three fields as
  // structured JSON, so a captcha on our IP no longer blanks the creator card.
  if (!html) return gateway.channelAbout(channelId);
  const meta = (prop) => new RegExp(`<meta property="${prop}" content="([^"]*)"`).exec(html)?.[1] || null;
  const decode = (v) => (v ? v.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>') : null);
  const name = decode(meta('og:title'));
  // A page with no og:title is an interstitial we didn't pattern-match. Same
  // treatment as an outright block.
  if (!name) return gateway.channelAbout(channelId);
  return {
    channelId,
    name,
    bio: (decode(meta('og:description')) || '').slice(0, 600) || null,
    avatar: meta('og:image'),
    handle: null,
    subscribers: null,
    source: 'page',
  };
}

/**
 * One channel's videos, cache-first. Shared by the per-channel route below
 * and by fetchCreatorsFeed(), which fans this out across the whole roster —
 * both need the exact same cache/fallback/stale behaviour, so this is the
 * one place it lives.
 */
async function getChannelVideos(channelId) {
  const hit = cache.get(channelId);
  if (hit && Date.now() - hit.at < TTL_MS) {
    // Videos the Shorts probe could not answer last time get asked again; the
    // answered ones are already known and cost nothing.
    await annotateShorts(hit.videos);
    return { videos: hit.videos, cached: true, stale: false };
  }
  try {
    // Prefer the YouTube Data API when a key is configured — it's reliable from
    // datacenter IPs (Vercel), unlike the RSS feed which YouTube rate-limits
    // hard from cloud hosts. Falls back to RSS (with a browser UA) otherwise.
    let videos = null;
    try { videos = await fetchViaDataApi(channelId); } catch (e) {
      logger.warn('Creator Data API failed, trying RSS:', { channelId, error: e.message });
    }
    if (!videos || videos.length === 0) videos = await fetchViaRss(channelId);
    await annotateShorts(videos);
    cache.set(channelId, { at: Date.now(), videos });
    return { videos, cached: false, stale: false };
  } catch (err) {
    logger.warn('Creator video fetch failed:', { channelId, error: err.message });
    if (hit) return { videos: hit.videos, cached: false, stale: true }; // serve stale on error
    throw err;
  }
}

router.get('/:channelId/videos', async (req, res) => {
  const { channelId } = req.params;
  // YouTube channel IDs are "UC" + 22 url-safe chars; validate defensively.
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(channelId)) {
    return res.status(400).json({ error: 'invalid_channel', videos: [] });
  }

  try {
    const { videos, cached, stale } = await getChannelVideos(channelId);
    return res.json({ videos, ...(cached ? { cached: true } : {}), ...(stale ? { stale: true } : {}) });
  } catch (err) {
    return res.status(502).json({ error: 'rss_unavailable', videos: [] });
  }
});

/**
 * Feed-shaped rows across the whole partner roster, newest first — the
 * adapter POST /api/social/feed fans out to for platform id 'creators' (see
 * routes/social.js), and GET /feed below calls directly for standalone use.
 *
 * A channel that fails (rate-limited, no videos, network error) is dropped
 * rather than failing the whole call — ten sources fanning out means one bad
 * channel must not blank the other nine, same reasoning as fetchReddit's
 * per-host tolerance in social.js.
 *
 * `query`, when given, filters by title/channel name rather than searching
 * anything upstream — the roster is small and curated, not indexed.
 */
// ── ONE CHANNEL MUST NOT OWN THE FEED ───────────────────────────────────────
// A plain newest-first sort let whichever partner uploads most fill every top
// slot. Instead: each channel's own videos stay newest-first, and the feed
// takes ONE from each channel per round, in a shuffled channel order. Every
// channel gets the same share of the top of the feed, and which one leads
// changes.
//
// The shuffle is SEEDED BY THE HOUR, not random per request: the feed pages
// by offset, so page 2 has to be cut from the same order page 1 was, or a
// scroll would repeat and skip videos. A new order every hour keeps it moving.
function seededRandom(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function spreadByChannel(items, seed = Math.floor(Date.now() / 3600000)) {
  const byChannel = new Map();
  for (const it of items) {
    if (!byChannel.has(it.author)) byChannel.set(it.author, []);
    byChannel.get(it.author).push(it);
  }
  const lanes = [...byChannel.values()].map((list) => list.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0)));
  const rand = seededRandom(seed);
  const out = [];
  for (let round = 0; lanes.some((l) => l.length > round); round += 1) {
    const order = lanes.filter((l) => l.length > round).map((l) => [rand(), l]).sort((a, b) => a[0] - b[0]);
    for (const [, l] of order) out.push(l[round]);
  }
  return out;
}

// `creatorSlug`, when it names a roster member, isolates that one creator:
// only their channel is fetched, so the feed is entirely theirs and pages
// properly. An unknown slug falls back to the whole roster rather than an
// empty feed. `cat:<category>` isolates every creator tagged with it (the
// Feed's Reactions / Spirituality / Science / Comedy rows).
// Date presets for the Creators "when" filter. Anything else means "any time".
const SINCE_MS = { hour: 36e5, day: 864e5, week: 7 * 864e5, month: 30 * 864e5, year: 365 * 864e5 };

async function fetchCreatorsFeed(query, limit = 20, cursor, creatorSlug, kind = 'all', since = 'any', order = 'mix') {
  const window = SINCE_MS[since] || 0;
  const cutoff = window ? Date.now() - window : 0;
  const want = String(creatorSlug || '');
  const only = want.startsWith('cat:')
    ? roster.filter((c) => c.categories?.includes(want.slice(4)))
    : roster.filter((c) => c.slug === want);
  const settled = await Promise.allSettled(
    (only.length ? only : roster).map((c) => getChannelVideos(c.channelId).then((r) => ({ creator: c, videos: r.videos }))),
  );

  let items = [];
  for (const r of settled) {
    if (r.status !== 'fulfilled') continue;
    const { creator, videos } = r.value;
    for (const v of videos) {
      if (!matchesKind(v, kind)) continue;
      // A video with no known date can't be shown to be inside the range.
      if (cutoff && !(Date.parse(v.published) >= cutoff)) continue;
      items.push({
        id: v.url,
        platform: 'Truegle Creators',
        title: v.title || creator.name,
        url: v.url,
        permalink: v.url,
        snippet: null,
        author: creator.name,
        subreddit: null,
        date: v.published || null,
        // NULL, not 0 — a search result and an RSS entry both carry no vote
        // count, and 0 would claim one that was actually never measured.
        score: null,
        comments: null,
        thumbnail: v.thumbnail || null,
        flair: null,
        isShort: v.short === true,
      });
    }
  }

  if (query) {
    const q = String(query).toLowerCase();
    items = items.filter((it) => it.title.toLowerCase().includes(q) || it.author.toLowerCase().includes(q));
  }
  // 'newest' / 'oldest' sort by date (undated videos last). A date range with no
  // order chosen reads as a timeline, newest first. Otherwise keep the mix that
  // spreads creators out so no one channel fills the page.
  const dir = order === 'oldest' ? 'oldest' : (order === 'newest' || cutoff ? 'newest' : null);
  const byDate = (a, b) => {
    const x = Date.parse(a.date); const y = Date.parse(b.date);
    if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) - Number.isNaN(y);
    return dir === 'oldest' ? x - y : y - x;
  };
  items = dir ? items.sort(byDate) : spreadByChannel(items);

  const offset = Number.isInteger(cursor) ? cursor : 0;
  const page = items.slice(offset, offset + limit);
  return { items: page, next: offset + limit < items.length ? offset + limit : null };
}

/**
 * GET /api/creators/feed?query=&limit=&cursor=
 * → { items: [...], next } — the same shape fetchCreatorsFeed returns,
 * for standalone use outside the /api/social/feed aggregate.
 */
router.get('/feed', async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
  const rawCursor = parseInt(req.query.cursor, 10);
  const cursor = Number.isInteger(rawCursor) ? rawCursor : undefined;
  const result = await fetchCreatorsFeed(req.query.query || '', limit, cursor, req.query.creator, req.query.kind, req.query.since, req.query.order);
  res.json(result);
});

// GET /creators/:channelId/videos/all?pageToken=...&pages=1..10
// The channel's WHOLE uploads list, walked with pageToken until it is null.
// `pages` bundles up to 10 pages of 50 into one request, so a channel with
// thousands of uploads does not eat the visitor's request allowance.
// Answered from the database (services/ChannelCatalog), where tokens are
// `db-<offset>`. With no database it reads YouTube directly, caching a little
// in memory, and tokens are YouTube's own.
// Returns { videos: [], nextPageToken: "token" or null }
const pageCache = new Map(); // `${channelId}:${pageToken}` -> { at, result }
const PAGE_TTL_MS = 6 * 60 * 60 * 1000;
const PAGE_CACHE_MAX = 100; // fallback only: ~5k videos held at most

async function cachedUploadsPage(channelId, pageToken) {
  const key = `${channelId}:${pageToken}`;
  const hit = pageCache.get(key);
  if (hit && Date.now() - hit.at < PAGE_TTL_MS) return hit.result;
  const result = await fetchAllViaDataApi(channelId, pageToken);
  if (!result) return null;
  pageCache.delete(key);
  pageCache.set(key, { at: Date.now(), result });
  if (pageCache.size > PAGE_CACHE_MAX) pageCache.delete(pageCache.keys().next().value);
  return result;
}

router.get('/:channelId/videos/all', async (req, res) => {
  const { channelId } = req.params;
  const pageToken = String(req.query.pageToken || '');
  const pages = Math.min(Math.max(parseInt(req.query.pages, 10) || 1, 1), 10);

  if (!/^[A-Za-z0-9_-]{10,40}$/.test(channelId) || !/^[A-Za-z0-9_=-]{0,200}$/.test(pageToken)) {
    return res.status(400).json({ error: 'invalid_channel', videos: [] });
  }

  const stored = /^db-(\d{1,7})$/.exec(pageToken);
  if (stored || !pageToken) {
    try {
      const hit = await catalog.read(channelId, stored ? Number(stored[1]) : 0, pages * 50, fetchAllViaDataApi);
      if (hit?.unavailable) return res.json({ videos: [], unavailable: true });
      if (hit) {
        return res.json({ videos: hit.videos, nextPageToken: hit.nextOffset === null ? null : `db-${hit.nextOffset}` });
      }
      // The database went away mid-walk: its offsets mean nothing to YouTube.
      if (stored) return res.status(502).json({ error: 'fetch_failed', videos: [] });
    } catch (err) {
      logger.warn('Creator all-videos fetch failed:', { channelId, error: err.message });
      return res.status(502).json({ error: 'fetch_failed', videos: [] });
    }
  }

  const videos = [];
  let next = pageToken;
  try {
    for (let i = 0; i < pages; i += 1) {
      const result = await cachedUploadsPage(channelId, next);
      // No key set — TODO: add RSS paging if this matters
      if (!result) return res.json({ videos: [], unavailable: true });
      videos.push(...result.videos);
      next = result.nextPageToken;
      if (!next) break;
    }
  } catch (err) {
    logger.warn('Creator all-videos fetch failed:', { channelId, error: err.message });
    // Hand back what was read, with the token that failed, so it can be retried.
    if (!videos.length) return res.status(502).json({ error: 'fetch_failed', videos: [] });
  }
  return res.json({ videos, nextPageToken: next || null });
});

/*
 * A WHOLE PLAYLIST, from its URL.
 *
 * "YT playlist upload via URL (captures all available links and embeds into
 * users saved lists)" — so the deliverable is EVERY video it will give us, not
 * the first page, and the reply has to be honest about which of those it got.
 *
 * TWO PATHS, and the difference matters enough to report it:
 *
 *   Data API (needs YOUTUBE_API_KEY) — playlistItems, paged, 50 at a time at
 *   1 quota unit per call. A 500-video playlist costs 10 units of a 10,000/day
 *   allowance, which is nothing. This is the only path that returns the whole
 *   thing.
 *
 *   RSS (keyless, always available) — youtube.com/feeds/videos.xml?playlist_id
 *   returns the most recent ~15 entries and there is no page parameter. It is
 *   a real answer for a short playlist and a PARTIAL one for a long list, so
 *   the reply says `complete: false` and the UI says so too. Silently importing
 *   15 of someone's 200 saved videos and calling it done would be the worst
 *   outcome here — they would only find out later, by missing something.
 */
const PLAYLIST_PAGES = 10;      // 10 * 50 = 500 videos, 10 quota units
const PLAYLIST_CAP = 500;

/**
 * The playlist id inside whatever the user pasted.
 *
 * Accepts a full watch/playlist URL, a bare id, or a share link. Rejects a
 * channel-uploads pseudo-id ("UU…") only in the sense that it does not need
 * special handling — the API treats it as an ordinary playlist, which is
 * exactly what it is.
 */
function playlistIdFrom(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  // A bare id, pasted on its own.
  if (/^[A-Za-z0-9_-]{12,64}$/.test(raw) && !raw.includes('.')) return raw;
  try {
    const u = new URL(raw);
    if (!/(^|\.)youtube\.com$|(^|\.)youtu\.be$/i.test(u.hostname)) return null;
    const id = u.searchParams.get('list');
    return id && /^[A-Za-z0-9_-]{12,64}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

async function playlistViaDataApi(playlistId) {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return null;
  const out = [];
  let pageToken = '';
  for (let i = 0; i < PLAYLIST_PAGES; i += 1) {
    const url = 'https://www.googleapis.com/youtube/v3/playlistItems'
      + `?part=snippet&maxResults=50&playlistId=${encodeURIComponent(playlistId)}`
      + `&key=${key}${pageToken ? `&pageToken=${pageToken}` : ''}`;
    const r = await fetch(url);
    if (!r.ok) {
      // A 404 is a private or deleted playlist, which is a real answer rather
      // than a fault — say so instead of falling through to RSS, which would
      // fail the same way a second time and report the wrong reason.
      if (r.status === 404) throw Object.assign(new Error('playlist_not_found'), { status: 404 });
      throw new Error(`DataAPI ${r.status}`);
    }
    const j = await r.json();
    for (const it of j.items || []) {
      const sn = it.snippet || {};
      const videoId = sn.resourceId?.videoId;
      // Private and deleted entries stay in a playlist as placeholders with no
      // usable id. Skipping them is why the count we report can be lower than
      // the playlist's own — which is correct, and better than importing rows
      // that will never play.
      if (!videoId) continue;
      out.push({
        videoId,
        title: sn.title || '',
        published: sn.publishedAt || null,
        thumbnail: sn.thumbnails?.high?.url || sn.thumbnails?.medium?.url
          || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        channel: sn.videoOwnerChannelTitle || sn.channelTitle || null,
        url: `https://www.youtube.com/watch?v=${videoId}`,
      });
      if (out.length >= PLAYLIST_CAP) return { videos: out, complete: !j.nextPageToken };
    }
    pageToken = j.nextPageToken || '';
    if (!pageToken) return { videos: out, complete: true };
  }
  return { videos: out, complete: false };
}

// THE KEYLESS FULL LIST. RSS hands back ~15 videos, so a 200-track playlist
// "played" its first fifteen and stopped — and the Data API is often down or
// out of quota. Invidious serves a playlist 100 at a time with no key, so it
// sits between the two: Data API → Invidious → RSS.
const INVIDIOUS_PLAYLIST_PAGES = 5;      // 5 * 100 = the 500-video cap
async function playlistViaInvidious(playlistId) {
  const out = [];
  let total = 0;
  for (let page = 1; page <= INVIDIOUS_PLAYLIST_PAGES; page += 1) {
    const hit = await gateway.fromPool(
      `/api/v1/playlists/${encodeURIComponent(playlistId)}?page=${page}`,
      { accept: (d) => Array.isArray(d?.videos) && d.videos.length > 0 },
    );
    if (!hit) break;
    total = Number(hit.data.videoCount) || total;
    for (const v of hit.data.videos) {
      if (!v?.videoId) continue;          // private / deleted placeholders
      const thumb = Array.isArray(v.videoThumbnails)
        ? (v.videoThumbnails.find((t) => t.quality === 'high') || v.videoThumbnails[0])?.url
        : null;
      out.push({
        videoId: v.videoId,
        title: v.title || '',
        published: null,
        thumbnail: thumb && !thumb.startsWith('//') ? thumb : `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
        channel: v.author || null,
        url: `https://www.youtube.com/watch?v=${v.videoId}`,
      });
    }
    if (hit.data.videos.length < 100 || out.length >= PLAYLIST_CAP) break;
  }
  if (!out.length) return null;
  return { videos: out.slice(0, PLAYLIST_CAP), complete: !total || out.length >= total || out.length < 100 };
}

async function playlistViaRss(playlistId) {
  const r = await fetch(
    `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`,
    { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TruegleSearch/1.0)' } },
  );
  if (!r.ok) throw new Error(`RSS ${r.status}`);
  const videos = parseFeed(await r.text());
  // The feed carries no total, so "complete" is a claim we cannot make. It is
  // reported false whenever the feed came back full, because a full page is
  // exactly what a truncated one looks like.
  return { videos, complete: videos.length < 15 };
}

/**
 * GET /api/creators/playlist?url=<playlist url or id>
 * → { playlistId, videos: [...], complete: bool, source: 'api'|'rss' }
 */
router.get('/playlist', async (req, res) => {
  const playlistId = playlistIdFrom(req.query.url);
  if (!playlistId) {
    return res.status(400).json({ error: 'bad_playlist', videos: [] });
  }

  const cacheKey = `pl:${playlistId}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < TTL_MS) {
    return res.json({ playlistId, ...hit.payload, cached: true });
  }

  try {
    let payload = null;
    try {
      const viaApi = await playlistViaDataApi(playlistId);
      if (viaApi) payload = { ...viaApi, source: 'api' };
    } catch (e) {
      if (e.status === 404) {
        return res.status(404).json({ error: 'playlist_not_found', videos: [] });
      }
      logger.warn('Playlist Data API failed, trying RSS:', { playlistId, error: e.message });
    }
    if (!payload || payload.videos.length === 0) {
      try {
        const viaPool = await playlistViaInvidious(playlistId);
        if (viaPool) payload = { ...viaPool, source: 'invidious' };
      } catch (e) {
        logger.warn('Playlist Invidious failed, trying RSS:', { playlistId, error: e.message });
      }
    }
    if (!payload || payload.videos.length === 0) {
      payload = { ...(await playlistViaRss(playlistId)), source: 'rss' };
    }
    cache.set(cacheKey, { at: Date.now(), payload });
    // EVERY video in an imported playlist joins the platform pool, played or
    // not — the pool is what a new visitor's "Up next" is drawn from, and it
    // only ever grew from tracks somebody sat through. Fire and forget: the
    // import must not wait on, or fail because of, the pool. Titles and ids
    // come from the platform fetch above, never from the browser.
    MediaService.index(payload.videos).catch(() => {});
    return res.json({ playlistId, ...payload });
  } catch (err) {
    logger.warn('Playlist fetch failed:', { playlistId, error: err.message });
    return res.status(502).json({ error: 'playlist_unavailable', videos: [] });
  }
});

// The browser UA (and the consent cookie, and the optional proxy agent) moved
// into YouTubeGateway with the requests that needed them.

// Fetch recent channel videos: 12 results, no paging. Used by the recent
// uploads on a creator page, and as the fallback when paging isn't requested.
async function fetchViaDataApi(channelId) {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return null;
  const uploads = `UU${channelId.slice(2)}`;
  const url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=12&playlistId=${uploads}&key=${key}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`DataAPI ${r.status}`);
  const j = await r.json();
  return (j.items || []).map((it) => {
    const s = it.snippet || {};
    const videoId = s.resourceId?.videoId;
    if (!videoId) return null;
    const thumb =
      s.thumbnails?.high?.url || s.thumbnails?.medium?.url ||
      `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    return {
      videoId,
      title: s.title || '',
      published: s.publishedAt || null,
      thumbnail: thumb,
      url: `https://www.youtube.com/watch?v=${videoId}`,
    };
  }).filter(Boolean);
}

// Fetch ALL channel videos with paging support. Like playlistViaDataApi but for
// a channel's uploads. 50 at a time, 10 pages = 500 cap. Used by /creators/:channelId/videos/all.
async function fetchAllViaDataApi(channelId, pageToken = '') {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return null;
  const uploads = `UU${channelId.slice(2)}`;
  const url = 'https://www.googleapis.com/youtube/v3/playlistItems'
    + `?part=snippet&maxResults=50&playlistId=${encodeURIComponent(uploads)}`
    + `&key=${key}${pageToken ? `&pageToken=${pageToken}` : ''}`;
  const r = await fetch(url);
  if (!r.ok) throw Object.assign(new Error(`DataAPI ${r.status}`), { status: r.status });
  const j = await r.json();
  const videos = (j.items || []).map((it) => {
    const s = it.snippet || {};
    const videoId = s.resourceId?.videoId;
    if (!videoId) return null;
    const thumb =
      s.thumbnails?.high?.url || s.thumbnails?.medium?.url ||
      `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    return {
      videoId,
      title: s.title || '',
      published: s.publishedAt || null,
      thumbnail: thumb,
      url: `https://www.youtube.com/watch?v=${videoId}`,
    };
  }).filter(Boolean);
  return { videos, nextPageToken: j.nextPageToken || null };
}

// channels.list?forHandle — 1 quota unit. Returns null with no key set, so
// the caller falls back to reading the channel page.
async function resolveViaDataApi(handle) {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return null;
  try {
    const url = `https://www.googleapis.com/youtube/v3/channels?part=id&forHandle=${encodeURIComponent(`@${handle}`)}&key=${key}`;
    const r = await fetch(url);
    if (!r.ok) return null;
    const j = await r.json();
    const id = j.items?.[0]?.id;
    return /^UC[A-Za-z0-9_-]{20,30}$/.test(id || '') ? id : null;
  } catch {
    return null;
  }
}

/*
 * YouTube search, for when the web index can't answer a "find me this video"
 * question — which is most of the time, since it indexes pages about videos
 * rather than the videos themselves.
 *
 * QUOTA IS THE CONSTRAINT, not the code: search.list costs 100 units against a
 * 10,000/day free allowance, i.e. ~100 searches a day for the whole site. So
 * this is NOT the front door — the frontend calls it only when its normal
 * search comes back with nothing playable — and every query is cached for an
 * hour so a repeated search costs nothing.
 */
const searchCache = new Map(); // q -> { at, videos }
const SEARCH_TTL_MS = 60 * 60 * 1000;

router.get('/search', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 120);
  if (q.length < 2) return res.status(400).json({ error: 'bad_query', videos: [] });

  const cached = searchCache.get(q.toLowerCase());
  if (cached && Date.now() - cached.at < SEARCH_TTL_MS) {
    return res.json({ videos: cached.videos, cached: true });
  }

  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return res.json({ videos: [], unavailable: true });

  try {
    const url = 'https://www.googleapis.com/youtube/v3/search'
      + `?part=snippet&type=video&maxResults=12&q=${encodeURIComponent(q)}&key=${key}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`search ${r.status}`);
    const j = await r.json();
    const videos = (j.items || []).map((it) => {
      const id = it.id?.videoId;
      const sn = it.snippet || {};
      if (!id) return null;
      return {
        videoId: id,
        title: sn.title || '',
        channel: sn.channelTitle || '',
        published: sn.publishedAt || null,
        thumbnail: sn.thumbnails?.high?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        url: `https://www.youtube.com/watch?v=${id}`,
      };
    }).filter(Boolean);
    searchCache.set(q.toLowerCase(), { at: Date.now(), videos });
    return res.json({ videos });
  } catch (err) {
    logger.warn('YouTube search failed:', { q, error: err.message });
    // Quota exhaustion lands here too; an empty list degrades to the web
    // results the caller already has.
    return res.json({ videos: [], unavailable: true });
  }
});

/**
 * Uploads without a key. Direct RSS first — it is tolerant and cheap — and the
 * rotating Invidious pool underneath it, so a captcha on our IP costs a
 * different front-end's IP instead of an empty creator page.
 */
async function fetchViaRss(channelId) {
  const hit = await gateway.channelUploads(channelId);
  if (!hit) throw new Error('RSS unavailable and no front-end answered');
  if (hit.kind === 'rss') return parseFeed(hit.data).slice(0, 12);

  // Invidious shape → the same {videoId,title,published,thumbnail,url} the RSS
  // parser produces, so callers and the cache never learn which path answered.
  return hit.data.slice(0, 12).map((v) => ({
    videoId: v.videoId,
    title: v.title || '',
    published: v.published ? new Date(v.published * 1000).toISOString() : null,
    thumbnail: (Array.isArray(v.videoThumbnails) && v.videoThumbnails[0]?.url)
      || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
    url: `https://www.youtube.com/watch?v=${v.videoId}`,
  })).filter((v) => v.videoId);
}

/*
 * Referral attribution for the featured-creator rotation. A visit tagged to a
 * creator (either ?ref=<code> on any page, or a visit to their /creator page)
 * increments that code's daily counter. Fails soft — if the table isn't there
 * yet (migration 016 not run) or the DB is down, the frontend just falls back
 * to the static featured pick.
 */
router.post('/ref/:code', async (req, res) => {
  const { code } = req.params;
  if (!/^[a-z0-9-]{2,40}$/.test(code)) return res.status(400).json({ ok: false });
  try {
    await query(
      `INSERT INTO creator_ref_daily (ref_code, day, hits)
       VALUES ($1, CURRENT_DATE, 1)
       ON CONFLICT (ref_code, day)
       DO UPDATE SET hits = creator_ref_daily.hits + 1`,
      [code]
    );
    res.json({ ok: true });
  } catch (err) {
    logger.warn('creator ref record failed:', { code, error: err.message });
    res.json({ ok: false }); // non-fatal
  }
});

// The current featured creator = most attributed traffic over the last 7 days.
router.get('/featured', async (_req, res) => {
  try {
    const { rows } = await query(
      `SELECT ref_code FROM creator_ref_daily
       WHERE day >= CURRENT_DATE - INTERVAL '6 days'
       GROUP BY ref_code
       ORDER BY SUM(hits) DESC
       LIMIT 1`
    );
    res.json({ refCode: rows[0]?.ref_code || null });
  } catch (err) {
    logger.warn('creator featured lookup failed:', { error: err.message });
    res.json({ refCode: null }); // frontend falls back to static featured
  }
});

function parseFeed(xml) {
  return xml.split('<entry>').slice(1).map((e) => {
    const videoId = (e.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1];
    if (!videoId) return null;
    const title = decode((e.match(/<title>([^<]*)<\/title>/) || [])[1] || '');
    const published = (e.match(/<published>([^<]+)<\/published>/) || [])[1] || null;
    const thumbnail =
      (e.match(/<media:thumbnail\s+url="([^"]+)"/) || [])[1] ||
      `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    return {
      videoId,
      title,
      published,
      thumbnail,
      url: `https://www.youtube.com/watch?v=${videoId}`,
    };
  }).filter(Boolean);
}

function decode(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

// ── PLAYLIST SEARCH (the Tube "Lists" chip) ─────────────────────────────────
// Finds PLAYLISTS, not videos. Every row carries a real `playlistUrl`, which
// the player turns into tracks through GET /playlist above (Play All), so a
// tapped result plays instead of landing on YouTube's playlist embed (which
// shows "This video is unavailable" here).
//
//   1. Invidious search (type=playlist) — keyless, first.
//   2. The YouTube Data API, when a key works.
//   3. Our own SearXNG, keeping only links that carry a playlist id.
// Cached an hour. Every rung fails soft; total failure is an empty list.
const plSearchCache = new Map();
const plRow = (id, title, channel, count, thumbnail) => ({
  playlistId: id,
  title: title || 'YouTube playlist',
  channel: channel || null,
  count: Number.isFinite(Number(count)) && Number(count) > 0 ? Number(count) : null,
  thumbnail: thumbnail || null,
  url: `https://www.youtube.com/playlist?list=${id}`,
});

async function playlistSearch(q) {
  // Returns { rows, unavailable }. `unavailable` is true only when a source
  // FAILED and nothing answered — a search that ran and found no playlists is
  // not unavailable. The page needs to tell those apart: "no playlists match"
  // and "playlist search is down" are different things to say to the visitor.
  const enc = encodeURIComponent(q);
  let failed = false;
  try {
    const hit = await gateway.fromPool(`/api/v1/search?type=playlist&q=${enc}`, {
      accept: (d) => Array.isArray(d) && d.some((x) => x?.type === 'playlist' && x.playlistId),
    });
    if (hit) {
      const rows = hit.data.filter((x) => x?.type === 'playlist' && /^[A-Za-z0-9_-]{12,64}$/.test(x.playlistId || ''))
        .map((x) => {
          const t = x.playlistThumbnail || x.videos?.[0]?.videoThumbnails?.[0]?.url || null;
          return plRow(x.playlistId, x.title, x.author, x.videoCount, t && !t.startsWith('//') ? t : null);
        });
      if (rows.length) return { rows, unavailable: false };
    } else {
      failed = true; // no healthy instance answered
    }
  } catch { failed = true; }

  const key = process.env.YOUTUBE_API_KEY;
  if (key) {
    try {
      const r = await fetch('https://www.googleapis.com/youtube/v3/search'
        + `?part=snippet&type=playlist&maxResults=12&q=${enc}&key=${key}`);
      if (!r.ok) {
        // Quota exhausted, key restricted, or the call refused: say so in the log
        // instead of looking like an empty result.
        logger.warn('Playlist search: Data API refused', { status: r.status });
        failed = true;
      } else {
        const j = await r.json();
        const rows = (j.items || []).map((it) => (it.id?.playlistId
          ? plRow(it.id.playlistId, it.snippet?.title, it.snippet?.channelTitle, null,
            it.snippet?.thumbnails?.high?.url || it.snippet?.thumbnails?.medium?.url)
          : null)).filter(Boolean);
        // An OK answer with no playlists is a real "no matches", not a failure.
        return { rows, unavailable: false };
      }
    } catch { failed = true; }
  }

  try {
    const axios = require('axios');
    const config = require('../config/env');
    if (config.searxng && config.searxng.url) {
      // Domain-only site: — a path prefix is honoured by Google alone.
      const res = await axios.get(`${config.searxng.url}/search`, {
        params: { q: `site:youtube.com ${q} playlist`, format: 'json', categories: 'general' },
        headers: { 'ngrok-skip-browser-warning': 'true', 'User-Agent': 'TruegleSearch/1.0' },
        timeout: 5000,
      });
      const seen = new Set();
      const rows = [];
      for (const r of (res.data && res.data.results) || []) {
        const id = playlistIdFrom(r.url);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        rows.push(plRow(id, String(r.title || '').replace(/\s*-\s*YouTube\s*$/i, ''), null, null, r.thumbnail || r.img_src));
      }
      if (rows.length) return { rows, unavailable: false };
    }
  } catch { failed = true; }
  return { rows: [], unavailable: failed };
}

/** GET /api/creators/playlists/search?q= → { playlists: [{ playlistId, title, channel, count, thumbnail, url }] } */
router.get('/playlists/search', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 120);
  if (q.length < 2) return res.status(400).json({ error: 'bad_query', playlists: [] });
  const key = q.toLowerCase();
  const hit = plSearchCache.get(key);
  if (hit && Date.now() - hit.at < SEARCH_TTL_MS) return res.json({ playlists: hit.rows, cached: true });
  try {
    const { rows, unavailable } = await playlistSearch(q);
    if (rows.length) plSearchCache.set(key, { at: Date.now(), rows });
    return res.json({ playlists: rows, unavailable });
  } catch (e) {
    logger.warn('Playlist search failed:', { error: e.message });
    return res.json({ playlists: [] });
  }
});

// Attached to the router function so routes/social.js can call the fetch
// logic directly (no HTTP self-call) while GET /feed above stays the normal
// standalone entry point — same require, two ways in.
router.fetchCreatorsFeed = fetchCreatorsFeed;
router.playlistSearch = playlistSearch;
router.spreadByChannel = spreadByChannel;

module.exports = router;
