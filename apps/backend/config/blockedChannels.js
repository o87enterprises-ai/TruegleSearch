/**
 * Channels kept out of the English-language (Local · EN) Feed, owner request 2026-12-22.
 *
 * WHY: Indian trading / market-commentary and news channels fill the US/English feed
 * (Market Analysis and News Video lanes) with content about markets and politics the English
 * audience did not ask for. This is an editorial choice by the owner, named channel by
 * channel; it does not look at what a video says, and it applies ONLY to the English
 * Local view (Global still shows everything, language-first).
 *
 * MATCH: the post's byline, lower-cased with everything but letters and digits removed, STARTS
 * WITH an entry below (so "Stock Burner Hindi" is caught too). Add a channel by adding its name.
 */
const BLOCKED_EN_CHANNELS = [
  'Forex Insights',
  'Stock Burner',
  'NDTV',
  'BT Money Talks',
  'Marketguide Trading Academy',
  'Stock Market India',
  'Astro Guruji MJ',
];

const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const KEYS = BLOCKED_EN_CHANNELS.map(norm);

/**
 * True when this post is from a channel on the English-feed blocklist. Videos found by search
 * carry no byline, only the channel name in the title, so for those the title is read instead.
 */
function isBlockedChannel(item) {
  const by = norm(item?.author || item?.channel);
  if (by) return KEYS.some((k) => by.startsWith(k));
  const title = norm(item?.title);
  return KEYS.some((k) => title.includes(k));
}

module.exports = { BLOCKED_EN_CHANNELS, isBlockedChannel };
