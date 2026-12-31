import { useRef, useCallback, useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { DONATE_LINE } from '../../config/donate';
import { createPortal } from 'react-dom';
import { X, Bookmark, SkipBack, SkipForward, Play, Pause, ChevronUp, ChevronDown, VolumeX, Eye, Lock } from 'lucide-react';
import { usePlayer } from '../../context/PlayerContext';
import { useCast } from '../../context/CastContext';
import { PLAYER_EVENT, playhead } from '../../utils/castLink';
import CastScreen from './CastScreen';
import { usePageMode } from '../../hooks/usePageMode';
import { useNarrowViewport } from '../../hooks/useNarrowViewport';
import { useTouchDevice } from '../../hooks/useTouchDevice';
import { buildPlayerLink } from '../../utils/playerLink';
import PlayerScreen from './PlayerScreen';
import { PlayerLoading, PlayerEnded } from './PlayerLoading';
import TikTokHelp from './TikTokHelp';
import PostPause from './PostPause';
import { isPost } from './playerSandbox';
import TikTokBlockedPanel from './TikTokBlockedPanel';
import { TIKTOK_AUTO_ADVANCE_MS, TIKTOK_LINKOUT_ADVANCE_MS } from '../../utils/tiktokBlock';
import PlayerTransport, { PLAY_MODES, PLAY_MODE_LABEL } from './PlayerTransport';
import PlayerOverlay from './PlayerOverlay';
import PlayerListSlot from './PlayerListSlot';
import PlayerLockOverlay from './PlayerLockOverlay';
import FullscreenSearchBar from './FullscreenSearchBar';
import PlayerProgress from './PlayerProgress';
import PlayerBrowse from './PlayerBrowse';
import { useEmbedPlayback } from '../../hooks/useEmbedPlayback';
import { usePlayerSearch } from '../../hooks/usePlayerSearch';
import { publishPlayerResults } from '../../utils/playerResultsStore';
import { useSortedRows } from '../../utils/tubeSort';
import { useUpNext } from '../../hooks/useUpNext';
import { useSwipeNav } from '../../hooks/useSwipeNav';
import { useWheelNav } from '../../hooks/useWheelNav';
import { useOverlayReveal } from '../../hooks/useOverlayReveal';
import { useLockedGestures } from '../../hooks/useLockedGestures';
import { rate, useRating, signalPlay } from '../../utils/taste';
import { playlists, createPlaylist, addToPlaylist } from '../../utils/playlists';
import { SaveTo } from './PlayerLibrary';
import { recordRetention } from '../../utils/retention';
import { reportBroken } from '../../utils/broken';
import { learnMeta } from '../../utils/mediaMeta';
import { recordWatch } from '../../utils/watchHistory';
import { copyText } from '../../utils/clipboard';
import { mediaKey } from '../../utils/videoEmbed';
import { lookupTall, knownTall } from '../../utils/clipShape';
import { useSearchStashContext } from '../../context/SearchStashContext';
import { IS_IOS } from '../../utils/isIOS';
import { reportHref, envContext, reportEvent } from '../../utils/playerDiagnostics';
import { trace, installTapRecorder } from '../../utils/playerTrace';
import PlayerTraceOverlay from './PlayerTraceOverlay';
import { useDeliberateTap } from '../../hooks/useDeliberateTap';
import { useRadioSession, startRadioFrom, useRadio, isRadioOn, asStreamPick, isStreamPick, claimSeed } from '../../utils/radio';
import { themeFor, PlatformBadge } from './platformTheme';

// THE player. There is only one, and this is it.
//
// Three presentations, one component, one piece of state (PlayerContext):
//
//   collapsed — just the transport row, rendered inside the Tube search bar.
//               The bar IS the player.
//   expanded  — screen + transport + list, dropping out of the bottom of that
//               same bar so it reads as one continuous surface.
//   popped    — the identical stack, hosted by MiniPlayer's floating frame.
//               Same controls, same order, same look, on every page.
//
// Because the media node lives in PlayerScreen and the state lives in context,
// switching presentation never remounts the embed — playback carries straight
// through docking, popping out and navigating between pages.
export default function TrueglePlayer({
  presentation = 'expanded',
  accent: hostAccent = '#f43f5e',
  query = '',
  scope = 'all',
  provider = 'all',
  showList = true,
  hideScreen = false,
  // Bumped by the host when the user SUBMITS a search, so the list opens even
  // when the text hasn't changed since last time — pressing enter and seeing
  // nothing happen is what made the popped-out player feel broken.
  openListNonce = 0,
  // The last full-screen request made before this mounted (see MiniPlayer).
  fullscreenSeen,
  // A host that has a voice search can hand it in; the locked player's middle
  // third calls it. Absent, that gesture does nothing rather than pretending
  // there is a microphone.
  onVoiceSearch,
  onQueryHandled,
  className = '',
}) {
  const {
    current, queue, history, paused, dock, locked, setLocked,
    next, skipNext, prev, stop, togglePause, restart, setPoppedOut, setDock, play,
    playMode, setPlayMode, volume, setVolume,
    feedActive, feed: feedRest, feedNext, activeDeck, fullscreenNonce, setMinimized,
    list: playingList, listNext, resumeQueue, nextNonce,
    queueStandby, listStandby, currentStandby, resumeStandby, setPaused, jump: jumpToQueued, stopFeed,
    clearQueue, enqueueMany, cardRun: cardRunState, endCardRun,
  } = usePlayer();
  // Casting: the TV has the picture, so nothing is mounted here and the controls
  // steer the TV instead (context/CastContext.jsx).
  const cast = useCast();
  const onAir = cast.onAir && !!current;
  // This is a feed card's clip, blown up — see cardRun in PlayerContext.
  const cardRun = feedActive ? cardRunState : null;
  // Platform skin: same layout, the playing platform's colours + corner glyph.
  const theme = themeFor(current?.kind);
  const accent = theme?.accent || hostAccent;
  const pageMode = usePageMode();
  // ONE PLAYER, AND ON THE FEED PAGE IT NEVER AUTOPLAYS RANDOM LINKS. Feed
  // plays the feed's own timeline in order; Up Next (Tube's corpus of
  // creators, trending and search) never picks what plays next here, and an
  // empty player is not topped up with it either.
  const onFeedPage = pageMode === 'yellow';
  const stash = useSearchStashContext();
  // The lock is a phone feature — see useTouchDevice.
  const touchDevice = useTouchDevice();
  const mediaRef = useRef(null);
  const frameRef = useRef(null);
  const rootRef = useRef(null);
  // How wide the picture is. On a phone held sideways the Feed's picture is
  // ~290px and ~165px tall: no room for the centre Previous/Pause/Next row AND
  // the button column. The transport bar under the picture has the same three
  // buttons, so the centre row is dropped there and the column gets the height.
  const [pictureW, setPictureW] = useState(0);
  const [pictureH, setPictureH] = useState(0);
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => {
      setPictureW(Math.round(e.contentRect.width));
      setPictureH(Math.round(e.contentRect.height));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const narrowPicture = pictureW > 0 && pictureW < 340;
  // The OTHER way a picture runs out of room: Feed's docked card is full
  // width but only ~210px tall, which is the real constraint the overlay
  // rail hit — four buttons at 40px + gaps already fill it (owner,
  // 2026-10-01, "the on-screen share / controls aren't working"; pinned by
  // verify-feed-controls.mjs). A fifth has nowhere to go but into the
  // transport row underneath.
  const shortPicture = pictureH > 0 && pictureH < 260;
  const [listOpen, setListOpen] = useState(false);
  // ONE search per query, shared by the list below and the browse deck in the
  // viewport. It used to live inside PlayerListSlot; with two consumers that
  // would have been two identical round trips per keystroke.
  const search = usePlayerSearch(query, scope, provider);
  // Docked on Tube, the page's grid lists these same rows — see
  // playerResultsStore. Only the docked ('expanded') player is the page's.
  useEffect(() => {
    if (presentation !== 'expanded') return undefined;
    publishPlayerResults(search);
    return undefined;
  }, [presentation, search.results, search.loading, search.error, search.more, search.loadMore, search.loadingMore]);  
  useEffect(() => () => { if (presentation === 'expanded') publishPlayerResults(null); }, [presentation]);
  // The browse deck follows the one Tube order (Latest / Popular / Oldest).
  const sortedResults = useSortedRows(search.results);
  // ── THE LOCKED VOICE PANEL ────────────────────────────────────────────────
  // Its own query and therefore its own search: the host's `query` is the page's
  // search bar, and speaking into a locked player must not rewrite what is in a
  // box the user cannot see. Empty until something is actually said, so this
  // costs one no-op hook and no request.
  const [voiceQuery, setVoiceQuery] = useState('');
  // The full-screen bar's own category, starting from the page's and
  // following it when the page changes it (FullscreenSearchBar's dropdown).
  const [fsScope, setFsScope] = useState(scope);
  useEffect(() => { setFsScope(scope); }, [scope]);
  const voiceSearch = usePlayerSearch(voiceQuery, fsScope, provider);
  // Drives the viewport shrink: "list drops down, viewport shrinks to
  // accommodate". The picture gets smaller rather than being covered, because
  // a list over the video means picking a track blind — and this exists to be
  // used while driving.
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [shareState, setShareState] = useState('idle');
  // ── FULL SCREEN IS THE FULLSCREEN API AGAIN ───────────────────────────────
  //
  // REVERTED 2026-08-25, and the reason is worth keeping because the idea
  // sounded good. The ask was to keep the phone's notification shade reachable
  // in full screen, which the Fullscreen API genuinely cannot do — hiding the
  // system bars is what entering fullscreen MEANS on Android. So full screen
  // was reimplemented on touch devices as a fixed box filling 100dvh with the
  // safe-area inset left clear.
  //
  // It worked, and it cost more than it was worth. A fixed box is not a
  // fullscreen element: it does not get the browser's own layout guarantees,
  // it fights the address bar as that shows and hides, and the flex chain
  // through to the picture resolved differently — which is how the video ended
  // up small and letterboxed inside a large black field. The owner's verdict
  // after living with it: "I didn't realize that making the native clock
  // visible would break functionality so much."
  //
  // So the status bar loses. It is one swipe and an exit away in real full
  // screen, and a player whose picture fills the screen is worth more than a
  // clock that is visible while it doesn't. The drop-down search bar and the
  // playlist — the parts that were WANTED — are untouched by this and stay.
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  // EXCEPT ON AN IPHONE, where there is no Fullscreen API to go back to:
  // Safari offers element full screen on iPad only, so requestFullscreen is
  // simply undefined and the button did nothing at all (owner, 2026-10-14).
  // There, and only there, full screen is a fixed box — the same box the
  // browser's own :fullscreen rule draws (see index.css). Android keeps the
  // real API, per the note above.
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);
  const fullscreen = nativeFullscreen || pseudoFullscreen;
  // "Hide the controls": nothing on the picture but the picture, until a tap or
  // the small eye button brings them back. Never outlives full screen.
  const [hideAsked, setHideAsked] = useState(false);
  const bare = hideAsked && fullscreen;
  useEffect(() => { if (!fullscreen) setHideAsked(false); }, [fullscreen]);

  // Full screen is OURS, not the embed's. Handing it to YouTube's own button
  // gives their iframe the whole screen and takes our transport and list with
  // it; requesting it on this container keeps the controller bar and the
  // retracting list exactly where they were.
  useEffect(() => {
    const sync = () => setNativeFullscreen(document.fullscreenElement === rootRef.current);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  // The real API leaves full screen when its element goes; the box has to be
  // told. The collapsed strip renders no root at all.
  useEffect(() => {
    if (presentation === 'collapsed') setPseudoFullscreen(false);
  }, [presentation]);

  // FULL SCREEN TAKES THE CLIP'S OWN SHAPE on a phone: a 9:16 Short, TikTok
  // or Reel locks the screen upright, anything else turns it sideways — the
  // way YouTube's own full screen behaves. Android honours the lock (only
  // while in full screen, which is exactly when this runs); iOS has no lock
  // API and simply follows how the phone is held. Re-locks if the next clip
  // is the other shape; released on the way out.
  // The clip's REAL shape wins when we can read it: a native <video> reports
  // its pixel size on loadedmetadata (PlayerScreen's onAspect). Embeds don't
  // expose theirs, so they fall back to what the URL says (Shorts, TikTok…).
  const [mediaAspect, setMediaAspect] = useState(null); // { key, ratio }
  const clipKey = current ? current.src : '';
  const knownAspect = mediaAspect && mediaAspect.key === clipKey ? mediaAspect.ratio : null;
  // A YouTube clip that arrived as a plain /watch link (a search row, an
  // imported playlist, an older saved list) carries no `vertical`, so a Short
  // played from one was framed widescreen and turned the phone sideways in full
  // screen. Ask once, through the backend, what shape it really is (clipShape).
  const askShapeKey = current?.kind === 'youtube' && !current.vertical ? mediaKey(current) : '';
  const [shapeTallKey, setShapeTallKey] = useState('');
  useEffect(() => {
    if (!askShapeKey) return undefined;
    let live = true;
    lookupTall(askShapeKey).then((tall) => { if (live && tall) setShapeTallKey(askShapeKey); });
    return () => { live = false; };
  }, [askShapeKey]);
  const shapeTall = !!askShapeKey && (shapeTallKey === askShapeKey || knownTall(askShapeKey) === true);
  const clipIsTall = !!current && (knownAspect
    ? knownAspect < 1
    : (!!current.vertical || current.kind === 'tiktok' || shapeTall));
  useEffect(() => {
    const o = typeof window !== 'undefined' ? window.screen?.orientation : null;
    if (!o?.lock) return;
    if (fullscreen && touchDevice) {
      o.lock(clipIsTall ? 'portrait' : 'landscape').catch(() => { /* not allowed here */ });
    } else if (!fullscreen) {
      try { o.unlock?.(); } catch { /* nothing locked */ }
    }
  }, [fullscreen, touchDevice, clipIsTall]);

  // FIRST TIME IN FULL SCREEN ON A PHONE: show what the gestures are. Once
  // per browser, gone after five seconds or the first touch.
  const [swipeHint, setSwipeHint] = useState(false);
  useEffect(() => {
    if (!fullscreen || !touchDevice || locked) return undefined;
    try {
      if (localStorage.getItem('truegle_swipe_hint_seen_v2')) return undefined;
      localStorage.setItem('truegle_swipe_hint_seen_v2', '1');
    } catch { /* private mode: show it this once anyway */ }
    setSwipeHint(true);
    const t = setTimeout(() => setSwipeHint(false), 5000);
    return () => clearTimeout(t);
  }, [fullscreen, touchDevice, locked]);

  const cardRunRef = useRef(null);
  cardRunRef.current = cardRun;
  const enterFullscreen = useCallback(() => {
    const el = rootRef.current;
    if (!el || document.fullscreenElement) return;
    if (typeof el.requestFullscreen === 'function') {
      // Denied: normally stay inline. A clip opened from its feed card has no inline
      // player to stay in, so it gets the box an iPhone gets.
      el.requestFullscreen().catch(() => { if (cardRunRef.current) setPseudoFullscreen(true); });
    } else {
      setPseudoFullscreen(true);
    }
  }, []);

  const exitFullscreen = useCallback(() => {
    setPseudoFullscreen(false);
    if (document.fullscreenElement) document.exitFullscreen?.();
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (fullscreen) exitFullscreen();
    else enterFullscreen();
  }, [fullscreen, enterFullscreen, exitFullscreen]);

  // ASKED FOR FROM OUTSIDE: "Open in app" on a feed card plays the card and
  // takes the player full screen in the same press, so the card becomes the
  // whole view without leaving the feed. Only the deck that was asked for
  // responds — this component renders for both decks, and both reacting
  // would fight over the one fullscreen element.
  //
  // A REQUEST, NOT A STATE. The nonce means a second Open-in-app is
  // distinguishable from the first; skipping the initial value means merely
  // mounting the player never forces full screen on anybody. Browsers only
  // grant this from inside the gesture that asked, which is why the request
  // travels rather than a flag being set and read later.
  // ── the feed's one save ─────────────────────────────────────────────────
  // "A singular save for creating a playlist from feed content." One button,
  // one list, no picker: choosing a destination is the friction that stops
  // people saving anything at all mid-scroll, and the feed's saves are one
  // collection by definition. The list is made on the first save and added
  // to after that; the full playlist machinery (rename, reorder, delete)
  // already exists in the library for anyone who wants it later.
  const FEED_SAVES = 'Feed saves';
  const [savedState, setSavedState] = useState('idle'); // idle | saved | already
  const saveToFeedList = useCallback(() => {
    if (!current) return;
    const existing = playlists().find((p) => p.name === FEED_SAVES);
    const id = existing ? existing.id : createPlaylist(FEED_SAVES, []);
    if (!id) return;
    // addToPlaylist refuses a duplicate, which is the honest answer to
    // pressing save twice — say so rather than showing a tick that lied.
    setSavedState(addToPlaylist(id, current) ? 'saved' : 'already');
    setTimeout(() => setSavedState('idle'), 1800);
  }, [current]);

  const seenFullscreenNonce = useRef(fullscreenSeen ?? fullscreenNonce);
  useEffect(() => {
    if (fullscreenNonce === seenFullscreenNonce.current) return;
    seenFullscreenNonce.current = fullscreenNonce;
    if (presentation === 'collapsed') return;
    enterFullscreen();
  }, [fullscreenNonce, presentation, enterFullscreen]);

  // The transport's right-hand control, which changes with where the player
  // is — one button, one meaning, at all times:
  //
  //   docked in a page  → pop out
  //   popped on Tube    → dock back into the search bar (its home is there)
  //   popped elsewhere  → MOVE. Off Tube there is nowhere to dock back into,
  //                       and moving the window was buried behind its own
  //                       separate toggle: press pop-out, press move, drag,
  //                       press move again, press pop-out again. The frame's
  //                       X already closes it, so the useful thing to put here
  //                       is the one that was hardest to reach.
  const narrow = useNarrowViewport();
  const atFooter = dock === 'footer' || (!dock && narrow);
  const onTube = pageMode === 'tube';
  const popOutMode = presentation !== 'popped'
    ? 'pop'
    : onTube ? 'bar' : (atFooter ? 'float' : 'footer');

  const cyclePopOut = useCallback(() => {
    if (presentation !== 'popped') { setPoppedOut(true); return; }
    if (onTube) { setPoppedOut(false); return; }
    // Away from Tube there is nothing to dock back into, so this moves the
    // player between its two homes. It used to toggle a move/resize MODE; the
    // window drags from its bar and resizes from its corner now, like any other
    // window, so the mode had nothing left to do.
    setDock(atFooter ? 'float' : 'footer');
  }, [presentation, onTube, setPoppedOut, setDock, atFooter]);

  // Typing opens the list; it retreats again once the user has made their
  // selection (PlayerListSlot's post-add timer calls onRevert).
  // Not for the query the player MOUNTS with: a search remembered from last
  // time comes back in the box, but reopening its results on every page load
  // would be the player talking first.
  //
  // NOTHING ACTIVELY PLAYING (nothing loaded, or paused): the results go to
  // the VIEWPORT instead, and the list — with the queue and whatever was
  // playing on standby behind it — stays tucked away. Opening it offers
  // Resume / Return (see PlayerListSlot's standby layer).
  const activelyPlaying = !!current && !paused;
  // RESULTS LIVE BELOW THE PLAYER (the page's results grid), not in a list
  // dropping out of it. The list still opens by itself in full screen, where
  // there is no page below, and in the popped-out window, whose own search
  // box has nowhere else to show what it found. The list button still opens
  // it anywhere, on purpose.
  // THE PLAYLIST DROP-DOWN IS A FULL-SCREEN THING (owner, 2026-11-19: Tube was slow, and the
  // list mounting under the inline player was a big part of it). Inline — on /tube and every
  // other page — a search shows its results in the PAGE below the player, and the list button is
  // gone. In full screen on any page except the feed, a search lands in the list instead. The
  // popped-out window keeps it because its search box has no page under it to show results in.
  const listAllowed = (fullscreen || presentation === 'popped') && !onFeedPage;
  const listDropsDown = listAllowed;
  const mountQuery = useRef(query);
  useEffect(() => {
    if (query === mountQuery.current) return;
    mountQuery.current = null;
    if (query.trim().length >= 2) setListOpen(activelyPlaying && listDropsDown);
  }, [query]);
  useEffect(() => {
    if (openListNonce) setListOpen(activelyPlaying && listDropsDown);
  }, [openListNonce]);
  // Leaving full screen (or reaching the feed) closes the list; it cannot stay open where it is off.
  useEffect(() => { if (!listAllowed) setListOpen(false); }, [listAllowed]);
  // A PAUSE IS NOT "NOTHING PLAYING". Paused results used to cover the
  // picture, so a quick pause swapped the video you were watching for the
  // last query's deck — and pressing play on that deck lost your place.
  // The paused clip now stays on screen; results only take the viewport when
  // nothing is loaded at all (PlayerScreen's own idle deck).
  // The queue, a saved list or the clip that was on is waiting behind the
  // current activity — the list offers to Resume it or Return to it.
  const standby = (!activelyPlaying && (queue.length > 0 || !!current))
    || (feedActive && (queueStandby || !!listStandby || !!currentStandby));
  const resumeFromStandby = useCallback(() => {
    if (feedActive && (queueStandby || listStandby || currentStandby)) resumeStandby();
    else if (current && paused) setPaused(false);
    else if (!current && queue.length) jumpToQueued(0);
    setListOpen(false);
  }, [feedActive, queueStandby, listStandby, currentStandby, resumeStandby, current, paused, setPaused, queue.length, jumpToQueued]);

  // A native element can really pause; keep the DOM node in step with state.
  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;
    if (paused) el.pause();
    else el.play?.().catch(() => { /* autoplay policy — user will press play */ });
  }, [paused, current]);

  // Nothing queued? Keep going anyway — build the next thing from this
  // browser's own 👍/👎 profile and the platform's anonymous vote pool, the way
  // an autoplay feed does. Only in 'auto' (and in 'shuffle' once the queue is
  // empty — see advance): repeat-one and loop are explicit instructions about
  // what comes next and quietly overriding them would be wrong.
  const upNext = useUpNext();
  // THE QUEUE IS FOLLOWED WHENEVER IT HAS SOMETHING IN IT — unless it is on
  // standby behind a feed run (feed clips, or picks from the viewport deck),
  // in which case it waits untouched until Resume, leaving the Feed, or an
  // add. It used to need "arming" in the current sitting, so after a reload
  // (phone browsers recycle background tabs) a perfectly good queue was
  // ignored and Next went to Up Next's picks instead — reported as "it
  // defaults to shuffle even though shuffle isn't selected".
  const radioSession = useRadioSession();
  // Stream no longer PARKS the queue: it replaces it (see the reseed below), so
  // the queue on screen is the stream and is followed like any other.
  const followQueue = queue.length > 0 && !feedActive;

  // ── STREAM RESEEDS FROM WHAT YOU CHOSE (owner, 2026-10-27) ────────────────
  // Switch Stream on, or pick a song yourself while it is on: the queue and
  // any pending run are cleared and refilled with similar music (Last.fm /
  // ListenBrainz via useUpNext.streamFill), seeded by THAT song. Songs Stream
  // queued itself carry `streamPick` and just continue the run; going back to
  // something already played this session doesn't reseed; and a page load
  // that restores a playing song doesn't wipe the queue it restored.
  const [radioOn] = useRadio();
  const streamPrevOn = useRef(radioOn);
  const streamPlayed = useRef(new Set());
  // The song a page load restored, if any: playing on, not a fresh pick.
  const streamRestored = useRef(current?.src ? (mediaKey(current) || current.src) : null);
  useEffect(() => {
    const justOn = radioOn && !streamPrevOn.current;
    streamPrevOn.current = radioOn;
    if (!radioOn) { streamPlayed.current = new Set(); return; }
    // Stream switched on with NOTHING playing waits for a song (owner report,
    // 2026-12-17: it used to jump to the thumbed-up artists list unasked).
    if (!current?.src || onFeedPage) return;
    const key = mediaKey(current) || current.src;
    const userPick = !isStreamPick(current) && !streamPlayed.current.has(key);
    streamPlayed.current.add(key);
    if (!justOn && !userPick) return;
    // Stream already on when the page loaded: the restored song is not a pick.
    if (!justOn && key === streamRestored.current) { streamRestored.current = null; return; }
    if (!claimSeed(key)) return;
    // No up-next list: Stream just takes over "next". Each time a song ends (or
    // Next is pressed) ONE song is drawn at random from the artists/features of
    // the song playing then — see advance()/goNext() and useUpNext.pick.
    stopFeed();
    clearQueue();
    startRadioFrom(current);
    streamPlayed.current = new Set([key]);
    trace('stream', { seed: true });
  }, [radioOn, current, onFeedPage, stopFeed, clearQueue, upNext, play]);
  // A feed run outranks the queue while it has clips left.
  const followFeed = feedActive && feedRest.length > 0;
  // A feed run that has played its last clip. The queue is still parked
  // behind it, so nothing here may step into it by accident.
  const feedSpent = feedActive && feedRest.length === 0;

  const advance = useCallback(async () => {
    // A saved list outranks everything: it plays in order and ends where it
    // ends. See PlayerContext's `list`.
    if (playingList) { listNext(false); return; }
    if (followFeed) { feedNext(true); return; }
    // ON THE FEED PAGE, AN EXHAUSTED PLAYER GETS OUT OF THE WAY: the queue
    // stays parked and nothing random plays. Repeat-one and loop are explicit
    // instructions to keep playing, so they outrank this.
    if (onFeedPage && current && !followQueue && playMode === 'auto') { setMinimized(true); return; }
    // Anywhere else, a run of picks that has finished hands back to the
    // queue (or saved list) it parked, and carries on from there.
    if (feedSpent && !radioSession) { resumeQueue(); if (queue.length) { next(); return; } }
    //
    // SHUFFLE WITH NOTHING QUEUED IS NOT AN INSTRUCTION TO STOP. It shuffles
    // the queue, and with no queue there is nothing to shuffle — so it goes
    // looking for something new, exactly as the Next button always has (goNext
    // ignores the play mode). It used to call next() here and fall silent: with
    // Radio on and Shuffle selected (owner, 2026-10-17) Next kept the music
    // going and a song ending did not. Repeat-one and loop are different: each
    // is an explicit instruction to replay, and the reducer carries it out.
    if (followQueue || (playMode !== 'auto' && playMode !== 'shuffle') || !current || onFeedPage) { next(); return; }
    const nextUp = await upNext.pick(current);
    if (nextUp) { play(isRadioOn() ? asStreamPick(nextUp) : nextUp); return; }
    next();
  }, [playingList, listNext, followFeed, feedNext, feedSpent, resumeQueue, queue.length, followQueue, playMode, current, next, play, upNext, onFeedPage, setMinimized, radioSession]);

  // A manual Next. A playing list walks the list; a feed run walks the feed
  // and, once spent, STAYS PUT — it never dips into the parked queue (that is
  // how a queue "immediately resumed" under a feed clip); otherwise the queue
  // in order, and only with nothing queued does Up Next find something new.
  const goNext = useCallback(async () => {
    if (playingList) { listNext(true); return; }
    if (followFeed) { feedNext(); return; }
    // A spent feed STAYS PUT only when something is parked behind it (a queue
    // it must not tip into) or on the Feed page, where nothing random belongs.
    // With nothing parked there is nothing to protect, and staying put meant a
    // new visitor — whose whole opening feed is the 12-card idle deck — hit
    // Next on the last card and got the same video forever. It is discovery
    // from there, exactly as it already is when a clip ends on its own.
    if (feedSpent && !radioSession && (queue.length > 0 || onFeedPage)) return;
    if (followQueue || !current || onFeedPage) { skipNext(); return; }
    const nextUp = await upNext.pick(current);
    if (nextUp) play(isRadioOn() ? asStreamPick(nextUp) : nextUp); else skipNext();
  }, [playingList, listNext, followFeed, feedNext, feedSpent, queue.length, followQueue, current, upNext, play, skipNext, onFeedPage, radioSession]);

  // Next pressed OUTSIDE the player (minimized bar, lock-screen keys, the
  // map's transport) arrives as a nonce so it runs the same rules as above.
  // Only the full player answers, never the collapsed strip in the Tube bar.
  const seenNextNonce = useRef(nextNonce);
  useEffect(() => {
    if (nextNonce === seenNextNonce.current) return;
    seenNextNonce.current = nextNonce;
    if (presentation === 'collapsed') return;
    goNext();
  }, [nextNonce, presentation, goNext]);

  // AN EMPTY VIEWPORT FILLS ITSELF — WITH THUMBNAILS, NOT PLAYBACK. With
  // nothing playing, the same taste profile that decides what comes next picks
  // a deck of things to show in the viewport, scrollable, each with Play now /
  // Queue / List. It used to push them into the QUEUE, which started one
  // playing on its own; nothing plays now until somebody chooses it.
  //
  // Guarded, because this fires a backend request:
  //   · once per empty stretch (`filling`), so a slow reply can't stack fills;
  //   · only when the player is actually on screen, so a page that merely
  //     mounts the component in a collapsed bar doesn't fetch a feed nobody
  //     asked for;
  //   · never while locked — the lock means "leave this alone".
  //   · never on the Feed page, where Tube's picks don't belong.
  const filling = useRef(false);
  const [idleDeck, setIdleDeck] = useState([]);
  const visible = presentation !== 'collapsed';
  useEffect(() => {
    if (locked || !visible || onFeedPage) return undefined;
    if (current) { filling.current = false; return undefined; }
    if (filling.current) return undefined;
    filling.current = true;
    let cancelled = false;
    (async () => {
      // 24, not 12: the deck is a new visitor's whole opening runway.
      const batch = await upNext.fill(null, 24);
      if (!cancelled && batch.length) setIdleDeck(batch);
    })();
    return () => { cancelled = true; };
  }, [current, locked, visible, upNext, onFeedPage]);

  // Report a clip that cannot play and move on. Shared by the embeds (via
  // onUnplayable) and the native <video>/<audio> (via onError) — a direct
  // file that 403s or won't decode used to leave the run stopped on a dead
  // frame, which is most of what "the feed won't keep playing" was.
  // `code` is a real error code when useEmbedPlayback calls this (a YouTube
  // error, say) and a DOM Event when the native <video>/<audio> onError
  // handler calls it directly — only the former is ever worth putting in a
  // report, so anything that isn't a primitive is dropped rather than
  // stringified into noise like "[object Event]".
  const skipBroken = useCallback((code) => {
    // A file from the person's own device is never reported or auto-skipped: PlayerScreen
    // shows "no longer on this device" with a Skip button instead.
    if (!current || current.local || String(current.src || '').startsWith('tglocal:')) return;
    const errorCode = (typeof code === 'string' || typeof code === 'number') ? String(code) : undefined;
    trace('embed', { dead: true, code: errorCode });
    reportEvent({ reason: 'dead_error', kind: current.kind, errorCode });
    reportBroken(current, { auto: true });
    advance();
  }, [current, advance]);

  // ── LOADING, ENDED, REPLAY ────────────────────────────────────────────────
  // Everything here is keyed on the clip AND its playToken, never a boolean, so
  // a replay (new token) or a new clip starts from "not started" on the very
  // render it changes — a boolean reset in an effect shows the old clip's
  // answer for one frame.
  const sourceKey = current ? `${current.src}#${current.playToken || 0}` : '';
  const [loadedKey, setLoadedKey] = useState('');   // an iframe finished loading
  const [playingKey, setPlayingKey] = useState(''); // a native element is playing
  const [endedKey, setEndedKey] = useState('');     // the clip ran to its end
  const handleEnded = useCallback(() => { setEndedKey(sourceKey); advance(); }, [sourceKey, advance]);

  const embed = useEmbedPlayback({
    frameRef,
    // The iPhone stage renders the root (and so the frame) in <body>; a new
    // frame needs a new listener — see useEmbedPlayback.
    frameKey: pseudoFullscreen ? 'stage' : 'inline',
    source: onAir ? null : current,
    onEnded: handleEnded,
    // The embed said it cannot play this. Report it and move on rather than
    // leaving the visitor staring at a black rectangle — this is the whole
    // error-review loop working without anybody having to notice or press
    // anything, which is the only version of it that will actually run.
    // skipBroken itself fires the health beacon, with the error code when
    // there is one — it is gone from the screen before anyone could tap
    // Report, so this is the only record of it that exists at all.
    onUnplayable: skipBroken,
  });

  // LEAVING FULL SCREEN PUTS THE CLIP BACK IN ITS CARD, at the moment it had
  // reached, however full screen was left (our X, Escape, the phone's Back).
  const wasFullscreen = useRef(false);
  useEffect(() => {
    const left = wasFullscreen.current && !fullscreen;
    wasFullscreen.current = fullscreen;
    if (left && cardRun) endCardRun({ at: onAir ? cast.tv.at : (mediaRef.current?.currentTime || embed.time || 0) });
  }, [fullscreen]); // eslint-disable-line react-hooks/exhaustive-deps

  // For casting: where this clip has got to, and the phone's hand on this player.
  useEffect(() => {
    if (presentation === 'collapsed') return;
    playhead.read = () => ({
      at: Math.floor(mediaRef.current?.currentTime || embed.time || 0),
      dur: Math.floor(mediaRef.current?.duration || embed.duration || 0) || 0,
    });
  });

  // The list can't know how long anything is — the index doesn't carry it and
  // no free API will say. The embed does, the moment it starts, so remember it
  // against this media key and every future appearance of the track shows its
  // length. Same for the channel, which some result rows arrive without.
  useEffect(() => {
    if (!current || !embed?.duration) return;
    learnMeta(current, { duration: embed.duration, channel: current.channel });
  }, [current, embed?.duration]);

  // HOW FAR YOU GOT, recorded when you leave — see utils/retention.js.
  //
  // The position has to be captured on the way OUT, which is the whole
  // awkwardness: by the time `current` has changed, embed.time already belongs
  // to the new video. So the live position is mirrored into a ref every render
  // and read back when the source swaps, along with the source it belonged to.
  //
  // Fires on the swap AND on unmount, because closing the player, navigating
  // away or ending a session are all ordinary ways to finish watching
  // something, and only counting the ones that led to another video would
  // learn from a biased half of them.
  const watching = useRef({ source: null, time: 0, duration: 0 });
  // Mirrored in an effect rather than during render: writing to a ref while
  // rendering is the kind of thing that works until concurrent rendering
  // replays a render and quietly does it twice.
  useEffect(() => {
    if (!current || mediaKey(current) !== mediaKey(watching.current.source)) return;
    if (embed?.time) watching.current.time = embed.time;
    if (embed?.duration) watching.current.duration = embed.duration;
  }, [current, embed?.time, embed?.duration]);
  useEffect(() => {
    const previous = watching.current;
    if (previous.source && mediaKey(previous.source) !== mediaKey(current)) {
      recordRetention(previous.source, previous.time, previous.duration);
    }
    watching.current = { source: current, time: 0, duration: embed?.duration || 0 };
  }, [mediaKey(current)]);
  useEffect(() => () => {
    const last = watching.current;
    if (last.source) recordRetention(last.source, last.time, last.duration);
  }, []);

  // Everything that plays counts as seen, however it got here — otherwise
  // picking something by hand and then letting it run could hand you the same
  // clip straight back. The anonymous play counter (no id of any kind, see
  // utils/taste.js) goes out on the same edge, once per piece of media, and so
  // does the watch-history entry that makes it replayable later.
  const counted = useRef('');
  useEffect(() => {
    const key = mediaKey(current);
    if (!key || counted.current === key) return;
    counted.current = key;
    upNext.remember(current);
    recordWatch(current);
    signalPlay(current);
  }, [current, upNext]);

  // Pause and resume over the channel that is already open. This is what
  // stops a tap in full screen resetting the video: `paused` used to null the
  // source, which unmounted the iframe, so every tap started the track over.
  //
  // DEPENDS ON THE COMMAND, NOT ON `embed`. useEmbedPlayback returns a fresh
  // object every render, and the embed reports its position twice a second —
  // so with `embed` as a dependency this re-sent "play" twice a second
  // forever, undoing any pause a moment after it landed. That was "nothing
  // stops it except the space bar" (player suite, 2026-10-01).
  const embedCommand = embed.command;
  const embedCanCommand = embed.canCommand;
  useEffect(() => {
    if (!embedCanCommand || !current) return;
    embedCommand(paused ? 'pause' : 'play');
  }, [paused, current, embedCanCommand, embedCommand]);

  // ── VOLUME ────────────────────────────────────────────────────────────────
  // Re-applied on every source change, not just when the slider moves: each
  // platform starts a new clip at ITS default, and YouTube additionally starts
  // muted whenever it was autoplayed. Without this the level you set silently
  // reverted one video later, which reads as the control not working.
  //
  // Delayed as well as immediate: the embed ignores commands until its player
  // has booted, and a brand-new iframe usually has not. The retry is the same
  // trick the progress handshake uses.
  // Same rule as above: the stable setter, not the whole `embed` object, or
  // this re-sent mute/setVolume (with three retries) on every progress tick.
  const embedSetVolume = embed.setVolume;
  const embedCanSetVolume = embed.canSetVolume;
  // YouTube starts muted (PlayerScreen's mute=1). Unmuting BEFORE it plays
  // turns its autoplay back into an unmuted one, which browsers block — so
  // wait for it to report playing. On a phone, never auto-unmute at all:
  // WebKit pauses a muted-autoplay video that is unmuted without the
  // viewer's own tap (the "frozen" clip), and Android has its own version
  // of the same rule (Firefox's Autoplay setting commonly blocks sound
  // specifically; Chrome enforces its own Media Engagement score) — a
  // script unmute with no tap behind it can simply be ignored. There, only
  // a volume change the viewer makes is sent; otherwise the platform's own
  // "tap to unmute" (where it offers one) handles sound.
  const embedStarted = embed.started;
  // Declared HERE (it is used by the volume hold below and by the loading
  // override further down): set once the frame has said something and 6s pass
  // with no confirmation that the clip started — see ALIVE_OVERRIDE_MS.
  const [aliveOverrideFor, setAliveOverrideFor] = useState('');
  const isYouTube = current?.kind === 'youtube';
  // ── PHONES: SOUND IS THE VIEWER'S TAP, AND THE ICON SAYS SO ─────────────
  // The clip autoplays muted (the platform's rule), so until the viewer
  // asks for sound on THIS clip the speaker shows MUTED — it used to show
  // the stored level, so the first tap "muted" an already-silent video and
  // the second restored a level the old value check then refused to send.
  // Sound was unreachable. Now any press of the volume control marks this
  // clip as asked-for and sends the command inside that same tap.
  // Originally iPhone-only (WebKit); 2026-10-23: owner report on Android
  // (Firefox) found the identical symptom there, with no prompt at all —
  // the same fix, just never extended past the platform it was first found on.
  const startsMutedWithoutGesture = IS_IOS && (isYouTube || current?.kind === 'tiktok');
  // Session-level: one tap on sound unlocks it for every later clip (auto-next
  // included) instead of re-asking per clip. Reverted if the browser rejects
  // the unmute (embed.silent after unlock), so the pill comes back.
  const [soundUnlocked, setSoundUnlocked] = useState(false);
  const autoplaySilent = startsMutedWithoutGesture && !soundUnlocked;
  const shownVolume = autoplaySilent && !onAir ? 0 : volume;
  // THE INPUTS TO THE MUTE DECISION, recorded whenever any of them changes.
  useEffect(() => {
    if (!current) return;
    trace('sound', { ios: IS_IOS, mutedStart: startsMutedWithoutGesture, unlocked: soundUnlocked, silentPill: autoplaySilent });
  }, [sourceKey, startsMutedWithoutGesture, soundUnlocked, autoplaySilent]);
  // Flight recorder: where the player is showing, which kind of clip, and taps.
  useEffect(() => {
    trace('mode', { p: presentation, fs: fullscreen, feed: !!onFeedPage });
  }, [presentation, fullscreen, onFeedPage]);
  useEffect(() => {
    if (sourceKey) trace('src', { kind: current?.kind || 'none', q: queue.length });
  }, [sourceKey]);
  useEffect(() => installTapRecorder(), []);
  const onVolume = useCallback((v) => {
    trace('sound', { send: 'volume', v, gesture: true });
    if (v > 0) setSoundUnlocked(true);
    setVolume(v);
    if (embedCanSetVolume) embedSetVolume(v);
    if (mediaRef.current) mediaRef.current.volume = v;
  }, [setVolume, embedCanSetVolume, embedSetVolume]);
  useEffect(() => {
    if (!current) return undefined;
    // The hold exists so the unmute is not sent BEFORE the clip plays. When the
    // frame is alive but its "started" message never lands (the case the alive
    // override exists for — seen on Android), waiting for it forever left the
    // clip on YouTube's own muted autoplay. Once the override fires the clip
    // is, by every other sign, playing: send the volume.
    const holdYouTube = (isYouTube && !embedStarted && aliveOverrideFor !== sourceKey) || autoplaySilent;
    const apply = () => {
      if (embedCanSetVolume && !holdYouTube) embedSetVolume(volume);
      // Native <audio>/<video> have a real property; no channel needed.
      if (mediaRef.current) mediaRef.current.volume = volume;
    };
    apply();
    const t = [250, 900, 2000].map((d) => setTimeout(apply, d));
    return () => t.forEach(clearTimeout);
  }, [volume, current, embedCanSetVolume, embedSetVolume, embedStarted, isYouTube, autoplaySilent, aliveOverrideFor, sourceKey]);

  // ── SOUND-ON AUTOPLAY THAT THE BROWSER BLOCKED ───────────────────────────
  // Off iOS the clip now loads WITH sound (see PlayerScreen). If the browser
  // refuses that — no tap on the page yet, a strict autoplay setting — the frame
  // is alive but the clip never reaches "playing". After a few seconds, do what
  // the iPhone's embed does from the start: mute it and press play (muted
  // autoplay is always allowed). The volume effect then unmutes it as it
  // always has, and the refused-unmute path below offers a tap if that fails
  // too. Once per clip, and never on iOS (its URL already starts muted).
  const soundFallbackFor = useRef('');
  // (`embedHeard` is declared further down; read the same value here directly.)
  const frameHeard = embed.heard;
  useEffect(() => {
    if (IS_IOS || !isYouTube || !frameHeard || embedStarted || paused || soundFallbackFor.current === sourceKey) return undefined;
    const t = setTimeout(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      soundFallbackFor.current = sourceKey;
      trace('sound', { fallback: 'muted-autoplay' });
      if (embedCanSetVolume) embedSetVolume(0);
      embedCommand('play');
    }, 4000);
    return () => clearTimeout(t);
  }, [isYouTube, frameHeard, embedStarted, paused, sourceKey, embedCanSetVolume, embedSetVolume, embedCommand]);

  // ── THE UNMUTE A BROWSER REFUSED ──────────────────────────────────────────
  // The volume effect above SENDS an unmute and used to assume it landed. A
  // browser can ignore it (Android: owner, 2026-10-29 — songs still starting
  // with the volume off), and the clip then sat silent with the control reading
  // full. The frame reports its own muted state, so ask it: still muted a few
  // seconds after the clip started playing → ask again a few times → then offer
  // the same one-tap "Tap for sound" the iPhone gets. A tap is a real gesture,
  // which is what a refused unmute needs. This is driven by what the frame SAYS,
  // not by the platform, so a device that unmutes fine never sees any of it —
  // and the iPhone's own silent start (autoplaySilent) is left to its own path.
  const embedMuted = embed.muted;
  const [refusedFor, setRefusedFor] = useState('');
  useEffect(() => {
    if (!isYouTube || !embedStarted || embedMuted !== true || volume <= 0 || autoplaySilent || paused) return undefined;
    let tries = 0;
    const again = setInterval(() => {
      tries += 1;
      if (embedCanSetVolume) embedSetVolume(volume);
      if (tries >= 3) clearInterval(again);
    }, 1200);
    const offer = setTimeout(() => { setRefusedFor(sourceKey); trace('sound', { refused: true }); }, 3600);
    return () => { clearInterval(again); clearTimeout(offer); };
  }, [isYouTube, embedStarted, embedMuted, volume, autoplaySilent, paused, sourceKey, embedCanSetVolume, embedSetVolume]);
  // Gone the moment the frame says it is no longer muted.
  const soundRefused = refusedFor === sourceKey && embedMuted === true && volume > 0 && !paused;


  // 👍/👎. The thumb steers what plays next; a dislike also guarantees this
  // never comes back. It deliberately does NOT skip — you may be halfway
  // through and simply registering an opinion, and losing your place to a
  // mis-tap is the same complaint that made the queue feel unsafe.
  const rating = useRating(current);
  const onRate = useCallback((dir) => {
    if (!current) return;
    // A thumbs-down means "not this": register it AND move on. (Pressing it
    // again to undo does not skip.)
    if (rate(current, dir) === -1) goNext();
  }, [current, goNext]);

  // Swipe up = next, swipe down = back, tap = play/pause. Only in full screen:
  // reading the gesture at all needs a transparent sheet over the embed (an
  // iframe swallows touches), and that sheet costs the platform's own
  // controls — a fair trade only when our controller bar is already pinned to
  // the bottom of the screen, which is exactly what full screen is.
  // Seeking by hand (a held top corner) needs a play head we can move: the
  // embeds whose position we track, or a native <video>/<audio>.
  const nativeMedia = current?.kind === 'file' || current?.kind === 'audio' || current?.kind === 'video';
  const canSeekHold = !!current && (embed.canSeek || nativeMedia);

  // "IT IS PLAYING, THE SPINNER JUST DOESN'T KNOW IT." `embed.started`
  // is a courtesy the platform's handshake sends once it reports
  // playerState===1 — not a guarantee. On a slower or differently-timed
  // handshake (a different browser, a flaky connection) the frame can be
  // genuinely alive and playing while that one message never lands, and
  // the loading overlay then sits forever over a clip that is fine. Owner,
  // 2026-10-23 (Android/Firefox): "can keep spinning the entire video
  // sometimes." Once the frame has said ANYTHING (`embed.heard` — distinct
  // from `started`) and the run isn't paused, give the handshake a short
  // grace window, then stop waiting on it: well past every real
  // about-to-flip-to-started case the loading tuning notes above are built
  // on, far short of the 25s dead-clip silence watchdog, which this does
  // not touch — a frame that has said NOTHING is still judged exactly as
  // it was.
  const ALIVE_OVERRIDE_MS = 6000;
  const embedHeard = embed.heard;
  const hasCurrent = !!current;
  // Deps are `sourceKey` (already the stable identity for "this clip, this
  // play") plus primitives — never `current` itself. `current` is a fresh
  // object most renders (the queue reducer), so depending on it directly
  // tore this timer down and re-armed it on renders that changed nothing
  // about the clip, which was reliably harmless by itself but costs a
  // render every time it fires — exactly the kind of churn a UI test
  // clicking through the transport at the same moment can lose a click to.
  useEffect(() => {
    if (!hasCurrent || paused || !embedHeard || embedStarted) return undefined;
    const t = setTimeout(() => {
      setAliveOverrideFor(sourceKey);
      // Worth a beacon on its own even though nothing visibly broke — "we had
      // to stop trusting the handshake" is a signal in itself (see
      // utils/playerDiagnostics.js).
      trace('embed', { aliveOverride: true });
      reportEvent({ reason: 'alive_override', kind: current?.kind });
    }, ALIVE_OVERRIDE_MS);
    return () => clearTimeout(t);
    // `current` (read above only for its `kind`, at the moment the timeout
    // fires) is deliberately left out of the deps — it is a fresh object
    // most renders, for the object-identity reason noted above, and would
    // re-arm the timer on every one of them.
  }, [hasCurrent, paused, embedHeard, embedStarted, sourceKey]);

  // The 25s silence watchdog, reported exactly once per clip — a ref, not a
  // second render-triggering state, since nothing on screen needs to change
  // because of it (the UI already reacts to embed.silent directly).
  const silentReported = useRef('');
  useEffect(() => {
    if (!embed.silent || !sourceKey || silentReported.current === sourceKey) return;
    silentReported.current = sourceKey;
    // Unlocked but still nothing heard: the browser likely refused the unmute.
    // Bring the "Tap for sound" pill back instead of staying silently silent.
    if (soundUnlocked && startsMutedWithoutGesture) setSoundUnlocked(false);
    trace('embed', { silent: true, heard: !!embed.heard, muted: shownVolume === 0 });
    reportEvent({ reason: 'silent', kind: current?.kind, heard: embed.heard, muted: shownVolume === 0 });
  }, [embed.silent, sourceKey, embed.heard, shownVolume, current?.kind, soundUnlocked, startsMutedWithoutGesture]);

  // HAS IT ACTUALLY STARTED? An embed that reports its state says so itself; a
  // native element says so on `playing`; an embed that reports nothing
  // (SoundCloud, Rumble, a Reddit card…) is taken at its word once its frame has
  // loaded, because a loader waiting on a signal that never comes would spin
  // forever over a clip that is playing fine.
  const began = !!current && (
    embed.started
    || playingKey === sourceKey
    || (!embed.tracksStart && loadedKey === sourceKey)
    || aliveOverrideFor === sourceKey
  );
  // TikTok waiting for the viewer's own tap must stay uncovered — see
  // useEmbedPlayback; a loader over it would hide the one thing to press.
  const loading = !!current && !onAir && !paused && !began && !embed.tiktokNeedsTap && !embed.tiktokLinkOut;
  const ended = !!current && !onAir && endedKey === sourceKey;

  // THE REPORT, for the two stuck states below (the slow/dead loader and the
  // silence pill) — see utils/playerDiagnostics.js. Built from exactly the
  // signals this component already has: nothing new is tracked to make this
  // possible, only exposed. Gated on `embed.silent`, the only condition it
  // is ever actually shown under — this runs every render otherwise (a
  // player plays far more renders than it goes quiet), so building a report
  // nobody will see on every one of them is pure waste.
  const playerReportHref = (() => {
    if (!current || !embed.silent) return '';
    let host = current.src;
    try { host = new URL(current.src).hostname; } catch { /* not a URL (a packed id, a relative path) */ }
    return reportHref({
      subject: 'Truegle: a video would not play',
      summary: `A clip got stuck while loading (${current.title || 'untitled'}).`,
      context: {
        Kind: current.kind,
        Host: host,
        'Heard anything from the embed?': embed.heard ? 'yes' : 'no',
        Muted: shownVolume === 0 ? 'yes' : 'no',
        ...envContext(),
      },
    });
  })();

  // REPLAY. A native element restarts in place (instant, no reload). Every
  // embed remounts through the context, which is the only restart that is
  // reliable across platforms and that re-arms the end-of-clip detector.
  const replayCurrent = useCallback(() => {
    if (!current) return;
    setEndedKey('');
    const el = mediaRef.current;
    if (el && nativeMedia) {
      try { el.currentTime = 0; } catch { /* not seekable yet — play() below still starts it */ }
      setPaused(false);
      el.play?.().catch(() => { /* autoplay policy — the controls are right there */ });
      return;
    }
    restart();
  }, [current, nativeMedia, restart, setPaused]);

  // "SOMETIMES THEY WON'T START AT ALL." The one play command sent when a clip
  // is picked goes to an iframe that has not booted yet and is dropped, and
  // autoplay=1 alone is not honoured everywhere (iOS in particular). So until it
  // has started, ask again a few times as it boots — the same retry the volume
  // and handshake already use. Stops the moment it reports playing, and never
  // fires while the viewer has it paused.
  const embedPlay = embed.command;
  useEffect(() => {
    if (!current || paused || began || !embed.canCommand) return undefined;
    const t = [1500, 4000, 7000].map((d) => setTimeout(() => embedPlay('play'), d));
    return () => t.forEach(clearTimeout);
  }, [sourceKey, paused, began, embed.canCommand, embedPlay]);
  // The jump has to be VISIBLE. Ten seconds of a talking head looks identical
  // to ten seconds earlier, and ten seconds of audio has no picture at all —
  // without a flash, a working jump is indistinguishable from a dead zone.
  const [jump, setJump] = useState(null); // { dir: -1 | 1, at }
  const jumpTimer = useRef(null);
  // CLICK-THROUGH TO THE EMBED (owner, 2026-10-10) — see PlayerOverlay's own
  // note on why this is its own thing, not `onInteract`. Off for every new
  // track: it is a deliberate, temporary choice about THIS clip, never a
  // setting that should silently carry into the next one.
  const [manualThrough, setManualThrough] = useState(false);
  // TAP-THROUGH (owner, 2026-12-13): "when a user taps on the screen they
  // should be able to interact with the bottom layer. After a 3 second delay,
  // a swipe on the screen allows swiping forward and backward again." The
  // manual toggle above only exists where the embed takes commands
  // (`embed.canCommand`) — a Reddit or X post does not, so those had NO way to
  // be pressed at all. A tap now does the same thing on EVERY kind, for
  // TAP_THROUGH_MS, then the swipe sheet comes back by itself.
  // The tap that starts it is consumed by our sheet (a page cannot forward a
  // touch into a cross-origin frame), so it is the NEXT touch that lands.
  const TAP_THROUGH_MS = 3000;
  const [autoThrough, setAutoThrough] = useState(false);
  const [autoTick, setAutoTick] = useState(0); // restarts the countdown bar
  const autoTimer = useRef(null);
  const armAutoThrough = useCallback(() => {
    clearTimeout(autoTimer.current);
    setAutoThrough(true);
    setAutoTick((n) => n + 1);
    autoTimer.current = setTimeout(() => setAutoThrough(false), TAP_THROUGH_MS);
  }, []);
  const endAutoThrough = useCallback(() => {
    clearTimeout(autoTimer.current);
    setAutoThrough(false);
  }, []);
  useEffect(() => () => clearTimeout(autoTimer.current), []);
  const clickThrough = manualThrough || autoThrough;
  // THE PLATFORM'S OWN LAYER IS LIVE (owner, 2026-12-31: a Reddit post behind a
  // prompt could not be tapped). Full screen, on a player we cannot work from
  // outside, or one that is up but has not started (it is asking for something),
  // every tap goes straight to the platform; swipes move to a strip on each edge.
  const [stalledFor, setStalledFor] = useState('');
  const waiting = !!current && embed.tracksStart && embed.heard && !embed.started && !paused;
  useEffect(() => {
    if (!waiting) { setStalledFor(''); return undefined; }
    const t = setTimeout(() => setStalledFor(sourceKey), 5000);
    return () => clearTimeout(t);
  }, [waiting, sourceKey]);
  const handsOn = !!current && !onAir && !nativeMedia && (!embed.canCommand || stalledFor === sourceKey);
  // The pill's button: ends a timed window early, else flips the sticky mode.
  const toggleClickThrough = useCallback(() => {
    if (autoThrough) { endAutoThrough(); setManualThrough(false); return; }
    setManualThrough((v) => !v);
  }, [autoThrough, endAutoThrough]);
  useEffect(() => { setManualThrough(false); endAutoThrough(); }, [current?.src, endAutoThrough]);
  // A touch INSIDE an iframe never reaches us, but the browser moves focus
  // into it: the window blurs with an iframe active. That means the viewer is
  // using the post, so the 3 s restarts rather than closing under their finger.
  useEffect(() => {
    if (!autoThrough) return undefined;
    const onBlur = () => { if (document.activeElement?.tagName === 'IFRAME') armAutoThrough(); };
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, [autoThrough, armAutoThrough]);
  // The HUD itself sits ON TOP of the picture (z-20) — its own centred
  // Play/Pause chief among them — so leaving it up while clickThrough is on
  // would put OUR button back in the way of exactly the press this is for.
  // The exit pill (below) is the one thing that stays reachable regardless.
  // (hudVisible is computed just below, once `overlay` itself exists.)
  const castSeek = onAir ? cast.seek : null;
  const seekBy = useCallback((delta) => {
    const el = mediaRef.current;
    if (castSeek) castSeek(delta);
    else if (el && typeof el.currentTime === 'number') {
      el.currentTime = Math.max(0, Math.min(el.currentTime + delta, (el.duration || Infinity) - 0.5));
    } else if (!embed.seek(delta)) {
      return; // no channel — say nothing rather than flashing a jump that didn't happen
    }
    setJump({ dir: delta < 0 ? -1 : 1, at: Date.now() });
    clearTimeout(jumpTimer.current);
    jumpTimer.current = setTimeout(() => setJump(null), 600);
  }, [embed, castSeek]);
  useEffect(() => () => clearTimeout(jumpTimer.current), []);
  useEffect(() => {
    if (presentation === 'collapsed') return undefined;
    const onAsk = ({ detail }) => {
      if (typeof detail?.seek === 'number') seekBy(detail.seek);
      if (detail?.leave) { if (fullscreen) exitFullscreen(); else if (cardRun) endCardRun({ quiet: true }); }
    };
    window.addEventListener(PLAYER_EVENT, onAsk);
    return () => window.removeEventListener(PLAYER_EVENT, onAsk);
  }, [presentation, seekBy, fullscreen, exitFullscreen, cardRun, endCardRun]);

  // The rail of controls over the picture, and the narrow set of gestures that
  // summons it. Disabled while locked — the lock exists so a pocket cannot
  // reach anything, and a rail that appears on a hold would be exactly that.
  const overlay = useOverlayReveal({ enabled: !!current && !locked });
  // While clickThrough is on, the HUD (and its own centred Play/Pause,
  // dead over the picture) stands down the same as the click-catching
  // layers do, below — otherwise OUR button would still be first in line
  // for the very press this is for.
  const hudVisible = overlay.visible && !locked && !clickThrough && !bare;

  // ── RUNNING IT LOCKED, AND DARK ───────────────────────────────────────────
  // The lock used to mean "no controls at all". It means "different controls"
  // now: a set of deliberate gestures on the sheet that a pocket cannot
  // produce, so the player is fully usable with the screen apparently off.
  // See useLockedGestures for what each one is and how they are told apart.
  const lockedGestures = useLockedGestures({
    enabled: locked && !!current,
    onTogglePause: togglePause,
    onNext: goNext,
    onPrev: prev,
    onShuffle: () => setPlayMode('shuffle'),
    // Voice belongs to the page's search bar, not the player, so it is passed
    // in from outside when a host offers one. Absent, the middle third simply
    // does nothing rather than pretending.
    onVoice: onVoiceSearch,
    // One tap in the middle of the top band brings back the list you picked
    // from — the counterpart to Tube clearing it when you pressed play. Passed
    // only when there IS something to come back to, so the gesture is inert
    // rather than mysteriously doing nothing on a page with no stashed search.
    onRecall: stash.hasStash ? stash.recall : undefined,
  });

  // OUTSIDE FULL SCREEN A TAP NEVER PAUSES — it brings up the heads-up
  // display, and only a deliberate tap on a play button pauses.
  const swipe = useSwipeNav({
    active: fullscreen && !locked,
    onNext: goNext,
    onPrev: prev,
    // Tapping toggles pause — but ONLY where that can be done in place. On a
    // platform with no control channel, pause means unmount, and a stray touch
    // restarting the video is far worse than a tap doing nothing.
    // Full screen: a tap pauses/plays AND brings up the heads-up display, the
    // way YouTube's own player answers a tap.
    // A touch on the picture only brings up the controls. Pausing takes a
    // deliberate tap on a play button; seeking takes a 1.5s hold in a top
    // corner (holdSeek, below). Anything else on the glass does nothing.
    // A tap on the glass now hands the picture to the platform for 3 s
    // (armAutoThrough above); the HUD stands down for the same window.
    onTap: bare ? () => setHideAsked(false) : (onAir || handsOn ? () => overlay.reveal() : armAutoThrough),
    doubleTap: false,
  });

  // ── HOLD A TOP CORNER TO SEEK ───────────────────────────────────────────
  // 1.5s on the top-left rewinds 10s, top-right forwards 10s, and holding on
  // keeps going every 700ms. The wait is the point: nothing a pocket, a palm
  // or a passing thumb does lasts 1.5s in one spot. A move or a lift before
  // then cancels it; a quick tap there just shows the controls.
  const HOLD_MS = 1500;
  const holdRef = useRef(null);
  const endHold = useCallback(() => {
    const h = holdRef.current;
    if (!h) return;
    clearTimeout(h.timer); clearInterval(h.repeat);
    holdRef.current = null;
  }, []);
  useEffect(() => endHold, [endHold]);
  const holdHandlers = useCallback((dir) => ({
    onPointerDown: (e) => {
      if (e.button > 0) return;
      endHold();
      const h = { x: e.clientX, y: e.clientY, fired: false };
      h.timer = setTimeout(() => {
        h.fired = true;
        seekBy(dir * 10);
        h.repeat = setInterval(() => seekBy(dir * 10), 700);
      }, HOLD_MS);
      holdRef.current = h;
    },
    onPointerMove: (e) => {
      const h = holdRef.current;
      if (h && !h.fired && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 12) endHold();
    },
    onPointerUp: () => {
      const h = holdRef.current;
      endHold();
      if (h && !h.fired) overlay.reveal();
    },
    onPointerCancel: endHold,
    onPointerLeave: endHold,
    onContextMenu: (e) => e.preventDefault(),
  }), [endHold, seekBy, overlay]);

  // Owner, 2026-10-10: "the scroll function on desktop for tube ... doesn't
  // work" — useSwipeNav above answers TOUCH only. A mouse wheel or trackpad
  // over the same full-screen band now does what a swipe does on a phone.
  const wheelNav = useWheelNav({
    active: fullscreen && !locked,
    onNext: goNext,
    onPrev: prev,
  });

  // ── THE KEYBOARD, AS YOUTUBE HAS IT ───────────────────────────────────────
  // Owner, 2026-10-01: "I want this player to ACT like YouTube." Only Space
  // used to work outside full screen, and IN full screen two handlers both
  // answered Space (so it paused and resumed in the same keystroke) while the
  // arrows changed track instead of seeking. One handler now, everywhere:
  //   Space / K  play–pause        J / L   −10 / +10 s
  //   ← / →      −5 / +5 s         ↑ / ↓   volume ±5 %
  //   M          mute              F       full screen
  //   Shift+N    next              Shift+P previous
  //   0–9        jump to 0–90 % of the clip
  // Never while typing, never with Ctrl/⌘/Alt (browser shortcuts), never on a
  // collapsed strip (the full player answers), and Space/Enter on a focused
  // button stays that button's.
  const lastVolume = useRef(volume || 0.8);
  useEffect(() => { if (volume > 0) lastVolume.current = volume; }, [volume]);
  useEffect(() => {
    if (!current || locked || presentation === 'collapsed') return undefined;
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const t = e.target;
      const tag = t?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable) return;
      const k = e.key;
      const onButton = !!t?.closest?.('button, a, [role="button"]');
      const act = (fn) => { e.preventDefault(); fn(); };
      if (k === ' ' || e.code === 'Space') { if (!onButton) act(togglePause); return; }
      if (k === 'k' || k === 'K') return act(togglePause);
      if (k === 'j' || k === 'J') return act(() => seekBy(-10));
      if (k === 'l' || k === 'L') return act(() => seekBy(10));
      if (k === 'ArrowLeft') return act(() => seekBy(-5));
      if (k === 'ArrowRight') return act(() => seekBy(5));
      if (k === 'ArrowUp') return act(() => setVolume(Math.min(1, Math.round((volume + 0.05) * 100) / 100)));
      if (k === 'ArrowDown') return act(() => setVolume(Math.max(0, Math.round((volume - 0.05) * 100) / 100)));
      if (k === 'm' || k === 'M') return act(() => setVolume(volume > 0 ? 0 : lastVolume.current || 0.8));
      if (k === 'f' || k === 'F') return act(toggleFullscreen);
      if (k === 'N' && e.shiftKey) return act(goNext);
      if (k === 'P' && e.shiftKey) return act(prev);
      if (/^[0-9]$/.test(k) && embed.duration > 0) return act(() => seekBy((Number(k) / 10) * embed.duration - embed.time));
      return undefined;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, locked, presentation, togglePause, seekBy, setVolume, volume, toggleFullscreen, goNext, prev, embed.duration, embed.time]);

  // Platform embeds fire no `ended` event — that is why the queue never
  // advanced by itself for the things people actually queue. This talks
  // postMessage to the iframe we already have (no vendor SDK) and calls the
  // same advance() a native <video> would have.
  const share = useCallback(async () => {
    const link = buildPlayerLink([current, ...queue].filter(Boolean));
    if (!link) return; // a device file has no shareable URL
    try {
      if (navigator.share) {
        await navigator.share({ title: current?.title || 'Watch on Truegle', text: DONATE_LINE, url: link });
      } else if (!(await copyText(link))) {
        // Say so rather than showing a tick over a clipboard that still holds
        // the last thing copied.
        setShareState('failed');
        setTimeout(() => setShareState('idle'), 2500);
        return;
      }
      setShareState('done');
      setTimeout(() => setShareState('idle'), 2000);
    } catch { /* user dismissed the sheet */ }
  }, [current, queue]);

  const hudPlayTap = useDeliberateTap(() => { overlay.reveal(); togglePause(); });

  const transport = (
    <PlayerTransport
      // Offered for the embeds we can command AND for native media, where the
      // element has a real .volume. Withheld only where neither is true.
      showVolume={!!current && (onAir || embed.canSetVolume || current.kind === 'audio' || current.kind === 'video')}
      volume={shownVolume}
      onVolume={onVolume}
      playing={!!current && !paused}
      canPrev={history.length > 0}
      canNext={queue.length > 0 || !!current}
      queueCount={queue.length}
      accent={accent}
      showList={showList && listAllowed}
      // TOUCH DEVICES, IN EVERY PRESENTATION THAT SHOWS A PICTURE (docked, popped
      // out, full screen). It used to be full-screen only, which meant the docked
      // and popped-out players — where a phone actually sits in a pocket or on a
      // desk — had no lock at all (owner report, 2026-10-27). Removed rather than
      // disabled on a desktop: it has no pocket and no stray presses, and a
      // visibly dead button is its own support question. The collapsed strip has
      // no picture to lock, so it is not offered there either.
      showLock={touchDevice && presentation !== 'collapsed'}
      onLock={() => setLocked(true)}
      playMode={playMode}
      onCyclePlayMode={() => setPlayMode(PLAY_MODES[(PLAY_MODES.indexOf(playMode) + 1) % PLAY_MODES.length])}
      listOpen={listOpen}
      // ONLY WHEN DOCKED. This button pops the player out; once it IS a window
      // the frame already carries every one of its jobs — Minimize, Float/Dock
      // at the bottom, Close, and on Tube the page's own "Dock it back" link —
      // so a second copy in the bottom-right corner was the "extra expand
      // button" owners kept reporting (2026-10-27). Not in full screen either:
      // there is nowhere to pop out to.
      showPopOut={!fullscreen && presentation !== 'popped'}
      popOutMode={popOutMode}
      saveSlot={current ? <SaveTo source={current} className="flex items-center justify-center w-8 h-8 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-colors" /> : null}
      showFullscreen={presentation !== 'collapsed'}
      fullscreen={fullscreen}
      onToggleFullscreen={toggleFullscreen}
      onHide={() => setHideAsked(true)}
      shareState={shareState}
      onPlayPause={() => (current ? togglePause() : null)}
      onPrev={prev}
      onNext={goNext}
      showReplay={!!current}
      onReplay={replayCurrent}
      onToggleList={() => setListOpen((v) => !v)}
      onPopOut={cyclePopOut}
    />
  );

  // Collapsed lives inside the search bar's own row — no chrome of its own.
  //
  // THE FEED PLAYER HAS NO COLLAPSED STATE. Its three states are: in the
  // centred card, docked bottom-right at 9:16, or gone. "No player default
  // on the search bar… it needs a completely collapsed state that
  // disappears and never drops out of the search bar" — so on the feed deck
  // this renders NOTHING rather than a transport strip wedged into a bar.
  // Nothing is lost: the docked corner window is the state that carries the
  // controls, and it is one press away.
  if (presentation === 'collapsed') return transport;

  // The list retracts into the player rather than staying pinned open — the
  // bottom list button is the only thing that shows or hides it.
  const listVisible = showList && listOpen && listAllowed;
  // Full screen always shows the picture. Hidden clips the screen to nothing,
  // and keeping that clip in full screen produced a full screen of black with
  // the controls floating on it — asking for full screen IS asking to watch.
  const clipScreen = hideScreen && !fullscreen;

  // Built once and placed by the branch below, rather than written twice —
  // the feed deck boxes it into a portrait column, everything else lets it
  // fill its container, and the props are identical either way.
  const screen = onAir ? <CastScreen source={current} fill={fullscreen} /> : (
    <PlayerScreen
      // Unmounting is now the LAST resort, not the definition of pause.
      // An embed we can command pauses in place and keeps its position;
      // only the platforms that give us no control channel still have to
      // be torn down, and those are the ones where resuming restarts.
      source={paused && !embed.canCommand ? null : current}
      paused={paused}
      startAt={cardRun && cardRun.src === current?.src && !current.playToken ? cardRun.at : 0}
      mediaRef={mediaRef}
      frameRef={frameRef}
      tiktokCard={embed.tiktokFallback}
      tiktokLinkOut={embed.tiktokLinkOut}
      onEnded={handleEnded}
      onError={skipBroken}
      onFrameLoad={() => setLoadedKey(sourceKey)}
      onPlaying={() => setPlayingKey(sourceKey)}
      onAspect={(ratio) => setMediaAspect({ key: clipKey, ratio })}
      aspect={knownAspect}
      tall={shapeTall}
      fill={fullscreen}
      compact={presentation === 'popped'}
      maxHeight={presentation === 'popped' ? 320 : 420}
      // Docked on Tube with nothing searched, no deck: PlayerScreen then shows
      // the creators' 2x2 grid.
      browse={search.results?.length ? sortedResults : (query.trim().length >= 2 ? search.results : (presentation === 'expanded' ? null : idleDeck))}
      browseLoading={search.loading}
      browseMore={search.more}
      onBrowseMore={search.loadMore}
      browseLoadingMore={search.loadingMore}
      browseQuery={query}
    />
  );

  // THE IPHONE STAGE (owner, 2026-11-08). On iPhone "full screen" is a fixed
  // box (there is no Fullscreen API), and until now that box was built where
  // the player lives: several layers deep inside the docked frame, which clips
  // (overflow hidden, rounded corners) and scrolls (overflow auto). On a real
  // iPhone, in the iMessage in-app browser, that nested box was never painted:
  // the page showed a 2px sliver of the frame, a lone play button in the Tube
  // bar, no picture and no controls, while the clip played unseen and muted —
  // and iOS only unmutes from a tap the person could not make. Desktop WebKit
  // here draws the nested box fine, which is why this never reproduced.
  //
  // So on iPhone the full-screen root is rendered straight into <body>: nothing
  // above it can clip, scroll, round or composite it away. Only the DOM moves —
  // this component, its state and the queue stay where they are — so the one
  // cost is that the picture reloads once as it enters the stage, at the very
  // tap that started it. Every other browser takes the `stage` line unchanged.
  const stage = (
    <div
      ref={rootRef}
      // Which player this is. The feed deck and the Tube deck share this
      // component and are not the same player — see the two-deck note in
      // PlayerContext — so the surface says which one is on screen, for
      // styling and for the browser tests that assert they stay separate.
      data-player-deck={activeDeck}
      // The player is an appliance, not a document: this marks the whole
      // subtree non-selectable (styles/no-select.css) so rapid taps in full
      // screen stop smearing a highlight across the overlay text. Inputs
      // inside it are exempted there.
      data-player-root=""
      // The loading overlay stopped waiting on the platform's own "I'm
      // playing" confirmation and trusted the frame instead — see the
      // ALIVE_OVERRIDE_MS note above `began`. Carries no UI of its own;
      // it exists so this is provable (verify-player-report.mjs) rather
      // than only inferred from the overlay's absence.
      data-player-alive-override={aliveOverrideFor === sourceKey ? 'yes' : undefined}
      data-pseudo-fullscreen={pseudoFullscreen ? '' : undefined}
      onTouchStartCapture={swipeHint ? () => setSwipeHint(false) : undefined}
      // On the ROOT, not the swipe band: wheel events bubble from whatever
      // child was actually under the cursor, the HUD's own centred buttons
      // included, so this is the one place a handler sees every wheel/scroll
      // in full screen regardless of what else is on screen at the moment.
      onWheel={wheelNav?.onWheel}
      // `relative` so the lock sheet can cover exactly this component and
      // nothing else on the page.
      className={pseudoFullscreen
        ? 'fixed inset-0 z-[2147483000] flex flex-col bg-black'
        : `relative ${fullscreen ? 'flex flex-col w-full h-full bg-black' : className}`}
      data-platform={theme ? current.kind : undefined}
      style={theme ? {
        background: `linear-gradient(180deg, ${theme.bg}, #000 85%)`,
        boxShadow: `inset 0 0 0 1px ${theme.accent}55`,
      } : undefined}
    >
      <PlayerTraceOverlay />
      {/* PLATFORM GLYPH, top-left, on every page and in full screen. */}
      {current && !locked && !bare && (
        <PlatformBadge
          kind={current.kind}
          size={fullscreen ? 36 : 28}
          className={`absolute z-40 ${fullscreen ? 'top-3 left-3' : 'top-2 left-2'}`}
        />
      )}
      {/* THE WAY BACK TO THE FEED, one press, top corner. The feed player's
          full screen IS the feed card blown up, so leaving it has to feel
          like closing a card rather than exiting a video player — the
          transport's own full-screen toggle is at the bottom of the screen
          and reads as neither. Feed deck only: Tube's full screen is a
          destination in itself, not something a reader is passing through.
          Never while locked, which is the one state that means "ignore
          every control". */}
      {fullscreen && (onFeedPage || cardRun) && !locked && !bare && (
        <button
          type="button"
          data-feed-fullscreen-close=""
          aria-label="Close and return to the feed"
          title="Back to the feed"
          onClick={exitFullscreen}
          className="absolute top-3 right-3 z-40 w-10 h-10 rounded-full bg-black/60 backdrop-blur-sm
                     flex items-center justify-center text-white/90 hover:bg-black/80 hover:text-white
                     transition-colors"
        >
          <X size={20} />
        </button>
      )}

      {/* THE FEED'S ONE SAVE. Feed deck only — Tube has the full library and
          its own add-to-playlist menu; this is the one-press version for
          something you are watching mid-scroll and want to keep. */}
      {onFeedPage && current && !locked && !bare && (
        <button
          type="button"
          data-feed-save=""
          data-saved={savedState}
          aria-label={savedState === 'already' ? 'Already in your feed saves' : 'Save to your feed playlist'}
          title={savedState === 'already' ? 'Already saved' : 'Save to Feed saves'}
          onClick={saveToFeedList}
          className={`absolute ${fullscreen ? (theme ? 'top-3 left-16 w-10 h-10' : 'top-3 left-3 w-10 h-10') : (theme ? 'top-2 left-12 w-8 h-8' : 'top-2 left-2 w-8 h-8')} z-40 rounded-full
                      bg-black/60 backdrop-blur-sm flex items-center justify-center transition-colors
                      hover:bg-black/80 ${savedState === 'idle' ? 'text-white/80 hover:text-white' : 'text-emerald-300'}`}
        >
          <Bookmark size={fullscreen ? 18 : 15} fill={savedState === 'saved' ? 'currentColor' : 'none'} />
        </button>
      )}

      {/* `touchDevice &&`: a lock set on a phone and then resumed on a desktop
          (same account, restored state) would otherwise paint a sheet over a
          player whose lock button is no longer offered. The state is left
          alone — it is still locked if that device goes back to touch — but it
          is never ENFORCED where it cannot be turned off. */}
      {swipeHint && fullscreen && (
        <div data-swipe-hint="" aria-hidden="true"
          className="absolute inset-0 z-40 pointer-events-none flex flex-col items-center justify-center gap-6 bg-black/45">
          <div className="flex flex-col items-center gap-1 text-white animate-bounce">
            <ChevronUp size={40} strokeWidth={2.5} />
            <span className="text-sm font-semibold">Swipe up · next</span>
          </div>
          <span className="px-3 py-1.5 rounded-full bg-black/60 text-white/85 text-xs text-center">Tap · controls<br />Hold a top corner 1.5s · rewind / forward</span>
          <div className="flex flex-col items-center gap-1 text-white/80 animate-bounce" style={{ animationDelay: '0.5s' }}>
            <span className="text-sm font-semibold">Swipe down · previous</span>
            <ChevronDown size={40} strokeWidth={2.5} />
          </div>
        </div>
      )}
      {/* The drop-down bar. Full screen only — inline, the page's own search
          bar is right there — and never while locked, where the microphone
          panel is the way in instead. */}
      {fullscreen && !locked && !bare && (
        <FullscreenSearchBar
          accent={accent}
          results={voiceSearch.results || []}
          loading={voiceSearch.loading}
          onSearch={setVoiceQuery}
          onSelect={(r) => { play(r); setVoiceQuery(''); }}
          onVoice={onVoiceSearch}
          scope={fsScope}
          onScope={setFsScope}
        />
      )}

      {locked && touchDevice && (
        <PlayerLockOverlay
          onUnlock={() => setLocked(false)}
          gestures={lockedGestures}
          voice={{
            volume: shownVolume,
            setVolume: onVolume,
            results: voiceSearch.results || [],
            loading: voiceSearch.loading,
            onSearch: (q) => { setVoiceQuery(q); setVoiceOpen(true); },
            onDismiss: () => { setVoiceQuery(''); setVoiceOpen(false); },
            // A pick plays it and the list retracts — the player never leaves
            // the locked state, because only the panel was ever unlocked.
            onSelect: (r) => { play(r); setVoiceQuery(''); setVoiceOpen(false); },
            // "If the playlist button is selected however, the input / results
            // DO NOT return, and the lists menu opens." A different
            // destination, so it clears the voice query on the way.
            onOpenPlaylist: () => {
              setVoiceQuery('');
              setVoiceOpen(false);
              setListOpen(listAllowed);
            },
          }}
        />
      )}
      {/* 'hidden' clips the picture to nothing rather than unmounting it: an
          unmounted iframe stops playing and starts over when it comes back,
          which is the opposite of what "hide the video, keep listening" means.
          The transport below stays exactly where it was. */}
      {/* This wrapper exists to CLIP the picture in Hidden mode. It also sits
          in the flex chain in full screen, so it has to pass the available
          height through — without `flex-1 min-h-0 flex` the screen below it
          resolved to zero height and full screen was a black rectangle with
          controls on it. */}
      <div
        // `relative` outside full screen too: the click-to-pause overlay below
        // positions against this box, and without it the overlay escaped to
        // whichever ancestor happened to be positioned.
        className={`${clipScreen ? 'max-h-0 overflow-hidden' : (fullscreen ? 'relative flex flex-1 min-h-0' : 'relative')} transition-[max-height] duration-300 ease-out`}
        // THE VIEWPORT SHRINKS FOR THE VOICE PANEL rather than being covered by
        // it. `max-height` and not `height`: the screen letterboxes itself
        // inside whatever box it is given, so capping the box scales the
        // picture down and keeps it fully visible — setting a height would
        // crop it instead, which is the opposite of the point. The media node
        // is untouched, so nothing reloads and playback does not stutter.
        style={voiceOpen && !clipScreen ? { maxHeight: '38%' }
          : undefined}
        aria-hidden={clipScreen}
      >
        {/* THE FEED PLAYER IS 9:16 IN EVERY STATE — docked, popped out and
            full screen alike, with anything wider letterboxed into it. That
            shape is what makes the feed player recognisably not the Tube
            player rather than the same frame at a different size.
            The box itself belongs to PlayerScreen (`portrait`), NOT to a
            wrapper here: wrapping it broke the flex chain full screen relies
            on and collapsed the picture to zero height — audio over a black
            screen. See the note by boxStyle in PlayerScreen.jsx. */}
        {screen}
        {/* The controls that sit ON the picture: thumbs, share, play mode. They
            are always mounted and fade rather than appearing, so nothing pops
            in over the video — and they take no width from the transport row
            underneath, which is what stopped it running out of room in a
            resized window. */}
        {current && !clipScreen && (
          <PlayerOverlay
            // Full screen from a feed card keeps the thumbs in reach, reels-style,
            // rather than behind a press-and-hold nobody is told about.
            visible={hudVisible || (fullscreen && !!cardRun && !locked && !bare)}
            rating={rating}
            onRate={current ? onRate : undefined}
            onShare={current ? share : undefined}
            shareState={shareState}
            playMode={playMode}
            playModeLabel={PLAY_MODE_LABEL[playMode]}
            onCyclePlayMode={() => setPlayMode(PLAY_MODES[(PLAY_MODES.indexOf(playMode) + 1) % PLAY_MODES.length])}
            accent={accent}
            onInteract={overlay.reveal}
            compact={narrowPicture}
            clickThrough={clickThrough}
            // Not on a compact picture (Feed's small docked card): that rail
            // already fills its whole height with four buttons — the exact,
            // previously-fixed overflow this would reopen (verify-feed-
            // controls.mjs). Full screen, where there is room, still offers it.
            onToggleClickThrough={embed.canCommand && !narrowPicture && !shortPicture ? toggleClickThrough : undefined}
            // Not on the Feed page (its player never autoplays picks — see
            // onFeedPage) nor a picture too short for another rail button.
            onStartRadio={!onFeedPage && !shortPicture ? () => { overlay.reveal(); stopFeed(); startRadioFrom(current); } : undefined}
            radioActive={radioSession}
          />
        )}

        {/* CLICK-THROUGH IS ON: our own layers step aside (below) so a press
            reaches the embed itself — a YouTube end-card, a link inside a
            Reddit or X embed, whatever the PLATFORM put on screen. This pill
            is the one thing that stays clickable regardless, so there is
            always a way back even though the HUD's own hover/hold reveal no
            longer fires (its layer is gone too). */}
        {/* WHERE IT SITS, AND WHY IT MUST NOT CATCH A TAP (owner, 2026-12-13:
            "the click to control button [is] blocking the YouTube controls").
            YouTube keeps its own buttons (share, watch later, more) in the
            top corners, and this pill used to sit in the top-right one as a
            real button — so the very press the interact window exists for
            could land on OUR pill instead. Now:
              • the timed window (after a tap) is a LABEL with
                pointer-events:none — nothing to press, every touch goes
                through to the embed, and it ends by itself;
              • the sticky mode (the HUD's toggle) still needs a way out, so
                it keeps a button, but small, translucent and top-CENTRE, away
                from the corners where platform controls live. */}
        {clickThrough && current && !clipScreen && (autoThrough ? (
          <div
            data-clickthrough-exit=""
            data-clickthrough-mode="timed"
            aria-hidden="true"
            className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-30 flex flex-col items-stretch gap-1 px-2.5 py-1 rounded-full bg-amber-500/85 text-black text-[10px] font-semibold shadow-lg"
          >
            <span className="text-center whitespace-nowrap">Interacting · swiping returns shortly</span>
            <motion.span
              key={autoTick}
              data-clickthrough-countdown=""
              className="block h-0.5 rounded-full bg-black/70 origin-left"
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: TAP_THROUGH_MS / 1000, ease: 'linear' }}
            />
          </div>
        ) : (
          <button
            type="button"
            data-clickthrough-exit=""
            data-clickthrough-mode="sticky"
            onClick={toggleClickThrough}
            className="absolute top-2 left-1/2 -translate-x-1/2 z-30 px-2 py-0.5 rounded-full bg-amber-500/80 text-black text-[10px] font-semibold shadow"
          >
            Interacting — tap here for controls
          </button>
        ))}

        {/* TAP THE PICTURE TO SEE WHAT'S PLAYING, outside full screen — never
            to pause (only the play buttons pause here). Click-only: no
            touch-action and no preventDefault on touch, so scrolling past the
            player is unaffected. It covers the embed's own controls, which
            our transport and this HUD replace; on a platform we cannot
            command there is no layer at all. */}
        {/* TikTok waiting for a tap of its own: no layer over its frame, so
            the tap lands on TikTok's player (see useEmbedPlayback). */}
        {/* Quiet for a long time — offered, never forced (useEmbedPlayback). */}
        {/* THE LOADER. Over the picture from the moment a clip is picked until
            it reports playing. Keyed on the clip so each one gets a fresh
            "taking longer than usual" clock. Skip joins Retry only once the
            silence watchdog has fired (25s) — an offered skip, never an
            automatic one, per the owner's rule in useEmbedPlayback. */}
        {loading && !clipScreen && (
          <PlayerLoading
            key={sourceKey}
            compact={presentation === 'popped' || narrowPicture}
            title={current.title}
            onRetry={restart}
            onSkip={embed.silent ? skipBroken : undefined}
            reportHref={embed.silent ? playerReportHref : undefined}
          />
        )}
        {ended && !loading && !clipScreen && !locked && (
          <PlayerEnded onReplay={replayCurrent} />
        )}
        {embed.silent && !loading && current && !clipScreen && (
          <div data-embed-silent="" className="absolute inset-x-0 bottom-14 z-30 flex justify-center pointer-events-none">
            <span className="pointer-events-auto flex items-center gap-2 pl-3 pr-1 py-1 rounded-full bg-black/75 text-white text-xs">
              Not loading?
              <button type="button" data-embed-silent-skip="" onClick={skipBroken}
                className="px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 font-semibold">Skip</button>
              <a data-embed-silent-report="" href={playerReportHref}
                className="px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 font-semibold">Report</a>
            </span>
          </div>
        )}
        {(autoplaySilent || soundRefused) && began && !paused && !locked && !clipScreen && (
          <button
            type="button"
            data-sound-tap=""
            onClick={() => onVolume(volume > 0 ? volume : 1)}
            className="absolute left-1/2 top-12 z-30 -translate-x-1/2 flex items-center gap-2 px-4 py-2 rounded-full bg-black/75 border border-white/20 text-sm font-semibold text-white"
          >
            <VolumeX size={16} /> Tap for sound
          </button>
        )}
        {/* A TikTok in the card: a quiet strip, which in a stream also counts down and
            moves on (plan step 4). A TikTok being refused steadily: no frame at all, an
            Open on TikTok panel instead (plan step 6). docs/TIKTOK-429-PLAN.md */}
        {current?.kind === 'tiktok' && embed.tiktokFallback && !embed.tiktokLinkOut && !clipScreen && !locked && (
          <TikTokHelp
            key={sourceKey}
            pageUrl={current.pageUrl}
            onRetry={embed.retryFullPlayer}
            onNext={goNext}
            autoAdvanceMs={playingList || followFeed || followQueue ? TIKTOK_AUTO_ADVANCE_MS : 0}
            onAdvance={advance}
            active={!paused}
          />
        )}
        {current?.kind === 'tiktok' && embed.tiktokLinkOut && !clipScreen && !locked && (
          <TikTokBlockedPanel
            key={sourceKey}
            pageUrl={current.pageUrl}
            poster={current.poster}
            title={current.title}
            onTryAnyway={embed.retryFullPlayer}
            autoAdvanceMs={playingList || followFeed || followQueue ? TIKTOK_LINKOUT_ADVANCE_MS : 0}
            onAdvance={advance}
            active={!paused}
          />
        )}
        {embed.tiktokNeedsTap && current && !clipScreen && (
          <div data-tiktok-tap-hint="" className="absolute inset-x-0 bottom-14 z-30 flex justify-center pointer-events-none">
            <span className="px-3 py-1.5 rounded-full bg-black/70 text-white text-xs font-semibold">Tap the video to start it</span>
          </div>
        )}
        {isPost(current?.kind) && followFeed && !cardRun && !clipScreen && !locked && !onAir && (
          <PostPause key={sourceKey} onAdvance={advance} active={!paused} />
        )}
        {!swipe && !clickThrough && !handsOn && current && embed.canCommand && !embed.tiktokNeedsTap && !locked && !clipScreen && (
          <button
            type="button"
            onClick={overlay.reveal}
            {...overlay.handlers}
            aria-label="Show what's playing and the controls"
            className="absolute inset-0 z-10 cursor-default"
            style={{ background: 'transparent' }}
          />
        )}
        {/* THE HEADS-UP DISPLAY: thumbnail, title and channel across the top,
            the play head along the bottom, the on-screen controls (above) at
            the side — all summoned by the tap and faded out again by
            useOverlayReveal's timer. Pointer-transparent except the seek bar. */}
        {current && !clipScreen && !locked && (
          <div
            data-player-hud={hudVisible ? 'shown' : 'hidden'}
            aria-hidden={!hudVisible}
            className={`absolute inset-0 z-20 flex flex-col justify-between pointer-events-none transition-opacity duration-200 ${hudVisible ? 'opacity-100' : 'opacity-0'}`}
          >
            <div className={`flex items-center gap-2 p-2 pr-14 bg-gradient-to-b from-black/75 to-transparent ${theme ? (onFeedPage ? (fullscreen ? 'pl-32' : 'pl-24') : (fullscreen ? 'pl-14' : 'pl-12')) : (onFeedPage ? (fullscreen ? 'pl-16' : 'pl-12') : '')}`}>
              {current.poster && (
                <img src={current.poster} alt="" className="w-12 h-8 rounded object-cover shrink-0 border border-white/15" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">{current.title || 'Now playing'}</p>
                {current.channel && <p className="text-[10px] text-white/60 truncate">{current.channel}</p>}
              </div>
            </div>
            {/* Back · play/pause · forward, centred on the picture like the
                controls YouTube shows on a tap. Live only while shown, so an
                invisible button can never catch a stray touch. */}
            {/* The ROW stays touch-transparent; only its three buttons take
                touches. A full-width live row sat across the middle of the
                picture and swallowed the second tap of every double-tap, so
                "double-tap to skip 10s" never worked (player suite). */}
            {!narrowPicture && !handsOn && (
            <div data-player-hud-transport="" className={`flex items-center justify-center pointer-events-none gap-6 ${hudVisible ? '[&>button]:pointer-events-auto' : ''}`}>
              <button type="button" onClick={() => { overlay.reveal(); prev(); }} disabled={!history.length}
                aria-label="Previous" tabIndex={hudVisible ? 0 : -1}
                className="flex items-center justify-center w-11 h-11 rounded-full bg-black/50 backdrop-blur-sm text-white disabled:opacity-30">
                <SkipBack size={20} fill="currentColor" />
              </button>
              <button type="button" {...hudPlayTap}
                aria-label={paused ? 'Play' : 'Pause'} tabIndex={hudVisible ? 0 : -1}
                className="flex items-center justify-center w-14 h-14 rounded-full bg-black/55 backdrop-blur-sm text-white">
                {paused ? <Play size={26} fill="currentColor" className="ml-1" /> : <Pause size={26} fill="currentColor" />}
              </button>
              <button type="button" onClick={() => { overlay.reveal(); goNext(); }}
                aria-label="Next" tabIndex={hudVisible ? 0 : -1}
                className="flex items-center justify-center w-11 h-11 rounded-full bg-black/50 backdrop-blur-sm text-white">
                <SkipForward size={20} fill="currentColor" />
              </button>
            </div>
            )}
            <div className={hudVisible && !handsOn ? 'pointer-events-auto' : ''}>
              <PlayerProgress
                mediaRef={mediaRef}
                source={current}
                playing={!paused}
                accent={accent}
                embedTime={onAir ? cast.tv.at : embed.time}
                embedDuration={onAir ? cast.tv.dur : embed.duration}
              />
            </div>
          </div>
        )}
        {swipe && !clickThrough && current && !embed.tiktokNeedsTap && (handsOn ? ['left-0', 'right-0'] : ['inset-x-0']).map((side) => (
          <div
            key={side}
            {...swipe}
            {/* The reveal gesture rides alongside the swipe sheet in full
                screen: useSwipeNav listens on TOUCH events and this on POINTER
                ones, so they observe the same gestures without either
                intercepting the other. wheelNav (a mouse wheel / trackpad) is
                NOT here — it is on the player's root, below, because a wheel
                event bubbles through whatever sits under the cursor (the HUD's
                own centred Play/Pause among them) and a handler only on this
                band would go silent the moment that HUD is showing. */ ...overlay.handlers}
            style={{
              // Vertical panning has to be ours or the browser starts scrolling
              // the page and the gesture never completes.
              touchAction: 'pan-x',
              // THE MIDDLE BAND, not the whole screen.
              //
              // The top and bottom edges of a full-screen surface belong to the
              // device: the status bar and notch above, the home indicator
              // below, and on both iOS and Android an edge strip the OS claims
              // for its own pull-down, back and home gestures. A sheet spanning
              // inset-0 sat under all of it — so reaching for the status bar
              // started one of our swipes, and the system gesture and ours
              // fought over the same drag. Neither one wins that cleanly.
              //
              // Leaving the gutters open costs nothing: nobody swipes a feed
              // from the very top or bottom edge of the glass. The min() keeps
              // the band from collapsing on a short viewport (a phone held in
              // landscape), where a fixed gutter would eat the whole screen.
              top: 'calc(env(safe-area-inset-top, 0px) + min(76px, 14svh))',
              bottom: 'calc(env(safe-area-inset-bottom, 0px) + min(96px, 18svh))',
            }}
            className={`absolute z-10 ${side} ${handsOn ? 'w-[14%]' : ''}`}
            data-swipe-sheet=""
            aria-hidden="true"
          />
        ))}

        {canSeekHold && !handsOn && !clickThrough && !locked && !clipScreen && !embed.tiktokNeedsTap && [-1, 1].map((dir) => (
          <div
            key={dir}
            data-hold-seek={dir < 0 ? 'back' : 'forward'}
            aria-hidden="true"
            {...holdHandlers(dir)}
            className={`absolute top-0 ${dir < 0 ? 'left-0' : 'right-0'} z-[11] w-[30%] h-[38%]`}
            style={{ WebkitTouchCallout: 'none', touchAction: fullscreen ? 'none' : 'pan-y' }}
          />
        ))}
        {/* The jump, made visible. Sits on the half that was tapped, so it
            also confirms WHICH way — a badge in the middle would leave you
            guessing whether you hit back or forward. */}
        {jump && (
          <div
            className={`absolute inset-y-0 z-20 flex items-center justify-center pointer-events-none
              ${jump.dir < 0 ? 'left-0' : 'right-0'}`}
            style={{ width: '38%' }}
            aria-hidden="true"
          >
            <div className="flex flex-col items-center gap-1 px-4 py-3 rounded-2xl bg-black/55 backdrop-blur-sm truegle-jump-flash">
              <span className="text-white text-lg leading-none">{jump.dir < 0 ? '«' : '»'}</span>
              <span className="text-white/90 text-xs font-semibold tabular-nums">10s</span>
            </div>
          </div>
        )}
        {/* Announced separately for anyone not watching the flash. */}
        <span className="sr-only" role="status" aria-live="polite">
          {jump ? `Skipped ${jump.dir < 0 ? 'back' : 'forward'} 10 seconds` : ''}
        </span>
      </div>
      {/* With the picture hidden there is nothing on screen saying anything is
          happening — so the play head goes here. */}
      {clipScreen && current && (
        <PlayerProgress
          mediaRef={mediaRef}
          source={current}
          playing={!paused}
          accent={accent}
          embedTime={onAir ? cast.tv.at : embed.time}
          embedDuration={onAir ? cast.tv.dur : embed.duration}
        />
      )}
      {paused && current && (
        <div className="px-3 py-2 text-[11px] text-white/40 bg-black/40 border-t border-white/10">
          Paused — {current.title || 'this clip'}
        </div>
      )}
      {/* The controller bar keeps its place in full screen — same row, same
          order, just pinned to the bottom of the screen instead of the card. */}
      {/* relative z-30 keeps the controls ABOVE the frame's move overlay (z-20).
          Without it, arming move mode covered the very button that disarms it. */}
      <div className={`relative z-30 shrink-0 px-1.5 py-1 border-t border-white/10 bg-black/20 ${bare ? 'hidden' : ''}`}
        style={theme ? { borderTopColor: `${theme.accent}66`, background: `${theme.accent}14` } : undefined}>{transport}</div>
      {bare && !locked && (
        <button
          type="button"
          data-show-controls=""
          aria-label="Show the controls"
          title="Show the controls"
          onClick={() => setHideAsked(false)}
          className="absolute bottom-3 right-3 z-40 w-10 h-10 rounded-full bg-black/40 flex items-center justify-center text-white/50 hover:text-white focus:text-white"
        >
          <Eye size={20} />
        </button>
      )}
      {/* LOCK WHILE HIDDEN (owner, 2026-12-26): the transport's padlock is
          hidden along with the rest of it, so the clean picture gets its own,
          beside the eye. Touch only, like the lock sheet itself. */}
      {bare && !locked && touchDevice && (
        <button
          type="button"
          data-bare-lock=""
          aria-label="Lock the screen"
          title="Lock the screen — hold the padlock to unlock"
          onClick={() => setLocked(true)}
          className="absolute bottom-3 right-16 z-40 w-10 h-10 rounded-full bg-black/40 flex items-center justify-center text-white/50 hover:text-white focus:text-white"
        >
          <Lock size={18} />
        </button>
      )}
      {listVisible && !bare && (
        <div className={fullscreen ? 'shrink-0 max-h-[45vh] overflow-y-auto' : ''}>
          <PlayerListSlot
            search={search}
            query={query}
            scope={scope}
            provider={provider}
            accent={accent}
            compact={presentation === 'popped'}
            onRevert={() => { setListOpen(false); onQueryHandled?.(); }}
            standby={standby}
            onResume={resumeFromStandby}
          />
        </div>
      )}
    </div>
  );
  return pseudoFullscreen && typeof document !== 'undefined'
    ? createPortal(stage, document.body)
    : stage;
}
