/**
 * VIBES (owner, 2026-12-15) — a light-hearted social feed.
 *
 * The social networks' top posts are dominated by global politics and bad news.
 * Vibes keeps only the funny, wholesome, satisfying and epic. It is TWO things:
 *
 *   1. SEEDS  — what the social lanes ask for when nobody typed anything
 *      (VIBE_SEEDS, VIBE_REDDIT_SEEDS), so the posts that come back are funny
 *      to begin with. Used by buildFeedPayload in routes/social.js.
 *   2. A FUN TEST and a BLOCKLIST — a safety net applied AFTER the cache to the social lanes,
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

// Shared seed rotation for the social lanes (one per page of scrolling).
// The owner's list (2026-12-24): animals, stand-up, funny reels, fails, people being people.
const VIBE_SEEDS = ['funny reels', 'funny animals', 'stand up comedy', 'epic fails', 'cute cats',
  'funny dogs', 'planet fitness funny', 'tweaker geographic', 'wholesome', 'pranks'];

// Reddit is searched as `reddit.com/r <topic>`, so subreddit names work as topics.
const VIBE_REDDIT_SEEDS = ['funny', 'aww', 'Whatcouldgowrong', 'AnimalsBeingDerps', 'StandUpComedy',
  'instant_regret', 'mademesmile', 'ContagiousLaughter', 'maybemaybemaybe', 'Unexpected',
  'AnimalsBeingBros', 'holdmybeer', 'oddlysatisfying', 'HumansBeingBros', 'PublicFreakout_fitness'];

// Networks whose posts are nearly all politics and news: not part of Vibes at all.
const BLOCKED_LANES = new Set(['rumble', 'truthsocial']);

// PROVE IT IS FUN (owner, 2026-12-24: "no politics whatsoever"). A blocklist cannot
// keep up with the news, so a post also has to show it is humor, animals or good
// vibes: by its community, or by a word or hashtag in its own text.
const FUN_COMMUNITIES = new Set([...VIBE_REDDIT_SEEDS.map((x) => x.toLowerCase()),
  'cat', 'cats', 'dogs', 'memes', 'meme', 'comics', 'funny', 'lemmyshitpost', 'aww', 'eyebleach',
  'animalsbeingjerks', 'superbowl']);
const FUN_RE = new RegExp('(?:^|[^\\p{L}\\p{N}])(?:funny|funniest|hilarious|lol|lmao|comedy|comedian|'
  + 'stand[ -]?up|jokes?|memes?|humou?r|fails?|pranks?|bloopers?|satisfying|wholesome|cute|adorable|'
  + 'feel[ -]good|cats?|kittens?|dogs?|doggo|pupp(?:y|ies)|animals?|pets?|otters?|pandas?|capybaras?|'
  + 'raccoons?|planet fitness|gym fails?|tweaker)(?=$|[^\\p{L}\\p{N}])'
  + '|#\\w*(?:cats?of|dogs?of|caturday|funny|meme|comedy)\\w*', 'iu');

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
  'politics', 'political', 'election', 'elections', 'ballot', 'voters', 'campaign trail',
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
  'breaking news', 'protest', 'protests', 'protesters', 'riot', 'riots',
  'news', 'government', 'governments', 'mayor', 'minister', 'democracy', 'democratic', 'hitler',
  'musk', 'spacex', 'afd', 'lincoln project', 'turning point', 'amfest', 'real america',
  'atheism', 'religion', 'election', 'arrested', 'police', 'court', 'euth', 'rescue only',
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
  if (m) return `word:${m[0].trim().toLowerCase()}`;
  return FUN_COMMUNITIES.has(sub) || FUN_RE.test(text) ? '' : 'not-fun';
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

/** The seed a social lane should ask for on `page` (1-based or a cursor), or null. */
function seedFor(lane, page) {
  if (!isSocialLane(lane)) return null;
  const list = lane === 'reddit' ? VIBE_REDDIT_SEEDS : VIBE_SEEDS;
  const n = Number.isInteger(page) && page > 0 ? page : 1;
  return list[(n - 1) % list.length];
}

module.exports = { apply, blockedReason, seedFor, VIBE_PLATFORMS, VIBE_SEEDS, VIBE_REDDIT_SEEDS };
