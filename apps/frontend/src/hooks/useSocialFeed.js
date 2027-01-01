import { useCallback, useEffect, useRef, useState } from 'react';
import { useSettings } from '../context/SettingsContext';
import { authHeader } from '../utils/authHeader';
import { roundRobin, roundRobinGroups } from '../utils/roundRobin';
import { hasSeenPost, markPostsSeen, forgetPostsSeen } from '../utils/feedSeen';
import { deviceLang, useLangMode } from '../utils/contentLang';
import { readFeedCopy, saveFeedCopy } from '../utils/feedCopy';
import { DEFAULT_FEED_FILTERS, filtersActive, filtersKey } from '../utils/feedFilters';

// The backend fans out to up to 16 sources with 8s upstream timeouts; 25s is
// well past a slow-but-working answer.
const FEED_TIMEOUT_MS = 25000;
// The first page is asked for again when the server gave NO answer (waking up, a dropped
// connection): after these waits, and never starting another try past the budget.
const RETRY_WAITS_MS = [1000, 3000];
const RETRY_BUDGET_MS = 30000;
const noAnswer = (e) => !/^feed (?!50[234])\d{3}$/.test(e?.message || '');

const BACKEND = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001';

// The social feed: one page at a time, forever, across the connected platforms.
//
// ── THE CURSORS ARE THE WHOLE THING ─────────────────────────────────────────
//
// Each platform pages differently — Reddit hands back an opaque `after` token,
// HN and GitHub count pages — so the server carries a cursor per platform and
// this hook just gives back whatever it was last handed. Pretending one cursor
// covers three APIs is how a feed ends up serving page one over and over.
//
// A platform that returns a null cursor has run out and is not asked again.
// When every platform is exhausted the feed ends rather than spinning on
// endpoints that will keep returning the same rows.
//
// ── DEDUPED BY ID ───────────────────────────────────────────────────────────
//
// Reddit's `after` is positional, not a snapshot: posts move between the time
// page one is fetched and page two is asked for, so the same post genuinely
// can arrive twice. Keying on `platform:id` is what stops it rendering twice.

const PAGE = 20;
// A date range can empty a whole page while the platforms still have more behind
// it. Keep asking (this many pages in a row) before calling the feed finished.
const MAX_EMPTY_PAGES = 6;
const emptyCursor = () => ({});

export function useSocialFeed({
  query = '', platforms = [], enabled = true,
  // Isolate one roster creator (slug) within the 'creators' platform.
  creator = '',
  // 'all' | 'video' | 'short' — the creators feed's Shorts / Videos filter.
  kind = 'all',
  // Sort By / Order / Date (the mainstream Filters control), applied by the
  // server to every platform in the response. See utils/feedFilters.js.
  filters = DEFAULT_FEED_FILTERS,
  // OPT-IN, so the behaviour every existing caller and its browser suite
  // depends on is untouched. /feed/tube and the aggregated feed want the
  // round-robin ordering and the persistent ledger; the plain social feed
  // wants the server's date-sorted merge it has always had.
  interleave = false,
  rememberSeen = false,
  // VIBES (owner, 2026-12-15): ask the server for light-hearted social posts only
  // (funny, wholesome, epic). It touches the social lanes and nothing else.
  vibes = false,
  // CLIPS ONLY (owner, 2027-01-01): posts that play in the card, nothing else. Filtered on the
  // server (backend/services/ClipFeed.js); sources with no videos are left out there.
  clips = false,
  // Ask for Safe Search whatever the visitor's setting is (the landing page).
  forceSafe = false,
  // source id → group id. With it, `interleave` rounds the GROUPS one card each
  // (see utils/roundRobin.js roundRobinGroups) instead of every source.
  groupOf = null,
  // Landing: keep the first page on this device and open with it (utils/feedCopy.js).
  keepCopy = false,
} = {}) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  // Per-platform upstream failures, in the upstream's own words. Rendered by
  // the page so "Reddit refused this request" reaches the reader instead of
  // an empty list that explains nothing.
  const [platformErrors, setPlatformErrors] = useState([]);
  // EVERYTHING HERE HAS ALREADY BEEN SEEN — a distinct outcome from "this
  // feed is empty" and from "this feed is broken", and the only one of the
  // three the reader can actually do something about. Without it the
  // never-repeat ledger renders a blank page explaining nothing, which is
  // the same unreportable failure the upstream-errors field was added to fix.
  const [allSeen, setAllSeen] = useState(false);

  // The server never answered, as opposed to answering with nothing.
  const [unreachable, setUnreachable] = useState(false);
  // The reader has used the list on screen, so nothing may replace it under them.
  const touched = useRef(false);

  const cursor = useRef(emptyCursor());
  const seen = useRef(new Set());
  const abort = useRef(null);
  // Guards a second request while one is in flight. The scroll sentinel can
  // fire several times before the first page lands, and without this a single
  // fast scroll fetches page two four times.
  const inFlight = useRef(false);
  // Pages in a row that the Date filter emptied, and whether to ask for the next.
  const emptyRun = useRef(0);
  const chase = useRef(false);
  const fetchRef = useRef(null);

  // A separator that cannot appear in either half. `\0` written as an
  // ESCAPE, not as a raw byte: it was a literal NUL in the source, which
  // makes this file read as binary to grep and every other line-based
  // tool, and is one careless formatter away from being silently
  // stripped — at which point two different feeds would share a cache key.
  // Safe Search is part of WHICH feed this is: changing it reloads the feed
  // (adult posts in or out — see SAFE SEARCH IN THE FEED in routes/social.js).
  const { settings } = useSettings();
  const safeSearch = forceSafe ? 'safe' : settings?.safeSearch || 'safe';
  // Local/Global language (utils/contentLang.js): part of WHICH feed this is.
  const [langMode] = useLangMode();
  const lang = deviceLang(settings?.language);
  const filterOn = filtersActive(filters);
  const sortOn = filters.sortBy !== 'relevance';
  const key = `${query}\0${[...platforms].sort().join(',')}\0${safeSearch}\0${creator}\0${kind}\0${filtersKey(filters)}\0${lang}\0${langMode}\0${vibes ? 'v' : ''}${clips ? 'c' : ''}`;
  const activeKey = useRef(key);

  // Adult posts (Safe Search off) are never left on the device.
  const copyOn = keepCopy && safeSearch !== 'off';

  /** One request. Throws `feed <status>`, an AbortError, or the network's own error. */
  const ask = async (cursorToSend, signal) => {
    const res = await fetch(`${BACKEND}/api/social/feed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeader() },
      signal,
      body: JSON.stringify({
        safeSearch,
        // An empty query is the home feed, not an error — the server sends
        // it to each platform's popular listing instead of its search.
        query,
        platforms,
        ...(creator ? { creator } : {}),
        ...(kind && kind !== 'all' ? { kind } : {}),
        ...(filterOn ? { filters } : {}),
        ...(vibes ? { vibes: true } : {}),
        ...(clips ? { clips: true } : {}),
        lang,
        langMode,
        limit: PAGE,
        cursor: cursorToSend,
      }),
    });
    if (!res.ok) throw new Error(`feed ${res.status}`);
    return res.json();
  };

  // ONE FROM EACH SOURCE IN TURN, when asked for.
  //
  // The server sends BOTH a merged `results` (sorted newest first) and the
  // per-platform arrays it was built from. Date-sorting the union lets the
  // fastest-posting source take every slot at the top — see
  // utils/roundRobin.js — so the aggregated feed rebuilds the page from
  // `platforms` instead. Everything else below is identical either way.
  //
  // FALLING BACK TO `results` IS NOT OPTIONAL. A response carrying posts
  // in `results` but no per-platform arrays interleaves to NOTHING, and
  // the feed renders empty while reporting no error at all — the worst
  // possible failure, because it looks like "there is nothing to show".
  // Caught by feedpage:test the first time this ran. Any response shape
  // that has posts must produce posts.
  const orderRows = (data) => {
    // A chosen Sort By wants the server's sorted merge, not one-from-each-source.
    const interleaved = interleave && !sortOn
      ? (groupOf ? roundRobinGroups(data.platforms || {}, groupOf) : roundRobin(data.platforms || {}))
      : [];
    return interleaved.length ? interleaved : (data.results || []);
  };
  // Only keep cursors for platforms that still have more. Sending a null
  // back would make the server start that platform from the top again.
  const liveCursors = (data) => Object.fromEntries(Object.entries(data.nextCursor || {}).filter(([, v]) => v !== null && v !== undefined));

  /**
   * An older copy is on screen: fetch today's behind it. It replaces the copy only if the
   * reader has not touched the feed; either way it is what the next visit opens with.
   * A failure changes nothing: the copy stays up.
   */
  const refreshBehind = async (forKey) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FEED_TIMEOUT_MS * 2); // nobody is waiting on this one
    try {
      const data = await ask({}, controller.signal);
      const ids = new Set();
      const rows = [];
      for (const row of orderRows(data)) {
        const id = `${row.platform}:${row.id}`;
        if (!ids.has(id)) { ids.add(id); rows.push({ ...row, _key: id }); }
      }
      if (!rows.length) return;
      const live = liveCursors(data);
      saveFeedCopy(forKey, rows, live);
      if (forKey !== activeKey.current || touched.current) return;
      seen.current = ids;
      cursor.current = live;
      setItems(rows);
      setDone(!Object.keys(live).length);
    } catch { /* the copy on screen stands */ } finally { clearTimeout(timer); }
  };

  const fetchPage = useCallback(async (first) => {
    if (!enabled || !platforms.length) return;
    if (inFlight.current) return;
    if (!first && done) return;
    if (!first) touched.current = true;

    inFlight.current = true;
    chase.current = false;
    setLoading(true);
    setError('');
    const controller = new AbortController();
    abort.current?.abort();
    abort.current = controller;
    const forKey = activeKey.current;
    // A request that never answers used to spin forever — reported from a
    // phone where the page sat on the loader indefinitely. After this long it
    // is a failure, and says so, instead of a loader that never ends.
    let timedOut = false;
    let timer;
    setUnreachable(false);
    const startedAt = Date.now();
    // Each try gets its own timeout; `controller` still cancels the lot.
    const attempt = async () => {
      const one = new AbortController();
      const cancel = () => one.abort();
      controller.signal.addEventListener('abort', cancel);
      timedOut = false;
      timer = setTimeout(() => { timedOut = true; one.abort(); }, FEED_TIMEOUT_MS);
      try { return await ask(first ? {} : cursor.current, one.signal); } finally {
        clearTimeout(timer);
        controller.signal.removeEventListener('abort', cancel);
      }
    };
    const askWithRetry = async () => {
      for (let i = 0; ; i += 1) {
        try { return await attempt(); } catch (e) {
          if (controller.signal.aborted) throw new DOMException('cancelled', 'AbortError');
          if (!first || !noAnswer(e) || i >= RETRY_WAITS_MS.length || Date.now() - startedAt > RETRY_BUDGET_MS) throw e;
          await new Promise((r) => { setTimeout(r, RETRY_WAITS_MS[i]); });
          if (controller.signal.aborted) throw new DOMException('cancelled', 'AbortError');
        }
      }
    };

    try {
      const data = await askWithRetry();

      // A response for a query the user has already moved on from must not
      // land in the list. The abort usually catches this; the key check
      // catches the race where it resolved just before abort() ran.
      if (forKey !== activeKey.current) return;

      // WHAT THE SERVER SAID WENT WRONG.
      //
      // This field was fetched and dropped on the floor. The route answers 200
      // with `results: []` and `errors: { reddit: '…' }` when an upstream
      // refuses — so a blocked platform was indistinguishable from a platform
      // with nothing to show, and the page rendered an empty list either way.
      // "The feed won't load" is exactly that, and it cannot be diagnosed from
      // the outside because the only symptom is nothing.
      const upstream = Object.entries(data.errors || {})
        .filter(([, v]) => v)
        .map(([platform, reason]) => ({ platform, reason }));
      setPlatformErrors(upstream);

      const live = liveCursors(data);
      cursor.current = live;
      const ordered = orderRows(data);

      const fresh = [];
      const repeats = [];
      for (const row of ordered) {
        const id = `${row.platform}:${row.id}`;
        // In-session dedupe stays absolute: the same post must never appear
        // twice in one list, whatever else happens.
        if (seen.current.has(id)) continue;
        // The persistent ledger, when the caller wants "never twice" to
        // survive a reload rather than just a render. Held aside rather than
        // dropped — see the fallback immediately below.
        if (rememberSeen && hasSeenPost(id)) { repeats.push({ ...row, _key: id, _repeat: true }); continue; }
        seen.current.add(id);
        fresh.push({ ...row, _key: id });
      }

      // ── REPEATING IS THE LAST RESORT, AND IT BEATS AN EMPTY PAGE ───────────
      //
      // Never-repeat is the rule, not a suicide pact. When the ledger has
      // already seen everything this page returned, honouring it strictly
      // renders nothing — and a blank feed is worse than a familiar one: it
      // looks broken, it explains nothing, and it is the exact unreportable
      // failure the upstream-errors panel exists to prevent. So the suppressed
      // rows are served instead, flagged `_repeat` so the UI can say quietly
      // that this is ground already covered.
      //
      // Only ever a fallback: if there is a single genuinely new post, the
      // repeats stay held back and the rule holds.
      const usingRepeats = fresh.length === 0 && repeats.length > 0;
      const pageRows = usingRepeats ? repeats : fresh;
      // Marking repeats as seen-in-session too, so one scroll cannot cycle the
      // same handful forever.
      for (const r of pageRows) seen.current.add(r._key);
      if (rememberSeen && fresh.length) markPostsSeen(fresh.map((r) => r._key));
      setAllSeen(usingRepeats);
      if (first && copyOn) saveFeedCopy(forKey, pageRows, live);

      setItems((prev) => (first ? pageRows : [...prev, ...pageRows]));

      // The Date filter, or Clips, can empty a page that still has more behind it: ask again.
      const chasing = (filterOn || clips) && pageRows.length === 0 && Object.keys(live).length > 0 && emptyRun.current < MAX_EMPTY_PAGES;
      emptyRun.current = pageRows.length === 0 ? emptyRun.current + 1 : 0;
      chase.current = chasing;

      // A FAILURE IS NOT AN ENDING.
      //
      // A platform that errored reports a null cursor, exactly like a platform
      // that has run out — so a single blocked upstream emptied `live` and set
      // done=true on the FIRST page. The feed then declared itself finished,
      // permanently, having shown nothing, and the sentinel never asked again.
      // If every platform errored, this is a broken feed, and it says so.
      const allFailed = upstream.length > 0 && upstream.length >= platforms.length;
      if (allFailed) {
        setError(upstream.length === 1
          ? `${upstream[0].platform} is not answering right now.`
          : 'None of your connected feeds are answering right now.');
      }
      // Out of cursors means every platform is exhausted. Also stop if a page
      // came back with nothing new at all — that is the same situation from
      // the reader's side, and it prevents an infinite scroll that loads
      // forever and shows nothing.
      setDone(!allFailed && (!Object.keys(live).length || (!first && pageRows.length === 0 && !chasing)));
    } catch (e) {
      if (controller.signal.aborted) return;
      // WHY, in a few words, so a screenshot names the cause: a status code
      // means the server answered and refused (429 = rate limit, 5xx = the
      // backend failed); no status means the request never got an answer —
      // offline, blocked by the browser or an extension, or a network drop.
      const status = /^feed (\d{3})$/.exec(e.message || '')?.[1];
      const why = timedOut ? `no answer after ${FEED_TIMEOUT_MS / 1000}s`
        : status === '429' ? 'too many requests (429)'
        : status ? `server said ${status}`
          : 'no answer from the server — network or browser blocked it';
      setUnreachable(noAnswer(e));
      setError(`That feed is unreachable right now (${why}).`);
      setDone(true);
    } finally {
      clearTimeout(timer);
      if (forKey === activeKey.current) {
        setLoading(false);
        inFlight.current = false;
        if (chase.current) { chase.current = false; setTimeout(() => fetchRef.current?.(false), 0); }
      }
    }
  }, [enabled, query, platforms.join(','), done, interleave, rememberSeen, safeSearch, creator, kind, filtersKey(filters), lang, langMode, vibes, clips, copyOn]);
  fetchRef.current = fetchPage;

  // A new query or a changed provider set is a NEW feed, not more of the old
  // one: reset the cursors and the dedupe ledger before asking.
  useEffect(() => {
    activeKey.current = key;
    cursor.current = emptyCursor();
    seen.current = new Set();
    inFlight.current = false;
    emptyRun.current = 0;
    chase.current = false;
    setItems([]);
    setDone(false);
    setPlatformErrors([]);
    setUnreachable(false);
    touched.current = false;
    if (!enabled || !platforms.length) { setLoading(false); return; }
    const copy = copyOn ? readFeedCopy(key) : null;
    if (copy) {
      abort.current?.abort();
      seen.current = new Set(copy.rows.map((r) => r._key));
      cursor.current = copy.cursor;
      setItems(copy.rows);
      setError('');
      setLoading(false);
      setDone(!Object.keys(copy.cursor).length);
      if (!copy.fresh) refreshBehind(key);
      return;
    }
    fetchPage(true);
  }, [key, enabled]);

  // A press, a scroll or a key inside the frame counts as using the list.
  useEffect(() => {
    if (!keepCopy) return undefined;
    const mark = (e) => { if (e.target?.closest?.('[data-landing-feed-frame]')) touched.current = true; };
    const events = ['pointerdown', 'wheel', 'touchmove', 'keydown'];
    events.forEach((n) => window.addEventListener(n, mark, { passive: true, capture: true }));
    return () => events.forEach((n) => window.removeEventListener(n, mark, { capture: true }));
  }, [keepCopy]);

  /**
   * Ref callback for the element at the bottom of the list. Attach it and the
   * feed loads more when it scrolls into view — the same IntersectionObserver
   * shape useFeedAutoplay already uses, which is the one known to work with
   * this app's scroll containers.
   */
  const sentinel = useCallback((el) => {
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) fetchPage(false);
    }, { rootMargin: '600px 0px' });   // start early so it feels continuous
    io.observe(el);
    // Disconnect when the node goes away. A ref callback gets null on unmount,
    // which is handled by the early return above; this closure is collected
    // with the element.
    el.__feedObserver?.disconnect();
    el.__feedObserver = io;
  }, [fetchPage]);

  // Forget the ledger and start over. This is the "unless the user returns to
  // their history" half of never-repeat: it has to be reachable, or the rule
  // is just a feed that quietly runs out and stays empty.
  const showSeenAgain = useCallback(() => {
    forgetPostsSeen();
    seen.current = new Set();
    cursor.current = emptyCursor();
    setAllSeen(false);
    setDone(false);
    setItems([]);
    fetchPage(true);
  }, [fetchPage]);

  // Start the list again from the top WITHOUT forgetting the ledger — the
  // difference from showSeenAgain, which deliberately forgets. Wanted after
  // something is added to the feed: the new row should appear, but everything
  // already read should stay read.
  const reload = useCallback(() => {
    cursor.current = emptyCursor();
    seen.current = new Set();
    setAllSeen(false);
    setDone(false);
    setItems([]);
    fetchPage(true);
  }, [fetchPage]);

  return {
    items, loading, error, done, sentinel, platformErrors, loadMore: () => fetchPage(false),
    allSeen, showSeenAgain, reload, unreachable,
  };
}

export default useSocialFeed;
