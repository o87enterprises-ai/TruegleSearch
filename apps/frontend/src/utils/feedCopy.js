// The landing feed's last first page, kept on this device (owner, 2026-12-30: a feed that
// has loaded once should not have to load all over again).
//
//   under FRESH_MS old : shown as is, nothing is requested.
//   under MAX_MS old   : shown at once, a new one is fetched behind it (hooks/useSocialFeed.js).
//   older              : ignored.
//
// Public posts only, one slot, never sent anywhere. `key` is everything that decides WHICH
// feed it is (sources, language, filters), so a changed setting never shows the wrong copy.
const SLOT = 'truegle_feed_copy_v1';
export const FRESH_MS = 2 * 60 * 60 * 1000; // same as the server's video lanes
export const MAX_MS = 48 * 60 * 60 * 1000;
const MAX_ROWS = 300;

export function readFeedCopy(key, now = Date.now()) {
  try {
    const c = JSON.parse(localStorage.getItem(SLOT) || 'null');
    const age = now - c?.at;
    if (c?.key !== key || !(age >= 0 && age < MAX_MS) || !Array.isArray(c.rows) || !c.rows.length) return null;
    return { rows: c.rows, cursor: c.cursor || {}, fresh: age < FRESH_MS };
  } catch { return null; }
}

export function saveFeedCopy(key, rows, cursor, now = Date.now()) {
  if (!rows.length) return;
  try {
    localStorage.setItem(SLOT, JSON.stringify({ key, at: now, rows: rows.slice(0, MAX_ROWS), cursor }));
  } catch { /* storage full or blocked: the feed simply loads normally */ }
}
