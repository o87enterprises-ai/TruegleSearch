import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ExternalLink, Loader2, Plus, X } from 'lucide-react';
import SearchPageShell from '../components/layout/SearchPageShell';
import SearchBar from '../components/ui/SearchBar';
import FeedLinkSubmit from '../components/feed/FeedLinkSubmit';
import FeedCreatorTip from '../components/feed/FeedCreatorTip';
import { usePastedLink } from '../hooks/usePastedLink';
import { usePlayInPlayer } from '../hooks/usePlayInPlayer';
import FeedCard from '../components/feed/FeedCards';
import { PROVIDERS, platformsFor, needsAuth, isConnectable, BROWSE_ONLY } from '../config/socialProviders';
import FeedServers from '../components/feed/FeedServers';
import FeedBrowse from '../components/feed/FeedBrowse';
import { categoryById, platformsForCategory } from '../config/feedCategories';
import { useSocialConnections, connect as connectSource } from '../hooks/useSocialConnections';
import { useSocialFeed } from '../hooks/useSocialFeed';
import CreatorChips from '../components/feed/CreatorChips';
import FeedFilters from '../components/feed/FeedFilters';
import { DEFAULT_FEED_FILTERS } from '../utils/feedFilters';
import FeedPills, { FeedTabs } from '../components/feed/FeedPills';
import { NETWORK_LABELS } from '../hooks/useFeedTabs';
import FeedMenu from '../components/feed/FeedMenu';
import VibesToggle from '../components/feed/VibesToggle';
import { useFeedTabs } from '../hooks/useFeedTabs';
import { useFeedFocus } from '../hooks/useFeedFocus';
import { useFeedCursor, feedSource } from '../hooks/useFeedCursor';
import { useOnScreen, autoplayOk } from '../hooks/useOnScreen';
import { usePlayer } from '../context/PlayerContext';
import { parseSocialQuery } from '../utils/queryIntent';
import { feedPlaceholderNow, advanceFeedPlaceholder } from '../config/modePlaceholders';
import SafeSearchToggle from '../components/ui/SafeSearchToggle';
import LangModeToggle from '../components/ui/LangModeToggle';

const BACKEND = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001';

// The Feed page: your social accounts, in one place, on the Truegle layout.
//
// This is the old /extract route rebuilt. Extract was one of only two pages
// categorically off the house layout — it rolled its own starfield, its own
// pill bar and a max-w-3xl column — and docs/UI-REDESIGN-SPEC.md has specified
// "match the finalized /search layout" for it since long before this. The
// ExtractPage component is still in the tree, dormant, pending the Tube fold.
//
// TWO STATES, ONE SHELL:
//
//   nothing connected  → reads as a sign-in. Provider pills, the ones that
//                        cannot work greyed out with the real reason.
//   something connected → the feed fills the results region and scrolls.
//
// The layout does not change between them, which is the point: this is the
// search page with a different thing under the bar, not a second design.
//
// THE SEARCH BAR SEARCHES THE FEEDS, AND ONLY THE FEEDS. It is not a web
// search box that happens to live here: submitting sends the query to
// /api/social/feed across the servers switched on in the dropdown, and the
// results replace the timeline in place. It never leaves the page and never
// reaches the web index — going to the web is what the pill is for.
//
// THE COLOUR PILL navigates on the click now, rather than waiting for a
// submit to carry it ("cycles, never navigates by itself" was the old rule —
// see PillModeRow's own header). That split is deliberate: the bar means
// "search what I am looking at", the pill means "take me somewhere else",
// and neither can be mistaken for the other.
//
// EITHER WAY THE PLAYER QUEUE SURVIVES: PlayerContext is mounted once, above
// <Routes> (App.jsx) — a route change is invisible to it. Only an explicit
// stop/close touches what's playing or queued, and clicking a mode pill is
// neither.

export default function FeedPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { connections, ids, disconnect } = useSocialConnections();
  const { setPoppedOut, setMinimized, resumeQueue } = usePlayer();
  // ?q= arrives from the pill countdown on another page carrying what was
  // typed there; the feed searches it straight away.
  const [searchParams] = useSearchParams();
  // One network name per visit to the page. Shown from the stored position on
  // render; the position moves on once per mount, from an effect guarded by a
  // ref so React's development double-mount cannot skip a name.
  const [feedPlaceholder] = useState(() => feedPlaceholderNow());
  const advanced = useRef(false);
  useEffect(() => {
    if (advanced.current) return;
    advanced.current = true;
    advanceFeedPlaceholder();
  }, []);
  const [query, setQuery] = useState(() => searchParams.get('q') || '');
  const [submitted, setSubmitted] = useState(() => (searchParams.get('q') || '').trim());
  const [pillMode, setPillMode] = useState('yellow');
  const [busy, setBusy] = useState('');
  const [failed, setFailed] = useState('');

  // DEFAULT THE PLAYER TO POPPED OUT, ONCE, EVER, IN THIS BROWSER. Feed no
  // longer has a permanent in-page dock (see Stage 3's per-card slot and the
  // search bar removal below) — the floating 9:16 corner is the intended
  // default experience here now, not something you have to discover the
  // pop-out button to reach. The marker is what makes this a DEFAULT rather
  // than a standing override: fires once, so a visitor who later docks back
  // in on purpose stays docked on their next visit — PlayerContext already
  // persists poppedOut/dock across reloads (see loadState() there).
  useEffect(() => {
    try {
      const KEY = 'truegle_feed_defaulted_pop_v1';
      if (localStorage.getItem(KEY)) return;
      localStorage.setItem(KEY, '1');
      setPoppedOut(true);
      // Popping out un-minimizes (right for a click, wrong here): the Feed
      // opens with the player as the small bar, per the owner, 2026-09-25.
      setMinimized(true);
    } catch { /* private mode / quota — the default just won't stick */ }
  }, [setPoppedOut, setMinimized]);

  // LEAVING THE FEED TAKES THE QUEUE OFF STANDBY. Playing a feed clip parks
  // the Tube queue (and any saved list) without touching it; navigating away
  // is one of the two things that hands playback back to it — the clip on
  // screen plays out, then the queue carries on. (The other is adding to the
  // queue, handled in the reducer.)
  useEffect(() => () => resumeQueue(), [resumeQueue]);

  // SERVERS — default all, per spec. Everything keyless is on for a brand-new
  // visitor, so the feed has something in it the moment the page opens rather
  // than opening empty behind a "connect something first" gate. Sources that
  // need an account are not in this default (see FeedServers): switching one
  // on for somebody who has not connected it would fetch nothing and surface
  // an error they did not cause.
  const [servers, setServers] = useState(() => PROVIDERS.filter((p) => isConnectable(p.id)).map((p) => p.id));

  // WHICH OF THE THREE VIEWS IS ON SCREEN.
  //   'home'      the randomized timeline across every switched-on source
  //   'browse'    the category rows, each a horizontal preview
  //   <id>        one category, opened as a vertical feed
  // Back from a category goes to 'browse', not 'home' — you came from the rows
  // and that is where you expect to land.
  // Seeded from ?category= — the landing page's Feed picker (round 2 of the
  // landing simplification) carries the pick this far rather than opening
  // Feed to the home timeline and making the choice a no-op. A category that
  // does not exist falls back to 'home' rather than a blank view.
  const [view, setView] = useState(() => {
    const c = searchParams.get('category');
    return c && categoryById(c) ? c : 'home';
  });
  const openCategory = view !== 'home' && view !== 'browse' ? categoryById(view) : null;
  // One creator isolated within the Creators category ('' = everyone).
  const [creator, setCreator] = useState('');
  const [kind, setKind] = useState('all');
  // Sort By / Order / Date: the mainstream Filters control, on every category.
  const [filters, setFilters] = useState(DEFAULT_FEED_FILTERS);
  useEffect(() => { setCreator(''); setKind('all'); }, [openCategory?.id]);
  // The Creators category and its subject rows share the creator controls.
  const creatorCategory = openCategory?.creatorCategory;
  const isCreators = openCategory?.id === 'creators' || !!creatorCategory;

  // What actually gets asked for: the servers switched on here, plus anything
  // connected through an account. A connected source the visitor has since
  // switched off in the dropdown stays off — the dropdown is the control.
  const activeIds = useMemo(
    () => [...new Set([...servers, ...ids])].filter((id) => servers.includes(id)),
    [servers.join(','), ids.join(',')],
  );
  // An opened category narrows the timeline to its own sources; home uses all
  // of them. Intersected with what Servers has switched on either way, so a
  // source turned off is off everywhere.
  // "FB Daniel Oden": look for Daniel Oden, on Facebook. Named on purpose, so
  // it is searched even if Facebook is switched off under Servers.
  const person = useMemo(() => parseSocialQuery(submitted), [submitted]);
  const platforms = useMemo(() => {
    if (person) return platformsFor([person.platform]);
    const all = platformsFor(activeIds);
    // Home mixes every voice; the video news and markets shelves are opened on
    // purpose, so they stay out of it (and out of its request).
    if (!openCategory) return all.filter((p) => !BROWSE_ONLY.has(p));
    return platformsForCategory(openCategory, all);
  }, [activeIds.join(','), openCategory?.id, person?.platform]);
  // HOME RUNS THE LANDING PILL FLOW (owner, 2026-11-08): server pills, Shuffle,
  // fallback + newest-first — the same hook the landing frame uses, but with
  // Socials · Creators · News · Markets (no mixed Top here). A typed search or an opened category keeps its own feed.
  const homeTabs = view === 'home' && !person && !submitted;
  const tabsAvailable = useMemo(() => platformsFor(activeIds), [activeIds.join(',')]);
  const tabs = useFeedTabs({ available: tabsAvailable, enabled: homeTabs, rememberSeen: true, defaultTab: 'socials' });
  const feed = useSocialFeed({
    // An opened category with a topic seeds the query, unless the visitor has
    // typed something — what they typed always wins over the category's seed.
    query: person?.subject || submitted || openCategory?.topic || '',
    platforms,
    creator: isCreators ? creator || (creatorCategory ? `cat:${creatorCategory}` : '') : '',
    kind: isCreators ? kind : 'all',
    filters,
    enabled: platforms.length > 0 && !homeTabs,
    // The aggregated timeline: one post from every source in turn rather than
    // the server's date-sorted merge, and never the same post twice even
    // across a reload. See utils/roundRobin.js and utils/feedSeen.js.
    interleave: true,
    rememberSeen: true,
    // The Vibes switch also reaches the Soc category (social networks only).
    vibes: openCategory?.id === 'soc' && tabs.vibesOn,
  });
  // Whichever feed is on screen: Home's pill feed, or the search/category feed.
  const activeFeed = homeTabs ? tabs.feed : feed;

  // A handshake that failed hands its reason over on the navigation rather than
  // in the URL — the exchange itself happens in FeedCallback, which owns
  // /feed/callback precisely so this page mounts once, already connected.
  useEffect(() => {
    if (location.state?.feedError) setFailed(location.state.feedError);
  }, [location.state]);

  const start = useCallback((id) => {
    setFailed('');
    // A PUBLIC SOURCE HAS NOTHING TO AUTHORISE. Hacker News and GitHub are
    // keyless and accountless, so switching one on is a local toggle — sending
    // it round an OAuth handshake would be theatre, and the kind that teaches
    // people to expect Truegle to ask for logins it does not need.
    if (!needsAuth(id)) { connectSource({ provider: id }); return; }
    setBusy(id);
    // A full-page redirect, not a popup and not an iframe. Every one of these
    // providers serves its login with X-Frame-Options: DENY precisely to stop
    // a third party framing a login box — the login can only happen at the top
    // level, in their own address bar.
    window.location.assign(`${BACKEND}/api/social-auth/${id}/start?return=/feed`);
  }, []);

  // The pill no longer navigates on the click: SmartPill (in the shell) runs
  // a 5-second countdown and carries the typed text to the chosen page.

  // SEARCHES THE FEEDS IN PLACE — never the web. `submitted` feeds straight
  // back into useSocialFeed's query above, which asks /api/social/feed across
  // the switched-on servers only.
  // A pasted video link + the bar's arrow / Enter = PLAY it. Searching the
  // feeds for a URL finds nothing ("Nothing to show yet" — owner, 2026-10-06,
  // with a TikTok share link). Ordinary text still searches.
  const pasted = usePastedLink(query);
  const playInPlayer = usePlayInPlayer();
  const submit = useCallback(() => {
    if (pasted.playable) {
      playInPlayer({ ...pasted.playable, title: pasted.playable.title || `${pasted.playable.kind} link` });
      return;
    }
    if (pasted.resolving) return;      // still finding the video; the bar says so
    setSubmitted(query.trim());
  }, [query, pasted.playable, pasted.resolving, playInPlayer]);

  // Which sources answered with a failure this time round. Handed to
  // FeedServers so those rows grey out and say "service coming soon" rather
  // than the page shouting an HTTP status at somebody who cannot act on it.
  const downProviders = useMemo(
    () => (activeFeed.platformErrors || []).map((e) => e.platform).filter(Boolean),
    [activeFeed.platformErrors],
  );

  // Every feed control, behind the one Filters button above the search bar.
  const viewLabel = openCategory?.label
    || (view === 'browse' ? 'Browse' : homeTabs
      ? [tabs.tabs.find((x) => x.id === tabs.tab)?.label, tabs.lead && NETWORK_LABELS[tabs.server]].filter(Boolean).join(' · ')
      : 'Search');
  const menu = (
    <FeedMenu summary={viewLabel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <SafeSearchToggle />
          {/* Local (this device's language) / Global — every view on this page. */}
          <LangModeToggle />
          <FeedServers
            selected={servers}
            onChange={setServers}
            down={downProviders}
            connected={connections.map((c) => c.provider)}
            onConnect={start}
            onDisconnect={disconnect}
            busy={busy}
          />
        </div>
      </div>
      {view !== 'browse' && (homeTabs
        ? <FeedPills t={tabs} tabs={false} />
        : isCreators
          ? <CreatorChips category={creatorCategory} value={creator} onChange={setCreator} kind={kind} onKind={setKind} filtersSlot={<FeedFilters filters={filters} onChange={setFilters} />} />
          : <FeedFilters filters={filters} onChange={setFilters} />)}
      {openCategory?.id === 'soc' && <VibesToggle on={tabs.vibesOn} onChange={tabs.setVibesOn} />}
    </FeedMenu>
  );

  const searchBar = (
    <>
    {menu}
    <SearchBar
      value={query}
      showSearchButton={false}
      showBiasedButton={false}
      showUnbiasedButton={false}
      showCategories={false}
      onChange={setQuery}
      onSubmit={submit}
      onSearch={submit}
      onClear={() => { setQuery(''); setSubmitted(''); }}
      placeholder={feedPlaceholder}
    />
    </>
  );

  return (
    <SearchPageShell mode="yellow" pillMode={pillMode} onPillSelect={setPillMode} pageMode="yellow" query={query} searchBar={searchBar}>
      {/* Directly under the bar, because it is about what is IN the bar. It
          renders nothing at all unless what was typed is a link the player can
          host, so the search box stays a search box the rest of the time. */}
      <div className="max-w-4xl mx-auto mb-4">
        <FeedLinkSubmit url={query} onPosted={() => { setQuery(''); feed.reload?.(); }} />
        {/* Why this page is worth using — only on Home, only while nothing is
            typed or searched; see FeedCreatorTip. */}
        <FeedCreatorTip show={view === 'home' && !query.trim() && !submitted} />
        {person && (
          <p className="mt-2 text-sm text-white/60 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>Public {person.label} posts for “{person.subject}”.</span>
            {/* Most of a profile is behind the platform's login — the direct
                search is the honest way to the rest of it. */}
            <a
              href={person.profileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-yellow-300 hover:text-yellow-200 underline underline-offset-2"
            >
              Find “{person.subject}” on {person.label} <ExternalLink size={13} aria-hidden="true" />
            </a>
          </p>
        )}
      </div>

      {failed && (
        <div className="max-w-4xl mx-auto mb-4 px-4 py-3 rounded-xl bg-red-950/30 border border-red-500/30 text-red-200 text-sm">
          {failed}
        </div>
      )}

      {/* A FAILING UPSTREAM IS SHOWN WHERE THE SOURCES ARE, NOT AS A BANNER.
          This used to be an amber panel quoting each upstream's own words
          ("HTTP 403 — GitHub refused this request") above the feed. That is
          the right information in the wrong place and the wrong voice: a
          visitor cannot act on a status code, and it made a working page
          read as broken. The same fact now greys the source out inside the
          Servers dropdown with "service coming soon" on it, which is where
          somebody would go to do the only thing they can do about it —
          switch it off. See `downProviders` above and FeedServers. */}

      {/* Which state the page is in, for the browser test to wait on. Timing
          a cold boot with a fixed sleep is how a suite starts failing on a
          slower machine for reasons that have nothing to do with the code. */}
      <div data-feed-state={platforms.length ? 'connected' : 'arrival'} hidden />

      {/* Home / Browse stays on the page, under the bar (owner, 2026-12-27). */}
      <div className="max-w-4xl mx-auto mb-4">
        {/* HOME / BROWSE. Home is the randomized timeline; Browse is the
            category rows. An opened category counts as Browse, because that
            is where its Back button returns to. */}
        <div className="inline-flex rounded-full p-0.5 border border-white/15" role="group" aria-label="View">
          {[['home', 'Home'], ['browse', 'Browse']].map(([id, label]) => {
            const on = id === 'home' ? view === 'home' : view !== 'home';
            return (
              <button
                key={id}
                type="button"
                data-feed-view={id}
                aria-current={on ? 'page' : undefined}
                onClick={() => setView(id)}
                // Feed-only control, so its active state matches Feed's own
                // pill colour rather than the generic white every other
                // page's toggle uses.
                className={`px-3 py-1 text-xs rounded-full transition-colors ${
                  on ? 'bg-yellow-500/15 text-yellow-300' : 'text-white/50 hover:text-white/80'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {homeTabs && <div className="max-w-4xl mx-auto"><FeedTabs t={tabs} /></div>}

      {/* Which category is open, and the way back. Back goes to the rows rather
          than to Home: you arrived from Browse, so that is where returning
          means. */}
      {openCategory && (
        <div className="max-w-4xl mx-auto mb-3 flex items-center gap-2">
          <button
            type="button"
            data-browse-back=""
            onClick={() => setView('browse')}
            className="px-2.5 py-1 text-xs rounded-full border border-white/15 text-white/60 hover:text-white hover:border-white/30 transition-colors"
          >
            ← Browse
          </button>
          <span className="text-white/80 text-sm font-semibold">{openCategory.label}</span>
          <span className="text-white/35 text-xs">{openCategory.blurb}</span>
        </div>
      )}

      {homeTabs && tabs.usingFallback && (
        <p className="max-w-4xl mx-auto text-[11px] text-white/40 mb-2 px-1">
          Showing top “{tabs.query}” posts, newest first.
        </p>
      )}

      {/* NO LONGER A GATE.
          This page used to render a full-screen "connect an account first"
          arrival state and ask for no feed at all until somebody did. That
          made the first run an empty page with homework on it, and it is not
          what the aggregated feed is for — the keyless sources need no
          account and are on by default now, so there is always something to
          show. Connecting an account is still offered, as an affordance in the
          row below rather than a wall in front. The only way to reach a truly
          empty state now is to switch every server off, which FeedServers
          refuses to let happen. */}
      {view === 'browse' ? (
        <FeedBrowse enabledIds={platformsFor(activeIds)} onOpen={setView} />
      ) : platforms.length === 0 ? (
        <ArrivalState onConnect={start} busy={busy} />
      ) : (
        <>
          <FeedList feed={activeFeed} searching={Boolean(person?.subject || submitted)} autoPlayUrl={searchParams.get('play') || ''} />
        </>
      )}
    </SearchPageShell>
  );
}

// ── arrival ─────────────────────────────────────────────────────────────────

function ArrivalState({ onConnect, busy }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-4xl mx-auto"
    >
      <div className="text-center mb-6">
        <h1 className="text-white text-xl font-bold mb-2">Your feeds, in one place</h1>
        <p className="text-white/50 text-sm max-w-lg mx-auto">
          Connect the accounts you already use. Truegle reads them — it never posts, never
          votes, and never asks for a password. Nothing about who you are is stored on our side.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {PROVIDERS.map((p) => {
          const ready = p.status === 'demo' || p.status === 'open';
          return (
            <button
              key={p.id}
              type="button"
              data-provider={p.id}
              data-ready={ready ? 'yes' : 'no'}
              disabled={!ready || !!busy}
              aria-disabled={!ready}
              onClick={() => ready && onConnect(p.id)}
              title={p.note}
              className={`relative px-4 py-4 rounded-2xl border text-left transition-all ${
                ready
                  ? 'bg-white/[0.06] border-white/20 hover:border-white/40 hover:bg-white/[0.1] cursor-pointer'
                  : 'bg-white/[0.02] border-white/10 cursor-not-allowed opacity-50'
              }`}
            >
              <span className="flex items-center gap-2 mb-1">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: p.colour }} />
                <span className={`font-semibold text-sm ${ready ? 'text-white' : 'text-white/50'}`}>{p.label}</span>
                {busy === p.id && <Loader2 size={13} className="animate-spin text-white/60 ml-auto" />}
              </span>
              {/* The real reason, not a placeholder. Somebody who wants to know
                  why X is grey deserves "it costs $200/mo", not "soon". */}
              <span className={`block text-[11px] leading-tight ${ready ? 'text-emerald-300/70' : 'text-white/35'}`}>
                {ready ? p.note : `Coming soon — ${p.note}`}
              </span>
            </button>
          );
        })}
      </div>

      <p className="text-white/30 text-[11px] text-center mt-5 max-w-lg mx-auto">
        Where a sign-in is needed it happens on the provider&apos;s own site, in your address
        bar — never in a box on this page. Hacker News and GitHub need none at all: they are
        public, so switching them on is just a switch. Most of the rest cannot serve a
        personal feed to anyone at any price; the ones that can are the ones you can press.
      </p>
    </motion.div>
  );
}

// ── connected ───────────────────────────────────────────────────────────────

export function FeedList({ feed, searching = false, autoPlayUrl = '', loadingNote = null }) {
  const { items, loading, error, done, sentinel, allSeen } = feed;
  // Which card is nearest the vertical center of the viewport, purely for the
  // enlarge/play-button treatment — nothing here ever autoplays. See
  // useFeedFocus's own header for why it's a sibling of useFeedAutoplay
  // rather than a reuse of it.
  const { activeIndex, register } = useFeedFocus();
  // What plays in its card: the centred one, or one tapped since the last scroll.
  const [picked, setPicked] = useState(null);
  // A person's own scroll hands it back to the centred card. Listened for as
  // input, not 'scroll', so scrollIntoView below does not undo the pick.
  useEffect(() => {
    const unpick = () => { setPicked(null); setResume(null); };
    const events = ['wheel', 'touchmove', 'keydown'];
    events.forEach((e) => window.addEventListener(e, unpick, { passive: true, capture: true }));
    return () => events.forEach((e) => window.removeEventListener(e, unpick, { capture: true }));
  }, []);
  const inlineIndex = picked ?? activeIndex;
  // …and only while that card is actually on screen.
  const { visible, watch } = useOnScreen(inlineIndex);
  // This page's own feed-follow cursor — see useFeedCursor.js. Starting
  // playback on a card also arms this, so a later fullscreen swipe has
  // this feed's own rows to walk rather than falling through to Tube's
  // unrelated discovery.
  const { beginFrom, beginStream } = useFeedCursor(items, { loadMore: feed.loadMore, done, loading });
  const cardNodes = useRef(new Map());

  // A clip coming back from full screen: bring its card (the one swiped to, not
  // necessarily the one opened) to the centre, carrying on where it had got to.
  const { handedBack } = usePlayer();
  const seenBack = useRef(handedBack?.n || 0);
  const [resume, setResume] = useState(null);
  useEffect(() => {
    if (!handedBack || handedBack.n === seenBack.current) return;
    seenBack.current = handedBack.n;
    const at = items.findIndex((it) => feedSource(it)?.pageUrl === handedBack.pageUrl);
    if (at < 0) return;
    setResume(handedBack);
    setPicked(at);
    cardNodes.current.get(at)?.scrollIntoView?.({ block: 'center' });
  }, [handedBack, items]);

  // "Featured Feeds", on landing — a card there links straight into the full
  // feed with the post it showed already playing, rather than starting a
  // SECOND player on landing and handing playback state across a navigation.
  // One-shot: once matched (or once items have loaded and it's genuinely not
  // here), it stops looking, so scrolling never restarts it.
  const autoPlayedRef = useRef(false);
  useEffect(() => {
    if (!autoPlayUrl || autoPlayedRef.current || !items.length) return;
    const hit = items.find((it) => (it.permalink || it.url) === autoPlayUrl);
    if (hit) {
      // Bring it to the centre, where it plays in its own card.
      autoPlayedRef.current = true;
      setPicked(items.indexOf(hit));
      cardNodes.current.get(items.indexOf(hit))?.scrollIntoView?.({ block: 'center' });
      return;
    }
    // Not in what loaded — the shelf moved on since the card was drawn (news
    // and markets refresh through the day). Play what was asked for anyway, with
    // the shelf lined up behind it, rather than opening the feed and doing
    // nothing. Waits for the load to settle so a slow page is not mistaken for
    // an absent clip.
    if (!loading) { autoPlayedRef.current = true; beginFrom({ permalink: autoPlayUrl, url: autoPlayUrl, title: '' }); }
  }, [autoPlayUrl, items, loading, beginFrom]);

  // SCROLLING PAST THE PLAYING CARD NO LONGER STOPS IT — it holds.
  //
  // This used to stop playback the moment the playing card left the centre
  // band ("it stops and the next centered card then begins thumbnail preview",
  // the original ask). Superseded: what is on plays through, and anything
  // queued behind it plays after, whatever the feed does underneath. Only when
  // there is nothing left does the player get out of the way, by minimizing
  // to its bar — see advance() in TrueglePlayer.jsx.
  //
  // The two rules answer the same question and cannot both be live: stopping
  // on scroll meant a queue could never be heard, since queueing something and
  // then scrolling to find the next thing is the same gesture. There is no
  // effect here now on purpose. Focus still only enlarges a card, which is all
  // useFeedFocus was ever for.

  return (
    <div className="max-w-4xl mx-auto">
      {/* Said plainly rather than implied. Without OAuth there is no personal
          front page on any of these, so calling this "your feed" would be a
          claim the data cannot support. A search is not "popular right now",
          so it says what it is instead. */}
      <p className="text-white/30 text-[11px] mb-3">
        {searching ? 'Public posts matching your search.' : 'Popular right now.'} For your own accounts, connect them on the Feed page, under Filters → Servers.
      </p>

      <div className="space-y-3">
        {items.map((post, idx) => (
          <div key={post._key} data-feed-post={post.permalink || post.url} ref={(el) => { register(idx, el); watch(idx, el); if (el) cardNodes.current.set(idx, el); else cardNodes.current.delete(idx); }}>
            <FeedCard post={post} focused={idx === activeIndex} onPlay={() => beginFrom(post)} onStream={() => beginStream(post)} nativeShape
              onInline={() => setPicked(idx)} onFull={(card) => beginStream(post, card)}
              resume={resume && idx === picked ? resume : null} inlineActive={idx === inlineIndex && visible && (picked === idx || autoplayOk())} />
          </div>
        ))}
      </div>

      {error && <p className="text-red-300/70 text-sm py-6 text-center">{error}</p>}

      {/* GROUND ALREADY COVERED — said quietly, above the posts.
          The never-repeat ledger holds back what has been shown before, but
          when that would leave the page with nothing at all the held-back rows
          are served anyway (see useSocialFeed): a familiar feed beats a blank
          one, which looks broken and explains nothing. This is the note that
          keeps that honest, rather than silently re-serving old posts as if
          they were new. */}
      {allSeen && !!items.length && (
        <p data-feed-all-seen="" className="text-white/35 text-[11px] mb-3">
          You&apos;re caught up — showing posts you&apos;ve already seen until these sources
          have something new.
        </p>
      )}

      {!loading && !items.length && !error && !allSeen && (
        <p className="text-white/40 text-sm py-10 text-center">Nothing to show yet.</p>
      )}

      {loading && (loadingNote && !items.length ? loadingNote : (
        <div className="flex justify-center py-8">
          <Loader2 size={20} className="animate-spin text-white/40" />
        </div>
      ))}

      {/* The load-more trigger. Rendered only while there is more to get, so a
          finished feed cannot sit here re-triggering against exhausted
          endpoints. */}
      {!done && !loading && items.length > 0 && <div ref={sentinel} className="h-px" aria-hidden />}

      {done && items.length > 0 && (
        <p className="text-white/25 text-xs py-8 text-center">That is everything these accounts will give.</p>
      )}
    </div>
  );
}
