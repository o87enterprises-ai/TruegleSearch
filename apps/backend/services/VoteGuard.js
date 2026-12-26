/**
 * One voice per visitor (review, 2026-12-26). Without this, five scripted 👎
 * under made-up keys hid any creator from everybody (services/CommunityTaste.js).
 *
 * Per day, one address moves a video, page or channel at most once in each
 * direction. Memory only: the address is hashed with a random salt that is thrown
 * away with the day, and nothing reaches the database. A restart forgets it all,
 * after which a retraction of an earlier vote is ignored rather than trusted.
 */
const crypto = require('crypto');

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 200000; // full = no more votes today, never a reset an attacker can force

let salt; let since = 0;
const votes = new Map();  // voter|key -> the direction counted
const claims = new Map(); // voter|dir|subject -> the key that used it

const dirOf = (v) => (v === 1 || v === -1 ? v : 0);
// Trimmed and cut as MediaService stores them, so a padded copy is the same vote.
const norm = (v, max) => String(v || '').trim().slice(0, max).trim();

/** The { from, to } that may be counted for this request. */
function admit(ip, { key, pageUrl, channel, from, to } = {}, now = Date.now()) {
  if (!dirOf(from) && !dirOf(to)) return { from: 0, to: 0 };
  if (now - since >= DAY_MS) { since = now; salt = crypto.randomBytes(16); votes.clear(); claims.clear(); }
  const voter = crypto.createHash('sha256').update(salt).update(String(ip)).digest('base64').slice(0, 16);
  const mediaKey = norm(key, 200);
  const id = `${voter}|${mediaKey}`;
  const subjects = [['k', mediaKey], ['u', norm(pageUrl, 300)], ['c', norm(channel, 120).toLowerCase()]]
    .filter(([, v]) => v).map(([t, v]) => `${t}:${v}`);
  const claim = (dir, s) => `${voter}|${dir}|${s}`;

  const prev = votes.get(id) || 0;
  let next = dirOf(to);
  const taken = (s) => ![undefined, id].includes(claims.get(claim(next, s)));
  if (next && next !== prev && (claims.size >= MAX_ENTRIES || subjects.some(taken))) next = 0;

  if (prev !== next) {
    if (prev) for (const [c, owner] of claims) if (owner === id && c.startsWith(`${voter}|${prev}|`)) claims.delete(c);
    if (next) { subjects.forEach((s) => claims.set(claim(next, s), id)); votes.set(id, next); } else votes.delete(id);
  }
  return { from: prev, to: next };
}

module.exports = { admit, DAY_MS };
