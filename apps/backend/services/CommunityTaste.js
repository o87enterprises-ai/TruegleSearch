/**
 * COMMUNITY TASTE (owner, 2026-12-24): everyone's 👍/👎 shapes the social feed.
 *
 * Reads the anonymous counters in media_signals (no user, session or IP) and,
 * on the SOCIAL lanes only:
 *   · moves liked posts, creators and topics up, disliked ones down;
 *   · leaves out a post or creator the community has clearly rejected
 *     (DROP_DOWNS or more 👎 AND DROP_RATIO 👎 for every 👍). This replaces
 *     "votes never hide" for the social feed only; nothing is hidden elsewhere,
 *     and votes that recover bring it straight back;
 *   · offers liked words as extra Vibes search seeds, so more of it is fetched.
 *
 * One address counts once per video, page or channel a day (services/VoteGuard.js).
 * Seed words come only from titles Truegle fetched itself (video_index), never
 * from the title a browser sent with its vote.
 *
 * The table is read at most once per TTL: the free database bills awake time.
 */
const { query } = require('../db/connection');
const { blockedReason, VIBE_PLATFORMS } = require('./VibeFilter');
const logger = require('../utils/logger');

const TTL_MS = 30 * 60 * 1000;
const DROP_DOWNS = 5;
const DROP_RATIO = 3;
const SEED_MIN_VIDEOS = 3; // one video's title can never become a search seed
const WAIT_MS = 2000; // a sleeping database must not stall the feed
const STOP = new Set(('the and for with from this that you your are was his her they them out not but all get '
  + 'got how why who what when new official video audio lyrics full feat featuring live episode part '
  + 'watch free its just like has have will can one more').split(' '));

const words = (t) => [...new Set(String(t || '').toLowerCase().replace(/[^a-z0-9\s]+/g, ' ')
  .split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w)))].slice(0, 12);
const add = (map, k, r) => {
  if (!k) return;
  const v = map.get(k) || { ups: 0, downs: 0, videos: 0 };
  map.set(k, { ups: v.ups + r.ups, downs: v.downs + r.downs, videos: v.videos + 1 });
};
const net = (v) => (v ? Math.max(-10, Math.min(10, v.ups - v.downs)) : 0);
const rejected = (v) => !!v && v.downs >= DROP_DOWNS && v.downs >= DROP_RATIO * v.ups;

function build(rows, trusted = new Map()) {
  const urls = new Map(); const channels = new Map(); const topics = new Map(); const liked = new Map();
  for (const row of rows) {
    const r = { ups: Number(row.ups) || 0, downs: Number(row.downs) || 0 };
    add(urls, row.page_url, r);
    add(channels, String(row.channel || '').toLowerCase(), r);
    words(row.title).forEach((w) => add(topics, w, r));
    words(trusted.get(row.media_key)).forEach((w) => add(liked, w, r));
  }
  const seeds = [...liked]
    .filter(([w, v]) => v.videos >= SEED_MIN_VIDEOS && v.ups >= SEED_MIN_VIDEOS && v.ups > v.downs * 2
      && !blockedReason({ title: w }))
    .sort((a, b) => net(b[1]) - net(a[1]))
    .slice(0, 3)
    .map(([w]) => w);
  return { urls, channels, topics, seeds };
}

let cached = { at: 0, taste: build([]) };

async function load(now = Date.now()) {
  if (now - cached.at < TTL_MS) return cached.taste;
  cached.at = now; // set first: a failing database is asked once per TTL, not per request
  let timer;
  // A slow answer still lands in the cache; this request just does not wait for it.
  await Promise.race([refresh(), new Promise((done) => { timer = setTimeout(done, WAIT_MS); })]);
  clearTimeout(timer);
  return cached.taste;
}

async function refresh() {
  try {
    const { rows } = await query(
      `SELECT media_key, page_url, channel, title, ups, downs FROM media_signals
        WHERE ups > 0 OR downs > 0 ORDER BY updated_at DESC LIMIT 5000`,
    );
    cached.taste = build(rows, await indexedTitles(rows.filter((r) => Number(r.ups) > 0).map((r) => r.media_key)));
  } catch (err) {
    logger.warn('Community taste unavailable', { error: err && err.message });
  }
}

/** Titles from the video index; no index means no seeds, and ranking still works. */
async function indexedTitles(keys) {
  if (!keys.length) return new Map();
  try {
    const { rows } = await query('SELECT media_key, title FROM video_index WHERE media_key = ANY($1)', [keys]);
    return new Map(rows.map((r) => [r.media_key, r.title]));
  } catch (err) {
    logger.warn('Community seeds unavailable', { error: err && err.message });
    return new Map();
  }
}

const channelOf = (p) => String(p.author || '').toLowerCase();
function score(p, t) {
  const ws = words(p.title);
  const topic = ws.length ? ws.reduce((s, w) => s + net(t.topics.get(w)), 0) / Math.sqrt(ws.length) : 0;
  return 2 * net(t.urls.get(p.url)) + net(t.channels.get(channelOf(p))) + topic / 4;
}

function rankList(list, t) {
  return list
    .filter((p) => !VIBE_PLATFORMS.has(p.platform)
      || !(rejected(t.urls.get(p.url)) || rejected(t.channels.get(channelOf(p)))))
    .map((p) => ({ p, s: VIBE_PLATFORMS.has(p.platform) ? score(p, t) : 0 }))
    .sort((a, b) => b.s - a.s) // stable: unvoted posts keep their order
    .map((x) => x.p);
}

/** A new payload with the community's taste applied. Never mutates its input. */
function apply(payload, t) {
  if (!payload || typeof payload !== 'object' || !(t.urls.size || t.channels.size)) return payload;
  const platforms = {};
  for (const [lane, list] of Object.entries(payload.platforms || {})) {
    platforms[lane] = VIBE_PLATFORMS.has(lane) && Array.isArray(list) ? rankList(list, t) : list;
  }
  const results = Array.isArray(payload.results) ? rankList(payload.results, t) : payload.results;
  return { ...payload, results, platforms };
}

module.exports = { load, apply, build, TTL_MS };
