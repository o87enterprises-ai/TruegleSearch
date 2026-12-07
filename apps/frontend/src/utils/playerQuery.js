// What people type into the player, understood the way they mean it.
//
// The player is used like YouTube's search box, so it has to accept the things
// people type there: a channel with an @handle, "videos BY someone", a bare
// title. Web search returns none of that usefully on its own — asking a
// general index for "ebk jaaybo" gets articles, lyric sites and reposts, which
// is why the results looked random and sparse.
//
// Two jobs here:
//   1. Pull the intent out of the text (a channel, a platform preference).
//   2. Turn it into a query the search backend actually answers well, which
//      means site-scoping to YouTube rather than hoping it ranks first.
//
// Bangs are the familiar shorthand (DuckDuckGo's, and everyone copies it), and
// the dork forms are what people who use search operators already type.

// !yt / !youtube          → YouTube only
// !reddit / !r <words>    → Reddit posts only
// !ch <name> / @<name>    → that channel
// channel:<name>          → same, operator form
// from:<name> / by:<name> → same, phrased the way people talk
const CHANNEL_OPERATORS = /(?:^|\s)(?:channel|from|by|author):("[^"]+"|\S+)/i;
const HANDLE = /(?:^|\s)@([A-Za-z0-9._-]{2,})/;
const PLATFORM_BANGS = {
  '!yt': 'youtube',
  '!youtube': 'youtube',
  '!tube': 'youtube',
  '!vimeo': 'vimeo',
  '!sc': 'soundcloud',
  '!soundcloud': 'soundcloud',
  '!tiktok': 'tiktok',
  '!reddit': 'reddit',
  '!r': 'reddit',
  '!web': 'any',        // escape hatch: search everything, not just video hosts
};

// Every platform the player can actually host, as a pickable chip.
//
// A provider is the same instruction as a bang (!yt, !reddit) — this is just
// the version you can tap. Both land in the same `platform` field.
//
// `channelLabel` and `prefix` exist because "the channel" is a DIFFERENT
// address on every platform, and using the wrong shape returns nothing:
// YouTube wants @handle, Reddit wants r/subreddit, SoundCloud wants a bare
// user slug. Naming each one correctly is the difference between the Channel
// chip working and looking broken.
export const PROVIDERS = [
  // "Anywhere", not "All" — the What row has its own All, and two chips
  // reading the same word in adjacent rows is the kind of thing that makes a
  // control feel arbitrary. It also just answers "where?" better.
  { id: 'all', label: 'Anywhere', site: '', category: 'videos', colour: '#9aa7b8', channelLabel: 'Channel', prefix: '@' },
  { id: 'youtube', label: 'YouTube', site: 'site:youtube.com', category: 'videos', colour: '#FF0000', channelLabel: 'Channel', prefix: '@' },
  // site: takes a DOMAIN. `site:reddit.com/r` is a path prefix, which only
  // Google honours — every other engine SearXNG fans out to treats it as
  // malformed and returns nothing, which is why Reddit searches came back
  // empty on the live index while passing against a mock.
  // 'social' is the backend's OWN Reddit path: SearXNG's social-media category
  // plus a Google query it builds itself. It does not depend on our site:
  // filter surviving, and — the reason this matters — it still answers when
  // SearXNG is cold, which 'web' and 'videos' may not.
  { id: 'reddit', label: 'Reddit', site: 'site:reddit.com', category: 'social', colour: '#FF4500', channelLabel: 'Subreddit', prefix: 'r/' },
  { id: 'vimeo', label: 'Vimeo', site: 'site:vimeo.com', category: 'videos', colour: '#1AB7EA', channelLabel: 'Creator', prefix: '' },
  // NOT "Artist" — the What row already has an Artist chip, and two chips with
  // the same word on screen is worse than a slightly duller label.
  { id: 'soundcloud', label: 'SoundCloud', site: 'site:soundcloud.com', category: 'web', colour: '#FF5500', channelLabel: 'Profile', prefix: '' },
  { id: 'tiktok', label: 'TikTok', site: 'site:tiktok.com', category: 'videos', colour: '#69C9D0', channelLabel: 'Creator', prefix: '@' },
  { id: 'dailymotion', label: 'Dailymotion', site: 'site:dailymotion.com', category: 'videos', colour: '#0066DC', channelLabel: 'Channel', prefix: '' },
  { id: 'rumble', label: 'Rumble', site: 'site:rumble.com', category: 'videos', colour: '#85C742', channelLabel: 'Channel', prefix: 'c/' },
  { id: 'odysee', label: 'Odysee', site: 'site:odysee.com', category: 'videos', colour: '#EF1970', channelLabel: 'Channel', prefix: '@' },
];
const PROVIDER_BY_ID = Object.fromEntries(PROVIDERS.map((p) => [p.id, p]));
export const providerMeta = (id) => PROVIDER_BY_ID[id] || PROVIDER_BY_ID.all;

const SITE = Object.fromEntries(
  PROVIDERS.filter((p) => p.site).map((p) => [p.id, p.site]),
);

const unquote = (v) => String(v || '').replace(/^"|"$/g, '').trim();

// "Darkwaters 9 channel" is how people say it; the channel is actually
// @DarkWaters9. Spoken names carry spaces the handle doesn't, so a channel is
// matched on its squashed form and searched for BOTH ways.
const squash = (v) => String(v || '').toLowerCase().replace(/[\s._-]/g, '');

// "Dark Waters 9" → "@darkwaters9". The one form the index answers.
//
// Provider-aware, because the prefix IS the address: r/askreddit is not
// @askreddit and searching for the wrong one returns nothing. Live-tested on
// YouTube — "Darkwaters 9" returns a film and a DND series, @darkwaters9
// returns the channel.
// Squashing ("Duck E Duck" -> "duckeduck") is a YOUTUBE-HANDLE rule: handles
// carry no spaces, so removing them is what makes the term match. It is wrong
// everywhere else — SoundCloud, Vimeo and Dailymotion slugs are hyphenated
// words, so "duck-e-duck" was being searched for as "duckeduck" and found
// nothing. Only platforms with a prefix (@ , r/ , c/) get the squash.
export const toHandle = (v, provider = 'youtube') => {
  // A LINK IS NOT A HANDLE. The Channel chip rewrites the box on every
  // keystroke, so pasting a URL while it was on produced
  // "r/https://wwwredditcom/r/aww/comments/..." — no longer a URL, so it went
  // to the search backend as a garbage query and came back with nothing. That
  // is what "not even direct links work" was. Pass links through untouched.
  const asText = String(v || '');
  if (/^\s*https?:\/\//i.test(asText)) return asText.trim();
  const { prefix } = providerMeta(provider === 'all' ? 'youtube' : provider);
  const stripped = String(v || '').replace(/^@+/, '').replace(/^r\//i, '').replace(/^c\//i, '').trim();
  if (!prefix) return stripped;          // hyphenated slug platforms: leave the words alone
  const bare = squash(stripped);
  return bare ? `${prefix}${bare}` : '';
};

/** What to call "the channel" on this provider — the Channel chip's label. */
export const channelLabel = (provider) => providerMeta(provider).channelLabel;

// A trailing (or leading) "channel" / "yt channel" is the user naming what
// they want, not part of the name: "dark waters 9 channel" means the channel.
const TRAILING_CHANNEL = /^(.*?)\s+(?:yt\s+|youtube\s+)?channel\s*$/i;
const LEADING_CHANNEL = /^channel\s+(?:for\s+)?(.+)$/i;

// What the user is looking for. YouTube's own chips are the model: people
// scan by one axis at a time, and "song" and "channel" want very different
// queries even for identical text.
export const SEARCH_SCOPES = [
  { id: 'all', label: 'All' },
  { id: 'shorts', label: 'Shorts' },
  { id: 'lists', label: 'Lists' },
  { id: 'channel', label: 'Channel' },
  { id: 'song', label: 'Track' },
  { id: 'artist', label: 'Artist' },
  { id: 'title', label: 'Title' },
  { id: 'topic', label: 'Topic' },
  { id: 'podcast', label: 'Podcast' },
];

// Shorts is the folded-in /shorts page. It is a scope rather than a route
// because the deck behind it — a vertical scroll-snap column you swipe — is
// the player's browse view, which already existed; the old page was a second
// copy of it with its own layout, its own search and its own drift.
//
// The one thing the page had that the player did not was the community_reels
// pool, which is a DIFFERENT table from community_media. Folding the route
// without folding that would have quietly orphaned every reel anyone
// submitted, so this scope is what reaches it (see usePlayerSearch).
export const isShortsScope = (scope) => scope === 'shorts';

// Lists is a scope that searches PLAYLISTS — your saved ones, then public ones —
// instead of single videos. See usePlayerSearch and utils/listRows.js.
export const isListsScope = (scope) => scope === 'lists';
const SCOPE_IDS = new Set(SEARCH_SCOPES.map((s) => s.id));

/**
 * @returns {{text, channel, platform, backendQuery, explicit}}
 *   text        — what's left after the operators are removed
 *   channel     — a channel/author name, if one was asked for
 *   platform    — a PROVIDERS id, 'any', or null
 *   backendQuery— what to actually send to search
 *   explicit    — the user asked for a platform/channel, so don't second-guess
 */
export function parsePlayerQuery(raw, scope = 'all', provider = 'all') {
  let text = String(raw || '').trim();
  // The provider chip is a default that a bang typed in the box can override —
  // typing "!yt" while Reddit is selected means you changed your mind.
  let platform = provider && provider !== 'all' && PROVIDER_BY_ID[provider] ? provider : null;
  let channel = null;
  const activeScope = SCOPE_IDS.has(scope) ? scope : 'all';

  // Bangs, anywhere in the string — people put them at either end.
  for (const [bang, value] of Object.entries(PLATFORM_BANGS)) {
    const re = new RegExp(`(?:^|\\s)${bang.replace('!', '\\!')}(?=\\s|$)`, 'i');
    if (re.test(text)) {
      platform = value;
      text = text.replace(re, ' ').trim();
    }
  }

  // !ch <name> — takes the next word, or a quoted phrase.
  const ch = /(?:^|\s)!ch\s+("[^"]+"|\S+)/i.exec(text);
  if (ch) {
    channel = unquote(ch[1]);
    text = text.replace(ch[0], ' ').trim();
  }

  const op = CHANNEL_OPERATORS.exec(text);
  if (op) {
    channel = channel || unquote(op[1]);
    text = text.replace(op[0], ' ').trim();
  }

  const handle = HANDLE.exec(text);
  if (handle) {
    channel = channel || handle[1];
    text = text.replace(handle[0], ' ').trim();
  }

  // "… channel" / "channel …" — said out loud rather than typed as an operator.
  if (!channel) {
    const trailing = TRAILING_CHANNEL.exec(text);
    const leading = !trailing && LEADING_CHANNEL.exec(text);
    if (trailing && trailing[1].trim()) { channel = trailing[1].trim(); text = ''; }
    else if (leading && leading[1].trim()) { channel = leading[1].trim(); text = ''; }
  }
  // The Channel chip says the whole box is a channel name.
  if (activeScope === 'channel' && !channel && text) { channel = text; text = ''; }

  // A channel without a platform means YouTube: that is where channels are.
  if (channel && !platform) platform = 'youtube';

  const explicit = !!(channel || platform || activeScope !== 'all' || (provider && provider !== 'all'));
  let site = platform && platform !== 'any' ? SITE[platform] || '' : '';

  // The HANDLE is the query. Tested against the live index: "Darkwaters 9"
  // returns a film and a DND series, an OR group of spellings returns nothing
  // useful (the provider doesn't honour the grouping), and @darkwaters9
  // returns the channel. So a channel is always normalised to its handle —
  // spaces out, leading @ on — and asked for exactly that way.
  let channelTerms = channel ? toHandle(channel, platform || 'youtube') : '';

  // A subreddit stays a TERM alongside the domain scope, for the same reason:
  // `site:reddit.com/r/aww` is a path filter most engines don't support.
  // `site:reddit.com "r/aww"` works everywhere and is nearly as sharp, since
  // the subreddit name appears in the URL and the page of every post in it.
  if (platform === 'reddit' && channelTerms) channelTerms = `"${channelTerms}"`;

  // Scope shapes the words around the query the way YouTube's chips do.
  // NO OR-GROUPS. This is the same lesson the channel query already carries:
  // the provider does not honour `(a OR b OR c)` and an ask containing one
  // comes back empty — which is what was wrong with the Song and Artist chips
  // on every platform, not just SoundCloud. Quoted phrases ARE honoured, so
  // exact-title stays quoted; the rest lean on one plain keyword.
  const shaped = {
    all: text,
    channel: '',
    song: text ? `${text} audio` : '',
    // NOT a quoted phrase. "Duck E. Duck" typed with a stray period matches
    // nothing exactly, and the engine then falls back to loose matching and
    // returns five unrelated things. Exact-phrase is what the Title chip is
    // FOR; Artist just needs a lexical nudge.
    artist: text ? `${text} music` : '',
    title: text ? `"${text}"` : '',
    topic: text,
    // Full episodes: the words that separate an episode from a clip.
    podcast: text ? `${text} podcast full episode` : 'podcast full episode',
  }[activeScope];

  const siteQuery = [site, channelTerms, shaped].filter(Boolean).join(' ').trim();

  // The category-scoped ask does NOT carry our site: filter. The backend's
  // social path appends its own ("… site:reddit.com OR site:twitter.com …"),
  // and stacking two site: clauses in one Google query returns nothing. What
  // keeps non-Reddit noise out is getPlayable(), which refuses every host in
  // that list except Reddit.
  const category = providerMeta(platform && platform !== 'any' ? platform : 'all').category || 'videos';
  const scopedQuery = category === 'social'
    ? [channelTerms, shaped].filter(Boolean).join(' ').trim()
    : siteQuery;

  // THE FALLBACK RUNG HAS TO ASK SOMETHING DIFFERENT. The live trace showed
  // `web 5→0 · web 5→0 · web 5→0` — the identical query three times, because
  // for most providers backendQuery and siteQuery are the same string. Asking
  // a question that already failed, twice more, is just latency.
  //
  // So the second rung drops the site: OPERATOR and uses the platform's name
  // as a plain KEYWORD. Not a cosmetic difference: engines that silently
  // ignore `site:` still rank soundcloud.com pages highly for the word
  // "soundcloud", and getPlayable() drops anything that isn't the real thing
  // anyway, so a looser question costs nothing.
  const keywordQuery = platform && platform !== 'any'
    ? [channelTerms, shaped, platform].filter(Boolean).join(' ').trim()
    : '';

  return {
    text, channel, platform, scope: activeScope, category,
    backendQuery: scopedQuery || siteQuery || text,
    siteQuery: siteQuery || text,
    keywordQuery: keywordQuery || siteQuery || text,
    explicit,
  };
}

// Rank playable results the way someone searching for something to watch
// expects: YouTube first (it is what they meant), then the other hosts we can
// actually play, and inside each group the ones that match the channel they
// asked for. Without this the list was whatever order the index returned,
// which is what "random and sparse" looked like.
// Reddit sits last: its embed is a post card rather than a player, so it is
// what you get when you asked for it, not what you get by default.
const HOST_RANK = { youtube: 0, vimeo: 1, soundcloud: 2, tiktok: 3, reddit: 8 };

/**
 * Keep ONLY the chosen platform's results.
 *
 * `site:` is unreliable — two live traces showed it returning zero for one
 * host and unrelated results for another — and the keyword fallback is looser
 * still by design. So the provider chip is enforced HERE, on rows we can
 * actually inspect, rather than trusted to an operator the index may ignore.
 * Picking SoundCloud now means SoundCloud or nothing, which is the honest
 * reading of the chip; a DuckDuckGo page in a SoundCloud search is worse than
 * an empty list, because an empty list at least tells the truth.
 */
export function isolatePlatform(rows, platform) {
  if (!platform || platform === 'any' || platform === 'all') return rows || [];
  return (rows || []).filter((r) => r && r.kind === platform);
}

/**
 * Where a row CAME FROM, and what colour says so.
 *
 * The Where/What chip rows are gone: a search now goes to every provider at
 * once and comes back as one list. That is the right behaviour — you asked for
 * a thing, not for a website — but it costs the one piece of information the
 * chips used to carry for free, which is which platform you are looking at. A
 * list mixing YouTube, Rumble, Odysee and SoundCloud with nothing to tell them
 * apart is a worse list, not a simpler one.
 *
 * So the answer moves onto the row itself. `kind` is set by getPlayable() from
 * the URL, so it is what the row genuinely IS rather than what was asked for.
 *
 * 'video' and 'audio' are direct file URLs — a real playable thing with no
 * platform behind it — so they take the neutral colour rather than being
 * dressed up as a provider.
 */
export function sourceProvider(source) {
  const kind = source?.kind;
  return kind && PROVIDER_BY_ID[kind] ? kind : 'all';
}

/** The provider colour for a row, for its border/dot. Always a real colour. */
export const sourceColour = (source) => providerMeta(sourceProvider(source)).colour;

/** The provider's display name for a row — 'Direct link' when it has none. */
export const sourceProviderLabel = (source) => {
  if (source?.kind === 'page') return 'Web page';
  const id = sourceProvider(source);
  return id === 'all' ? 'Direct link' : providerMeta(id).label;
};

// ── HOW MUCH OF WHAT YOU TYPED DOES THIS ROW SAY? ──────────────────────────
// Rows used to come back in whatever order the providers produced, so a search
// for "larussel tweedlee dee" put a clip that only said "Tweedle Dee" above the
// one that said LaRussell AND the song — the right result sat halfway down the
// page (owner, 2026-10-28). A row that accounts for MORE of the query's words
// now outranks one that accounts for fewer; the title and channel count in
// full, the description for less (an artist in the title and the song in the
// chapter list is a real match, just a weaker one).
//
// Typing is forgiving here, because people are: a word one letter off matches
// ("larussel" / "LaRussell"), and a split word matches a joined one ("tweedlee
// dee" / "Tweedledee"). Filler words (the, official, video…) are ignored.
const QUERY_FILLER = new Set(['the', 'a', 'an', 'of', 'and', 'by', 'to', 'in', 'on', 'for', 'with', 'ft', 'feat', 'official', 'video', 'lyrics', 'lyric', 'audio', 'hd', '4k', 'mv']);
const plainWords = (s) => String(s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);

const oneOff = (a, b) => {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; let j = 0; let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i += 1; j += 1; continue; }
    edits += 1;
    if (edits > 1) return false;
    if (a.length === b.length) { i += 1; j += 1; } else if (a.length > b.length) i += 1; else j += 1;
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
};

/** Which of `qw` (query words) a text accounts for — a Set of indexes. */
function wordsCovered(qw, text) {
  const have = plainWords(text);
  const joined = have.join('');
  const hit = new Set();
  qw.forEach((q, i) => {
    if (have.some((h) => oneOff(q, h)) || (q.length >= 5 && joined.includes(q))) { hit.add(i); return; }
    // "tweedlee" + "dee" typed apart, "Tweedledee" in the title.
    if (i + 1 < qw.length) {
      const pair = q + qw[i + 1];
      if (have.some((h) => oneOff(pair, h)) || (pair.length >= 6 && joined.includes(pair))) { hit.add(i); hit.add(i + 1); }
    }
  });
  return hit;
}

/**
 * 0–1: the share of the query's words this row accounts for. Title and channel
 * count fully, the description for three quarters. 0 when there is no usable
 * query (nothing to rank by — the order is left alone).
 */
export function queryCoverage(row, text) {
  const qw = plainWords(text).filter((w) => !QUERY_FILLER.has(w));
  if (!qw.length || !row) return 0;
  const strong = wordsCovered(qw, `${row.title || ''} ${row.channel || ''}`);
  const weak = wordsCovered(qw, row.description || row.snippet || '');
  let score = 0;
  qw.forEach((_, i) => { score += strong.has(i) ? 1 : (weak.has(i) ? 0.75 : 0); });
  return score / qw.length;
}

// Coarse bands, not a raw sort: two rows that account for the same words stay in
// the order the providers (and the host rank below) gave them.
const band = (c) => (c >= 0.999 ? 0 : c >= 0.7 ? 1 : c >= 0.4 ? 2 : 3);

export function rankPlayable(rows, { channel, platform, text } = {}) {
  const wanted = channel ? channel.toLowerCase().replace(/[\s._-]/g, '') : null;
  const matchesChannel = (r) => {
    if (!wanted) return false;
    const hay = `${r.title || ''} ${r.channel || ''} ${r.pageUrl || ''}`
      .toLowerCase().replace(/[\s._-]/g, '');
    return hay.includes(wanted);
  };
  // Scored once per row, not once per comparison.
  const covers = new Map();
  const coverOf = (r) => {
    if (!covers.has(r)) covers.set(r, text ? band(queryCoverage(r, text)) : 0);
    return covers.get(r);
  };
  return [...rows].sort((a, b) => {
    // An explicitly requested platform outranks everything else.
    if (platform && platform !== 'any') {
      const ap = a.kind === platform ? 0 : 1;
      const bp = b.kind === platform ? 0 : 1;
      if (ap !== bp) return ap - bp;
    }
    const ac = matchesChannel(a) ? 0 : 1;
    const bc = matchesChannel(b) ? 0 : 1;
    if (ac !== bc) return ac - bc;
    // Then whoever says more of what you typed.
    const aq = coverOf(a);
    const bq = coverOf(b);
    if (aq !== bq) return aq - bq;
    const ah = HOST_RANK[a.kind] ?? 9;
    const bh = HOST_RANK[b.kind] ?? 9;
    return ah - bh;
  });
}

export default parsePlayerQuery;
