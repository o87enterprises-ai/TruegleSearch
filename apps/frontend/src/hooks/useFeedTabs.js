import { useEffect, useMemo, useState } from 'react';
import { useSocialFeed } from './useSocialFeed';
import { BROWSE_ONLY } from '../config/socialProviders';
import { categoryById } from '../config/feedCategories';
import { DEFAULT_FEED_FILTERS, filtersActive, filtersKey } from '../utils/feedFilters';

// THE LANDING FEED'S PILL FLOW, AS ONE HOOK (owner, 2026-11-08: "same pill
// filtering method as on landing … same sorting flow"). Extracted from
// LandingFeedFrame so the landing frame and /feed Home run the SAME code and
// cannot drift: tabs → server pills → blank-never-means-broken fallback →
// newest-first sort when the fallback is in use.
//
// TOP IS AN AGGREGATE (owner, 2026-12-15): the social networks, the Creators feed,
// the News feed and the Markets feed in ONE timeline, one card from each group in
// turn (social → creator → headline → market → …), so a group with eleven
// networks does not drown the three with one lane each. Picking a network pill
// narrows Top to that network alone, exactly as before. The other three tabs
// reuse the Browse categories' sources.
export const TOP_NETWORKS = ['instagram', 'facebook', 'tiktok', 'x', 'reddit', 'bluesky',
  'mastodon', 'lemmy', 'truthsocial', 'rumble', 'pinterest'];
export const NETWORK_LABELS = {
  instagram: 'Instagram', facebook: 'FB', tiktok: 'TikTok', x: 'X', reddit: 'Reddit',
  bluesky: 'Bluesky', mastodon: 'Mastodon', lemmy: 'Lemmy', truthsocial: 'Truth',
  rumble: 'Rumble', pinterest: 'Pinterest',
};
// A blank query on the big networks often comes back empty, which reads as
// "this doesn't work". When the unseeded pull finishes empty, re-ask with a
// top-posts word and sort what comes back newest first. Shuffle picks another.
export const FALLBACK_SEEDS = ['funny', 'cute animals', 'satisfying', 'diy', 'dance', 'comedy', 'music', 'sports'];
const byNewest = (a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0);

const CREATOR_LANES = categoryById('creators').platforms;
const NEWS_LANES = categoryById('news').platforms;
const MARKET_LANES = categoryById('markets').platforms;
// Top and Socials carry the Fun Clips lane (owner, 2027-01-01: variety, not talking heads).
export const TABS = [
  { id: 'top', label: 'Top', platforms: [...TOP_NETWORKS, 'funvideo'] },
  { id: 'socials', label: 'Socials', platforms: [...TOP_NETWORKS, 'funvideo'] },
  { id: 'creators', label: 'Creators', platforms: CREATOR_LANES },
  { id: 'news', label: 'News', platforms: NEWS_LANES },
  { id: 'markets', label: 'Markets', platforms: MARKET_LANES },
];
// Which group a lane belongs to: the round-robin gives each group one card in turn,
// so every other card is a fun clip rather than one in twelve.
export const topGroupOf = (lane) => (lane === 'funvideo' ? 'fun' : 'social');
export const TOP_SERVER_IDS = TOP_NETWORKS.filter((p) => NETWORK_LABELS[p]);

/**
 * @param {{ available: string[], enabled?: boolean }} opts
 *   available — backend platform ids this visitor may use (landing: every
 *   connectable source; /feed: what Servers has switched on).
 *   rememberSeen — the never-repeat ledger. OFF on landing (it shows what is on
 *   top right now); ON on /feed, which has always never-repeated.
 *   lockVibes — landing: social posts are ALWAYS the light-hearted kind
 *   (owner, 2026-12-15). Top is too, everywhere; /feed's Socials has the Vibes
 *   switch, on by default (owner, 2026-12-24).
 *   defaultTab — landing opens on the mixed Top, /feed on Socials (owner, 2026-12-24).
 */
export function useFeedTabs({ available, enabled = true, rememberSeen = false, lockVibes = false, defaultTab = 'top' }) {
  const [tab, setTab] = useState(defaultTab);
  // Top and Socials: server pills, Vibes and the blank-pull fallback.
  const lead = tab === 'top' || tab === 'socials';
  const [server, setServer] = useState('all');
  const [creator, setCreator] = useState('');
  const [kind, setKind] = useState('all'); // Creators tab: all | video | short
  // Sort By / Order / Date (the mainstream Filters control). Kept across tabs on
  // purpose: it filters whatever the feed is showing, on every platform.
  const [filters, setFilters] = useState(DEFAULT_FEED_FILTERS);
  // -1 = the plain blank-query pull; 0+ = index into FALLBACK_SEEDS.
  const [seedIdx, setSeedIdx] = useState(-1);
  // The /feed Vibes switch. Lives here so Home and the Soc category share one setting.
  const [vibesOn, setVibesOn] = useState(true);
  // Clips only, on by default on Top and Socials, landing included (owner, 2027-01-01).
  const [clipsOn, setClipsOn] = useState(true);
  const locked = lockVibes || tab === 'top';
  const vibes = locked || vibesOn;

  const availKey = [...available].sort().join(',');
  const platforms = useMemo(() => {
    const ok = new Set(available);
    const wanted = TABS.find((t) => t.id === tab).platforms;
    // Top's own server pills are the social networks; the News / Markets video
    // shelves are in the Top aggregate on purpose (the 'All' view) and nowhere
    // else on this tab.
    const list = wanted.filter((p) => ok.has(p) && (!lead || server === 'all' || !BROWSE_ONLY.has(p)));
    return lead && server !== 'all' ? list.filter((p) => p === server) : list;
  }, [tab, server, availKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const query = seedIdx >= 0 ? FALLBACK_SEEDS[seedIdx % FALLBACK_SEEDS.length] : '';
  const raw = useSocialFeed({
    query, platforms, creator: tab === 'creators' ? creator : '', kind: tab === 'creators' ? kind : 'all', filters,
    enabled: enabled && platforms.length > 0, interleave: true, rememberSeen,
    // Vibes only ever applies to Top / Socials (the social lanes); the group round-robin only to the all-networks view.
    vibes: lead && vibes,
    clips: lead && clipsOn,
    // The landing page never shows adult posts, whatever Safe Search is set to.
    forceSafe: lockVibes,
    groupOf: lead && server === 'all' ? topGroupOf : null,
    // Landing's opening view only (lockVibes = landing): the one feed everybody opens with.
    keepCopy: lockVibes && tab === 'top' && server === 'all' && seedIdx < 0 && !filtersActive(filters),
  });

  // New tab, server or creator → start over from the plain blank pull.
  useEffect(() => { setSeedIdx(-1); }, [tab, server, creator, kind, filtersKey(filters)]);
  useEffect(() => { if (tab !== 'creators') { setCreator(''); setKind('all'); } }, [tab]);

  // The blank pull finished with nothing → auto-pull top posts instead. Walks
  // the seed list once, so a truly dead source ends rather than looping.
  // Not when the server never answered: other words would go unanswered too, eight more times over.
  const empty = enabled && !raw.loading && !raw.items.length && !raw.unreachable && (raw.done || raw.error);
  useEffect(() => {
    if (empty && lead && platforms.length && seedIdx < FALLBACK_SEEDS.length - 1) {
      setSeedIdx((i) => i + 1);
    }
  }, [empty]); // eslint-disable-line react-hooks/exhaustive-deps

  const usingFallback = seedIdx >= 0;
  const feed = useMemo(
    () => (usingFallback ? { ...raw, items: [...raw.items].sort(byNewest) } : raw),
    [raw, usingFallback],
  );
  const shuffle = () => setSeedIdx((i) => {
    let n; do { n = Math.floor(Math.random() * FALLBACK_SEEDS.length); } while (n === i && FALLBACK_SEEDS.length > 1);
    return n;
  });

  return { tabs: TABS, lead, vibes, vibesOn, setVibesOn, clipsOn, setClipsOn, lockVibes: locked, tab, setTab, server, setServer, creator, setCreator, kind, setKind, filters, setFilters, platforms, query, usingFallback, shuffle, feed };
}
