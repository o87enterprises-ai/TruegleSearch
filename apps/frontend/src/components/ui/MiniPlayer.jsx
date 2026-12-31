import { useEffect, useRef, useState, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { usePlayer } from '../../context/PlayerContext';
import { X, Minus, GripHorizontal, PictureInPicture2, PanelBottom, Search, ChevronDown } from 'lucide-react';
import { MODE_COLORS, BRAND_GRADIENT } from '../../config/modeTheme';
import { usePageMode, BRAND } from '../../hooks/usePageMode';
import TrueglePlayer from '../player/TrueglePlayer';
import { useFeedbackBarHeight } from './PreProductionBanner';
import { useBottomDockClaim } from '../../hooks/useBottomDock';
import { usePlayerQuery, getLastTubeSearch, setPlayerQuery as publishPageQuery } from '../../utils/playerQueryStore';
import { SEARCH_SCOPES } from '../../utils/playerQuery';
import { lastQuery, setLastQuery, recordSearch } from '../../utils/playerSearchMemory';
import PlayerSearchMemory from '../player/PlayerSearchMemory';
import { toHandle } from '../../utils/playerQuery';
import PlayerMiniBar from '../player/PlayerMiniBar';
import { useNarrowViewport } from '../../hooks/useNarrowViewport';
import { useKeyboardInset } from '../../hooks/useKeyboardInset';
import { usePageInputFocus } from '../../hooks/usePageInputFocus';
import { useMediaSessionBridge } from '../../hooks/useMediaSessionBridge';

// The floating FRAME for the one player. Rendered ABOVE <Routes> (in
// AppContent) so the media node it hosts is never unmounted on navigation —
// the source keeps playing while the user browses elsewhere.
//
// This file deliberately owns no player UI. Everything inside the frame is
// <TrueglePlayer presentation="popped" />, the same component that docks into
// the Tube search bar, so the popped-out player is not a lookalike of the
// docked one — it is the same one.
//
// What lives here is only what a floating window needs: drag, resize,
// geometry persistence, the page-mode accent ring, and its own search bar in
// the header. That bar's query is INDEPENDENT of the page's bar — two bars
// that mirrored each other would defeat the point of having two. Media
// Session (lock-screen controls for native audio/video) also stays here,
// since it belongs to the page-level singleton.
//
// MOBILE: every drag surface sets `touch-action: none`. Without it the browser
// claims the touch for page scrolling before pointermove ever fires, which is
// what made the player feel immovable on a phone. Handles are also sized for a
// thumb, and "Adjust" mode turns the whole player into one big drag target
// with oversized grips so you don't have to hit a 16px corner.
const DEFAULT_W = 340;
// Clear of the page's fixed ☰ (top 16, 40 tall) and ← (below it) buttons.
const PHONE_FLOAT_TOP = 112;
const MIN_W = 240;
const MAX_W = 900;
const BANNER_CLEARANCE = 80;  // px above the bottom pre-production banner
const GEOM_KEY = 'truegle_player_geom';
// Just under PageClock (fixed top-3 right-3, ~34px tall) AND the Lite-mode switch beneath it
// (top 52px, ~26px tall) — where the minimized widget parks while you browse.
const UNDER_CLOCK_TOP = 84;

const clampW = (w) => Math.max(MIN_W, Math.min(w, MAX_W, window.innerWidth - 16));

// WHERE THE MINIMIZED PLAYER PARKS. Press-and-hold the bar for HOLD_MS, then drag it
// anywhere; the dock button snaps it to the bottom-right corner (and it can still be
// dragged from there). Remembered across visits.
const PARK_KEY = 'truegle_player_park';
const HOLD_MS = 350;
const PARK_W = () => Math.min(320, (typeof window !== 'undefined' ? window.innerWidth : 360) - 24);
const loadPark = () => {
  try {
    const p = JSON.parse(localStorage.getItem(PARK_KEY) || 'null');
    if (p?.corner === 'br') return { corner: 'br' };
    if (p && Number.isFinite(p.left) && Number.isFinite(p.top)) return { left: p.left, top: p.top };
  } catch { /* private mode / bad data */ }
  return null;
};

const loadGeom = () => {
  try {
    const g = JSON.parse(localStorage.getItem(GEOM_KEY) || 'null');
    return g && typeof g.width === 'number' ? g : null;
  } catch { return null; }
};

export default function MiniPlayer() {
  const {
    current, queue, history, minimized, poppedOut, dock, paused,
    requestNext, prev, close, toggleMinimize, setMinimized, setPoppedOut, setDock, setPaused, fullscreenNonce, cardRun,
  } = usePlayer();
  // 'footer' = pinned across the bottom of the page, above the feedback bar.
  // The frame stops being a window in that state: no dragging, no resizing,
  // no stored geometry — it belongs to the page now.
  //
  // dock === null means nobody has chosen, so the screen decides: on a phone a
  // floating window is big enough to cover the very results it was popped out
  // to sit beside, so phone-width defaults to the footer — the same place
  // every mobile player puts itself. The pop-out control still switches it,
  // and that choice is remembered.
  const narrow = useNarrowViewport();
  const footerDock = dock === 'footer' || (!dock && narrow);
  // A fixed element is positioned against the layout viewport, which Android
  // doesn't shrink for the keyboard — so the player (and the input inside it)
  // ended up underneath it. Lift by exactly what the keyboard covers.
  const keyboardInset = useKeyboardInset();
  const feedbackOffset = useFeedbackBarHeight();
  // The player floats over whatever page you're on, so it takes that page's
  // colour — otherwise it reads as a foreign dark box sitting on top of the
  // design (which is exactly how it looked on a phone).
  const pageMode = usePageMode();
  const colourMode = pageMode;
  const accent = colourMode === BRAND ? null : (MODE_COLORS[colourMode] || MODE_COLORS.blue);
  const ring = accent ? `${accent}8c` : BRAND_GRADIENT;   // 8c ≈ 55% alpha
  const tint = accent ? `${accent}1f` : 'rgba(255,255,255,0.06)'; // 1f ≈ 12%

  const idleNonce = useRef(fullscreenNonce);
  const mediaRef = useRef(null);
  const drag = useRef(null);
  const saved = useRef(loadGeom());

  const [pos, setPos] = useState(saved.current?.pos || null); // {left, top}; null = docked
  const [width, setWidth] = useState(saved.current?.width || DEFAULT_W);
  const [dragging, setDragging] = useState(false);
  // Where the MINIMIZED player sits: null = the default top-right corner, {corner:'br'} =
  // docked bottom-right, {left, top} = wherever it was dragged to.
  const [park, setPark] = useState(loadPark);
  useEffect(() => {
    try { localStorage.setItem(PARK_KEY, JSON.stringify(park)); } catch { /* private mode */ }
  }, [park]);
  // MOVE MODE IS GONE. It was a state you switched on before you could drag,
  // because an iframe swallows pointer events so the picture could not be a
  // drag handle. A desktop window does not work that way and never needed to:
  // you drag its bar and resize its corner, which is what the grab bar and the
  // corner grip already do. The button that turned the mode on has gone with
  // it — one less control, and one less thing that only existed in one
  // presentation.
  // Kept until the user erases it: the last query comes back with the player.
  const [playerQuery, setPlayerQuery] = useState(() => lastQuery());
  useEffect(() => { setLastQuery(playerQuery); }, [playerQuery]);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const memoryCloseTimer = useRef(null);
  useEffect(() => () => clearTimeout(memoryCloseTimer.current), []);
  // Tucked away after a pick has sat idle for ten seconds (the list's own
  // timer tells us — onQueryHandled). One tap brings the bar and the last
  // query's results back.
  const [searchTucked, setSearchTucked] = useState(false);
  // ── getting out of the way of the page's search bar ──────────────────────
  // Pinned to the bottom of a phone screen and lifted by the keyboard, the
  // player lands exactly on the search bar the visitor is typing into — it
  // covered the input, the suggestions under it, and on the landing page the
  // whole search block. While a page field has focus the player retracts to a
  // single 36px strip: still playing, still controllable, no longer in front
  // of the thing being used. `peekOpen` is the escape hatch for anyone who
  // wants it back mid-type, and it resets when focus leaves so the retract is
  // automatic again next time.
  const pageTyping = usePageInputFocus();
  const [peekOpen, setPeekOpen] = useState(false);
  useEffect(() => { if (!pageTyping) setPeekOpen(false); }, [pageTyping]);
  // Bumped on submit so TrueglePlayer opens its list even when the text is
  // unchanged — otherwise a second Enter looks like nothing happened.
  const [submitNonce, setSubmitNonce] = useState(0);
  // Fixed at "everything". The chips that used to narrow this are gone from
  // both bars — a bang (!yt, !reddit, !sc) narrows a single query instead, and
  // costs no screen to offer. Kept as named constants rather than inlined
  // because TrueglePlayer still takes them, and the day one of them becomes a
  // real setting again this is the seam.
  // EXCEPT ON TUBE, popped out: there the player's bar is the ONE search bar
  // (the page's steps aside — see UniversalSearch tubeOneBar), so it needs the
  // category control the page bar had. Everywhere else the scope stays 'all'
  // and the two bars stay independent.
  const onTubePage = pageMode === 'tube';
  const tubeOneBar = onTubePage && poppedOut;
  const [scopeSel, setScopeSel] = useState('all');
  const playerScope = tubeOneBar ? scopeSel : 'all';
  const playerProvider = 'all';
  const queryNow = useRef('');
  useEffect(() => { queryNow.current = playerQuery; });
  useEffect(() => {
    if (!tubeOneBar) return;
    publishPageQuery(queryNow.current, scopeSel, 'all');
  }, [tubeOneBar, submitNonce, scopeSel]);
  const playerInputRef = useRef(null);
  const submitPlayerQuery = useCallback(() => {
    recordSearch(playerInputRef.current?.value);
    setMemoryOpen(false);
    setSubmitNonce((n) => n + 1);
    // Dropping focus is what retracts the keyboard; with the keyboard up there
    // is no room left to show the results that were just fetched.
    playerInputRef.current?.blur();
  }, []);
  const frameRef = useRef(null);
  const page = usePlayerQuery();

  // ── ONE BAR ON TUBE: carrying the search across pop-out and back ─────────
  // Popping out hands the page's search to the player's bar (the text and the
  // category the page bar held), because the page bar steps aside. The player
  // publishes what it SUBMITS back to the shared store, so the page's grid
  // follows it and docking again returns the same search to the page bar.
  const lastPageScope = useRef('all');
  useEffect(() => { if (!poppedOut) lastPageScope.current = page.scope || 'all'; }, [page.scope, poppedOut]);
  const wasOneBar = useRef(false);
  useEffect(() => {
    if (tubeOneBar && !wasOneBar.current) {
      const t = getLastTubeSearch();
      if (t) setPlayerQuery(t);
      setScopeSel(lastPageScope.current || 'all');
    }
    // Left Tube entirely while popped: drop the search we published, so the
    // next page's player does not inherit it.
    if (wasOneBar.current && !onTubePage) publishPageQuery('', 'all', 'all');
    wasOneBar.current = tubeOneBar;
  }, [tubeOneBar, onTubePage]);
  // A PICK FROM A PAGE SEARCH CARRIES THE SEARCH WITH IT. On Tube the page's
  // bar drives the player only while the player is docked to the page; the
  // moment it floats (always, on a phone) or you leave Tube, it shows its OWN
  // box — which was empty, so the query and its results were gone after the
  // first pick and had to be retyped (owner, 2026-10-01). Whenever something
  // new starts playing while the page bar holds a real search, the player's
  // own search becomes that search, so its results are one tap away.
  const pickedFrom = useRef(current);
  useEffect(() => {
    if (!current || current === pickedFrom.current) return;
    pickedFrom.current = current;
    const t = (page.text || '').trim() || getLastTubeSearch();
    if (t.length >= 2 && !/^https?:\/\//i.test(t)) setPlayerQuery((q) => (q === t ? q : t));
  }, [current]);

  // ── docking into a page's slot ───────────────────────────────────────────
  // A page that wants the player inside its layout renders an empty
  // [data-player-slot] and this frame positions itself over it. It does NOT
  // render the player itself: React cannot move a DOM node between parents
  // without recreating it, so a page-rendered player meant a brand-new
  // <iframe> — and a track that started over — every time it popped out.
  // One node, mounted once, above <Routes>; only its geometry changes.
  const [slot, setSlot] = useState(null);
  const wantSlot = !poppedOut;
  useEffect(() => {
    if (!wantSlot) { setSlot(null); return undefined; }
    // PAGE COORDINATES, NOT VIEWPORT ONES — and no scroll listener.
    //
    // This used to re-measure the slot on every scroll event and move a
    // position:fixed frame to match. Scroll events arrive AFTER the browser has
    // already scrolled the page, so the player trailed it — measured on a phone
    // viewport, one 100px scroll left the slot at top 224 and the player still
    // at 324 until the handler and a React render caught up. It also re-rendered
    // the whole player on every scroll tick. Both read as "glitchy".
    //
    // The frame is now position:absolute inside the page, at the slot's offset
    // from its containing block. That offset does not change when the page
    // scrolls (they scroll together), so scrolling is entirely the browser's
    // own and costs this component nothing. It is only re-measured when the
    // LAYOUT moves — resize, and the poll below for things nothing announces.
    const measure = () => {
      const el = document.querySelector('[data-player-slot]');
      if (!el) { setSlot(null); return; }
      const r = el.getBoundingClientRect();
      // The slot's top as if the page were scrolled to the top. Everything that
      // sizes the player from "how much room is below the header" uses THIS —
      // using the live on-screen position meant the caps (and so the player's
      // height, and so the page's height) changed as you scrolled.
      const docTop = r.top + window.scrollY;
      document.documentElement.style.setProperty(
        '--truegle-player-cap',
        `${Math.max(180, Math.round(window.innerHeight - docTop - 120))}px`,
      );
      // Offsets are against the frame's containing block: the nearest positioned
      // ancestor, or the document itself when there is none.
      let cb = frameRef.current?.parentElement || document.getElementById('main-content');
      while (cb && cb !== document.body && getComputedStyle(cb).position === 'static') cb = cb.parentElement;
      if (cb === document.body || cb === document.documentElement) cb = null;
      const origin = cb
        ? (() => { const c = cb.getBoundingClientRect(); return { left: c.left + cb.clientLeft, top: c.top + cb.clientTop }; })()
        : { left: -window.scrollX, top: -window.scrollY };
      const next = { left: r.left - origin.left, top: r.top - origin.top, width: r.width, docTop };
      setSlot((prev) => (prev
        && Math.abs(prev.left - next.left) < 0.5
        && Math.abs(prev.top - next.top) < 0.5
        && Math.abs(prev.width - next.width) < 0.5
        && Math.abs(prev.docTop - next.docTop) < 0.5
        ? prev
        : next));
    };
    measure();
    window.addEventListener('resize', measure);
    // Catches the layout changes nothing tells us about — the slot appearing
    // on a later render, ads loading above it, the bar growing a row.
    const poll = setInterval(measure, 250);
    return () => {
      clearInterval(poll);
      window.removeEventListener('resize', measure);
      document.documentElement.style.removeProperty('--truegle-player-cap');
    };
  }, [wantSlot]);
  const docked = !!slot && wantSlot;

  // A SEARCH IN THE TUBE BAR OPENS THE PLAYER. Its results go INTO the player
  // (the picture area when nothing is playing, the list when something is),
  // but the player starts every visit minimized — so on a phone the search
  // ran, 78 videos came back, and all you could see was "Nothing playing" and
  // the page's web results underneath (owner, 2026-10-04: "wouldn't drop down
  // results from the search bar player… results were horrible"). While you
  // type it still shrinks out of the way (`small`, below); this only makes
  // sure it is not left minimized once you are done.
  const lastPageQuery = useRef('');
  useEffect(() => {
    const t = (page.text || '').trim();
    const prev = lastPageQuery.current;
    lastPageQuery.current = t;
    if (!docked || t.length < 2 || t === prev || /^https?:\/\//i.test(t)) return;
    if (minimized) setMinimized(false);
  }, [page.text, docked, minimized, setMinimized]);

  // ── keeping clear of the page's own search bar ───────────────────────────
  // A floating window is free to sit anywhere, and in a SHORT viewport —
  // a phone held in landscape — "anywhere" is on top of the search box, which
  // is the one thing it must never cover. You cannot tap what is covered, and
  // you cannot move the thing covering it without tapping past it first.
  //
  // Retract-while-typing already existed and does not help here: it fires on
  // FOCUS, and focus is exactly what the overlap prevents.
  const [pageBar, setPageBar] = useState(null);
  const floating = poppedOut && !docked;
  useEffect(() => {
    if (!floating) { setPageBar(null); return undefined; }
    const measure = () => {
      const el = document.querySelector('[data-page-search]');
      if (!el) { setPageBar(null); return; }
      const r = el.getBoundingClientRect();
      setPageBar((prev) => (prev
        && Math.abs(prev.top - r.top) < 0.5
        && Math.abs(prev.bottom - r.bottom) < 0.5
        ? prev
        : { top: r.top, bottom: r.bottom }));
    };
    measure();
    // Same three triggers the slot uses: the bar moves when the page scrolls,
    // when the viewport rotates, and when something above it loads.
    window.addEventListener('scroll', measure, { passive: true, capture: true });
    window.addEventListener('resize', measure);
    const poll = setInterval(measure, 250);
    return () => {
      clearInterval(poll);
      window.removeEventListener('scroll', measure, { capture: true });
      window.removeEventListener('resize', measure);
    };
  }, [floating]);

  // ── telling the screen how much room it actually has ────────────────────
  // The docked path has always set --truegle-player-cap; the floating one
  // never did. So the media area sized itself against the VIEWPORT while the
  // frame was sized against whatever is left after keeping clear of the page's
  // search bar — and in a short viewport the difference is the whole transport
  // row, scrolled out of the bottom of a window that looks like it should not
  // need scrolling.
  //
  // Both numbers are read from the DOM rather than derived. The frame's chrome
  // (header, filter strip, transport) came to 18px more than a reasoned-out
  // constant — borders, a divider, the transport's padding — and that is not a
  // figure worth guessing when one rect read is exact. Polled because the list
  // opening and the filter strip appearing both change it with no event.
  useEffect(() => {
    if (!floating) return undefined;
    const root = document.documentElement;
    const measure = () => {
      const frame = document.querySelector('[data-mini]');
      const screen = frame?.querySelector('[data-player-screen]');
      if (!frame || !screen) return;
      const max = parseFloat(getComputedStyle(frame).maxHeight);
      if (!Number.isFinite(max)) return;
      const chrome = Math.max(80, frame.scrollHeight - screen.getBoundingClientRect().height);
      root.style.setProperty('--truegle-player-cap', `${Math.max(100, Math.round(max - chrome))}px`);
    };
    measure();
    const poll = setInterval(measure, 400);
    window.addEventListener('resize', measure);
    return () => {
      clearInterval(poll);
      window.removeEventListener('resize', measure);
      root.style.removeProperty('--truegle-player-cap');
    };
  }, [floating]);
  // Only the free-floating and footer forms overlap the page. The slot-docked
  // player is IN the layout, so it can't be in anybody's way.
  // ONE small state. `peek` (retract while typing) used to be a fourth
  // presentation with its own row of buttons; it is now just this — the same
  // bar, shown for a different reason.
  //
  // DOCKED IS INCLUDED NOW. It used to be excluded, on the reasoning that a
  // docked player sits IN the page below the search bar rather than on top of
  // it, so typing never covers anything. That is true and it was not the whole
  // problem: covering is not the only way to be in the way. Docked, the player
  // takes a large bite out of the screen directly beneath the bar, and on a
  // phone with the keyboard up there was no room left underneath it for the
  // suggestions — so the thing you were typing into had nowhere to show you
  // what it had found.
  //
  // The trade is honest: the results below do shift up while you type and back
  // down when you stop. That is the same motion the player already makes when
  // it expands and collapses, and it buys back the space the suggestions need.
  const small = minimized || (pageTyping && !peekOpen);

  // ── LEAVING A PAGE SHRINKS THE PLAYER TO ITS WIDGET ─────────────────────
  // Navigating means you went to do something else; a full player following
  // you onto the next page covers it. It keeps playing as the mini bar, parked
  // top-right under the clock (see `parked` below), one press from full size.
  const { pathname } = useLocation();
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (pathname === lastPath.current) return;
    lastPath.current = pathname;
    if (current && !minimized) setMinimized(true);
  }, [pathname]);
  const parked = minimized && !docked;

  // /tube OPENS WITH THE PLAYER DOWN, so a new visitor sees the creators without
  // pressing anything. Once per visit: minimizing it afterwards sticks.
  const openedTube = useRef(false);
  useEffect(() => {
    if (openedTube.current || !docked || pathname !== '/tube') return;
    openedTube.current = true;
    setMinimized(false);
  }, [docked, pathname, setMinimized]);

  // ── drag + resize ────────────────────────────────────────────────────────
  const onMove = useCallback((e) => {
    const d = drag.current;
    if (!d) return;
    e.preventDefault();
    if (d.mode === 'park') {
      setPark({
        left: Math.max(4, Math.min(e.clientX - d.dx, window.innerWidth - d.w - 4)),
        top: Math.max(4, Math.min(e.clientY - d.dy, window.innerHeight - d.h - 4)),
      });
    } else if (d.mode === 'move') {
      const left = Math.max(4, Math.min(e.clientX - d.dx, window.innerWidth - 80));
      const top = Math.max(4, Math.min(e.clientY - d.dy, window.innerHeight - 40));
      setPos({ left, top });
    } else {
      setWidth(clampW(d.startW + (e.clientX - d.startX)));
    }
  }, []);

  const onUp = useCallback(() => {
    drag.current = null;
    setDragging(false);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
  }, [onMove]);

  const begin = useCallback((e, spec) => {
    e?.preventDefault?.();
    drag.current = spec;
    setDragging(true);
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }, [onMove, onUp]);

  const startMove = useCallback((e) => {
    if (e.target.closest('button, input, a')) return; // let controls work
    const rect = e.currentTarget.closest('[data-mini]').getBoundingClientRect();
    begin(e, { mode: 'move', dx: e.clientX - rect.left, dy: e.clientY - rect.top });
  }, [begin]);

  // Minimized bar: HOLD (HOLD_MS) then drag. A tap or a swipe that starts on a button, or
  // that moves before the hold completes, is left alone so the controls still work.
  const hold = useRef(null);
  const cancelHold = useCallback(() => {
    if (!hold.current) return;
    clearTimeout(hold.current.timer);
    hold.current.off();
    hold.current = null;
  }, []);
  const startParkHold = useCallback((e) => {
    if (e.target.closest('button, input, a')) return;
    cancelHold();
    const rect = e.currentTarget.getBoundingClientRect();
    const spec = { mode: 'park', dx: e.clientX - rect.left, dy: e.clientY - rect.top, w: rect.width, h: rect.height };
    const x0 = e.clientX; const y0 = e.clientY;
    const onTravel = (ev) => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) cancelHold(); };
    const off = () => {
      window.removeEventListener('pointermove', onTravel);
      window.removeEventListener('pointerup', cancelHold);
      window.removeEventListener('pointercancel', cancelHold);
    };
    window.addEventListener('pointermove', onTravel);
    window.addEventListener('pointerup', cancelHold);
    window.addEventListener('pointercancel', cancelHold);
    hold.current = {
      off,
      timer: setTimeout(() => { off(); hold.current = null; begin(null, spec); }, HOLD_MS),
    };
  }, [begin, cancelHold]);
  useEffect(() => cancelHold, [cancelHold]);

  const dockBottomRight = useCallback(() => setPark({ corner: 'br' }), []);

  const startResize = useCallback((e) => {
    e.stopPropagation();
    const rect = e.currentTarget.closest('[data-mini]').getBoundingClientRect();
    begin(e, { mode: 'resize', startX: e.clientX, startW: rect.width });
  }, [begin]);

  useEffect(() => () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
  }, [onMove, onUp]);

  // Remember where the user put it — re-dragging the player on every visit was
  // half of what made it feel fiddly.
  useEffect(() => {
    try { localStorage.setItem(GEOM_KEY, JSON.stringify({ pos, width })); } catch { /* private mode */ }
  }, [pos, width]);

  // A rotate or a smaller window must not strand the player off-screen.
  useEffect(() => {
    const onResize = () => {
      setWidth((w) => clampW(w));
      setPos((p) => (p ? {
        left: Math.max(4, Math.min(p.left, window.innerWidth - 80)),
        top: Math.max(4, Math.min(p.top, window.innerHeight - 40)),
      } : p));
      setPark((p) => (p && p.left != null ? {
        left: Math.max(4, Math.min(p.left, window.innerWidth - PARK_W() - 4)),
        top: Math.max(4, Math.min(p.top, window.innerHeight - 52)),
      } : p));
    };
    window.addEventListener('resize', onResize);
    onResize();
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // FOOTERDOCK AND DOCKED ARE NOT MUTUALLY EXCLUSIVE AS BOOLEANS, only as
  // styles — footerDock defaults on for any narrow viewport (see its
  // definition above) independently of whether a page also renders a
  // [data-player-slot]. A page that has both (every docked page — /tube,
  // /creator/:slug — on a phone) left these two effects firing for a frame
  // that was not actually footer-anchored: the style ternary below already
  // picks `docked` and positions the frame with `top: slot.top`, which tracks
  // the page's own in-flow slot and needs no extra reservation of its own —
  // "the slot reserves exactly the room the frame occupies" is the whole
  // design. Reserving MORE on top of that, sized for a bottom-pinned bar that
  // was not the one on screen, is not "extra safety" — it is stacking a second,
  // wrongly-sized reservation onto a page whose scroll math was already right,
  // which is the "why can't I get past this" the docked pages were reporting.
  // `!docked` makes these agree with the style ternary and with line ~683's
  // grab-bar condition, which already draws this line correctly.
  const footerAnchored = footerDock && !docked && !parked;

  // Pinned across the bottom, the player is competing for the same strip as
  // the early-access feedback bar — and it loses, because that bar is z-[60]
  // and full width. Claiming the dock collapses the bar to its chip for as
  // long as the player is down here, which hands back the height the player is
  // squeezed by. Released automatically when it floats again or closes.
  useBottomDockClaim(footerAnchored && !!current);

  // Footer dock covers the bottom of the page, so the page gets that height
  // back as extra scroll — otherwise the last few lines of every page sit
  // permanently underneath the player and can never be read.
  useEffect(() => {
    const el = frameRef.current;
    if (!footerAnchored || !el) { document.body.style.paddingBottom = ''; return; }
    const apply = () => {
      document.body.style.paddingBottom = `${el.getBoundingClientRect().height + feedbackOffset + 24}px`;
    };
    apply();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(apply) : null;
    ro?.observe(el);
    return () => { ro?.disconnect(); document.body.style.paddingBottom = ''; };
  }, [footerAnchored, feedbackOffset, minimized, current]);

  // A slot can't know how tall the player is, and the player can't be in the
  // page's layout, so the height crosses as a CSS variable — the slot reserves
  // exactly the room the frame occupies and the page never jumps.
  //
  // Also kept live whenever the player is FOOTER-docked: that presentation
  // pins across the bottom the same way a slot does, but of its own pages
  // that manage their own internal scroll (e.g. TruegleChat's fixed-height
  // shell) can't benefit from the body.paddingBottom reservation below —
  // body scroll never applies inside an overflow-hidden shell. Those pages
  // read this var directly to reserve their own extra scroll room instead.
  useEffect(() => {
    const el = frameRef.current;
    const active = docked || (footerDock && !!current);
    if (!active || !el) {
      document.documentElement.style.removeProperty('--truegle-player-h');
      return undefined;
    }
    const apply = () => document.documentElement.style.setProperty(
      '--truegle-player-h', `${Math.round(el.getBoundingClientRect().height)}px`);
    apply();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(apply) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      document.documentElement.style.removeProperty('--truegle-player-h');
    };
  }, [docked, footerDock, current]);

  // ── Media Session: Bluetooth, headset, car and lock-screen controls ───────
  // For every kind of clip, not just native files — see useMediaSessionBridge.
  useMediaSessionBridge({
    current, paused, canPrev: history.length > 0, onPrev: prev, onNext: requestNext, setPaused, nativeRef: mediaRef,
  });

  // Nothing playing, not popped out, and no page slot asking for it → nothing
  // to show. Once popped out the frame stays even with an empty screen: the
  // user asked for the player, and its search bar is how they fill it.
  // The player is not mounted yet when the first clip of a visit asks for full
  // screen (the landing page), so it took that request as old news and opened
  // small. Remember what had been asked before it mounted. Used only for a clip
  // opened from its feed card; a first Stream press still opens small, as before.
  if (!current && !poppedOut && !docked) { idleNonce.current = fullscreenNonce; return null; }

  const title = current?.title;
  // What's actually on screen once the keyboard has taken its share, and the
  // geometry that fits INSIDE it. The height floor has to move the frame UP
  // rather than let it overhang — a minimum height enforced against a fixed
  // top just pushes the bottom off the screen, which is where the search box
  // went when the keyboard opened.
  const visible = Math.max(200, (typeof window !== 'undefined' ? window.innerHeight : 800) - keyboardInset);
  const avail = Math.max(120, visible - 8);
  const minH = Math.min(180, avail);
  const floatTop = pos ? Math.max(4, Math.min(pos.top, visible - minH - 8)) : 4;
  const visibleHeight = Math.max(minH, Math.round(Math.min(avail, visible - floatTop - 8)));

  // How tall the floating frame may be without crossing the page's search bar.
  // Returns the height unchanged when the bar is off screen, already clear, or
  // when clearing it would squash the frame below its minimum — in that last
  // case there is genuinely no arrangement that fits, and a frame too small to
  // use is not an improvement on one that overlaps.
  // ...for a frame that hangs from a fixed TOP. Shrinking it lifts the bottom
  // edge, which is exactly what is needed.
  const capBelow = (height, top) => {
    if (!pageBar) return height;
    if (pageBar.bottom <= 0 || pageBar.top >= visible) return height; // off screen
    const room = pageBar.top - top - 8;
    if (room >= height) return height;                                // already clear
    // No arrangement fits. A frame squashed below its minimum is not an
    // improvement on one that overlaps, so leave it and let retract-on-typing
    // handle the moment it actually matters.
    return room >= minH ? Math.round(room) : height;
  };

  // ...and for a frame anchored to the BOTTOM. Shrinking one of those moves
  // its TOP down and leaves the bottom edge exactly where it was — which is
  // the edge doing the overlapping. The anchor has to be raised instead.
  // Getting this backwards is why the first fix measured clean and changed
  // nothing on screen.
  const liftedBottom = (() => {
    const base = BANNER_CLEARANCE + keyboardInset;
    if (!pageBar) return base;
    if (pageBar.bottom <= 0 || pageBar.top >= visible) return base;
    // ONLY LIFT FOR A BAR THE PLAYER WOULD ACTUALLY COVER — one in the lower
    // half of the screen, where a bottom-anchored window sits.
    //
    // Without this the rule fires for a search bar near the TOP of the page,
    // and "clear it" then means lifting the window by almost the whole
    // viewport: measured on a phone, the feed's corner player was pushed to
    // y = -129, i.e. its header and close button off the top of the screen
    // with no way to reach them. Feed's bar is at the top of the page, which
    // is how this surfaced — the rule was written for a bar down beside the
    // player and quietly assumed one.
    if (pageBar.top < visible / 2) return base;
    return Math.max(base, Math.round(visible - pageBar.top + 8));
  })();

  const style = parked
    ? {
      ...(park?.corner === 'br'
        ? { right: 8, bottom: 12 + keyboardInset }
        : park
          ? {
            left: Math.max(4, Math.min(park.left, (typeof window !== 'undefined' ? window.innerWidth : 360) - PARK_W() - 4)),
            top: Math.max(4, Math.min(park.top, visible - 52)),
          }
          : { top: UNDER_CLOCK_TOP, right: 12 }),
      width: 'min(320px, calc(100vw - 24px))',
      // The hold-to-drag needs the browser's own scroll/select/menu gestures out of the way.
      touchAction: 'none',
      userSelect: 'none',
      cursor: dragging ? 'grabbing' : 'grab',
    }
    : docked
    ? {
      left: slot.left,
      top: slot.top,
      width: slot.width,
      // Cap it at what fits below the slot and let it scroll itself, so an
      // opened panel (a long queue, the results list) stays reachable without
      // pushing the page's own height around. Measured from the slot's
      // page-scrolled-to-top position (docTop) so scrolling never changes it.
      //
      // The KEYBOARD counts as "not visible". This was the one geometry path
      // that ignored it: 100svh does not shrink for the keyboard on Android,
      // so with the list open the frame was sized against the full screen,
      // grew down behind the keyboard, and covered the page's search bar —
      // the very box you were typing into. The float and footer paths already
      // subtracted this; docked never did.
      maxHeight: `${Math.max(140, Math.round(
        (typeof window !== 'undefined' ? window.innerHeight : 800)
        - keyboardInset - Math.max(0, slot.docTop) - 8,
      ))}px`,
      overflowY: 'auto',
    }
    : footerDock
    ? {
      left: '50%',
      transform: 'translateX(-50%)',
      bottom: feedbackOffset + keyboardInset,
      width: 'min(calc(100vw - 1rem), 48rem)',
      // Anchored only by `bottom`, with no ceiling — so tall content (the
      // results list open) grew straight past the top of the screen once the
      // keyboard ate into `visible`, taking the frame's own search bar off
      // the top edge with it. The docked and floating paths above already
      // guard against this exact failure; footerDock never did.
      maxHeight: `${Math.max(minH, Math.round(visible - (feedbackOffset + keyboardInset) - 8))}px`,
      overflowY: 'auto',
    }
    : narrow
      ? {
        // ON A PHONE THE FLOATING WINDOW IS THE WIDTH OF THE SCREEN. It kept a
        // desktop-sized width (a saved 210–340px) and could sit at the top-left
        // under the page's ☰ and ← buttons, which are drawn above it — so it
        // was a cramped window you could not fully reach, with its RECENT list
        // squeezed to "Me…", "Mis…" (owner screenshots, 2026-10-04). Full
        // width, and never higher than just under those two buttons.
        left: 8,
        width: 'calc(100vw - 16px)',
        top: Math.max(PHONE_FLOAT_TOP, floatTop),
        maxHeight: `${capBelow(Math.max(minH, Math.round(Math.min(avail, visible - Math.max(PHONE_FLOAT_TOP, floatTop) - 8))), Math.max(PHONE_FLOAT_TOP, floatTop))}px`,
        overflowY: 'auto',
      }
      : pos
      ? {
        left: pos.left,
        // Same rule for the floating window: with the keyboard up, slide it
        // up by whatever it would otherwise be buried under.
        top: floatTop,
        width,
        // ...and it must FIT what's left. Without a cap the frame ran past the
        // bottom of the visible viewport, and since it's fixed, nothing could
        // scroll it back — the header, with the search box in it, ended up
        // above the top of the screen with no way to reach it.
        maxHeight: `${capBelow(visibleHeight, floatTop)}px`,
        overflowY: 'auto',
      }
      : {
        // The default corner, before anyone has ever dragged the player —
        // `pos` stays null until a drag sets it (see the resize handler
        // above), so this is a ONE-TIME default, not a re-applied rule. It
        // used to be bottom-left; `right` rather than a computed `left` is
        // what actually anchors the box to the corner regardless of its own
        // width, without touching the drag-and-remember behavior below it.
        right: 16,
        bottom: liftedBottom,
        width,
        maxHeight: `${Math.max(140, Math.round(visible - liftedBottom - 16))}px`,
        overflowY: 'auto',
      };

  // Every control is a ≥36px square. The old 13px icons packed edge to edge
  // were the other half of the "hard to maneuver" problem.
  const ctrl = 'flex items-center justify-center w-9 h-9 rounded-lg text-white/60 enabled:hover:text-white enabled:hover:bg-white/10 disabled:opacity-25 transition-colors';

  return (
    <>
      {/* Gesture overlay — captures pointer events over the iframe while
          dragging/resizing so the move doesn't get eaten by the embed. */}
      {dragging && (
        <div
          className="fixed inset-0 z-[9997]"
          style={{ touchAction: 'none', cursor: drag.current?.mode === 'resize' ? 'nwse-resize' : 'move' }}
        />
      )}

      {/* The 1.5px "ring" is a background, not a border, so the same code path
          renders a flat mode colour and the brand gradient. Inner surface stays
          translucent over it. */}
      <div
        data-mini
        ref={frameRef}
        data-mini-player=""
        style={{
          ...style,
          background: ring,
          // Docked, the bar above supplies the top edge — a ring all the way
          // round would draw a line through the middle of one surface.
          padding: docked ? '0 1.5px 1.5px' : 1.5,
        }}
        // Minimized: press and hold to pick it up and move it (see startParkHold).
        onPointerDown={parked ? startParkHold : undefined}
        onContextMenu={parked ? (e) => e.preventDefault() : undefined}
        title={parked ? 'Press and hold to move' : undefined}
        // Docked: ABSOLUTE in the page, so it scrolls with it natively (see the
        // measure() note). Every other form floats over the page and stays fixed.
        className={`${docked ? 'absolute' : 'fixed'} shadow-2xl transition-shadow ${dragging ? 'select-none' : ''} ${
          docked
            // Below the page's own dropdowns (suggestions drop over this
            // space), above the results underneath it.
            ? 'z-[30] rounded-b-2xl'
            : 'z-[9996] max-w-[calc(100vw-1rem)] rounded-xl'
        }`}
      >
      <div className={`relative overflow-hidden bg-[#0d0d14]/95 ${docked ? 'rounded-b-[14px]' : 'rounded-[10px]'}`}>
        {/* Move mode: the WHOLE player becomes the drag handle, including the
            video area — an iframe swallows pointer events, so without this
            overlay "move" could only ever be started from the grab bar, which
            is why the button felt like it did nothing but resize. Resizing
            still lives on the corner grip; it never needed a mode. */}
        {/* THE minimized player — the same component and the same footprint
            whether the player is floating, docked into the page, or pinned to
            the footer, and whether it got small because you minimized it or
            because you started typing. That sameness is the point: the
            controls stop changing under you. The media node is NOT unmounted
            to render this; it keeps playing behind the bar. */}
        {small && (
          <PlayerMiniBar
            accent={accent || undefined}
            onExpand={() => { setPeekOpen(true); if (minimized) toggleMinimize(); }}
            onClose={close}
            onDock={parked ? dockBottomRight : undefined}
          />
        )}

        {/* ── Grab bar. Thick on purpose: 44px tall, full width, with a visible
            grip so it reads as "hold here to move me".
            Docked, it's gone entirely: the page's search bar is directly above
            and a second search input under it is exactly the duplication we
            took out. ── */}
        {!docked && !small && (
        <div
          onPointerDown={footerDock ? undefined : startMove}
          style={{ touchAction: footerDock ? 'auto' : 'none', background: tint }}
          className={`sticky top-0 z-40 flex items-center gap-1.5 px-2 min-h-[44px] border-b ${footerDock ? '' : 'cursor-move'} ${
            'border-white/10'
          }`}
        >
          {!footerDock && (
            <GripHorizontal size={18} className="text-white/40 shrink-0" />
          )}
          {/* The player's OWN search bar, in the header where it can't be
              mistaken for the page's. It never hides while in use (an old bar
              vanished mid-word on a 3s timer); it only tucks away after a pick
              has sat untouched for ten seconds. Its query is independent of
              the page's bar — that separation is the point of having two.
              Enter blurs, which retracts the on-screen keyboard and uncovers
              the results underneath; it also forces the list open, so pressing
              enter always visibly does something.

              TUCKED after a pick sits idle for ten seconds: the bar shrinks to
              a one-tap chip; tapping it restores the bar and reopens the last
              query's results. */}
          {tubeOneBar && !searchTucked && (
            <label className="relative shrink-0" onPointerDown={(e) => e.stopPropagation()}>
              <span className="sr-only">Category</span>
              <select
                data-player-scope=""
                value={scopeSel}
                onChange={(e) => { setScopeSel(e.target.value); setSubmitNonce((n) => n + 1); }}
                className="appearance-none h-8 pl-2 pr-5 rounded-lg bg-white/10 border border-white/15 text-white text-[11px] font-semibold outline-none"
                style={{ colorScheme: 'dark' }}
              >
                {SEARCH_SCOPES.map((sc) => <option key={sc.id} value={sc.id}>{sc.label}</option>)}
              </select>
              <ChevronDown size={11} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-white/50 pointer-events-none" />
            </label>
          )}
          {searchTucked ? (
            <button
              type="button"
              data-player-search-tucked=""
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                setSearchTucked(false);
                setSubmitNonce((n) => n + 1);
                setTimeout(() => playerInputRef.current?.focus(), 0);
              }}
              title="Search again"
              aria-label="Show the player search"
              className="flex-1 min-w-0 flex items-center gap-2 px-2 h-8 rounded-lg text-left text-xs text-white/60 hover:text-white hover:bg-white/10 transition-colors"
            >
              <Search size={14} className="shrink-0" />
              <span className="truncate">{title || playerQuery || 'Search'}</span>
            </button>
          ) : (
          <form
            onSubmit={(e) => { e.preventDefault(); submitPlayerQuery(); }}
            onPointerDown={(e) => e.stopPropagation()}
            className="relative flex-1 min-w-0"
          >
            <input
              ref={playerInputRef}
              value={playerQuery}
              onChange={(e) => setPlayerQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); submitPlayerQuery(); }
                if (e.key === 'Escape') setMemoryOpen(false);
              }}
              // Focusing selects what's there, so starting a NEW query
              // replaces the old one (and its results) instead of appending.
              onFocus={(e) => {
                clearTimeout(memoryCloseTimer.current);
                setMemoryOpen(true);
                const el = e.target;
                setTimeout(() => el.select?.(), 0);
              }}
              // Delayed so a tap on a remembered search lands before the list
              // unmounts; a search left in the box on the way out counts.
              onBlur={(e) => {
                recordSearch(e.target.value);
                memoryCloseTimer.current = setTimeout(() => setMemoryOpen(false), 180);
              }}
              autoComplete="off"
              enterKeyHint="search"
              placeholder={title || 'Search something to play…'}
              aria-label="Search the player"
              className={`w-full bg-black/40 border border-white/10 rounded-lg py-1.5 pl-2.5 text-xs text-white placeholder-white/35 focus:outline-none focus:border-white/30 ${playerQuery ? 'pr-7' : 'pr-2.5'}`}
            />
            {playerQuery && (
              <button
                type="button"
                onClick={() => { setPlayerQuery(''); playerInputRef.current?.focus(); }}
                title="Clear"
                aria-label="Clear the player search"
                className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-md text-white/40 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X size={13} />
              </button>
            )}
            {memoryOpen && (
              <PlayerSearchMemory
                text={playerQuery}
                onPick={(q) => {
                  setPlayerQuery(q);
                  recordSearch(q);
                  setMemoryOpen(false);
                  setSubmitNonce((n) => n + 1);
                  playerInputRef.current?.blur();
                }}
              />
            )}
          </form>
          )}
          {/* Footer dock: two named states. Watch = the picture. Hidden = the
              controls only, still playing — the "listening while I read the
              results" case, which is most of what a dock at the bottom of a
              page is for. Elsewhere the frame keeps its plain minimize. */}
          {/* One Minimize everywhere. This slot used to be a Watch/Hidden
              pair in the footer and a plain minimize elsewhere — two controls
              for one idea, in two places, doing subtly different things.
              Expanding again is the button on the minimized bar itself. */}
          <button type="button" onClick={toggleMinimize} title="Minimize the player"
            aria-label="Minimize the player" className={ctrl}>
            <Minus size={16} />
          </button>
          {/* Where the window lives. It left the transport when that slot became
              the move control, and it belongs with the other window chrome
              anyway. */}
          <button
            type="button"
            onClick={() => setDock(footerDock ? 'float' : 'footer')}
            title={footerDock ? 'Float the player' : 'Dock the player at the bottom of the page'}
            aria-label={footerDock ? 'Float the player' : 'Dock the player at the bottom of the page'}
            className={ctrl}
          >
            {footerDock ? <PictureInPicture2 size={15} /> : <PanelBottom size={15} />}
          </button>
          {/* Close puts the player away; it does NOT empty the queue. Clearing
              is explicit, in the list. */}
          <button type="button" onClick={close} title="Close player (keeps your queue)" className={ctrl}>
            <X size={16} />
          </button>
        </div>
        )}

        {/* The chip rows are gone here too — the popped-out player is the
            same player, so it searches the same way: every provider at once,
            with the result's own colour saying which one answered. Bangs still
            narrow it per query. */}

        {/* The player itself is the SHARED component — the same stack that
            docks inside the Tube search bar. This file now owns only the
            floating FRAME (drag, resize, geometry, accent ring); everything
            inside it is TrueglePlayer, so "one player" is structural rather
            than a resemblance that drifts. */}
        {/* Clipped, not unmounted — unmounting the iframe restarts the track.
            But a clipped subtree is still TABBABLE, so aria-hidden alone would
            leave a keyboard user landing on eleven invisible controls. `inert`
            takes them out of the tab order and out of the a11y tree together,
            which is the only correct pairing. */}
        <div
          className={small ? 'max-h-0 overflow-hidden' : ''}
          aria-hidden={small}
          inert={small ? '' : undefined}
        >
          <TrueglePlayer
            presentation={docked ? 'expanded' : 'popped'}
            accent={accent || undefined}
            openListNonce={submitNonce}
            fullscreenSeen={cardRun ? idleNonce.current : undefined}
            onQueryHandled={docked ? undefined : () => setSearchTucked(true)}
            query={docked ? page.text : playerQuery}
            scope={docked ? page.scope : playerScope}
            provider={docked ? page.provider : playerProvider}
          />
        </div>

        {/* Move mode's own row is gone: the transport's right-hand control IS
            the move toggle once the player is popped out and away from Tube.
            Two buttons for one job, in two different places, was the "press
            pop-out, press move, drag, press move, press pop-out" dance. */}

        {/* Resize grip in its own footer strip — never overlaps the media
            controls, and needs no mode of its own. Bigger while moving so a
            thumb can find it without leaving the mode. */}
        {!footerDock && !docked && !small && (
          <div className="relative z-30 flex justify-end border-t border-white/10 bg-black/20">
            <div
              onPointerDown={startResize}
              title="Drag to resize"
              style={{ touchAction: 'none' }}
              className="cursor-nwse-resize flex items-end justify-end p-1.5 w-9 h-8"
            >
              <span className="block border-r-2 border-b-2 w-3 h-3 border-white/40" />
            </div>
          </div>
        )}
      </div>
      </div>
    </>
  );
}
