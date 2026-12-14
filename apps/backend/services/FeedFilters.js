/**
 * The Feed's Sort By / Order / Date filter (owner, 2026-11-17) — the same three
 * controls as the mainstream search "Filters" bar, applied across EVERY platform
 * and category in the feed.
 *
 *   sortBy:    'relevance' (default: the feed's own mix) | 'date' | 'popularity' | 'viral'
 *   order:     'desc' | 'asc'   (newest / highest first, or the reverse)
 *   dateRange: 'any' | 'hour' | 'day' | 'week' | 'month' | 'year'
 *
 * POPULARITY is a post's `score`: likes, upvotes, points or stars, where the
 * platform shares one. The feed has NO view counts, so there is no "Views" sort;
 * a post with no score sorts last either way (never as if it had 0).
 *
 * VIRAL (owner, 2026-12-13: "only the most viral clips", both feeds, MIXED) is
 * popularity made fair across networks. A raw score cannot compare a Reddit
 * 40,000 with a Bluesky 300, so each post is ranked against the OTHER ranked
 * posts of its own platform in this response (a percentile), then shrunk by how
 * many it was ranked against — one lone number is thin evidence and must not
 * outrank a platform's genuine top post. Posts with a real score come first,
 * most viral first; posts with NO number (Instagram, TikTok, X, Facebook… are
 * read from public search, which has none) are never given one — they follow in
 * their original order. Each post is copied with `viral: true` (ranked) or
 * `viral: false` (no count) so the card can say which, honestly.
 *
 * Applied per request, AFTER the cache (like ContentLang.filterByLang), to each
 * list in a payload. Every lane is fetched and paged on its own cursor, so this
 * orders and trims the posts of one response, not the whole internet; only the
 * Creators lane (an in-memory list) is filtered before paging, via
 * creatorsParams(). A post with no usable date is dropped when a range is on:
 * it cannot be shown to fall inside it. Never mutates its input.
 */
const RANGE_MS = { hour: 36e5, day: 864e5, week: 7 * 864e5, month: 30 * 864e5, year: 365 * 864e5 };
const SORTS = ['relevance', 'date', 'popularity', 'viral'];

function normalize(raw) {
  const f = raw && typeof raw === 'object' ? raw : {};
  const sortBy = SORTS.includes(f.sortBy) ? f.sortBy : 'relevance';
  const dateRange = RANGE_MS[f.dateRange] ? f.dateRange : 'any';
  // Viral only runs one way: most viral first.
  const order = sortBy !== 'relevance' && sortBy !== 'viral' && f.order === 'asc' ? 'asc' : 'desc';
  return { sortBy, order, dateRange };
}

const isActive = (f) => f.sortBy !== 'relevance' || f.dateRange !== 'any';

const dateOf = (it) => { const t = Date.parse(it?.date); return Number.isNaN(t) ? null : t; };
const scoreOf = (it) => (typeof it?.score === 'number' && Number.isFinite(it.score) ? it.score : null);

const platformOf = (it) => String(it?.platform || it?.network || it?.source || '?').toLowerCase();
// Evidence weight: n ranked posts → n / (n + SHRINK). 20 posts ≈ 0.87, 1 post = 0.25.
const SHRINK = 3;

/** Ranked posts first by cross-platform percentile, then the unranked in order. */
function viralOrder(list) {
  const byPlatform = new Map();
  list.forEach((it, i) => {
    const sc = scoreOf(it);
    if (sc === null) return;
    const k = platformOf(it);
    if (!byPlatform.has(k)) byPlatform.set(k, []);
    byPlatform.get(k).push({ i, sc });
  });
  const strength = new Map(); // list index -> 0..1
  for (const rows of byPlatform.values()) {
    const n = rows.length;
    rows.sort((a, b) => b.sc - a.sc || a.i - b.i);
    rows.forEach((r, idx) => strength.set(r.i, (1 - (idx + 0.5) / n) * (n / (n + SHRINK))));
  }
  const ranked = []; const rest = [];
  list.forEach((it, i) => {
    if (strength.has(i)) ranked.push({ it: { ...it, viral: true }, i, v: strength.get(i), sc: scoreOf(it) });
    else rest.push({ ...it, viral: false });
  });
  ranked.sort((a, b) => b.v - a.v || b.sc - a.sc || a.i - b.i);
  return [...ranked.map((x) => x.it), ...rest];
}

function applyList(list, f, now) {
  if (!Array.isArray(list)) return list;
  let out = list;
  if (f.dateRange !== 'any') {
    const cutoff = now - RANGE_MS[f.dateRange];
    out = out.filter((it) => { const t = dateOf(it); return t !== null && t >= cutoff; });
  }
  if (f.sortBy === 'viral') return viralOrder(out);
  if (f.sortBy !== 'relevance') {
    const key = f.sortBy === 'date' ? dateOf : scoreOf;
    const dir = f.order === 'asc' ? 1 : -1;
    out = out.map((it, i) => ({ it, i, k: key(it) }))
      .sort((a, b) => ((a.k === null) - (b.k === null)) || (a.k === null ? 0 : dir * (a.k - b.k)) || a.i - b.i)
      .map((x) => x.it);
  }
  return out;
}

/** A new payload, filtered and sorted. The default filters return it untouched. */
function apply(payload, filters, now = Date.now()) {
  const f = normalize(filters);
  if (!payload || !isActive(f)) return payload;
  const platforms = {};
  for (const [k, v] of Object.entries(payload.platforms || {})) platforms[k] = applyList(v, f, now);
  return { ...payload, results: applyList(payload.results, f, now), platforms };
}

/** What the Creators lane (fetchCreatorsFeed) can do exactly, before paging. */
function creatorsParams(filters) {
  const f = normalize(filters);
  return {
    since: f.dateRange,
    order: f.sortBy === 'date' ? (f.order === 'asc' ? 'oldest' : 'newest') : 'mix',
  };
}

module.exports = { normalize, apply, creatorsParams, isActive, RANGE_MS };
