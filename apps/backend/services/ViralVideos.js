/**
 * The most watched recent YouTube videos on a topic, for Optimo's trend posts.
 *
 * Uses the same Data API key as the Videos search. A lookup costs about 101 of the
 * key's 10,000 daily units, so answers are cached and uncached lookups are capped
 * per day: this must never be able to use up the quota the search page lives on.
 */
const axios = require('axios');
const { breakers, msUntilPacificMidnight } = require('../utils/breaker');

const API = 'https://www.googleapis.com/youtube/v3';
const DAILY_LOOKUPS = 20;
const CACHE_MS = 6 * 60 * 60 * 1000;
const RECENT_MS = 14 * 24 * 60 * 60 * 1000;

const cache = new Map();
let day = '';
let used = 0;

async function viralVideos(query, { key, http = axios, now = Date.now() } = {}) {
  const q = String(query || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 100);
  if (!q) return { videos: [], status: 'no_query' };
  const hit = cache.get(q);
  if (hit && now - hit.at < CACHE_MS) return hit.value;
  if (!key) return { videos: [], status: 'not_configured' };
  if (breakers.isOpen('youtube_api')) return { videos: [], status: 'quota_or_key' };

  const today = new Date(now).toISOString().slice(0, 10);
  if (today !== day) { day = today; used = 0; }
  if (used >= DAILY_LOOKUPS) return { videos: [], status: 'daily_limit' };
  used += 1;

  try {
    const found = await http.get(`${API}/search`, {
      params: {
        // asked by relevance and ranked by views below: asking YouTube for most viewed
        // returns popular videos that are only loosely about the topic
        key, part: 'id', type: 'video', q, order: 'relevance', maxResults: 50,
        videoEmbeddable: 'true', safeSearch: 'strict',
        publishedAfter: new Date(now - RECENT_MS).toISOString(),
      },
      timeout: 6000,
    });
    const ids = (found.data.items || []).map((i) => i.id && i.id.videoId).filter(Boolean);
    let videos = [];
    if (ids.length) {
      const details = await http.get(`${API}/videos`, {
        params: { key, part: 'snippet,statistics', id: ids.join(',') },
        timeout: 6000,
      });
      videos = (details.data.items || [])
        .map((v) => ({
          url: `https://www.youtube.com/watch?v=${v.id}`,
          title: String((v.snippet && v.snippet.title) || ''),
          views: Number((v.statistics && v.statistics.viewCount) || 0),
        }))
        .sort((a, b) => b.views - a.views);
    }
    const value = { videos, status: 'ok' };
    if (cache.size > 200) cache.clear();
    cache.set(q, { at: now, value });
    return value;
  } catch (err) {
    const code = err.response && err.response.status;
    if (code === 403) breakers.trip('youtube_api', msUntilPacificMidnight(), 'viral lookup: key invalid or quota exceeded');
    console.error('Viral video lookup failed:', code || err.message);
    return { videos: [], status: code === 403 ? 'quota_or_key' : 'unavailable' };
  }
}

module.exports = { viralVideos, DAILY_LOOKUPS };
