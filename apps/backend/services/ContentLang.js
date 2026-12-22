/**
 * The Feed/Tube language filter (owner, 2026-11-09).
 *
 *   LOCAL  (default): only posts in the visitor's language.
 *   GLOBAL:           everything, the visitor's language first.
 * "The visitor's language" is the primary language of their device/browser
 * setting (e.g. en-US -> en), sent by the page. Nothing is located or tracked.
 *
 * A post's language, best evidence first:
 *   1. its SPOKEN language, for YouTube videos (services/AudioLang.js). This wins:
 *      an English title over foreign audio is not English.
 *   2. a language the network itself labels (Mastodon, Bluesky).
 *   3. its text (services/langDetect.js).
 * A post whose language cannot be told (too little text) is KEPT in Local, as
 * long as its script fits the visitor's language: a wrong "not your language"
 * would hide a good post. TikTok/Instagram/Facebook/Rumble publish no audio
 * language, so for them the text is all there is.
 *
 * YOUTUBE IS STRICT (owner, 2026-12-19: Hindi-audio market shows with English titles kept
 * appearing under "Local · EN"). A title says little about the audio, and a video's thumbnail
 * text is invisible to us, so for a YouTube video Local needs POSITIVE proof: its spoken
 * language, or text that clearly is the visitor's language. "Could not tell" is not proof.
 * Nothing is lost for good: unresolved spoken languages are looked up in the background
 * (AudioLang.warm) and a video appears as soon as it proves out; Global still shows it, last.
 */
const { detectLang, scriptOf, hasForeignScript, romanizedHint } = require('./langDetect');
const AudioLang = require('./AudioLang');
const { isBlockedChannel } = require('../config/blockedChannels');

const YT_ID = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;
const ytId = (item) => (YT_ID.exec(String(item?.url || '')) || YT_ID.exec(String(item?.permalink || '')) || [])[1] || null;
const primary = (code) => (code ? String(code).toLowerCase().split(/[-_]/)[0] : null);
const textOf = (item) => `${item?.title || ''} ${item?.snippet || ''}`;
// What the language is judged on. For a video the channel name counts too ("Baaten Bazar Ki"
// says more than an English-keyword title); on other platforms `author` is a handle, so not there.
const evidenceOf = (item) => {
  const by = ytId(item) ? (item?.author || item?.channel || '') : '';
  return by ? `${textOf(item)} ${by}` : textOf(item);
};

/** Every distinct post object in a feed payload. */
function itemsOf(payload) {
  const set = new Set();
  for (const r of payload?.results || []) if (r && typeof r === 'object') set.add(r);
  for (const arr of Object.values(payload?.platforms || {})) for (const r of arr || []) if (r && typeof r === 'object') set.add(r);
  return [...set];
}

/**
 * Work out each post's language ONCE, in place, before the payload is cached:
 * `lang` (text or network label) and, for YouTube videos, `audioLang`.
 */
async function annotateItems(items, { budgetMs = 3000 } = {}) {
  const ids = [];
  for (const it of items) {
    const label = primary(it.lang);
    it.lang = label && label !== 'und' ? label : detectLang(evidenceOf(it)).lang;
    const id = ytId(it);
    if (id && !it.audioLang) ids.push(id);
  }
  if (ids.length) {
    const spoken = await AudioLang.lookup(ids, { budgetMs });
    for (const it of items) { const id = ytId(it); if (id && spoken.get(id)) it.audioLang = spoken.get(id); }
  }
  return items;
}
const annotate = async (payload, opts) => { await annotateItems(itemsOf(payload), opts); return payload; };

/**
 * 'match' | 'unknown' | 'other' for one post against the visitor's language.
 * `strict`: a YouTube video with no proof of its language is 'other', not 'unknown'.
 */
function verdict(item, lang, { strict = false } = {}) {
  const text = evidenceOf(item);
  // What is written on the card counts before what is spoken or labelled: a visitor reading a Latin
  // alphabet cannot read it whatever the metadata says.
  if (scriptOf(lang) === 'latin' && hasForeignScript(text)) return 'other';
  // Hindi in Latin letters ("kya", "saste", "baaten"): no script to see, but unmistakable.
  const hint = romanizedHint(text);
  if (hint && hint !== lang) return 'other';
  if (item?.audioLang) return item.audioLang === lang ? 'match' : 'other';
  const t = item?.lang && item.lang !== 'und' ? item.lang : detectLang(text).lang;
  if (t === lang) return 'match';
  if (t !== 'und') return 'other';
  // Undetermined: keep it unless it is written in another language's script.
  const { script, accents = 0, weak } = detectLang(text);
  if (script !== 'none' && script !== scriptOf(lang)) return 'other';
  // For English visitors, Latin text with accents English doesn't use (or a
  // faint foreign vote plus one accent) is almost always another language.
  if (lang === 'en' && (accents >= 2 || (accents >= 1 && weak && weak !== 'en'))) return 'other';
  // A video's audio is its own thing; with no spoken-language answer and no clear text, do not vouch for it.
  if (strict && ytId(item)) return 'other';
  return 'unknown';
}

const RANK = { match: 0, unknown: 1, other: 2 };

/** The item as the verdict should see it: with a spoken language learned since it was cached. */
function withSpoken(it) {
  if (!it || it.audioLang) return it;
  const id = ytId(it);
  const l = id && AudioLang.peek(id);
  return l ? { ...it, audioLang: l } : it;
}

function applyTo(list, lang, mode) {
  if (!Array.isArray(list)) return list;
  const v = (it) => verdict(withSpoken(it), lang, { strict: true });
  if (mode === 'global') {
    return list.map((it, i) => ({ it, i, r: RANK[v(it)] }))
      .sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.it);
  }
  // English + Local only (owner, 2026-12-22): the named channels in config/blockedChannels.js stay out.
  return list.filter((it) => v(it) !== 'other' && !(lang === 'en' && isBlockedChannel(it)));
}

/** Spoken languages still missing for these lists' videos: asked for in the background, used next request. */
function warmMissing(lists) {
  const ids = [];
  for (const list of lists) for (const it of Array.isArray(list) ? list : []) {
    const id = ytId(it);
    if (id && !it.audioLang && !AudioLang.peek(id)) ids.push(id);
  }
  if (ids.length) AudioLang.warm(ids);
}

/** A new payload filtered (Local) or reordered (Global) for this visitor. Never mutates. */
function filterByLang(payload, { lang, mode = 'local' } = {}) {
  const l = primary(lang);
  if (!payload || !l || !/^[a-z]{2,3}$/.test(l)) return payload;
  warmMissing([payload.results, ...Object.values(payload.platforms || {})]);
  const platforms = {};
  for (const [k, v] of Object.entries(payload.platforms || {})) platforms[k] = applyTo(v, l, mode);
  return { ...payload, results: applyTo(payload.results, l, mode), platforms };
}

/**
 * The same filter for a plain list of videos (the landing page's News/Markets cards), which are
 * cached per region and so cannot carry a language. Resolves spoken languages within a short
 * budget first. Returns a new list; never mutates.
 */
async function filterItems(items, { lang, mode = 'local', budgetMs = 2000 } = {}) {
  const l = primary(lang);
  if (!Array.isArray(items) || !l || !/^[a-z]{2,3}$/.test(l)) return items;
  const copy = items.map((it) => ({ ...it }));
  await annotateItems(copy, { budgetMs });
  return applyTo(copy, l, mode);
}

module.exports = { annotate, annotateItems, filterByLang, filterItems, verdict, itemsOf, ytId };
