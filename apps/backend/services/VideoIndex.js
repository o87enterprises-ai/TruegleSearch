/**
 * VideoIndex — Truegle's own title/channel index of videos it has seen
 * (migration 030). Anonymous: it stores videos, never who searched or watched.
 * Nothing here throws; search and playback must not depend on it.
 */
const { query } = require('../db/connection');
const logger = require('../utils/logger');
const OembedService = require('./OembedService');
const { isExplicitRow } = require('../utils/explicitTitle');

const MAX_ROWS = 500000; // ~180 MB of Neon's 1 GB at 359 B/row
const BATCH_MAX = 200;
const THIN = 5; // fewer fresh results than this and the index tops them up
const FILL_MAX = 20;
const PRUNE_EVERY_MS = 24 * 60 * 60 * 1000;
const API = 1;

// Only platforms whose watch URL can be rebuilt from the id alone.
const PLATFORMS = {
  youtube: {
    name: 'YouTube',
    domain: 'youtube.com',
    id: /^[\w-]{11}$/,
    url: (id) => `https://www.youtube.com/watch?v=${id}`,
    poster: (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  },
  vimeo: {
    name: 'Vimeo',
    domain: 'vimeo.com',
    id: /^\d{5,12}$/,
    url: (id) => `https://vimeo.com/${id}`,
    poster: () => null,
  },
  dailymotion: {
    name: 'Dailymotion',
    domain: 'dailymotion.com',
    id: /^[a-z0-9]{5,12}$/i,
    url: (id) => `https://www.dailymotion.com/video/${id}`,
    poster: (id) => `https://www.dailymotion.com/thumbnail/video/${id}`,
  },
};

/** `platform:id` for a watch or embed URL, or null. */
function keyFromUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const is = (base) => host === base || host.endsWith(`.${base}`);
  const path = u.pathname;
  let platform = null;
  let id = null;
  if (host === 'youtu.be') {
    platform = 'youtube';
    [id] = path.slice(1).split('/');
  } else if (is('youtube.com') || is('youtube-nocookie.com')) {
    platform = 'youtube';
    id = path === '/watch' ? u.searchParams.get('v') : /^\/(?:shorts|embed|live)\/([^/]+)/.exec(path)?.[1];
  } else if (is('vimeo.com')) {
    platform = 'vimeo';
    id = /^\/(?:video\/)?(\d+)/.exec(path)?.[1];
  } else if (host === 'dai.ly') {
    platform = 'dailymotion';
    [id] = path.slice(1).split('/');
  } else if (is('dailymotion.com')) {
    platform = 'dailymotion';
    id = /^\/(?:embed\/)?video\/([a-z0-9]+)/i.exec(path)?.[1];
  }
  return platform && id && PLATFORMS[platform].id.test(id) ? `${platform}:${id}` : null;
}

const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '') || null;

function toRows(results) {
  const rows = new Map(); // one row per key: ON CONFLICT cannot touch a row twice
  for (const r of Array.isArray(results) ? results : []) {
    const key = keyFromUrl(r?.url);
    if (!key) continue;
    const title = clean(String(r.title || '').replace(/\s+-\s+(YouTube|Dailymotion|Vimeo)$/i, ''), 200);
    if (!title) continue;
    const channel = clean(r.channel, 120);
    if (isExplicitRow({ title, channel, url: r.url })) continue;
    if (rows.get(key)?.channel) continue;
    rows.set(key, { key, title, channel, source: r.source === 'youtube' ? API : 0 });
  }
  return [...rows.values()].slice(0, BATCH_MAX);
}

let prunedAt = 0;

/** Expired API rows go first; over the cap, the oldest never-played rows go. */
async function prune() {
  await query('DELETE FROM video_index WHERE source = 1 AND fetched_at < CURRENT_DATE - 30');
  await query(
    `DELETE FROM video_index WHERE media_key IN (
       SELECT v.media_key FROM video_index v
         LEFT JOIN media_signals s ON s.media_key = v.media_key
        ORDER BY (COALESCE(s.plays, 0) > 0), v.fetched_at
        LIMIT GREATEST((SELECT COUNT(*) FROM video_index) - $1, 0))`,
    [MAX_ROWS],
  );
}

/** Remember every video among these search results. Returns how many were offered. */
async function add(results) {
  const rows = toRows(results);
  if (!rows.length) return 0;
  try {
    // A fresh API row is only overwritten by API data, so a title's origin (and
    // therefore its expiry) stays true. Same-day repeats write nothing.
    await query(
      `INSERT INTO video_index (media_key, title, channel, source)
       SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::smallint[])
       ON CONFLICT (media_key) DO UPDATE SET
         title      = EXCLUDED.title,
         channel    = CASE WHEN video_index.source = 1 AND EXCLUDED.source = 0 THEN EXCLUDED.channel
                           ELSE COALESCE(EXCLUDED.channel, video_index.channel) END,
         source     = EXCLUDED.source,
         fetched_at = CURRENT_DATE
       WHERE (video_index.fetched_at < CURRENT_DATE
              OR (video_index.channel IS NULL AND EXCLUDED.channel IS NOT NULL))
         AND (EXCLUDED.source = 1 OR video_index.source = 0
              OR video_index.fetched_at < CURRENT_DATE - 30)`,
      [rows.map((r) => r.key), rows.map((r) => r.title), rows.map((r) => r.channel), rows.map((r) => r.source)],
    );
    if (Date.now() - prunedAt > PRUNE_EVERY_MS) {
      prunedAt = Date.now();
      await prune();
    }
    return rows.length;
  } catch (err) {
    logger.warn('Video index write failed', { error: err && err.message });
    return 0;
  }
}

/**
 * A play of a video the index has not seen. The key comes from a browser, so the
 * title is asked of the platform itself and never taken from the request: nobody
 * can plant text in other people's search results.
 */
async function addPlayed(mediaKey) {
  const [platform, id] = String(mediaKey || '').split(':');
  const p = Object.hasOwn(PLATFORMS, platform) ? PLATFORMS[platform] : null;
  if (!p || !id || !p.id.test(id)) return 0;
  try {
    const { rows } = await query('SELECT 1 FROM video_index WHERE media_key = $1', [`${platform}:${id}`]);
    if (rows.length) return 0;
    const found = await OembedService.lookup(p.url(id));
    return found ? add([{ url: p.url(id), title: found.title, channel: found.author }]) : 0;
  } catch (err) {
    logger.warn('Video index play failed', { error: err && err.message });
    return 0;
  }
}

async function search(text, { platform = null, limit = FILL_MAX } = {}) {
  try {
    const { rows } = await query(
      `SELECT v.media_key, v.title, v.channel
         FROM video_index v
         LEFT JOIN media_signals s ON s.media_key = v.media_key
        WHERE to_tsvector('simple', v.title || ' ' || COALESCE(v.channel, ''))
              @@ websearch_to_tsquery('simple', $1)
          AND (v.source = 0 OR v.fetched_at >= CURRENT_DATE - 30)
          AND COALESCE(s.hidden, FALSE) = FALSE
          AND ($2::text IS NULL OR v.media_key LIKE $2 || ':%')
        ORDER BY COALESCE(s.plays, 0) DESC, v.fetched_at DESC
        LIMIT $3`,
      [text, platform, limit],
    );
    return rows.map(({ media_key: key, title, channel }) => {
      const [kind, id] = key.split(':');
      const p = PLATFORMS[kind];
      return {
        title,
        url: p.url(id),
        snippet: channel ? `${channel} on ${p.name}` : p.name,
        source: 'truegle-index',
        sourceName: p.name,
        channel,
        date: null,
        image: p.poster(id),
        favicon: null,
        domain: p.domain,
        category: 'videos',
        ...(kind === 'youtube' ? { videoId: id } : {}),
      };
    });
  } catch (err) {
    logger.warn('Video index search failed', { error: err && err.message });
    return [];
  }
}

/**
 * Rows to append to a Videos / Tube search: only on page one of a plain search,
 * and only when YouTube was out for this request or the results are thin. Fresh
 * results are never replaced or reordered.
 */
async function fill(text, filters, results, degraded = []) {
  if (filters.category !== 'videos' || Number(filters.page || 1) > 1) return [];
  // The index keeps no publish date, so it cannot honour a date filter or sort.
  if ((filters.dateRange && filters.dateRange !== 'any') || filters.sortBy === 'date') return [];

  const site = /(?:^|\s)site:(\S+)/i.exec(text)?.[1];
  const host = site?.toLowerCase().replace(/^www\./, '').replace(/\/.*$/, '');
  const platform = Object.keys(PLATFORMS).find((k) => PLATFORMS[k].domain === host) || null;
  if (site && !platform) return [];

  const have = new Set((results || []).map((r) => keyFromUrl(r?.url)).filter(Boolean));
  const wanted = platform || 'youtube';
  const count = [...have].filter((k) => k.startsWith(`${wanted}:`)).length;
  if (!degraded.includes('youtube') && count >= THIN) return [];

  const words = text.replace(/(^|\s)site:\S+/gi, ' ').trim();
  if (!words) return [];
  const rows = await search(words, { platform });
  return rows.filter((r) => !have.has(keyFromUrl(r.url))
    && (filters.safeSearch === 'off' || !isExplicitRow({ title: r.title, channel: r.channel, url: r.url })));
}

module.exports = { add, addPlayed, search, fill, keyFromUrl, prune };
