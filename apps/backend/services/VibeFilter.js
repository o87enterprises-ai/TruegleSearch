/**
 * VIBES (owner, 2026-12-15) — a light-hearted social feed.
 *
 * The social networks' top posts are dominated by global politics and bad news.
 * Vibes keeps only the funny, wholesome, satisfying and epic. It is TWO things:
 *
 *   1. SEEDS  — what the social lanes ask for when nobody typed anything
 *      (VIBE_SEEDS, VIBE_REDDIT_SEEDS), so the posts that come back are funny
 *      to begin with. Used by buildFeedPayload in routes/social.js.
 *   2. A BLOCKLIST — a safety net applied AFTER the cache to the social lanes,
 *      because a funny search still leaks the occasional political post.
 *      Match is on whole words in a post's own text, so "Warcraft" and
 *      "Trumpet" are safe; the lists lean toward dropping a borderline post
 *      over letting one through.
 *
 * ONLY the social lanes are touched (VIBE_PLATFORMS). News, Markets, Creators,
 * Tube/Collections and every other lane pass through unchanged — the owner was
 * explicit that this is the social feed only.
 *
 * Applied per request, like FeedFilters / ContentLang. Never mutates its input.
 */
const VIBE_PLATFORMS = new Set(['instagram', 'facebook', 'tiktok', 'x', 'reddit', 'bluesky',
  'mastodon', 'lemmy', 'truthsocial', 'rumble', 'pinterest']);

// Nearly all politics and news, so not part of Vibes at all (owner, 2026-12-24).
// Rumble came back on 2027-01-01 (owner): fun searches only, through the same word filter.
const BLOCKED_LANES = new Set(['truthsocial']);

// Shared seed rotation for the social lanes (one per page of scrolling).
const VIBE_SEEDS = ['funny', 'cute animals', 'satisfying', 'diy', 'dance', 'stand up comedy',
  'fail', 'cars', 'wholesome', 'epic', 'incredible talent', 'feel good'];

// Reddit is searched as `reddit.com/r <topic>`, so subreddit names work as topics.
// Video-heavy, light-hearted communities.
const VIBE_REDDIT_SEEDS = ['funny', 'oddlysatisfying', 'aww', 'mademesmile', 'wholesomememes',
  'BeAmazed', 'HumansBeingBros', 'Unexpected', 'AnimalsBeingDerps', 'maybemaybemaybe',
  'Dance', 'StandUpComedy', 'DIY', 'cars', 'Whatcouldgowrong', 'toptalent', 'contagiouslaughter'];

// Networks whose search answers only some of the words well (checked live, 2027-01-01):
// Rumble answers 'epic' with crypto hype, and most words leave Pinterest almost empty.
const OWN_SEEDS = {
  rumble: ['cute animals', 'satisfying', 'funny animals', 'diy', 'fail'],
  pinterest: ['diy', 'cute animals', 'satisfying'],
};

// Subreddits / communities that are never light-hearted.
const BLOCKED_COMMUNITIES = new Set([
  'politics', 'worldnews', 'news', 'politicaldiscussion', 'conservative', 'liberal', 'democrats',
  'republican', 'neoliberal', 'socialism', 'anarchism', 'libertarian', 'ukraine', 'russia',
  'israel', 'palestine', 'israelpalestine', 'geopolitics', 'combatfootage', 'credibledefense',
  'noncredibledefense', 'collapse', 'politicalhumor', 'conspiracy', 'inthenews', 'usanews',
  'ukpolitics', 'canadapolitics', 'europe', 'anime_titties', 'worldpolitics', 'law', 'chinalife',
]);

const WORDS = [
  // people, parties, offices
  'trump', 'biden', 'harris', 'kamala', 'obama', 'putin', 'zelensky', 'zelenskyy', 'netanyahu',
  'xi jinping', 'starmer', 'macron', 'modi', 'erdogan', 'vance', 'desantis', 'pelosi',
  'democrat', 'democrats', 'democratic party', 'republican', 'republicans', 'gop', 'maga',
  'liberal', 'liberals', 'conservative', 'conservatives', 'leftist', 'leftists', 'right-wing',
  'left-wing', 'far-right', 'far-left', 'woke', 'dei', 'antifa', 'nazi', 'nazis', 'fascist',
  'fascism', 'communist', 'communism', 'socialist', 'socialism',
  'president', 'presidential', 'prime minister', 'congress', 'congressman', 'senator', 'senate',
  'parliament', 'white house', 'kremlin', 'pentagon', 'supreme court', 'politician', 'politicians',
  'politics', 'political', 'epstein', 'conspiracy', 'deep state', 'infowars', 'crypto', 'bitcoin', 'xrp', 'peeing', 'election', 'elections', 'ballot', 'voters', 'campaign trail',
  'impeach', 'impeachment', 'regime', 'government shutdown', 'tariff', 'tariffs', 'sanctions',
  'immigration', 'immigrants', 'deportation', 'deported', 'border wall', 'abortion', 'gun control',
  // places and conflicts
  'gaza', 'israel', 'israeli', 'hamas', 'hezbollah', 'palestine', 'palestinian', 'ukraine',
  'ukrainian', 'russia', 'russian army', 'kyiv', 'taiwan strait', 'north korea', 'iran', 'houthi',
  'nato', 'war', 'warfare', 'invasion', 'airstrike', 'airstrikes', 'missile', 'missiles',
  'bombing', 'troops', 'ceasefire', 'refugees', 'genocide', 'terror', 'terrorist', 'terrorism',
  // bad news
  'killed', 'murder', 'murdered', 'shooting', 'shooter', 'massacre', 'stabbing', 'assault',
  'rape', 'death toll', 'fatal', 'indicted',
  'died', 'dies', 'death', 'funeral', 'suicide', 'cancer', 'overdose', 'abuse', 'abused', 'cruelty',
  'kidnapped', 'arrested', 'racist', 'racism', 'kkk', 'stalker', 'drunk', 'casino', 'gambling', 'betting',
  'onlyfans', 'forex',
  // The default feed is for 18 and under too.
  'shit', 'shitty', 'bullshit', 'fuck', 'fucking', 'fucked', 'fucker', 'motherfucker', 'bitch', 'bitches', 'asshole', 'wtf',
  'breaking news', 'protest', 'protests', 'protesters', 'riot', 'riots',
];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const BLOCK_RE = new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${WORDS.map(esc).join('|')})(?=$|[^\\p{L}\\p{N}])`, 'iu');

/** Why a post is not light-hearted, or '' when it is. Exposed for tests. */
function blockedReason(post) {
  if (!post || typeof post !== 'object') return 'invalid';
  const sub = String(post.subreddit || '').replace(/^[rc]\//i, '').toLowerCase();
  if (sub && BLOCKED_COMMUNITIES.has(sub)) return `community:${sub}`;
  const text = [post.title, post.snippet, post.flair, post.author, post.subreddit]
    .filter((v) => typeof v === 'string').join(' \n ');
  const m = BLOCK_RE.exec(text);
  return m ? `word:${m[0].trim().toLowerCase()}` : '';
}

const postKey = (p) => `${p?.platform}:${p?.id}`;
const isSocialLane = (lane) => VIBE_PLATFORMS.has(lane);

/** A new payload with the non-light-hearted posts removed from the SOCIAL lanes only. */
function apply(payload) {
  if (!payload || typeof payload !== 'object') return payload;
  const removed = new Set();
  const platforms = {};
  for (const [lane, list] of Object.entries(payload.platforms || {})) {
    if (!isSocialLane(lane) || !Array.isArray(list)) { platforms[lane] = list; continue; }
    platforms[lane] = list.filter((p) => {
      if (!BLOCKED_LANES.has(lane) && !blockedReason(p)) return true;
      removed.add(postKey(p));
      return false;
    });
  }
  const results = Array.isArray(payload.results)
    ? payload.results.filter((p) => !removed.has(postKey(p)))
    : payload.results;
  return { ...payload, results, platforms };
}

// Picking a blocked network's own pill is asking for that network: no Vibes there.
const wanted = (vibes, platforms) => vibes === true
  && !(Array.isArray(platforms) && platforms.length === 1 && BLOCKED_LANES.has(platforms[0]));

/** The seed a social lane should ask for on `page` (1-based or a cursor), or null. */
// Each network starts at its own place in the list, so one page mixes kinds of clip
// instead of every network asking for "funny" at once.
function seedFor(lane, page) {
  if (!isSocialLane(lane)) return null;
  const list = OWN_SEEDS[lane] || (lane === 'reddit' ? VIBE_REDDIT_SEEDS : VIBE_SEEDS);
  const n = Number.isInteger(page) && page > 0 ? page : 1;
  const offset = OWN_SEEDS[lane] ? 0 : [...VIBE_PLATFORMS].indexOf(lane);
  return list[(n - 1 + offset) % list.length];
}

module.exports = { wanted, apply, blockedReason, seedFor, VIBE_PLATFORMS, VIBE_SEEDS, VIBE_REDDIT_SEEDS };
