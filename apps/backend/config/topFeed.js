// What the "top posts" cache covers. KEPT IN SYNC BY HAND with the frontend's
// Top tab (apps/frontend/src/hooks/useFeedTabs.js TOP_NETWORKS and FALLBACK_SEEDS).
// Top is now an AGGREGATE (social + creators + news + markets): POST /api/social/feed
// splits it, caches only the social half (this file) and builds the rest live;
// apps/frontend/scripts/verify-landing-cards.mjs fails if the landing's real
// request drifts from PREWARM_REQUEST below.
//
// Only SOCIAL-NETWORK requests with an empty query (or one of the fixed
// fallback seed words the Top tab re-asks with) are cacheable: that is "what is
// on top right now". A typed search, a news or markets lane, a creators or
// podcasts lane, or an account's own feed is never cached.
const TOP_NETWORKS = ['instagram', 'facebook', 'tiktok', 'x', 'reddit', 'bluesky',
  'mastodon', 'lemmy', 'truthsocial', 'rumble', 'pinterest'];
const FALLBACK_SEEDS = ['viral', 'trending', 'breaking', 'funny', 'video', 'news', 'music', 'sports'];

// The one request every landing visit and /feed Home makes first. Pre-built
// each morning so almost nobody waits for it.
const PREWARM_REQUEST = Object.freeze({
  platforms: TOP_NETWORKS,
  query: '',
  cursor: {},
  limit: 20,
  adult: false,
});

// The landing's Top tab always shows the light-hearted (Vibes) social posts, so its
// social half is pre-built too (owner, 2026-12-15). Same shape, vibes on.
const VIBES_REQUEST = Object.freeze({ ...PREWARM_REQUEST, vibes: true });

// The request a visitor makes when they pick ONE network pill under Top (Instagram,
// TikTok, ...): the same shape as PREWARM_REQUEST narrowed to that network. Pre-built
// each morning too, so a pill click is a cache hit rather than a live scrape.
const pillRequest = (network, vibes = false) => Object.freeze({ ...PREWARM_REQUEST, platforms: [network], ...(vibes ? { vibes: true } : {}) });

module.exports = { TOP_NETWORKS, FALLBACK_SEEDS, PREWARM_REQUEST, VIBES_REQUEST, pillRequest };
