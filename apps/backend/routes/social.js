const express = require('express');
const axios = require('axios');
const router = express.Router();
const config = require('../config/env');
const logger = require('../utils/logger');
// The creators router exposes its feed-fetch function on itself so this file
// can call it directly rather than round-tripping through HTTP — see the
// comment above module.exports in routes/creators.js.
const { fetchCreatorsFeed } = require('./creators');
const { fetchVideoLane } = require('../services/NewsVideoService');
const { fetchPodcastLane } = require('../services/PodcastVideoService');
const { fetchFunLane } = require('../services/FunVideos');
const TopFeedCache = require('../services/TopFeedCache');
const { TOP_NETWORKS } = require('../config/topFeed');
const ContentLang = require('../services/ContentLang');
const FeedFilters = require('../services/FeedFilters');
const VibeFilter = require('../services/VibeFilter');
const CommunityTaste = require('../services/CommunityTaste');
const ClipFeed = require('../services/ClipFeed');
const { shared: serverGuard } = require('../services/feed/ServerGuard');

// EVERY INDIVIDUAL FEED SERVER GOES THROUGH THE GUARD (owner, 2026-11-10:
// "stricter caching for the individual feed servers"). See
// services/feed/ServerGuard.js: a fresh answer is reused, readers share one
// call, the last good page covers a failure for up to six hours, and a server
// that rate-limits or times out is left alone for 1-15 minutes. The SearXNG
// networks (Instagram, Facebook, TikTok, X, Truth, Rumble, Pinterest) are
// guarded inside services/feed/PublicSocialSource.js. Lifetimes are per server:
// how fast its posts move, and how tight its rate limit is (GitHub's keyless
// search allows ten calls a minute for the WHOLE server).
const MIN = 60 * 1000;
const SERVER_TTL = { reddit: 10 * MIN, hackernews: 10 * MIN, github: 15 * MIN, news: 15 * MIN, mastodon: 15 * MIN, bluesky: 10 * MIN, lemmy: 10 * MIN };
const guarded = (server, query, limit, cursor, produce) => serverGuard.run(
  server, JSON.stringify([query || '', limit, cursor === undefined ? null : cursor]), produce,
  { ttlMs: SERVER_TTL[server], isEmpty: (v) => !v?.items?.length },
);

// Social media search using Apify API
router.post('/search', async (req, res) => {
  try {
    const { query, platform = 'all', limit = 10 } = req.body;

    // Validate required parameters
    if (!query) {
      return res.status(400).json({
        error: 'Query parameter is required'
      });
    }

    // Check if Apify API key is configured
    if (!config.apify.apiKey) {
      return res.status(500).json({
        error: 'Apify API key is not configured'
      });
    }

    // Determine the Apify actor based on platform
    let actorId;
    switch (platform.toLowerCase()) {
      case 'twitter':
      case 'x':
        actorId = 'apify/twitter-scraper';
        break;
      case 'instagram':
        actorId = 'apify/instagram-scraper';
        break;
      case 'facebook':
        actorId = 'apify/facebook-scraper';
        break;
      case 'linkedin':
        actorId = 'apify/linkedin-scraper';
        break;
      case 'youtube':
        actorId = 'apify/youtube-scraper';
        break;
      case 'tiktok':
        actorId = 'apify/tiktok-scraper';
        break;
      default:
        // Use a generic social media scraper or aggregate multiple platforms
        actorId = 'apify/social-media-scraper'; // Placeholder - adjust based on actual Apify actors
    }

    // Prepare the input for the Apify actor
    const input = {
      search: query,
      maxItems: parseInt(limit),
      // Additional parameters can be added based on the specific actor
    };

    // Call the Apify API
    const response = await axios.post(
      `https://api.apify.com/v2/acts/${actorId}/runs`,
      input,
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${config.apify.apiKey}`
        },
        params: {
          token: config.apify.apiKey
        }
      }
    );

    // Return the job ID for the user to poll for results
    res.status(200).json({
      success: true,
      jobId: response.data.data.id,
      status: response.data.data.status,
      message: 'Social media search initiated successfully. Use the jobId to fetch results.'
    });

  } catch (error) {
    logger.error('Error in social media search:', error);
    
    res.status(500).json({
      error: 'Failed to initiate social media search',
      details: 'Service unavailable'
    });
  }
});

// Endpoint to get results from a previously initiated Apify job
router.get('/results/:jobId', async (req, res) => {
  try {
    const { jobId } = req.params;

    if (!jobId) {
      return res.status(400).json({
        error: 'Job ID is required'
      });
    }

    // Check if Apify API key is configured
    if (!config.apify.apiKey) {
      return res.status(500).json({
        error: 'Apify API key is not configured'
      });
    }

    // Get the job status and results
    const jobResponse = await axios.get(
      `https://api.apify.com/v2/acts/runs/${jobId}`,
      {
        headers: {
          'Authorization': `Bearer ${config.apify.apiKey}`
        },
        params: {
          token: config.apify.apiKey
        }
      }
    );

    const jobStatus = jobResponse.data.data.status;
    const results = {};

    if (jobStatus === 'SUCCEEDED') {
      // Get the dataset ID to fetch results
      const datasetId = jobResponse.data.data.defaultDatasetId;
      
      if (datasetId) {
        const datasetResponse = await axios.get(
          `https://api.apify.com/v2/datasets/${datasetId}/items`,
          {
            headers: {
              'Authorization': `Bearer ${config.apify.apiKey}`
            },
            params: {
              token: config.apify.apiKey
            }
          }
        );
        
        results.items = datasetResponse.data;
      }
    }

    res.status(200).json({
      success: true,
      jobId,
      status: jobStatus,
      results
    });

  } catch (error) {
    logger.error('Error fetching social media results:', error);
    
    res.status(500).json({
      error: 'Failed to fetch social media search results',
      details: 'Service unavailable'
    });
  }
});

// Alternative endpoint for direct social media search (if available)
router.post('/direct-search', async (req, res) => {
  try {
    const { query, platform = 'all', limit = 10 } = req.body;

    // Validate required parameters
    if (!query) {
      return res.status(400).json({
        error: 'Query parameter is required'
      });
    }

    // Check if Apify API key is configured
    if (!config.apify.apiKey) {
      return res.status(500).json({
        error: 'Apify API key is not configured'
      });
    }

    // For this implementation, we'll use the Twitter/X scraper as an example
    // In a real implementation, you'd want to dynamically select the appropriate actor
    const actorId = 'apify/twitter-scraper'; // Adjust as needed
    
    const input = {
      searches: [
        {
          phrase: query
        }
      ],
      maxItems: parseInt(limit),
      // Additional parameters can be added based on requirements
    };

    // Call the Apify API synchronously (with timeout)
    const response = await axios.post(
      `https://api.apify.com/v2/acts/${actorId}/runs?waitSecs=60`, // Wait up to 60 seconds
      input,
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${config.apify.apiKey}`
        },
        params: {
          token: config.apify.apiKey
        }
      }
    );

    // Extract results if available
    let results = [];
    if (response.data.data && response.data.data.defaultDatasetId) {
      const datasetId = response.data.data.defaultDatasetId;
      
      const datasetResponse = await axios.get(
        `https://api.apify.com/v2/datasets/${datasetId}/items`,
        {
          headers: {
            'Authorization': `Bearer ${config.apify.apiKey}`
          },
          params: {
            token: config.apify.apiKey
          }
        }
      );
      
      results = datasetResponse.data;
    }

    res.status(200).json({
      success: true,
      results,
      count: results.length
    });

  } catch (error) {
    logger.error('Error in direct social media search:', error);
    
    res.status(500).json({
      error: 'Failed to perform social media search',
      details: 'Service unavailable'
    });
  }
});

// ---------------------------------------------------------------------------
// Free RSS/JSON social feed — no API key required
// Fetches Reddit, Hacker News, and GitHub in parallel then normalises to a
// shared result shape.  Falls back to SearXNG social-media category when the
// self-hosted instance is reachable.
// ---------------------------------------------------------------------------

const FEED_TIMEOUT = 6000; // ms per upstream call

function normaliseReddit(posts, query) {
  return (posts || []).map((p) => {
    const d = p.data || p;
    return {
      id: d.id || d.name,
      platform: 'Reddit',
      title: d.title || '',
      url: d.url?.startsWith('http') ? d.url : `https://reddit.com${d.permalink}`,
      permalink: `https://reddit.com${d.permalink || ''}`,
      snippet: d.selftext ? d.selftext.slice(0, 200) : '',
      author: d.author || 'u/anonymous',
      subreddit: d.subreddit_name_prefixed || `r/${d.subreddit || 'all'}`,
      date: d.created_utc ? new Date(d.created_utc * 1000).toISOString() : null,
      score: d.score ?? null,
      comments: d.num_comments ?? null,
      thumbnail: (d.thumbnail && d.thumbnail.startsWith('http')) ? d.thumbnail : null,
      flair: d.link_flair_text || null,
      nsfw: !!d.over_18,
    };
  });
}

function normaliseHN(hits) {
  return (hits || []).map((h) => ({
    id: String(h.objectID),
    platform: 'Hacker News',
    title: h.title || h.story_title || '',
    url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
    permalink: `https://news.ycombinator.com/item?id=${h.objectID}`,
    snippet: h.story_text ? h.story_text.replace(/<[^>]+>/g, '').slice(0, 200) : '',
    author: h.author || '',
    subreddit: null,
    date: h.created_at || null,
    score: h.points ?? null,
    comments: h.num_comments ?? null,
    thumbnail: null,
    flair: null,
  }));
}

function normaliseGitHub(repos) {
  return (repos || []).map((r) => ({
    id: String(r.id),
    platform: 'GitHub',
    title: r.full_name || r.name || '',
    url: r.html_url || '',
    permalink: r.html_url || '',
    snippet: r.description || '',
    author: r.owner?.login || '',
    subreddit: null,
    date: r.updated_at || r.created_at || null,
    score: r.stargazers_count ?? null,
    comments: r.open_issues_count ?? null,
    thumbnail: r.owner?.avatar_url || null,
    flair: r.language || null,
  }));
}

// ── PAGING ────────────────────────────────────────────────────────────────
//
// Every one of these three upstreams has always supported paging and none of
// it was ever used: Reddit hands back an `after` cursor on every response and
// it was fetched and thrown away, HN and GitHub both take a `page`. Without
// them a "feed" is one page of twenty and then nothing, which is a sample, not
// a feed.
//
// Each fetcher returns { items, next } — `next` is whatever that platform
// wants back to continue, or null at the end. The shapes differ on purpose
// (Reddit's is an opaque token, the other two are page numbers); the route
// carries them per-platform rather than pretending one cursor fits all.
//
// AN EMPTY QUERY IS THE HOME FEED, and it goes to different endpoints. This
// matters and it is worth being straight about: without OAuth there is no
// "your" feed on any of these — Reddit's personal front page needs a token we
// do not have yet. What an unauthenticated home feed can honestly be is
// "what's popular right now", so that is exactly what these ask for.

const UA = 'TruegleSearch/1.0 (social-feed)';

// MORE THAN ONE DOOR TO REDDIT.
//
// `www.reddit.com` is the documented one and the one that works from a laptop.
// It is also the one most likely to answer a request from a datacenter with a
// 403 or a 429 — which is what this runs on in production, so a single-host
// fetch means the feed and the Tube Reddit search both fail for a reason that
// has nothing to do with the query. These are the same public JSON on hosts
// Reddit operates itself; if one refuses, the next is asked.
const REDDIT_HOSTS = [
  'https://www.reddit.com',
  'https://old.reddit.com',
  // No `www`: a different edge again, and the JSON is identical.
  'https://reddit.com',
];

/** The upstream's own words, short enough to put in a JSON field. */
function upstreamReason(err) {
  if (err?.response) {
    const status = err.response.status;
    // CONFIRMED IN PRODUCTION 2026-08-18, not a hypothesis: every host in
    // REDDIT_HOSTS returns 403 from the deployment. Reddit blocks datacenter
    // IP ranges for keyless reads, so no amount of host-walking or header
    // tuning gets past it. The authenticated fix is closed to us: Reddit no
    // longer lets new apps register without Responsible Builder approval
    // (owner tried reddit.com/prefs/apps, 2026-11-07 — create is blocked).
    // So the message must not send people to a sign-in that cannot exist; the
    // feed falls back to Reddit's public pages via our own search instead.
    if (status === 403) {
      return 'HTTP 403 — Reddit blocks direct reads from datacenter IPs like ours. '
        + 'Showing public Reddit posts found by search instead.';
    }
    if (status === 429) return 'HTTP 429 — rate limited by Reddit';
    return `HTTP ${status}`;
  }
  if (err?.code === 'ECONNABORTED') return `timed out after ${FEED_TIMEOUT}ms`;
  return err?.code || err?.message || 'unknown error';
}

// ── news, and why it earns a slot ───────────────────────────────────────────
//
// The feed had exactly two sources that can actually run without credentials,
// and one of them — GitHub's unauthenticated search — allows TEN requests a
// minute for the whole server, shared across every visitor. So a feed with a
// handful of readers rate-limits itself, both panels empty, and the page looks
// like it needs a login it does not need. More free sources is the fix, not a
// better error message.
//
// Google News RSS is the best of them: no key, no quota published or observed,
// and it is already parsed by services/NewsSources.js for the news panel, so
// this adds a source without adding a dependency or a failure mode nobody has
// debugged before.
//
// PAGINATION BY TOPIC. RSS has no cursor, so "page two" would normally mean
// re-fetching page one forever. Google publishes a section feed per topic
// though, so the cursor is an INDEX INTO THESE: each page is a different
// section, and the list runs out honestly when the sections do. It also means
// the feed covers sports, entertainment, science and health — four of the
// categories the spec asks for — from one keyless source.
const NEWS_TOPICS = ['WORLD', 'BUSINESS', 'TECHNOLOGY', 'SCIENCE', 'HEALTH', 'SPORTS', 'ENTERTAINMENT'];

function normaliseNews(items, topic) {
  return items.map((n) => ({
    // RSS carries no id. The URL is the identity — it is what dedupe,
    // `platform:id` keys and the client's seen-ledger all hang off, and two
    // outlets running the same wire story have different URLs, which is
    // correct: they are different posts.
    id: n.url,
    platform: 'News',
    title: n.title,
    url: n.url,
    permalink: n.url,
    snippet: null,
    // The OUTLET, which is the useful "who" for a headline. splitSource() in
    // NewsSources.js has already pulled it off the end of the RSS title.
    author: n.source || null,
    subreddit: null,
    date: n.at ? new Date(n.at).toISOString() : null,
    // Google News publishes neither, and inventing a 0 would render as a real
    // score of zero rather than "this source does not have one".
    score: null,
    comments: null,
    thumbnail: null,
    flair: topic ? topic.toLowerCase() : null,
  }));
}

async function fetchNews(query, limit, cursor) {
  const { parseRss } = require('../services/NewsSources');
  const page = Number.isInteger(cursor) ? cursor : 0;

  // A SEARCH IS ONE PAGE. Google News search has no sections to walk and no
  // cursor, so it answers once and reports itself exhausted rather than
  // handing back the same headlines forever.
  if (query) {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
    const res = await axios.get(url, { timeout: FEED_TIMEOUT, headers: { 'User-Agent': UA } });
    return { items: normaliseNews(parseRss(res.data, limit), null), next: null };
  }

  if (page >= NEWS_TOPICS.length) return { items: [], next: null };
  const topic = NEWS_TOPICS[page];
  const url = `https://news.google.com/rss/headlines/section/topic/${topic}?hl=en-US&gl=US&ceid=US:en`;
  const res = await axios.get(url, { timeout: FEED_TIMEOUT, headers: { 'User-Agent': UA } });
  return {
    items: normaliseNews(parseRss(res.data, limit), topic),
    next: page + 1 < NEWS_TOPICS.length ? page + 1 : null,
  };
}

// ── public posts, via our own SearXNG ───────────────────────────────────────
//
// The platforms below have no free read API — that was the whole reason they
// sat greyed out. What they DO have is public web pages a signed-out visitor
// can read and a search engine indexes, and we already run a metasearch
// instance that queries those indexes. So these are `site:<domain> <topic>`
// searches, not API calls: no key, no developer account, no approval queue.
//
// A query-less home feed has nothing to search for, which is the one real
// problem here. services/feed/FeedSeeds.js solves it — today's headlines,
// topped up from a static rotation. NOT what visitors searched for: that log
// counts searches rather than people, and one person repeating a query took
// the whole home feed over (2026-11-08).
const {
  fetchPublicSocial, PLATFORM_DOMAINS, isConfigured: publicSocialConfigured,
} = require('../services/feed/PublicSocialSource');
const { seedTopics, seedForPage, topSeedFor } = require('../services/feed/FeedSeeds');
const { lookupChannels } = require('../services/feed/ChannelLookup');

// ── SAFE SEARCH IN THE FEED ─────────────────────────────────────────────────
// Owner, 2026-10-08: a Safe Search control on Feed. Each platform marks its
// own adult posts — Reddit over_18, Mastodon sensitive, Lemmy nsfw, Bluesky's
// labels — and the feed used to drop that mark and show them regardless. Now
// they are kept out unless Safe Search is OFF and the request is signed in:
// the same rule /api/search applies.
const ADULT_LABELS = new Set(['porn', 'sexual', 'nudity', 'graphic-media', 'gore']);
const { optionalAuth } = require('../middleware/auth');
const { isExplicitRow } = require('../utils/explicitTitle');
const safeFeed = (items, allowAdult) => (allowAdult ? items : (items || []).filter((it) => !it.nsfw));

// Not every adult post carries the platform's mark (a Reddit link shared on
// Bluesky has none unless the sharer labelled it), so under Safe Search the
// post's own words are read too. Applied after the cache, so a post cached
// before a term was added is still dropped.
const readsExplicit = (p) => !!p.nsfw || [p.title, p.snippet].some((title) => isExplicitRow({ title }))
  || isExplicitRow({ title: p.title, channel: p.subreddit || '', url: p.url });
function safePayload(payload) {
  const keep = (list) => (Array.isArray(list) ? list.filter((p) => !readsExplicit(p)) : list);
  const platforms = Object.fromEntries(Object.entries(payload.platforms || {}).map(([k, v]) => [k, keep(v)]));
  return { ...payload, results: keep(payload.results), platforms };
}

// The video networks whose page mixes several kinds of clip under Vibes.
const MIXED = new Set(['tiktok', 'rumble']);

async function fetchViaSearx(platform, query, limit, cursor, seeds, vibes = false) {
  const page = Number.isInteger(cursor) && cursor > 0 ? cursor : 1;
  // A typed query IS the topic. Only the home feed needs seeding, and each page
  // walks to the next seed so a long scroll broadens rather than repeating one
  // subject forever.
  if (query) return fetchPublicSocial({ platform, topic: query, limit, cursor: page });
  // HOME FEED: the shared seed first, then this platform's own top-posts
  // words when that finds nothing (see TOP_POST_SEEDS). The top-posts search
  // always asks for page 1 of its word — the cursor walks the WORD list, so
  // each scroll page is a fresh topic rather than page 7 of "viral".
  // Vibes never falls back to the top-posts words ('news', 'breaking'): it asks for
  // this network's own fun seed, then the next one.
  const first = vibes ? VibeFilter.seedFor(platform, page) : seedForPage(seeds, page);
  const topFor = (p) => (vibes ? VibeFilter.seedFor(platform, p + 1) : topSeedFor(platform, p));
  if (vibes && MIXED.has(platform)) {
    // Three kinds of clip a page, one of each in turn, so a page is not twenty of one thing.
    const groups = await Promise.all([0, 1, 2].map((i) => fetchPublicSocial({
      platform, topic: VibeFilter.seedFor(platform, page + i), limit: Math.ceil(limit / 3), cursor: 1,
    }).then((r) => r.items, () => [])));
    const mixed = [];
    for (let i = 0; groups.some((g) => g[i]); i += 1) mixed.push(...groups.map((g) => g[i]).filter(Boolean));
    if (mixed.length) return { items: mixed, next: page + 3 };
  }
  const shared = await fetchPublicSocial({ platform, topic: first, limit, cursor: page });  if (shared.items.length) return { items: shared.items, next: page + 1 };
  const top = topFor(page);
  if (!top) return { items: [], next: null };
  const found = await fetchPublicSocial({ platform, topic: top, limit, cursor: 1 });
  // An empty top-posts page does not end the scroll on its own — the next
  // word may well have posts — but a platform with nothing for two words in
  // a row is done, or the client would ask forever.
  if (found.items.length) return { items: found.items, next: page + 1 };
  const again = await fetchPublicSocial({ platform, topic: topFor(page + 1), limit, cursor: 1 });
  return { items: again.items, next: again.items.length ? page + 2 : null };
}

// ── the open fediverse: Mastodon, Bluesky, Lemmy ────────────────────────────
//
// These three are the answer to "which social platforms can we actually read".
// Not most of them: X wants $200/mo, Instagram's Basic Display shut down,
// Facebook will not grant user_posts to non-partners, TikTok returns only the
// caller's own videos, and Truth Social — a Mastodon fork, so it LOOKS like it
// should work — gates its public timeline behind auth and forbids automated
// access in its terms. None of that is a budget problem; the endpoints do not
// exist for us.
//
// These three do exist, keyless and by design: they are federated networks
// whose public timelines are public infrastructure. No account, no key, no
// quota to buy, and reading them is the documented purpose of the endpoint
// rather than a gap somebody forgot to close.
//
// UNVERIFIED FROM THE SANDBOX. The agent proxy blocks every outbound host, so
// these response shapes could not be checked where they were written — the
// same reason the Reddit live exchange was left unimplemented rather than
// guessed at. scripts/verify-feed-sources.mjs hits all three for real and
// asserts every field these adapters read. Run it before trusting them.

function stripHtml(html) {
  // Mastodon serves post bodies as HTML. The feed renders text, and passing
  // provider HTML through would be an injection surface for anything the
  // client later renders unescaped — so it is flattened here, at the edge,
  // rather than trusted downstream.
  return String(html || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/p>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const MASTODON_HOST = process.env.MASTODON_INSTANCE || 'https://mastodon.social';

async function fetchMastodon(query, limit, cursor) {
  // Search needs an account on Mastodon; the public timeline does not. So a
  // query returns nothing rather than pretending, and the round-robin simply
  // gives its slot to a source that can answer.
  if (query) return { items: [], next: null };
  // TRENDING, not the public timeline (2026-11-09): mastodon.social now answers
  // the public timeline with 422 "This method requires an authenticated user",
  // so Mastodon was empty on every feed. /api/v1/trends/statuses is keyless,
  // is what "top posts" means anyway, and pages by offset.
  const offset = Number.parseInt(cursor, 10) > 0 ? Number.parseInt(cursor, 10) : 0;
  const params = new URLSearchParams({ limit: String(Math.min(limit, 40)), offset: String(offset) });
  const res = await axios.get(`${MASTODON_HOST}/api/v1/trends/statuses?${params}`, {
    timeout: FEED_TIMEOUT, headers: { 'User-Agent': UA },
  });
  const rows = Array.isArray(res.data) ? res.data : [];
  return {
    items: rows.filter((t) => t && t.id).map((t) => ({
      id: String(t.id),
      platform: 'Mastodon',
      lang: t.language || null, // the network's own label (Feed/Tube language filter)
      title: stripHtml(t.content).slice(0, 200) || '(no text)',
      url: t.url || t.uri,
      permalink: t.url || t.uri,
      snippet: stripHtml(t.content).slice(0, 400) || null,
      author: t.account?.acct ? `@${t.account.acct}` : null,
      subreddit: null,
      date: t.created_at || null,
      score: typeof t.favourites_count === 'number' ? t.favourites_count : null,
      comments: typeof t.replies_count === 'number' ? t.replies_count : null,
      thumbnail: t.media_attachments?.[0]?.preview_url || null,
      flair: null,
      nsfw: !!t.sensitive,
    })),
    // Trends page by offset: the next page starts after what this one returned.
    next: rows.length ? String(offset + rows.length) : null,
  };
}

// Bluesky's public read API needs no auth at all for public data — a separate
// host from the authenticated one, precisely so anonymous reads are a supported
// use rather than a loophole. "What's Hot" is the network's own discovery feed.
const BSKY_PUBLIC = 'https://public.api.bsky.app/xrpc';
const BSKY_HOT = 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot';

// ── POSTS AS SHARED ON BLUESKY (2026-11-07) ─────────────────────────────────
// (Instagram first; Facebook, X and Reddit added the same day. TikTok is NOT
// here — its search path already returns real, recent videos.)
//
// Search engines barely index individual Instagram posts: from the live box,
// twelve different searches returned ZERO /reel/ or /p/ links, so the panel
// fell back to Instagram's own /reels/ landing page. But people post reel
// links on Bluesky constantly, and Bluesky's search is public and keyless —
// `instagram.com/reel` sorted by top gave 48 distinct real reels from the last
// few days. "Top" = what people liked and reposted, the nearest honest thing to
// "viral" we can read for free. The card still embeds Instagram's own player.
//
// PAGING: Bluesky 403s a keyless search's `cursor` (page 2 refused, checked
// 2026-11-07), so page 1 is sort=top and page 2 is sort=latest — two different
// first pages — and then the lane ends. The string cursor ('bsky:latest') can't
// be mistaken for the SearXNG page number the fallback uses.
const BSKY_HOSTS = ['https://api.bsky.app/xrpc', 'https://public.api.bsky.app/xrpc'];

// What to search Bluesky for, and how to turn a matched link into the URL the
// player embeds (frontend utils/videoEmbed.js). Extended 2026-11-07 from
// Instagram to the other "mains": from the live box Reddit 403s, and search
// returned only Facebook's / Reddit's own landing pages and a single X post,
// while Bluesky held 60-100 real shared links for each (top + latest).
// fb.watch short links are skipped: they'd need a redirect lookup to embed.
const SHARED = {
  instagram: {
    q: 'instagram.com/reel', label: 'Instagram', fallbackTitle: 'Instagram reel',
    re: /https?:\/\/(?:www\.)?instagram\.com\/(?:[^/"\s]+\/)?(reel|reels|p|tv)\/([A-Za-z0-9_-]+)/,
    url: (m) => `https://www.instagram.com/${m[1] === 'reels' ? 'reel' : m[1]}/${m[2]}/`,
  },
  facebook: {
    q: 'facebook.com/reel', label: 'Facebook', fallbackTitle: 'Facebook video',
    re: /https?:\/\/(?:www\.|m\.|web\.)?facebook\.com\/(?:[^"\s]+\/videos\/|reel\/|watch\/?\?v=)(\d+)/,
    url: (m) => `https://www.facebook.com/reel/${m[1]}`,
  },
  x: {
    q: 'x.com status', label: 'X', fallbackTitle: 'Post on X',
    re: /https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/,
    url: (m) => `https://x.com/${m[1]}/status/${m[2]}`,
  },
  reddit: {
    q: 'reddit.com/r', label: 'Reddit', fallbackTitle: 'Reddit post',
    re: /https?:\/\/(?:www\.|old\.|new\.|m\.)?reddit\.com\/r\/([A-Za-z0-9_]+)\/comments\/([a-z0-9]+)/,
    url: (m) => `https://www.reddit.com/r/${m[1]}/comments/${m[2]}/`,
    subreddit: (m) => m[1],
  },
};

const fetchSharedOnBluesky = (platform, query, limit, cursor) => guarded(
  'bluesky', `shared:${platform}:${query || ''}`, limit, cursor, () => fetchSharedOnBlueskyLive(platform, query, limit, cursor),
);
async function fetchSharedOnBlueskyLive(platform, query, limit, cursor) {
  const spec = SHARED[platform];
  const params = new URLSearchParams({
    q: query ? `${spec.q} ${query}` : spec.q,
    sort: cursor === 'bsky:latest' ? 'latest' : 'top',
    limit: String(Math.min(Math.max(limit * 3, 25), 100)),
  });
  let data = null;
  let lastErr = null;
  for (const host of BSKY_HOSTS) {
    try {
      const res = await axios.get(`${host}/app.bsky.feed.searchPosts?${params}`, {
        timeout: FEED_TIMEOUT, headers: { 'User-Agent': UA },
      });
      data = res.data;
      break;
    } catch (e) { lastErr = e; }
  }
  if (!data) throw lastErr || new Error('Bluesky search unavailable');

  const seen = new Set();
  const items = [];
  for (const p of data.posts || []) {
    const m = spec.re.exec(JSON.stringify(p.record || {}) + JSON.stringify(p.embed || {}));
    if (!m) continue;
    const url = spec.url(m);
    if (seen.has(url)) continue;
    seen.add(url);
    const text = String(p.record?.text || '').replace(/https?:\/\/\S+/g, '').trim();
    const labels = (p.labels || []).map((l) => l.val);
    items.push({
      id: url,
      platform: spec.label,
      title: text.slice(0, 140) || p.embed?.external?.title || spec.fallbackTitle,
      url,
      permalink: url,
      snippet: p.embed?.external?.description || null,
      // The Bluesky account that SHARED it is not the post's author — so no
      // author rather than a wrong one.
      author: null,
      subreddit: spec.subreddit ? spec.subreddit(m) : null,
      date: p.record?.createdAt || p.indexedAt || null,
      score: null,
      comments: null,
      thumbnail: p.embed?.external?.thumb || null,
      flair: null,
      nsfw: labels.some((l) => ADULT_LABELS.has(l)),
    });
    if (items.length >= limit) break;
  }
  return { items, next: items.length && cursor !== 'bsky:latest' ? 'bsky:latest' : null };
}

// REDDIT: its own hot listing first — where Reddit answers (a laptop, a
// self-hosted box) that IS the top posts. From the deployment it 403s, and its
// search fallback returns only reddit.com landing pages (r/all, "Reddit - Dive
// into anything"), so when nothing real comes back, the Bluesky-shared threads
// stand in. Real = a /comments/ permalink.
const isRedditThread = (it) => /\/comments\//.test(it.permalink || it.url || '');
async function fetchRedditBest(query, limit, cursor) {
  if (typeof cursor === 'string' && cursor.startsWith('bsky:')) {
    return fetchSharedOnBluesky('reddit', query, limit, cursor).catch(() => ({ items: [], next: null }));
  }
  let own = null;
  let ownErr = null;
  try { own = await fetchReddit(query, limit, cursor); } catch (e) { ownErr = e; }
  if (own && own.items.some(isRedditThread)) return own;
  if (cursor) { if (own) return own; throw ownErr; }
  try {
    const shared = await fetchSharedOnBluesky('reddit', query, limit, undefined);
    if (shared.items.length) return shared;
  } catch { /* fall through */ }
  if (own) return own;
  throw ownErr;
}

// Bluesky-shared links first; `fallback` (the platform's old path) only when
// that finds nothing on page 1. Past page 1 the lane is Bluesky's: an empty
// 'latest' page ends it rather than dropping to a landing-page fallback.
async function withSharedFirst(platform, query, limit, cursor, fallback) {
  const ownCursor = typeof cursor === 'string' && cursor.startsWith('bsky:') ? undefined : cursor;
  if (cursor === undefined || (typeof cursor === 'string' && cursor.startsWith('bsky:'))) {
    try {
      const shared = await fetchSharedOnBluesky(platform, query, limit, cursor);
      if (shared.items.length || cursor !== undefined) return shared;
    } catch {
      if (cursor !== undefined) return { items: [], next: null };
    }
  }
  return fallback(ownCursor);
}

async function fetchBluesky(query, limit, cursor) {
  const isSearch = Boolean(query);
  const params = new URLSearchParams(
    isSearch
      ? { q: query, limit: String(Math.min(limit, 50)) }
      : { feed: BSKY_HOT, limit: String(Math.min(limit, 50)) },
  );
  if (cursor) params.set('cursor', cursor);
  const path = isSearch ? 'app.bsky.feed.searchPosts' : 'app.bsky.feed.getFeed';
  // The public host answers searchPosts with 403 (seen 2027-01-01); the other one still serves it.
  const res = await axios.get(`${isSearch ? BSKY_HOSTS[0] : BSKY_PUBLIC}/${path}?${params}`, {
    timeout: FEED_TIMEOUT, headers: { 'User-Agent': UA },
  });
  // searchPosts returns `posts`; getFeed returns `feed` wrapping each post.
  const rows = isSearch
    ? (res.data?.posts || [])
    : (res.data?.feed || []).map((f) => f.post).filter(Boolean);
  return {
    items: rows.filter((p) => p && p.uri).map((p) => {
      // An at:// uri is not a link anybody can open. The web URL is built from
      // the author's handle plus the record key at the end of the uri.
      const rkey = String(p.uri).split('/').pop();
      const handle = p.author?.handle;
      const web = handle && rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : null;
      return {
        nsfw: (p.labels || []).some((l) => ADULT_LABELS.has(String(l?.val || '').toLowerCase())),
        id: String(p.uri),
        platform: 'Bluesky',
        lang: Array.isArray(p.record?.langs) ? p.record.langs[0] || null : null, // the network's own label
        title: (p.record?.text || '').slice(0, 200) || '(no text)',
        url: web,
        permalink: web,
        snippet: (p.record?.text || '').slice(0, 400) || null,
        author: handle ? `@${handle}` : null,
        subreddit: null,
        date: p.record?.createdAt || p.indexedAt || null,
        score: typeof p.likeCount === 'number' ? p.likeCount : null,
        comments: typeof p.replyCount === 'number' ? p.replyCount : null,
        thumbnail: p.embed?.images?.[0]?.thumb || p.embed?.external?.thumb || null,
        flair: null,
      };
    }).filter((r) => r.url),
    next: res.data?.cursor || null,
  };
}

// Lemmy is the fediverse's Reddit: link aggregation, communities, scores — the
// same shape the feed already renders for Reddit, from a network that has not
// closed its API.
const LEMMY_HOST = process.env.LEMMY_INSTANCE || 'https://lemmy.world';

async function fetchLemmy(query, limit, cursor) {
  const page = Number.isInteger(cursor) ? cursor : 1;
  const params = new URLSearchParams(
    query
      ? { q: query, limit: String(limit), page: String(page), type_: 'Posts', listing_type: 'All' } // 'All' also searches comments and people: 9 s
      : { limit: String(limit), page: String(page), sort: 'Hot', type_: 'All' },
  );
  const path = query ? 'search' : 'post/list';
  const res = await axios.get(`${LEMMY_HOST}/api/v3/${path}?${params}`, {
    timeout: query ? 9000 : FEED_TIMEOUT, headers: { 'User-Agent': UA },
  });
  const rows = (query ? res.data?.posts : res.data?.posts) || [];
  return {
    items: rows.filter((v) => v?.post?.id).map((v) => ({
      id: String(v.post.id),
      platform: 'Lemmy',
      nsfw: !!(v.post.nsfw || v.community?.nsfw),
      title: v.post.name,
      // A Lemmy post either links out or is a self post; ap_id is always the
      // post itself, so it is the honest permalink either way.
      url: v.post.url || v.post.ap_id,
      permalink: v.post.ap_id,
      snippet: v.post.body ? String(v.post.body).slice(0, 400) : null,
      author: v.creator?.name ? `@${v.creator.name}` : null,
      // Lemmy communities read exactly like subreddits, and the card already
      // has a slot that renders one.
      subreddit: v.community?.name ? `c/${v.community.name}` : null,
      date: v.post.published || null,
      score: typeof v.counts?.score === 'number' ? v.counts.score : null,
      comments: typeof v.counts?.comments === 'number' ? v.counts.comments : null,
      thumbnail: v.post.thumbnail_url || null,
      flair: null,
    })),
    // Page-numbered, and a short page is the last one.
    next: rows.length === limit ? page + 1 : null,
  };
}

// ── the community pool, and why it is the floor under the whole feed ────────
//
// Every other source in this file is somebody else's server, and all of them
// can refuse us at once — Reddit already does from the deployment. This one is
// our own table (community_media, migration 018), submitted by people using the
// site, so it answers whenever Postgres does. It is what stops "every upstream
// is having a bad day" from rendering as an empty page.
//
// It is also the only lawful route to the platforms with no free read API at
// all: somebody drops a link, it renders through the platform's own embed, and
// the creator keeps their view. Nothing is copied or re-hosted.
function normaliseCommunity(rows) {
  return rows.map((r) => ({
    id: String(r.id),
    platform: 'Community',
    title: r.title || r.pageUrl,
    url: r.pageUrl,
    permalink: r.pageUrl,
    snippet: null,
    // The PLATFORM it came from, which is the honest "who" here — a submitted
    // link has a submitter, but naming them would turn an anonymous
    // contribution into an attributed one.
    author: r.platform || null,
    subreddit: null,
    date: null,
    score: null,
    comments: null,
    thumbnail: r.poster || null,
    flair: r.kind || null,
    // ADDITIVE — every other field above is unchanged. `r` already went
    // through MediaService.toSource() (via list()/search() above), which
    // resolved `src`/`kind`/`vertical` from MediaService.classifyMedia() at
    // submit time. Carrying them through means the feed client can trust that
    // classification directly instead of re-deriving it a second time from
    // `url` with getPlayable() — a plain client-side call would get the same
    // answer for a well-formed submission, but this is the one source that
    // was already vetted, so there is no reason to guess again.
    src: r.src || null,
    kind: r.kind || null,
    ...(r.vertical ? { vertical: true } : {}),
    // WHAT THE CARD BADGES. `community` marks a row as hosted here rather than
    // read from someone else's platform, and `anonymous` says whether anybody
    // claimed it. Both come from the row, not from who is asking, so every
    // viewer is told the same thing about the same post.
    community: true,
    ...(r.anonymous === undefined ? {} : { anonymous: !!r.anonymous }),
  }));
}

async function fetchCommunity(query, limit, cursor) {
  const { MediaService } = require('../services/MediaService');
  const offset = Number.isInteger(cursor) ? cursor : 0;
  const rows = query
    ? await MediaService.search({ q: query, limit })
    : await MediaService.list({ limit, offset, sort: 'new' });
  return {
    items: normaliseCommunity(rows || []),
    // A short page is the last page. Search has no offset paging at all, so it
    // reports itself exhausted rather than repeating.
    next: !query && (rows || []).length === limit ? offset + limit : null,
  };
}

async function fetchReddit(query, limit, after) {
  const params = query
    ? new URLSearchParams({ q: query, sort: 'hot', limit, type: 'link', t: 'week' })
    : new URLSearchParams({ limit });
  if (after) params.set('after', after);
  // /hot.json is the keyless popular listing — the honest stand-in for a home
  // feed until a token can ask for the real one.
  const path = query ? 'search.json' : 'hot.json';

  const tried = [];
  for (const host of REDDIT_HOSTS) {
    try {
      const res = await axios.get(`${host}/${path}?${params}`, {
        timeout: FEED_TIMEOUT,
        // Reddit 429s a default user agent almost immediately. This header is
        // the only reason any of this works unauthenticated.
        headers: { 'User-Agent': UA },
      });
      return {
        items: normaliseReddit(res.data?.data?.children?.map((c) => c.data) || [], query),
        next: res.data?.data?.after || null,
      };
    } catch (err) {
      tried.push(`${new URL(host).host}: ${upstreamReason(err)}`);
    }
  }
  // ── THE KEYLESS DOORS ARE ALL SHUT. TRY THE PUBLIC INDEX. ─────────────────
  //
  // Every host above 403s from the deployment — confirmed in production, not
  // suspected. The old answer was "register an OAuth app", and that door turned
  // out to be shut too: Reddit limits new Data API registration to moderation
  // tools, and the Devvit app we do have carries no OAuth credential.
  //
  // But Reddit posts are PUBLIC WEB PAGES, indexed like any other, and we run a
  // metasearch instance that queries those indexes. So rather than a credential
  // we cannot get, this reads what is already public — the same way a person
  // following a search result would. No key, no account, no approval.
  //
  // Only reached when the keyless walk has failed, so a deployment that CAN
  // read Reddit directly still gets the richer JSON (scores, comment counts,
  // subreddits) that search results do not carry.
  if (publicSocialConfigured()) {
    try {
      const viaSearch = await fetchPublicSocial({
        platform: 'reddit', topic: query || 'reddit', limit, cursor: 1,
      });
      if (viaSearch.items.length) return viaSearch;
    } catch (searxErr) {
      tried.push(`searxng: ${searxErr.message}`);
    }
  }

  // Carries WHICH host said WHAT. "Reddit unavailable" on its own cannot tell
  // a blocked deployment IP from an outage from a bad query, and that
  // difference is the whole diagnosis.
  const err = new Error(`Reddit unreachable — ${tried.join(' · ')}`);
  err.attempts = tried;
  throw err;
}

async function fetchHackerNews(query, limit, page = 0) {
  const params = new URLSearchParams({ tags: query ? 'story' : 'front_page', hitsPerPage: limit, page });
  if (query) params.set('query', query);
  const res = await axios.get(`https://hn.algolia.com/api/v1/search?${params}`, { timeout: FEED_TIMEOUT });
  const { hits = [], nbPages = 0, page: got = 0 } = res.data || {};
  return { items: normaliseHN(hits), next: got + 1 < nbPages ? got + 1 : null };
}

async function fetchGitHub(query, limit, page = 1) {
  // GitHub's search REQUIRES a q, so the home feed asks a question that means
  // "things people care about, recently touched" rather than sending nothing.
  const params = new URLSearchParams({
    q: query || 'stars:>1000',
    sort: query ? 'stars' : 'updated',
    order: 'desc',
    per_page: limit,
    page,
  });
  const res = await axios.get(`https://api.github.com/search/repositories?${params}`, {
    timeout: FEED_TIMEOUT,
    headers: { Accept: 'application/vnd.github.v3+json', 'User-Agent': UA },
  });
  const items = normaliseGitHub(res.data?.items || []);
  // Unauthenticated search caps out at 1000 results; asking past that 422s.
  const more = items.length === Number(limit) && page * limit < 1000;
  return { items, next: more ? page + 1 : null };
}

/**
 * POST /api/social/feed
 * body: { query?: string, platforms?: string[], cursor?: {…}, limit?: number }
 *
 * platforms defaults to every source below when omitted or ['all']:
 * reddit, hackernews, github, news (Google News RSS, keyless), community
 * (our own submitted-media pool, which answers whenever Postgres does) and
 * creators (the partner-roster's own uploads, fanned out across their
 * channels — see fetchCreatorsFeed in routes/creators.js).
 * QUERY IS OPTIONAL: with one this searches, without one it returns the
 * popular listing — which is what an unauthenticated "home feed" honestly is.
 * `cursor` is the previous response's `nextCursor`, per platform.
 *
 * Returns: { query, results, platforms: {…}, nextCursor: {…}, errors: {…} }
 */
/**
 * The scrape-and-merge behind POST /feed: fans out to the requested sources and
 * returns the response body. Its own function so the daily top-posts rebuild
 * (routes/cron.js) can run exactly what a visitor's request runs.
 */
async function buildFeedPayload({ q, requestedPlatforms, cur, limit, allowAdult, creator, kind = 'all', since = 'any', order = 'mix', vibes = false, clips = false }) {
  const all = !requestedPlatforms || requestedPlatforms.includes('all');
  const want = (p) => all || requestedPlatforms.includes(p);
  const NONE = { items: [], next: null };
  // CLIPS with nothing typed: these networks are asked for videos, not for their top posts.
  const clip = (id) => clips && !q && ClipFeed.CLIP_NETWORKS.includes(id);
  // The SearXNG networks and the shared Instagram links are guarded inside their own sources.
  const clipsFrom = (id) => {
    const fetchPage = () => ClipFeed.fetchClips(id, limit, cur[id], (seed) => fetchSharedOnBluesky('instagram', seed, limit, undefined));
    return SERVER_TTL[id] ? guarded(id, '\0clips', limit, cur[id], fetchPage) : fetchPage();
  };

  // ONE seed lookup per request, not one per source. Six platforms searching
  // the same topic is the point — it is a timeline about what is happening,
  // not six unrelated searches — and it also means one headline lookup rather
  // than six. Cached for ten minutes inside FeedSeeds.
  // Reddit is excluded: it has its own source, which tries the keyless JSON
  // endpoints first and only then falls back to this same SearXNG path.
  // Listing it here too would fetch it twice.
  const SEARX_IDS = Object.keys(PLATFORM_DOMAINS).filter((id) => id !== 'reddit');
  const needSeeds = !q && SEARX_IDS.some((id) => want(id) && !clip(id));
  // VIBES (owner, 2026-12-15): with no typed query the social lanes ask for funny /
  // wholesome / epic posts instead of today's headlines — see services/VibeFilter.js.
  const seeds = needSeeds ? (vibes ? [...(await CommunityTaste.load()).seeds, ...VibeFilter.VIBE_SEEDS] : await seedTopics(6)) : [];
    // One community per request; 'funny' is the one that reliably fills the lane.
  const redditQ = q || (vibes && want('reddit') ? 'funny' : '');

  // Kick off all requested platform fetches in parallel; each is
  // independently fault-tolerant — a single failure doesn't kill the rest.
  const [redditResult, hnResult, ghResult, newsResult, communityResult,
         mastodonResult, blueskyResult, lemmyResult, creatorsResult,
         newsVideoResult, marketsVideoResult, podcastResult, funResult, channelsResult, ...searxResults] = await Promise.allSettled([
    want('reddit') ? guarded('reddit', redditQ, limit, cur.reddit, () => fetchRedditBest(redditQ, limit, cur.reddit)) : Promise.resolve(NONE),
    want('hackernews') ? guarded('hackernews', q, limit, cur.hackernews, () => fetchHackerNews(q, limit, cur.hackernews)) : Promise.resolve(NONE),
    want('github') ? guarded('github', q, limit, cur.github, () => fetchGitHub(q, limit, cur.github)) : Promise.resolve(NONE),
    want('news') ? guarded('news', q, limit, cur.news, () => fetchNews(q, limit, cur.news)) : Promise.resolve(NONE),
    want('community') ? fetchCommunity(q, limit, cur.community) : Promise.resolve(NONE),
    clip('mastodon') && want('mastodon') ? clipsFrom('mastodon') : want('mastodon') ? guarded('mastodon', q, limit, cur.mastodon, () => fetchMastodon(q, limit, cur.mastodon)) : Promise.resolve(NONE),
    clip('bluesky') && want('bluesky') ? clipsFrom('bluesky') : want('bluesky') ? guarded('bluesky', q, limit, cur.bluesky, () => fetchBluesky(q, limit, cur.bluesky)) : Promise.resolve(NONE),
    clip('lemmy') && want('lemmy') ? clipsFrom('lemmy') : want('lemmy') ? guarded('lemmy', q, limit, cur.lemmy, () => fetchLemmy(q, limit, cur.lemmy)) : Promise.resolve(NONE),
    want('creators') ? fetchCreatorsFeed(q, limit, cur.creators, creator, kind, since, order) : Promise.resolve(NONE),
    // YouTube coverage of today's news and markets. Asked for BY NAME only:
    // 'all' does not include them (a merged timeline of everything is not
    // improved by two more video lanes it never asked for, and each costs a
    // search), so the Browse categories that want them list them.
    requestedPlatforms?.includes('newsvideo') ? fetchVideoLane('newsvideo', q, limit, cur.newsvideo) : Promise.resolve(NONE),
    requestedPlatforms?.includes('marketsvideo') ? fetchVideoLane('marketsvideo', q, limit, cur.marketsvideo) : Promise.resolve(NONE),
    requestedPlatforms?.includes('podcastvideo') ? fetchPodcastLane(q, limit, cur.podcastvideo) : Promise.resolve(NONE),
    requestedPlatforms?.includes('funvideo') ? fetchFunLane(q, limit, cur.funvideo) : Promise.resolve(NONE),
    // CHANNELS (owner, 2026-11-21): a name or a facebook.com link finds the
    // channel itself, ahead of the posts. First page only; never on the home feed.
    // The page names its platforms explicitly, so each lookup follows its own platform.
    q && !cur.channels && !creator && (want('tiktok') || want('facebook'))
      ? lookupChannels(q, { tiktok: want('tiktok'), facebook: want('facebook') })
      : Promise.resolve(NONE),
    // The SearXNG-backed platforms, in the fixed order of SEARX_IDS so the
    // results can be zipped back onto their ids below.
    ...SEARX_IDS.map((id) => (clip(id) && want(id) ? clipsFrom(id) : want(id)
      // Shared-on-Bluesky links are whatever is popular unless asked for something: under Vibes, ask.
      ? (SHARED[id] ? withSharedFirst(id, q || (vibes ? VibeFilter.seedFor(id, 1) : ''), limit, cur[id], (c) => fetchViaSearx(id, q, limit, c, seeds, vibes)) : fetchViaSearx(id, q, limit, cur[id], seeds, vibes))
      : Promise.resolve(NONE))),
  ]);

  const settle = (r) => (r.status === 'fulfilled' ? r.value : NONE);
  const reddit = safeFeed(settle(redditResult).items, allowAdult);
  const hackernews = safeFeed(settle(hnResult).items, allowAdult);
  const github = safeFeed(settle(ghResult).items, allowAdult);
  const news = safeFeed(settle(newsResult).items, allowAdult);
  const community = safeFeed(settle(communityResult).items, allowAdult);
  const mastodon = safeFeed(settle(mastodonResult).items, allowAdult);
  const bluesky = safeFeed(settle(blueskyResult).items, allowAdult);
  const lemmy = safeFeed(settle(lemmyResult).items, allowAdult);
  const creators = safeFeed(settle(creatorsResult).items, allowAdult);
  const newsvideo = safeFeed(settle(newsVideoResult).items, allowAdult);
  const marketsvideo = safeFeed(settle(marketsVideoResult).items, allowAdult);
  const podcastvideo = safeFeed(settle(podcastResult).items, allowAdult);
  const funvideo = safeFeed(settle(funResult).items, allowAdult);
  const channels = safeFeed(settle(channelsResult).items, allowAdult);

  // Zip the SearXNG results back onto their ids. Built as objects rather than
  // named consts because there are six of them and they are all identical —
  // spreading these into the response keeps `platforms`, `nextCursor` and
  // `errors` the same shape they have always been, one key per source.
  const searxItems = {};
  const searxCursors = {};
  const searxErrors = {};
  SEARX_IDS.forEach((id, i) => {
    const r = searxResults[i];
    searxItems[id] = safeFeed(settle(r).items, allowAdult);
    searxCursors[id] = settle(r).next;
    searxErrors[id] = r.status === 'rejected' ? (r.reason?.message || 'unavailable') : null;
    if (r.status === 'rejected') logger.warn(`${id} feed failed:`, r.reason?.message);
  });
  const searxAll = SEARX_IDS.flatMap((id) => searxItems[id]);

  if (redditResult.status === 'rejected') logger.warn('Reddit feed failed:', redditResult.reason?.message);
  if (hnResult.status === 'rejected') logger.warn('HN feed failed:', hnResult.reason?.message);
  if (ghResult.status === 'rejected') logger.warn('GitHub feed failed:', ghResult.reason?.message);
  if (newsResult.status === 'rejected') logger.warn('News feed failed:', newsResult.reason?.message);
  if (communityResult.status === 'rejected') logger.warn('Community feed failed:', communityResult.reason?.message);
  if (mastodonResult.status === 'rejected') logger.warn('Mastodon feed failed:', mastodonResult.reason?.message);
  if (blueskyResult.status === 'rejected') logger.warn('Bluesky feed failed:', blueskyResult.reason?.message);
  if (lemmyResult.status === 'rejected') logger.warn('Lemmy feed failed:', lemmyResult.reason?.message);
  if (creatorsResult.status === 'rejected') logger.warn('Creators feed failed:', creatorsResult.reason?.message);
  if (newsVideoResult.status === 'rejected') logger.warn('News video lane failed:', newsVideoResult.reason?.message);
  if (marketsVideoResult.status === 'rejected') logger.warn('Market video lane failed:', marketsVideoResult.reason?.message);

  // Merged chronological feed across all platforms
  const posts_merged = [...reddit, ...hackernews, ...github, ...news, ...community,
    ...mastodon, ...bluesky, ...lemmy, ...creators, ...newsvideo, ...marketsvideo, ...podcastvideo, ...funvideo, ...searxAll].sort((a, b) => {
    if (!a.date && !b.date) return 0;
    if (!a.date) return 1;
    if (!b.date) return -1;
    return new Date(b.date) - new Date(a.date);
  });
  // Channels lead: they are what a name search is for, and they have no date to
  // sort by. Drop any post that is the very same page.
  const channelUrls = new Set(channels.map((c) => c.url));
  const all_results = [...channels, ...posts_merged.filter((p) => !channelUrls.has(p.url))];

  return {
    query: q,
    results: all_results,
    platforms: {
      reddit, hackernews, github, news, community, mastodon, bluesky, lemmy, creators, newsvideo, marketsvideo, podcastvideo, funvideo, channels, ...searxItems,
    },
    // What to send back to continue. A platform that has run out reports
    // null, which is how the client knows to stop asking rather than
    // spinning on an endpoint that will keep returning the same page.
    nextCursor: {
      reddit: settle(redditResult).next,
      hackernews: settle(hnResult).next,
      github: settle(ghResult).next,
      news: settle(newsResult).next,
      community: settle(communityResult).next,
      mastodon: settle(mastodonResult).next,
      bluesky: settle(blueskyResult).next,
      lemmy: settle(lemmyResult).next,
      creators: settle(creatorsResult).next,
      newsvideo: settle(newsVideoResult).next,
      marketsvideo: settle(marketsVideoResult).next,
      podcastvideo: settle(podcastResult).next,
      funvideo: settle(funResult).next,
      channels: null,
      ...searxCursors,
    },
    // WHY, not just THAT.
    //
    // This used to say 'unavailable' for every kind of failure, and the
    // client threw the field away entirely — so a platform being blocked, a
    // platform timing out and a platform genuinely having no posts all
    // looked identical from the outside: an empty feed and no explanation.
    // That is what "the feed won't load" was, and it is unfixable from a
    // screenshot when the only symptom is nothing.
    errors: {
      reddit: redditResult.status === 'rejected' ? (redditResult.reason?.message || 'unavailable') : null,
      hackernews: hnResult.status === 'rejected' ? (hnResult.reason?.message || 'unavailable') : null,
      github: ghResult.status === 'rejected' ? (ghResult.reason?.message || 'unavailable') : null,
      news: newsResult.status === 'rejected' ? (newsResult.reason?.message || 'unavailable') : null,
      community: communityResult.status === 'rejected' ? (communityResult.reason?.message || 'unavailable') : null,
      mastodon: mastodonResult.status === 'rejected' ? (mastodonResult.reason?.message || 'unavailable') : null,
      bluesky: blueskyResult.status === 'rejected' ? (blueskyResult.reason?.message || 'unavailable') : null,
      lemmy: lemmyResult.status === 'rejected' ? (lemmyResult.reason?.message || 'unavailable') : null,
      creators: creatorsResult.status === 'rejected' ? (creatorsResult.reason?.message || 'unavailable') : null,
      newsvideo: newsVideoResult.status === 'rejected' ? (newsVideoResult.reason?.message || 'unavailable') : null,
      marketsvideo: marketsVideoResult.status === 'rejected' ? (marketsVideoResult.reason?.message || 'unavailable') : null,
      podcastvideo: podcastResult.status === 'rejected' ? (podcastResult.reason?.message || 'unavailable') : null,
      funvideo: funResult.status === 'rejected' ? (funResult.reason?.message || 'unavailable') : null,
      channels: channelsResult.status === 'rejected' ? (channelsResult.reason?.message || 'unavailable') : null,
      ...searxErrors,
    },
  };
}

// THE AGGREGATE "TOP" (owner, 2026-12-15) asks for social networks AND the Creators /
// News / Markets lanes in one request. Each part is answered on its own (the social half
// and every video lane from the daily cache, anything else live) and joined here.
// `parts` is [{ ids, payload }]; a source's posts, cursor and error come from the part that owns it.
function mergePayloads(parts) {
  if (parts.length === 1) return parts[0].payload;
  const pick = (key) => {
    const out = {};
    for (const { payload } of parts) for (const k of Object.keys(payload[key] || {})) out[k] ??= payload[key][k];
    for (const { ids, payload } of parts) for (const id of ids) out[id] = payload[key]?.[id] ?? (key === 'platforms' ? [] : null);
    return out;
  };
  const results = parts.flatMap(({ payload }) => payload.results || []).sort((a, b) => {
    if (!a.date && !b.date) return 0;
    if (!a.date) return 1;
    if (!b.date) return -1;
    return new Date(b.date) - new Date(a.date);
  });
  return { ...parts[0].payload, results, platforms: pick('platforms'), nextCursor: pick('nextCursor'), errors: pick('errors') };
}

router.post('/feed', optionalAuth, async (req, res) => {
  try {
    const { query, platforms: requestedPlatforms, cursor, limit: rawLimit } = req.body || {};
    const allowAdult = req.body?.safeSearch === 'off' && !!req.user?.isAuthenticated;
    // An empty query used to be a 400. It is the home feed now, so the only
    // bad input left is a non-string that is not absent.
    const q = typeof query === 'string' ? query.trim() : '';
    if (query !== undefined && typeof query !== 'string') {
      return res.status(400).json({ error: 'query must be a string' });
    }

    const limit = Math.min(Math.max(parseInt(rawLimit, 10) || 20, 1), 50);
    const cur = cursor && typeof cursor === 'object' ? cursor : {};
    const filters = FeedFilters.normalize(req.body?.filters);
    // VIBES: the light-hearted social feed. Only the social lanes are changed.
    const vibes = VibeFilter.wanted(req.body?.vibes, requestedPlatforms);
    // CLIPS ONLY: see services/ClipFeed.js. Sources that never say what is a video are not asked.
    const clips = ClipFeed.wanted(req.body?.clips, requestedPlatforms, q);
    const asked = Array.isArray(requestedPlatforms) ? (clips ? ClipFeed.lanes(requestedPlatforms) : requestedPlatforms) : null;
    const extra = {
      // The creators lane's isolate-one-creator and Shorts/Videos filter. A request
      // that includes that lane is never cacheable (keyFor), so these never need to
      // be part of a cache key.
      creator: typeof req.body?.creator === 'string' ? req.body.creator.slice(0, 64) : undefined,
      kind: ['short', 'video'].includes(req.body?.kind) ? req.body.kind : 'all',
      // The feed's Sort By / Order / Date filter reaches the Creators lane here
      // so it is applied BEFORE paging; every lane is then filtered again,
      // after the cache, by FeedFilters.apply below.
      ...FeedFilters.creatorsParams(filters),
    };
    // Each post's language is worked out ONCE, here, before anything is cached;
    // the per-visitor Local/Global filter below is then just a filter.
    const build = async (platformsWanted) => ContentLang.annotate(await buildFeedPayload({
      q, requestedPlatforms: platformsWanted, cur, limit, allowAdult, vibes, clips, ...extra,
    }));


    const socialIds = asked && !asked.includes('all') ? asked.filter((p) => TOP_NETWORKS.includes(p)) : [];
    // A video lane is the same for everyone unless this request narrows it: a typed search,
    // or (Creators only) one creator, a Shorts/Videos choice or a filter applied before paging.
    const narrowed = !!extra.creator || extra.kind !== 'all' || FeedFilters.isActive(filters);
    const laneRequest = (lane) => ({ lane, query: q, cursor: cur[lane], limit, adult: allowAdult });
    const laneIds = asked && !asked.includes('all')
      ? [...new Set(asked)].filter((p) => TopFeedCache.laneKeyFor(laneRequest(p)) && !(p === 'creators' && narrowed)) : [];
    const restIds = asked ? asked.filter((p) => !socialIds.includes(p) && !laneIds.includes(p)) : [];
    const serveTop = (ids) => TopFeedCache.serve(
      TopFeedCache.keyFor({ platforms: ids, query: q, cursor: cur, limit, adult: allowAdult, vibes, clips }),
      () => build(ids), { platforms: ids || [] },
    );
    let payload; let cache;
    if (laneIds.length || (socialIds.length && restIds.length)) {
      const parts = await Promise.all([
        ...(socialIds.length ? [serveTop(socialIds).then((r) => ({ ids: socialIds, ...r }))] : []),
        ...laneIds.map((lane) => TopFeedCache.serveLane(laneRequest(lane), () => build([lane])).then((r) => ({ ids: [lane], ...r }))),
        ...(restIds.length ? [build(restIds).then((p) => ({ ids: restIds, payload: p, cache: 'bypass' }))] : []),
      ]);
      payload = mergePayloads(parts);
      cache = parts.length > 1 ? `split-${parts[0].cache}` : parts[0].cache;
      if (laneIds.length) res.set('X-Truegle-Lanes', parts.filter((p) => laneIds.includes(p.ids[0])).map((p) => `${p.ids[0]}=${p.cache}`).join(';'));
    } else {
      ({ payload, cache } = await serveTop(asked || requestedPlatforms));
    }
    res.set('X-Truegle-Cache', cache);
    // LANGUAGE (owner, 2026-11-09): Local = only the visitor's language; Global =
    // the visitor's language first. `lang` is the device's language, sent by the page.
    const lang = typeof req.body?.lang === 'string' ? req.body.lang.slice(0, 12) : '';
    const langMode = req.body?.langMode === 'global' ? 'global' : 'local';
    const played = clips ? ClipFeed.apply(payload) : payload;
    const clean = allowAdult ? played : safePayload(played);
    const lit = vibes ? VibeFilter.apply(clean) : clean;
    // Everyone's thumbs (services/CommunityTaste.js): after the cache, like the filters.
    const liked = CommunityTaste.apply(lit, await CommunityTaste.load());
    return res.json(FeedFilters.apply(lang ? ContentLang.filterByLang(liked, { lang, mode: langMode }) : liked, filters));
  } catch (error) {
    logger.error('Social feed error:', error);
    return res.status(500).json({ error: 'Social feed unavailable', details: 'Service error' });
  }
});

router.buildFeedPayload = buildFeedPayload;
router.__serverGuard = serverGuard;
module.exports = router;