/**
 * Recent uploads from config/funChannels.js, one from each channel in turn, so no one
 * kind of clip fills the lane. Keyless channel feeds; a channel that fails is absent.
 */
const YouTubeGateway = require('./YouTubeGateway');
const CHANNELS = require('../config/funChannels');
const { parseUploads } = require('./NewsVideos');
const { blockedReason } = require('./VibeFilter');
const { isExplicitRow } = require('../utils/explicitTitle');

const TTL_MS = 60 * 60 * 1000;
const PER_CHANNEL = 5;
const cache = { at: 0, items: null };

async function allClips() {
  if (cache.items && Date.now() - cache.at < TTL_MS) return cache.items;
  const groups = await Promise.all(CHANNELS.map(async (channel) => {
    try {
      // now: 0 = no age limit; a channel's newest clips are fine however old they are.
      return parseUploads(await YouTubeGateway.channelUploads(channel.channelId), channel, { now: 0, perOutlet: PER_CHANNEL * 2 })
        .filter((v) => !blockedReason({ title: v.title }) && !isExplicitRow({ title: v.title }))
        .slice(0, PER_CHANNEL);
    } catch { return []; }
  }));
  const items = [];
  for (let round = 0; round < PER_CHANNEL; round += 1) {
    items.push(...groups.map((g) => g[round]).filter(Boolean));
  }
  if (!items.length) return cache.items || []; // stale beats nothing
  cache.items = items;
  cache.at = Date.now();
  return items;
}

/** One page of the lane, in the shape every other lane returns. A typed search has no fun clips. */
async function fetchFunLane(query, limit = 20, cursor) {
  if (query) return { items: [], next: null };
  const page = Number.isInteger(cursor) && cursor > 0 ? cursor : 1;
  const all = await allClips();
  const items = all.slice((page - 1) * limit, page * limit).map((v) => ({
    id: v.url,
    platform: 'Fun Clips',
    title: v.title,
    url: v.url,
    permalink: v.url,
    snippet: null,
    author: v.channel,
    subreddit: null,
    date: v.at ? new Date(v.at).toISOString() : null,
    score: null,
    comments: null,
    thumbnail: v.thumbnail,
    flair: null,
  }));
  return { items, next: page * limit < all.length ? page + 1 : null };
}

module.exports = { fetchFunLane, __cache: cache };
