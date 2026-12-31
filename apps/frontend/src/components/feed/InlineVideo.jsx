import { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Pause, Play, ThumbsDown, ThumbsUp, Volume2, VolumeX } from 'lucide-react';
import { useEmbedPlayback } from '../../hooks/useEmbedPlayback';
import { useRumbleSrc } from '../../utils/rumbleEmbed';
import { isLinkOnly } from '../../utils/videoEmbed';
import { sandboxFor } from '../player/playerSandbox';
import { openAt, withPlaybackChannel } from '../player/PlayerScreen';
import { rate, useRating } from '../../utils/taste';

// The video that plays INSIDE a feed card (owner, 2026-12-30: "opens the video
// directly in line in the feed, just like Facebook or Instagram... does not pop
// out a player"). FeedList mounts at most one of these — the centred card's.
//
// THE PICTURE IS OURS TO TAP (owner, 2026-12-31: "always keep users on our
// platform"). A bare embed answers a tap with its own links, so a paused YouTube
// clip opened YouTube, and its own full screen cannot swipe to the next post. Our
// layer covers it: a tap opens this clip in Truegle's full-screen player where it
// had got to (`onFull`), and the bar under it carries the everyday controls.
// EXCEPT where the platform has to be tapped itself: a post, a player we cannot
// work from outside, or a clip that will not start because it is asking something.
// There the cover is off, the sandbox still stops a video from opening its own
// site, and the bar's button is the way to full screen.
//
// IT STARTS MUTED because browsers refuse to autoplay with sound. Turning sound
// on is remembered for the rest of the visit, so the next card starts with it.
let soundWanted = false;
export const wantSound = () => { soundWanted = true; };

/** Can this source play inside a card? */
export const playsInline = (source) => !!source && !isLinkOnly(source.src);

// The kinds whose mute (and pause) we can reach from outside the frame.
const COMMANDABLE = ['youtube', 'vimeo', 'tiktok', 'video'];
const BTN = 'pointer-events-auto flex items-center justify-center gap-1 h-9 min-w-9 px-2 rounded-full bg-black/65 text-white text-[11px]';

export default function InlineVideo({ source, title, onFull, resume = null }) {
  const { kind } = source;
  const frameRef = useRef(null);
  const videoRef = useRef(null);
  const [sound, setSound] = useState(soundWanted);
  const [dead, setDead] = useState(false);
  // Read once: where to pick up from, for a clip just back from full screen.
  const [from] = useState(() => ({ at: resume?.at || 0, paused: !!resume?.paused }));
  const [stopped, setStopped] = useState(from.paused);
  const stoppedRef = useRef(stopped);
  stoppedRef.current = stopped;
  const rating = useRating(source);
  const rumbleSrc = useRumbleSrc(source);
  const { setVolume, command, started, heard, tiktokFallback, time, duration } = useEmbedPlayback({
    frameRef, source, onUnplayable: () => setDead(true), onEnded: () => setStopped(true),
  });

  // A tap on this card while it is already the playing one.
  useEffect(() => { if (soundWanted && !sound) setSound(true); });

  useEffect(() => {
    if (kind === 'video') {
      if (videoRef.current) videoRef.current.muted = !sound;
      return;
    }
    setVolume(sound ? 1 : 0);
    if (sound && started && !stoppedRef.current) command('play');
  }, [kind, sound, started, setVolume, command]);

  const toggleSound = useCallback(() => {
    soundWanted = !sound;
    setSound(!sound);
  }, [sound]);

  // Not started counts as paused: a phone that refused to autoplay shows Play.
  const idle = stopped || (kind !== 'video' && !started);
  const togglePlay = () => {
    const v = videoRef.current;
    if (v) { if (idle) v.play().catch(() => {}); else v.pause(); return; } // its own events say so
    command(idle ? 'play' : 'pause');
    setStopped(!idle);
  };

  // Up, told to play, and still not playing after a while: let taps reach it.
  const waiting = heard && !started && !stopped;
  const [stalled, setStalled] = useState(false);
  useEffect(() => {
    if (!waiting) { setStalled(false); return undefined; }
    const t = setTimeout(() => setStalled(true), 5000);
    return () => clearTimeout(t);
  }, [waiting]);

  const openFull = () => {
    const v = videoRef.current;
    const at = v ? v.currentTime : time;
    const end = v ? v.duration : duration;
    onFull?.(end && at > end - 3 ? 0 : at); // a finished clip starts over
  };

  if (dead) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-black text-xs text-white/60 px-4 text-center">
        This video will not play here. Use Open link below.
      </div>
    );
  }

  let src = withPlaybackChannel(kind, kind === 'rumble' ? rumbleSrc : source.src, tiktokFallback);
  if (kind === 'youtube') src += '&mute=1&rel=0&controls=0';
  if (kind === 'vimeo') src += '&muted=1&playsinline=1';
  if (from.paused) src = src.replace('autoplay=1', 'autoplay=0');
  src = openAt(kind, src, from.at);
  const canCommand = COMMANDABLE.includes(kind) && !(kind === 'tiktok' && tiktokFallback);

  return (
    <div className="absolute inset-0 bg-black" data-feed-inline={kind} onClick={(e) => e.stopPropagation()}>
      {kind === 'video' && (
        <video ref={videoRef} src={source.src} poster={source.poster || undefined} autoPlay={!from.paused} muted loop playsInline
          onPlay={() => setStopped(false)} onPause={() => setStopped(true)}
          onLoadedMetadata={(e) => { if (from.at > 2) e.currentTarget.currentTime = from.at; }}
          className="w-full h-full object-contain" />
      )}
      {kind === 'audio' && (
        <div className="w-full h-full flex items-center px-3"><audio src={source.src} controls className="w-full" /></div>
      )}
      {kind !== 'video' && kind !== 'audio' && (
        <iframe
          ref={frameRef}
          src={src}
          onLoad={(e) => { e.currentTarget.dataset.loaded = '1'; }}
          title={title || 'Video'}
          className="w-full h-full"
          style={{ border: 0 }}
          tabIndex={-1}
          sandbox={sandboxFor(kind)}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        />
      )}
      {canCommand && !stalled && (
        <button type="button" data-feed-inline-open="" aria-label="Open full screen" onClick={openFull}
          className="absolute inset-0 w-full h-full cursor-pointer" style={{ background: 'transparent' }} />
      )}
      <div className="absolute inset-x-2 bottom-2 flex items-center gap-1.5 pointer-events-none">
        {canCommand && (
          <button type="button" data-feed-inline-play={idle ? 'paused' : 'playing'} aria-label={idle ? 'Play' : 'Pause'} onClick={togglePlay} className={BTN}>
            {idle ? <Play size={16} fill="currentColor" /> : <Pause size={16} fill="currentColor" />}
          </button>
        )}
        {canCommand && (
          <button type="button" data-feed-inline-sound={sound ? 'on' : 'off'} aria-label={sound ? 'Mute' : 'Unmute'} onClick={toggleSound} className={BTN}>
            {sound ? <Volume2 size={16} /> : <><VolumeX size={16} /> Tap for sound</>}
          </button>
        )}
        <span className="flex-1" />
        <button type="button" data-feed-inline-rate="up" aria-label="Like — more like this" aria-pressed={rating === 1}
          onClick={() => rate(source, 1)} className={`${BTN} ${rating === 1 ? 'text-green-400' : ''}`}>
          <ThumbsUp size={16} />
        </button>
        <button type="button" data-feed-inline-rate="down" aria-label="Dislike — less like this" aria-pressed={rating === -1}
          onClick={() => rate(source, -1)} className={`${BTN} ${rating === -1 ? 'text-rose-400' : ''}`}>
          <ThumbsDown size={16} />
        </button>
        {kind !== 'audio' && (
          <button type="button" data-feed-inline-full="" aria-label="Full screen" onClick={openFull} className={BTN}>
            <Maximize2 size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
