import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import MiniPlayer from '../components/ui/MiniPlayer';
import { usePlayer } from '../context/PlayerContext';
import { parsePlayerParams } from '../utils/playerLink';
import { setPlayerQuery } from '../utils/playerQueryStore';

// THE PLAYER ON ITS OWN, for a pop-out box on a static page (the /trending posts
// frame this, see public/trending/player.js). Same player, same links as /tube:
//   /embed/player?u=<source url>&t=<title>   plays (repeat for a run)
//   /embed/player?q=<words>                  searches inside the player
// No ShareGate: the tap that opened the box was a tap on our own page.
export default function EmbedPlayer() {
  const { search } = useLocation();
  const { startFeed, setPlayMode, setMinimized, setPoppedOut, poppedOut } = usePlayer();

  // this window is the pop-out: the player stays docked in it rather than floating inside it
  useEffect(() => { if (poppedOut) setPoppedOut(false); }, [poppedOut, setPoppedOut]);

  useEffect(() => {
    const { sources } = parsePlayerParams(search);
    const q = (new URLSearchParams(search).get('q') || '').trim().slice(0, 100);
    setMinimized(false);
    if (sources.length) {
      setPlayMode('auto');
      startFeed(sources);
    } else if (q) {
      setPlayerQuery(q, 'all', 'all');
    }
  }, [search, startFeed, setPlayMode, setMinimized]);

  return (
    <div id="main-content" className="relative min-h-screen w-full bg-black">
      {/* The app sizes the player to the room left in the window, but here the window is sized to the player, so
          those limits would shrink both in a loop: give the picture a fixed one and drop the frame's. */}
      <style>{'[data-mini] [aria-label="Pop out the player"] { display: none !important; } [data-player-box] { max-height: 340px !important; } [data-player-browse] { height: 280px !important; } [data-mini], [data-mini] > div { max-height: none !important; }'}</style>
      <div data-player-slot aria-hidden="true" style={{ height: 'var(--truegle-player-h, 260px)' }} />
      <MiniPlayer />
    </div>
  );
}
