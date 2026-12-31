import { forwardRef, useEffect, useRef, useState } from 'react';
import { Music } from 'lucide-react';
import TruegleWatermark from '../ui/TruegleWatermark';
import PlayerStarters from './PlayerStarters';
import PlayerBrowse from './PlayerBrowse';
import { PLAYER_SANDBOX, isPost, sandboxFor } from './playerSandbox';
import { upgradeTikTokSrc, tiktokCardSrc, isLinkOnly, mediaKey, urlFromKey } from '../../utils/videoEmbed';
import { tiktokNeedsRelay, tiktokRelaySrc } from '../../utils/tiktokRelay';
import { IS_IOS } from '../../utils/isIOS';
import { useRumbleSrc } from '../../utils/rumbleEmbed';
import { useLocalSrc } from '../../hooks/useLocalSrc';
import { usePageSource } from '../../hooks/usePageSource';

export { PLAYER_SANDBOX };

// The media surface itself — the only place an embed is mounted, so playback
// state lives in exactly one node no matter which presentation is on screen.
//
// `fill` = take all the height that's going (full screen), instead of sizing
// from the clip's aspect ratio. The controls bar below stays on screen either
// way — that's the whole reason full screen is ours and not the embed's.
// YouTube only pushes state over postMessage when the embed is built with
// enablejsapi=1 (and an origin, which scopes who it will talk to). These are
// added HERE rather than in the shared source builder so what we store, share
// and hand to /w stays a plain embed URL.
export function withPlaybackChannel(kind, src, tiktokCard = false) {
  // TikTok's player/v1 carries its own autoplay; older saved sources are
  // upgraded from the /embed/v2 card, which could not be controlled.
  // In the Android app TikTok refuses a page on https://localhost, so the frame is
  // truegle.info's relay page instead (utils/tiktokRelay.js).
  if (kind === 'tiktok') {
    const direct = tiktokCard ? tiktokCardSrc(src) : upgradeTikTokSrc(src);
    return tiktokNeedsRelay() ? tiktokRelaySrc(direct, tiktokCard) : direct;
  }
  if (src === 'about:blank') return src; // a Rumble clip still waiting for its real embed
  const sep = src.includes('?') ? '&' : '?';
  if (kind === 'youtube') {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    // playsinline=1: without it iPhone Safari lifts the video out of the page
    // into its native full-screen player the moment it starts, which reads as
    // the player "glitching" and strands our controls behind it. The reels and
    // browse decks already pass it; this was the one embed that did not.
    // mute=1 ONLY ON iOS. iOS Safari refuses audio autoplay inside an iframe, so
    // the clip never starts unless it starts muted (PR #54, 2026-10-20) — and the
    // volume effect in TrueglePlayer unmutes it once it reports playing.
    // That was added for the iPhone and applied to EVERY device, which made every
    // Android and desktop clip start silent and depend on the page unmuting it
    // afterwards (owner, 2026-10-29: "it didn't used to do that"). Elsewhere a
    // tap on the page already allows sound, so the clip loads with sound as it
    // did before. If a browser blocks that anyway, TrueglePlayer notices the clip
    // never started and falls back to muted autoplay.
    return `${src}${sep}autoplay=1&${IS_IOS ? 'mute=1&' : ''}playsinline=1&enablejsapi=1${origin ? `&origin=${encodeURIComponent(origin)}` : ''}`;
  }
  return `${src}${sep}autoplay=1`;
}

/** The same embed, opened `at` seconds in — for a clip moving between a feed card and the player. */
export function openAt(kind, src, at) {
  const s = Math.floor(at || 0);
  if (s < 2) return src;
  if (kind === 'youtube') return `${src}&start=${s}`;
  if (kind === 'vimeo') return `${src}#t=${s}s`;
  return src;
}

// TIKTOK HAS A MINIMUM WIDTH (owner, 2026-11-09: "the video frame seems too
// narrow, as if the rest of the video falls to the left and right of the visible
// area"). TikTok lays its embeds out at no less than 325 CSS px wide. In a small
// box — the popped-out window caps the height, and the card fallback is 9:21, so
// it came out 168px wide — TikTok still drew 325px and we showed only the middle
// slice: both sides and the bottom were cut off. Below that width the frame is now
// laid out at 325px and SCALED DOWN to the box, so the whole thing is visible.
const TIKTOK_MIN_WIDTH = 325;

/** Width of an element, kept current. 0 until measured. */
function useWidth(ref, active) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!active || !el) return undefined;
    setW(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, active]);
  return w;
}

const PlayerScreen = forwardRef(function PlayerScreen({
  source: given, mediaRef, frameRef, onEnded, onError, maxHeight, fill = false, compact = false,
  // TikTok's controllable player could not run (blank, errored) — show the
  // older card player, which draws the video but cannot be commanded.
  tiktokCard = false,
  // TikTok is being refused steadily: no frame at all (see TikTokBlockedPanel) — the
  // box stays, so the layout does not jump, but nothing is requested from TikTok.
  tiktokLinkOut = false,
  // Lock the picture to 9:16 in every state and letterbox anything wider —
  // the feed player is portrait-native. See the note above `ratio`.
  portrait = false,
  // What the current search turned up. With nothing playing, the viewport
  // becomes a swipeable deck of those results instead of a black rectangle.
  browse = null, browseLoading = false,
  browseMore = false, onBrowseMore = null, browseLoadingMore = false, browseQuery = '',
  // The loading animation's two inputs. `onFrameLoad` fires when an iframe has
  // finished loading (the only "started" signal SoundCloud and generic embeds
  // give); `onPlaying` when a native <video>/<audio> is actually producing
  // frames or sound.
  onFrameLoad = null, onPlaying = null,
  // The clip's real width/height once a native <video> knows it, so full
  // screen can lock the phone the right way round; and that ratio coming
  // back in, so the box is shaped by the clip rather than guessed from its URL.
  onAspect = null, aspect = null,
  // The clip is portrait though its source never said so — see utils/clipShape.
  tall = false,
  // Seconds in to open this clip at, and whether the player is paused right now.
  startAt = 0, paused = false,
}, ref) {
  // Idle. An empty black rectangle reads as a player that has never worked.
  // If a search has run, the results themselves fill it — full-size, one flick
  // apart, previewable by holding. Otherwise it's four Truegle creators and
  // their latest uploads: real things to press, and the roster in front of
  // people.
  if (!given) {
    const browsing = browseLoading || (browse && browse.length > 0);
    return (
      <div ref={ref} className={`w-full ${browsing ? '' : 'overflow-y-auto'} ${fill ? 'flex flex-col flex-1 min-h-0' : ''}`}>
        {browsing
          ? <PlayerBrowse rows={browse} loading={browseLoading} compact={compact} fill={fill}
              more={browseMore} onMore={onBrowseMore} loadingMore={browseLoadingMore} browseQuery={browseQuery} />
          : <PlayerStarters compact={compact} />}
      </div>
    );
  }

  // A result that is only a web page: find its player first (hooks/usePageSource).
  const { source, finding, none } = usePageSource(given);
  const { kind, title } = source;
  // Rumble: swap the guessed embed for the real one (utils/rumbleEmbed.js).
  // Below the idle return on purpose: the idle render calls no hooks at all,
  // which is what lets the hooks further down start once a source arrives.
  const rumbleSrc = useRumbleSrc(source);
  // A file the person added from their device: read back out of this browser's own
  // storage (utils/localMedia.js). Never fetched, never reported.
  const loc = useLocalSrc(source.src);
  const [badLocal, setBadLocal] = useState('');
  const src = loc.local ? loc.src : rumbleSrc;
  // A clip put back on screen PAUSED (see endCardRun) must not autoplay itself.
  // Fixed for the clip's life: a src that changed on Play would reload the frame.
  const mountKey = `${source.src}#${source.playToken || 0}`;
  const born = useRef({ key: '' });
  if (born.current.key !== mountKey) born.current = { key: mountKey, paused, startAt };
  const quietStart = born.current.paused;
  const frameSrc = (url) => {
    const u = openAt(kind, withPlaybackChannel(kind, url, tiktokCard), born.current.startAt);
    return quietStart ? u.replace('autoplay=1', 'autoplay=0') : u;
  };
  const localGone = loc.local && (loc.failed || badLocal === source.src);
  // Local files report their own decode failure here instead of through the player's
  // broken-clip beacon, which would otherwise skip the track and tell the server.
  const nativeError = (e) => { if (loc.local) setBadLocal(source.src); else onError?.(e); };
  // EVERY KIND THAT IS AN IFRAME HAS TO BE LISTED HERE. This list is the only
  // thing standing between an embed and the <audio> fallback at the bottom of
  // this component, and that fallback fails SILENTLY-ish: it hands an HTML
  // embed page to an <audio> element, which renders a dead transport and
  // plays nothing.
  //
  // That is exactly what happened to twitter/truthsocial — and to
  // instagram/facebook before they were dropped (see videoEmbed.js). Four
  // kinds were added to getPlayable() without being added here, so every one
  // of them classified as playable, showed a play badge, mounted... an audio
  // element pointed at a web page. Reported as "the inline iframe centered
  // player is not properly firing", and it was not the iframe: there was no
  // iframe. ADD THE KIND HERE IN THE SAME COMMIT AS THE getPlayable() RULE.
  const isVideoIframe = ['youtube', 'vimeo', 'tiktok', 'dailymotion', 'rumble', 'odysee', 'reddit',
    'twitter', 'truthsocial', 'embed'].includes(kind);
  // Post embeds are CARDS, not video players — a tweet or a Truth is text,
  // sized to its own content, with no controls to reach. Same reasoning as
  // the TikTok note below: err tall and lose a band of background rather
  // than err short and clip the post.
  // Reddit too (owner, 2026-12-31): its spoiler / NSFW "View" button sits ~290px
  // down the post, below the bottom of a 16:9 box on a phone.
  const isPostCard = isPost(kind);
  const isSoundcloud = kind === 'soundcloud';
  // Shorts / Reels / TikToks are shot 9:16. Boxing them into a 16:9 frame
  // wastes most of the player and shrinks the clip to a stamp.
  const vertical = !!source.vertical || kind === 'tiktok' || tall;

  // (History: TikTok used to be the /embed/v2 CARD, sized 9:21 for the reason
  // below. Since 2026-10-06 it is the player/v1 embed — just the video and its
  // controls — so it is a plain 9:16 like any other reel.)
  // TIKTOK WAS NOT 9:16, AND THAT IS WHY IT DID NOT FIT.
  //
  // The clip is, but the /embed/v2 iframe is not a video player — it is a card.
  // Below the picture it renders the author row, the caption, the music line and
  // the action rail, and that chrome is part of the document we are handed: it
  // cannot be turned off and it does not scroll. Sized to 9:16 the iframe was
  // roughly a quarter shorter than its own contents, so the bottom of the card
  // was cut off — which is what "not fitting properly in the viewport" was.
  //
  // Measured off the real embed: ~404 wide by ~945 tall, so 9:21 rather than
  // 9:16. An approximation on purpose — the caption is text and re-wraps, so the
  // true height moves with the words. Erring slightly tall costs a thin band of
  // background; erring short costs the controls.
  // ── PORTRAIT NATIVE, LIKE TIKTOK ────────────────────────────────────────
  //
  // The feed player is 9:16 in EVERY state — docked, popped out, full screen.
  // Not "9:16 when the clip is vertical": 9:16 full stop. A widescreen video
  // is letterboxed into it, black band above and below, exactly the way a
  // landscape clip looks on TikTok. The owner's rule, and it is what makes
  // the feed player recognisably not the Tube player rather than the same
  // frame at a different size.
  //
  // Letterboxing is free for an iframe — YouTube and the rest fit their own
  // picture to the box we give them — and for a native <video> it is
  // object-contain, already set below.
  // The older TikTok CARD (the fallback) is a card, not a bare player: author
  // row, caption and action rail are part of the document, so it needs the
  // taller 9:21 box the card was always sized to (measured, see history above).
  const onCard = kind === 'tiktok' && tiktokCard;
  const ratio = onCard ? '9 / 21'
    : portrait ? '9 / 16'
      : isPostCard ? '3 / 4'
        : (vertical ? '9 / 16' : '16 / 9');

  // A 9:16 clip is ~1.78× its width tall — at phone width that is taller than
  // the whole viewport, which pushed the transport row off the bottom of the
  // screen and put the controls out of reach exactly when a reel was playing.
  // The box is capped against the VIEWPORT (svh, so the mobile browser's own
  // chrome counts) and letterboxes: the clip narrows and centres rather than
  // growing past what you can see. The floating window gets a tighter cap
  // still — it sits ON TOP of the page, so a tall one covers the very search
  // bar you popped it out to keep using.
  // --truegle-player-cap is set by whatever is hosting the player when it
  // knows the real room available (the docked slot does); the svh figure is
  // the fallback when nobody has measured.
  //
  // NOTE the popped window ALSO honours the measured cap. It used to
  // short-circuit to a flat 42svh, which is a share of the VIEWPORT — but the
  // floating frame is sized against whatever is left after keeping clear of
  // the page's search bar, which in a landscape phone is much less than that.
  // The picture then overflowed a frame it was supposed to fit inside and
  // pushed the transport row out of the bottom of it.
  // PORTRAIT DOES NOT READ --truegle-player-cap, and that is not an oversight.
  // That variable is the FRAME's measured leftover height, published by
  // MiniPlayer from `frameHeight - chromeHeight`. With a landscape picture
  // that is stable. With a portrait one it is a feedback loop: a 9:16 picture
  // makes the frame taller, which makes the measured chrome bigger, which
  // shrinks the cap, which shrinks the picture… settling on the 100px floor.
  // Measured in a browser, not reasoned about: the corner picture came out
  // 56×100, correct ratio and useless size. A viewport figure has no such
  // loop — it does not depend on the thing it is sizing.
  const cap = portrait
    ? (compact ? 'min(52svh, 60vh)' : 'min(62svh, 72vh)')
    : compact
      ? 'min(42svh, var(--truegle-player-cap, 100svh))'
    // (TikTok no longer needs extra height: the player/v1 embed has no card chrome.)
    : `min(${onCard ? '68svh' : (vertical ? '58svh' : '62svh')}, var(--truegle-player-cap, 100svh))`;
  // FULL SCREEN IS THE ONE PLACE THE BOX IS NORMALLY UNCONSTRAINED — the
  // picture fills the screen and the flex chain does the sizing. A portrait
  // player cannot do that: it has to hold 9:16 against a landscape screen,
  // so it keeps a real box there too, sized by HEIGHT (the scarce dimension
  // in full screen) with the width falling out of the ratio.
  //
  // THIS BOX MUST STAY INSIDE THIS COMPONENT. It was briefly a wrapper div
  // in TrueglePlayer instead, and that broke full screen completely: this
  // component's root is `flex-1 min-h-0`, i.e. it expects to BE the flex
  // item of the fullscreen column. With a plain block div in between, the
  // flex sizing stopped applying, its height resolved to `auto`, and the
  // `h-full` box below resolved against auto to ZERO — a 0px-tall iframe.
  // Playing audio over a black screen, which is exactly what that was.
  // FULL SCREEN FITS THE CLIP'S OWN SHAPE. A landscape screen with a 9:16
  // Short, or a portrait screen with a 16:9 film, used to stretch the iframe
  // edge to edge and leave the platform to letterbox inside it — which also
  // stretched the hit area over black bars. Now the box is the largest one of
  // the clip's ratio that fits the screen, centred (container units against
  // the fill root, which is a size container in full screen).
  const fitRatio = aspect || (onCard ? 9 / 21 : isPostCard ? 3 / 4 : (vertical ? 9 / 16 : 16 / 9));
  const boxStyle = fill
    ? (portrait ? {
      aspectRatio: ratio, height: '100%', width: 'auto', maxWidth: '100%', margin: '0 auto',
    } : {
      aspectRatio: String(fitRatio),
      width: `min(100cqw, calc(100cqh * ${fitRatio.toFixed(4)}))`,
      margin: 'auto',
    })
    : {
      aspectRatio: ratio,
      maxHeight: cap,
      // width:auto lets max-height win and the box shrink sideways rather than
      // overflow — that's what produces the side bars on a reel.
      width: 'auto',
      maxWidth: '100%',
      margin: '0 auto',
    };

  // See TIKTOK_MIN_WIDTH above.
  const boxRef = useRef(null);
  const boxWidth = useWidth(boxRef, kind === 'tiktok');
  const ttScale = kind === 'tiktok' && boxWidth > 0 && boxWidth < TIKTOK_MIN_WIDTH ? boxWidth / TIKTOK_MIN_WIDTH : 1;
  const frameStyle = ttScale < 1 ? {
    width: TIKTOK_MIN_WIDTH, height: `${100 / ttScale}%`, transform: `scale(${ttScale})`, transformOrigin: '0 0',
  } : undefined;

  // No frame means no load event, so say "loaded" ourselves or the spinner stays.
  const linkOnly = none || isLinkOnly(src);
  useEffect(() => { if (linkOnly) onFrameLoad?.(); }, [linkOnly, src]); // eslint-disable-line react-hooks/exhaustive-deps
  const outUrl = none ? source.src : urlFromKey(mediaKey(source)) || source.pageUrl || src;
  let outName = 'the site';
  if (linkOnly) { try { outName = none ? new URL(outUrl).hostname.replace(/^www\./, '') : 'Dailymotion'; } catch { /* keep "the site" */ } }

  return (
    <div
      ref={ref}
      data-player-screen
      data-portrait={portrait ? 'yes' : undefined}
      // Portrait in full screen has to CENTRE its column against a landscape
      // screen, so the root becomes the flex container that does it. Outside
      // full screen the box centres itself with `margin: 0 auto` as before.
      className={`relative w-full bg-black ${fill ? `flex-1 min-h-0${portrait ? ' flex justify-center' : ' flex items-center justify-center'}` : ''}`}
      style={fill && !portrait ? { containerType: 'size' } : undefined}
    >
      {finding ? (
        <div data-finding-player="" className="px-4 py-8 text-center text-xs text-white/50">Looking for a player…</div>
      ) : linkOnly ? (
        <div data-link-only="" className="flex flex-col items-center justify-center gap-3 px-4 py-8 text-center">
          <p className="text-sm text-white/80 line-clamp-2">{title || 'This video'}</p>
          <p className="text-xs text-white/50">
            {none ? 'No player Truegle can use was found on this page.' : 'Dailymotion doesn’t let Truegle play its videos here.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <a href={outUrl} target="_blank" rel="noopener noreferrer nofollow"
              className="rounded-lg bg-cyan-500/20 border border-cyan-400/40 px-4 py-2 text-sm text-cyan-100 hover:bg-cyan-500/30">
              Open on {outName}
            </a>
            <button type="button" onClick={onEnded}
              className="rounded-lg border border-white/25 px-4 py-2 text-sm text-white hover:bg-white/10">Skip</button>
          </div>
        </div>
      ) : isSoundcloud ? (
        <iframe
          // key and ref both matter: the ref is what lets pause, play and the
          // volume control reach this widget at all. It had none, so for
          // SoundCloud the transport's pause button changed state and did
          // nothing to the sound.
          ref={frameRef}
          key={source.playToken ? `${src}#${source.playToken}` : src}
          src={src}
          onLoad={(e) => { e.currentTarget.dataset.loaded = '1'; onFrameLoad?.(); }}
          className="w-full block"
          style={{ height: 166 }}
          title={title || 'SoundCloud player'}
          sandbox={PLAYER_SANDBOX}
          allow="autoplay"
        />
      ) : isVideoIframe ? (
        <div ref={boxRef} className="relative overflow-hidden" style={boxStyle} data-player-box="">
          {!(tiktokLinkOut && kind === 'tiktok') && (
          <iframe
            ref={frameRef}
            key={source.playToken ? `${src}#${source.playToken}` : src}
            src={frameSrc(src)}
            // When the frame finished loading — useEmbedPlayback's silence
            // clock starts here, not at mount, so a slow network is not
            // mistaken for a dead clip.
            onLoad={(e) => { e.currentTarget.dataset.loaded = '1'; onFrameLoad?.(); }}
            className={ttScale < 1 ? 'absolute left-0 top-0' : 'absolute inset-0 w-full h-full'}
            style={frameStyle}
            data-tiktok-scale={kind === 'tiktok' ? ttScale.toFixed(3) : undefined}
            title={title || 'Video player'}
            sandbox={sandboxFor(kind)}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
          )}
        </div>
      ) : localGone ? (
        <div role="alert" data-local-missing="" className="flex flex-col items-center gap-2 px-4 py-6 text-center">
          <p className="text-sm font-semibold text-amber-300">This file is no longer on this device</p>
          <p className="text-xs text-white/60">
            “{title || 'This track'}” was removed, or the browser cleared its saved files. Add it again with the
            paperclip, or skip to the next one.
          </p>
          <button type="button" onClick={onEnded}
            className="mt-1 rounded-lg border border-white/25 px-4 py-1.5 text-xs text-white hover:bg-white/10">Skip</button>
        </div>
      ) : loc.pending ? (
        <div className="px-4 py-6 text-center text-xs text-white/40">Opening your file…</div>
      ) : kind === 'video' ? (
        // object-contain IS the letterbox for a native file: the black bands
        // above and below a widescreen clip in a portrait box come from here.
        <video ref={mediaRef} key={source.playToken ? `${src}#${source.playToken}` : src} src={src} controls autoPlay={!quietStart} playsInline onEnded={onEnded}
          onLoadedMetadata={(e) => { const v = e.currentTarget; if (born.current.startAt > 2) v.currentTime = born.current.startAt; if (v.videoWidth && v.videoHeight) onAspect?.(v.videoWidth / v.videoHeight); }} onError={nativeError} onPlaying={onPlaying}
          style={fill ? undefined : { ...(portrait ? { aspectRatio: ratio, width: '100%', objectFit: 'contain', background: '#000' } : {}), maxHeight: maxHeight ? `min(${maxHeight}px, ${cap})` : cap }}
          className={fill ? 'w-full h-full bg-black object-contain' : 'w-full bg-black'} />
      ) : (
        <div className="flex items-center gap-2 px-3 py-3">
          <Music size={16} className="text-white/40 shrink-0" />
          <audio ref={mediaRef} key={source.playToken ? `${src}#${source.playToken}` : src} src={src} controls autoPlay onEnded={onEnded} onError={nativeError} onPlaying={onPlaying} className="w-full" />
        </div>
      )}

      {/* Our mark over our viewer — never burned into the creator's video,
          which we neither hold nor have the right to re-encode. */}
      <TruegleWatermark />
    </div>
  );
});

export default PlayerScreen;
