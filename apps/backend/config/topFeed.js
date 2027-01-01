// What the "top posts" cache covers. KEPT IN SYNC BY HAND with the frontend's
// Top tab (apps/frontend/src/hooks/useFeedTabs.js TOP_NETWORKS and FALLBACK_SEEDS).
// Top is now an AGGREGATE (social + creators + news + markets): POST /api/social/feed
// splits it and caches the social half and each VIDEO LANE under their own keys;
// apps/frontend/scripts/verify-landing-cards.mjs fails if the landing's real
// request drifts from PREWARM_REQUEST below.
//
// Only SOCIAL-NETWORK requests with an empty query (or one of the fixed
// fallback seed words the Top tab re-asks with) are cacheable: that is "what is
// on top right now". The VIDEO LANES below are cached too (owner, 2026-12-30: the
// day's videos belong in a database, not re-fetched per device), each on its own so
// one failing lane never costs the others. A typed search, any other source, one
// isolated creator, or an account's own feed is never cached.
const TOP_NETWORKS = ['instagram', 'facebook', 'tiktok', 'x', 'reddit', 'bluesky',
  'mastodon', 'lemmy', 'truthsocial', 'rumble', 'pinterest'];
const FALLBACK_SEEDS = ['funny', 'cute animals', 'satisfying', 'diy', 'dance', 'comedy', 'music', 'sports'];

// What is stored per video is what the card needs to embed it: link, title, channel, thumbnail.
const VIDEO_LANES = ['creators', 'newsvideo', 'marketsvideo', 'podcastvideo', 'funvideo'];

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
// Clips too, over the networks that have them (owner, 2027-01-01; services/ClipFeed.js).
const CLIP_NETWORKS = ['instagram', 'facebook', 'tiktok', 'bluesky', 'mastodon', 'lemmy', 'rumble'];
const VIBES_REQUEST = Object.freeze({ ...PREWARM_REQUEST, platforms: CLIP_NETWORKS, vibes: true, clips: true });

// The request a visitor makes when they pick ONE network pill under Top (Instagram,
// TikTok, ...): the same shape as PREWARM_REQUEST narrowed to that network. Pre-built
// each morning too, so a pill click is a cache hit rather than a live scrape.
const pillRequest = (network, vibes = false) => Object.freeze({ ...PREWARM_REQUEST, platforms: [network], ...(vibes ? { vibes: true } : {}), ...(vibes && CLIP_NETWORKS.includes(network) ? { clips: true } : {}) });

module.exports = { TOP_NETWORKS, CLIP_NETWORKS, VIDEO_LANES, FALLBACK_SEEDS, PREWARM_REQUEST, VIBES_REQUEST, pillRequest };
