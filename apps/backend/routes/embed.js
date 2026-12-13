// GET /api/embed/rumble?url=<rumble watch page> → { src }
//
// A Rumble watch page's id (rumble.com/v7hhvy2-title.html) is NOT its embed
// id: rumble.com/embed/v7hhvy2/ answers "Video not found" (owner's report,
// 2026-11-10). Rumble's keyless oEmbed returns the real embed iframe, so the
// player asks here and swaps it in. Only rumble.com pages are looked up, and
// only the page URL is sent; nothing about the visitor.
const express = require('express');
const axios = require('axios');

const router = express.Router();
const cache = new Map(); // page url → embed src (or null), process-local
const MAX_CACHE = 2000;

const isRumblePage = (raw) => {
  try {
    const u = new URL(raw);
    const host = u.hostname.replace(/^www\./, '');
    return u.protocol === 'https:' && host === 'rumble.com' && /^\/v[a-z0-9]+/i.test(u.pathname);
  } catch { return false; }
};

async function resolveRumble(url, { get = axios.get } = {}) {
  if (cache.has(url)) return cache.get(url);
  let src = null;
  try {
    const { data } = await get('https://rumble.com/api/Media/oembed.json', { params: { url }, timeout: 5000 });
    const m = /src="(https:\/\/rumble\.com\/embed\/[a-z0-9]+\/?[^"]*)"/i.exec(String(data?.html || ''));
    src = m ? m[1] : null;
  } catch { src = null; }
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(url, src);
  return src;
}

router.get('/rumble', async (req, res) => {
  const url = String(req.query.url || '').slice(0, 500);
  if (!isRumblePage(url)) return res.status(400).json({ error: 'not a rumble.com video page' });
  const src = await resolveRumble(url);
  res.set('Cache-Control', 'public, max-age=86400');
  return res.json({ src });
});

// GET /api/embed/soundcloud?url=<on.soundcloud.com/xxxx> → { url }
//
// SoundCloud's Share button gives a short on.soundcloud.com link that 302s to
// the real page. A browser cannot read a cross-origin redirect and the widget
// does not follow it, so the player asks here. Only on.soundcloud.com is
// fetched, one hop, redirect not followed; the answer must be a soundcloud.com
// URL, and tracking params are dropped.
const isScShort = (raw) => {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && u.hostname === 'on.soundcloud.com' && /^\/[A-Za-z0-9]+\/?$/.test(u.pathname);
  } catch { return false; }
};
const scCache = new Map();

router.get('/soundcloud', async (req, res) => {
  const url = String(req.query.url || '').slice(0, 200);
  if (!isScShort(url)) return res.status(400).json({ error: 'not an on.soundcloud.com link' });
  let out = scCache.get(url) || null;
  if (!out) {
    try {
      const r = await axios.get(url, { maxRedirects: 0, validateStatus: (s) => s >= 300 && s < 400, timeout: 5000 });
      const t = new URL(r.headers.location, url);
      if (t.protocol === 'https:' && /(^|\.)soundcloud\.com$/.test(t.hostname) && t.hostname !== 'on.soundcloud.com') {
        out = `https://soundcloud.com${t.pathname}`;
        if (scCache.size >= MAX_CACHE) scCache.delete(scCache.keys().next().value);
        scCache.set(url, out);
      }
    } catch { out = null; }
  }
  if (!out) return res.status(404).json({ url: null });
  res.set('Cache-Control', 'public, max-age=86400');
  return res.json({ url: out });
});

module.exports = router;
module.exports.isScShort = isScShort;
module.exports.resolveRumble = resolveRumble;
module.exports.isRumblePage = isRumblePage;
module.exports.__cache = cache;
