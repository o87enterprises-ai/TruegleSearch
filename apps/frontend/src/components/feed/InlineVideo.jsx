import { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { useEmbedPlayback } from '../../hooks/useEmbedPlayback';
import { useRumbleSrc } from '../../utils/rumbleEmbed';
import { isLinkOnly } from '../../utils/videoEmbed';
import { sandboxFor } from '../player/playerSandbox';
import { withPlaybackChannel } from '../player/PlayerScreen';

// The video that plays INSIDE a feed card (owner, 2026-12-30: "opens the video
// directly in line in the feed, just like Facebook or Instagram... does not pop
// out a player"). FeedList mounts at most one of these — the centred card's.
//
// IT STARTS MUTED because browsers refuse to autoplay with sound. Turning sound
// on is remembered for the rest of the visit, so the next card starts with it.
let soundWanted = false;
export const wantSound = () => { soundWanted = true; };

/** Can this source play inside a card? */
export const playsInline = (source) => !!source && !isLinkOnly(source.src);

// The kinds whose mute we can reach from outside the frame.
const HAS_SOUND_BUTTON = ['youtube', 'vimeo', 'tiktok', 'video'];

export default function InlineVideo({ source, title }) {
  const { kind } = source;
  const frameRef = useRef(null);
  const videoRef = useRef(null);
  const [sound, setSound] = useState(soundWanted);
  const [dead, setDead] = useState(false);
  const rumbleSrc = useRumbleSrc(source);
  const { setVolume, command, started, tiktokFallback } = useEmbedPlayback({
    frameRef, source, onUnplayable: () => setDead(true),
  });

  // A tap on this card while it is already the playing one.
  useEffect(() => { if (soundWanted && !sound) setSound(true); });

  useEffect(() => {
    if (kind === 'video') {
      if (videoRef.current) videoRef.current.muted = !sound;
      return;
    }
    setVolume(sound ? 1 : 0);
    if (sound && started) command('play');
  }, [kind, sound, started, setVolume, command]);

  const toggleSound = useCallback((e) => {
    e.stopPropagation();
    soundWanted = !sound;
    setSound(!sound);
  }, [sound]);

  if (dead) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-black text-xs text-white/60 px-4 text-center">
        This video will not play here. Use Open link below.
      </div>
    );
  }

  let src = withPlaybackChannel(kind, kind === 'rumble' ? rumbleSrc : source.src, tiktokFallback);
  if (kind === 'youtube') src += '&mute=1&rel=0';
  if (kind === 'vimeo') src += '&muted=1&playsinline=1';

  return (
    <div className="absolute inset-0 bg-black" data-feed-inline={kind} onClick={(e) => e.stopPropagation()}>
      {kind === 'video' && (
        <video ref={videoRef} src={source.src} poster={source.poster || undefined} autoPlay muted loop playsInline controls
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
          sandbox={sandboxFor(kind)}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      )}
      {HAS_SOUND_BUTTON.includes(kind) && (
        <button
          type="button"
          data-feed-inline-sound={sound ? 'on' : 'off'}
          aria-label={sound ? 'Mute' : 'Unmute'}
          onClick={toggleSound}
          className="absolute bottom-14 right-2 flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1.5 text-[11px] text-white"
        >
          {sound ? <Volume2 size={14} /> : <><VolumeX size={14} /> Tap for sound</>}
        </button>
      )}
    </div>
  );
}
