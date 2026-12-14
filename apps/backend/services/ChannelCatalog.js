/**
 * Creator channels' upload lists, kept in Postgres so a channel is read from
 * YouTube once and from our database after that.
 *
 * WHAT IS STORED: video id, title, publish date. Not the embed or thumbnail
 * URL — both are built from the id.
 *
 * WHAT STILL COSTS QUOTA (1 unit per 50 videos):
 *   - older videos nobody has reached yet (stored once reached),
 *   - one check for new uploads per channel every 6 hours, only if visited,
 *   - a rebuild every 30 days: YouTube's API policy does not allow keeping its
 *     data longer without refreshing, and it also drops deleted videos.
 *
 * FAIL-SOFT: `read` returns null when the database is unavailable, and the
 * route then reads YouTube directly.
 */
const CHECK_MS = 6 * 60 * 60 * 1000;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_FILL_PAGES = 12; // YouTube pages one request may add

const db = (...args) => require('../db/connection').query(...args);

let tables = null;
function ensureTables() {
  if (!tables) {
    tables = (async () => {
      await db(`CREATE TABLE IF NOT EXISTS channel_videos (
        channel_id TEXT NOT NULL, video_id TEXT NOT NULL, title TEXT NOT NULL,
        published TIMESTAMPTZ, PRIMARY KEY (channel_id, video_id))`);
      await db('CREATE INDEX IF NOT EXISTS channel_videos_newest ON channel_videos (channel_id, published DESC, video_id)');
      await db(`CREATE TABLE IF NOT EXISTS channel_catalog (
        channel_id TEXT PRIMARY KEY, next_token TEXT, built_at BIGINT NOT NULL, checked_at BIGINT NOT NULL)`);
    })().catch((e) => { tables = null; throw e; });
  }
  return tables;
}

/** Upsert one YouTube page; answers how many of its videos were new. */
async function save(channelId, videos) {
  const rows = videos.filter((v) => v.title !== 'Private video' && v.title !== 'Deleted video');
  if (!rows.length) return 0;
  const r = await db(
    `INSERT INTO channel_videos (channel_id, video_id, title, published)
     SELECT $1, * FROM unnest($2::text[], $3::text[], $4::timestamptz[])
     ON CONFLICT (channel_id, video_id) DO UPDATE SET title = EXCLUDED.title
     RETURNING (xmax = 0) AS inserted`,
    [channelId, rows.map((v) => v.videoId), rows.map((v) => v.title), rows.map((v) => v.published)],
  );
  return r.rows.filter((x) => x.inserted).length;
}

// `next_token`: a YouTube page token for the oldest videos not stored yet, or
// null once the whole channel is in.
const setState = (channelId, s) => db(
  `INSERT INTO channel_catalog (channel_id, next_token, built_at, checked_at) VALUES ($1, $2, $3, $4)
   ON CONFLICT (channel_id) DO UPDATE SET next_token = $2, built_at = $3, checked_at = $4`,
  [channelId, s.next, s.builtAt, s.checkedAt],
);

/**
 * Bring the stored list up to date and at least `need` long (or complete).
 * `fetchPage(channelId, token)` → { videos, nextPageToken }, or null (no key).
 */
async function fill(channelId, need, fetchPage, now) {
  const r = await db('SELECT next_token, built_at, checked_at FROM channel_catalog WHERE channel_id = $1', [channelId]);
  const row = r.rows[0];
  let state = row ? { next: row.next_token, builtAt: Number(row.built_at), checkedAt: Number(row.checked_at) } : null;

  if (state && now - state.builtAt > MAX_AGE_MS) {
    await db('DELETE FROM channel_videos WHERE channel_id = $1', [channelId]);
    await db('DELETE FROM channel_catalog WHERE channel_id = $1', [channelId]);
    state = null;
  }

  let pages = 0;
  try {
    if (!state) {
      const first = await fetchPage(channelId, '');
      if (!first) return { unavailable: true };
      await save(channelId, first.videos);
      state = { next: first.nextPageToken, builtAt: now, checkedAt: now };
      await setState(channelId, state);
      pages += 1;
    } else if (now - state.checkedAt > CHECK_MS) {
      // New uploads: read from the top until a page holds something we have.
      let token = '';
      do {
        const page = await fetchPage(channelId, token);
        if (!page) break;
        const added = await save(channelId, page.videos);
        pages += 1;
        token = added === page.videos.length ? page.nextPageToken : null;
      } while (token && pages < MAX_FILL_PAGES);
      state.checkedAt = now;
      await setState(channelId, state);
    }

    while (state.next && pages < MAX_FILL_PAGES) {
      const c = await db('SELECT count(*)::int AS n FROM channel_videos WHERE channel_id = $1', [channelId]);
      if (c.rows[0].n >= need) break;
      const page = await fetchPage(channelId, state.next);
      if (!page) break;
      await save(channelId, page.videos);
      state.next = page.nextPageToken;
      await setState(channelId, state);
      pages += 1;
    }
  } catch (err) {
    if (!err.youtube) throw err;
    // A saved token YouTube no longer accepts: start the walk again from the top.
    if (state && err.status === 400) await setState(channelId, { ...state, builtAt: 0 });
    // Out of quota or YouTube down: whatever is stored is still served.
    return { state, error: err };
  }
  return { state };
}

const inflight = new Map(); // channelId -> the fill in progress

/**
 * `limit` videos from `offset`, newest first.
 * @returns {Promise<null|{videos, nextOffset}|{unavailable:true}>} null = no database.
 * @throws when YouTube failed and nothing stored can answer.
 */
async function read(channelId, offset, limit, fetchPage, now = Date.now()) {
  // Tag YouTube failures so they are never mistaken for database ones.
  const tagged = (...a) => fetchPage(...a).catch((e) => { throw Object.assign(e, { youtube: true }); });
  let filled;
  let rows;
  try {
    await ensureTables();
    // One fill per channel at a time, so two visitors do not spend quota twice.
    const prior = inflight.get(channelId) || Promise.resolve();
    const run = prior.catch(() => {}).then(() => fill(channelId, offset + limit + 1, tagged, now));
    inflight.set(channelId, run);
    try { filled = await run; } finally { if (inflight.get(channelId) === run) inflight.delete(channelId); }
    if (filled.unavailable) return { unavailable: true };
    rows = (await db(
      `SELECT video_id, title, published FROM channel_videos WHERE channel_id = $1
       ORDER BY published DESC NULLS LAST, video_id LIMIT $2 OFFSET $3`,
      [channelId, limit + 1, offset],
    )).rows;
  } catch (err) {
    // A YouTube failure on the very first read is not a database problem.
    if (err.youtube) throw err;
    require('../utils/logger').warn('Channel catalog unavailable, reading YouTube directly:', { channelId, error: err.message });
    return null;
  }
  if (!rows.length && filled.error) throw filled.error;

  const videos = rows.slice(0, limit).map((r) => ({
    videoId: r.video_id,
    title: r.title,
    published: r.published ? new Date(r.published).toISOString() : null,
    thumbnail: `https://i.ytimg.com/vi/${r.video_id}/hqdefault.jpg`,
    url: `https://www.youtube.com/watch?v=${r.video_id}`,
  }));
  const more = rows.length > limit || !!filled.state?.next;
  return { videos, nextOffset: more ? offset + videos.length : null };
}

module.exports = { read, CHECK_MS, MAX_AGE_MS, __resetTables: () => { tables = null; } };
