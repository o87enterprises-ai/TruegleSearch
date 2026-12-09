import { lazy, Suspense, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BookOpen, Gamepad2, Joystick, Map as MapIcon, ListMusic, WifiOff, ArrowLeft, X, Paperclip, Radio, Swords, Radiation, Compass as CompassIcon } from 'lucide-react';
import Compass from '../components/compass/Compass';
import { nuke } from '../components/map/nuke/nukeStore';
import { meshAvailable } from '../mesh/native';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePlaylists } from '../utils/playlists';
import { GUIDE_NAME, GUIDE_PATH } from '../utils/guideAccess';
import PlayerFiles from '../components/player/PlayerFiles';
import OfflineMiniPlayer from '../components/player/OfflineMiniPlayer';
import { shareList } from '../utils/profileShare';
import TruegleLogo from '../components/ui/TruegleLogo';
import ApkDownload from '../components/ui/ApkDownload';
import IosDownload from '../components/ui/IosDownload';

const TrailGame = lazy(() => import('../components/TrailGame'));
const GamesPanel = lazy(() => import('../components/games/GamesPanel'));
const MapViewWrapper = lazy(() => import('../components/map/MapViewWrapper'));

// /offline — everything that works with no connection, in one place. Also where the app
// lands automatically when the network drops (see App.jsx). Needs nothing from the backend:
// the guide and games run from cached code, the map from tiles already viewed, and the lists
// from this browser's own storage.
export default function OfflineHub() {
  const online = useOnlineStatus();
  const navigate = useNavigate();
  const lists = usePlaylists();
  const [params] = useSearchParams();
  // ?view=map is the "Open map" link on /nearby.
  const [view, setView] = useState(params.get('view') === 'map' ? 'map' : null); // null | trail | games | map | lists

  const Card = ({ icon: Icon, title, text, onClick, tone = 'text-cyan-300' }) => (
    <button type="button" onClick={onClick}
      className="text-left rounded-xl border border-white/10 bg-white/[0.04] hover:border-white/30 p-4 transition-colors">
      <Icon size={22} className={tone} />
      <div className="mt-2 text-sm font-semibold text-white">{title}</div>
      <div className="text-[12px] text-white/55 mt-0.5">{text}</div>
    </button>
  );

  const back = (
    <button type="button" onClick={() => setView(null)}
      className="mb-3 inline-flex items-center gap-1.5 text-xs text-white/60 hover:text-white">
      <ArrowLeft size={14} /> Offline home
    </button>
  );
  const fallback = <div className="rounded-lg border border-white/10 aspect-[16/9]" />;
  // Closing the map also switches the nuke-radius layer off, so it never lingers on the next one.
  const closeMap = () => { nuke.turnOff(); setView(null); };

  return (
    <div className="min-h-screen bg-black text-white px-4 pt-16 pb-12">
      <div className="max-w-3xl mx-auto">
        {/* The Truegle mark on every offline screen, and the way back home. */}
        {view !== 'map' && (
          <Link to="/" aria-label="Truegle — home" className="flex justify-center mb-4">
            <TruegleLogo size={view === null ? 'large' : 'medium'} animated />
          </Link>
        )}
        {view && view !== 'map' ? back : null}

        {view === null && (
          <>
            <div className="flex items-center gap-2 mb-1">
              <WifiOff size={18} className={online ? 'text-white/30' : 'text-amber-300'} />
              <h1 className="text-lg font-bold">{online ? 'Works offline' : 'You’re offline'}</h1>
            </div>
            <p className="text-xs text-white/50 mb-5">
              Saved on this device only. Search, chat and live feeds need a connection; these don’t.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Card icon={BookOpen} tone="text-emerald-300" title={GUIDE_NAME}
                text="The free survival guide — unlocked once, yours for good."
                onClick={() => navigate(GUIDE_PATH)} />
              <Card icon={Gamepad2} title="Trail" text="The 500-mile survival run." onClick={() => setView('trail')} />
              <Card icon={Joystick} tone="text-violet-300" title="Game Boy games"
                text="Free homebrew games, touch or keyboard." onClick={() => setView('games')} />
              <Card icon={Swords} tone="text-red-300" title="Arcade"
                text="Freedoom, a free Doom-style shooter." onClick={() => navigate('/arcade')} />
              <Card icon={MapIcon} tone="text-sky-300" title="Map"
                text="Places you’ve already looked at, and a world overview." onClick={() => setView('map')} />
              <Card icon={Radiation} tone="text-red-300" title="Nuclear blast map"
                text="See the blast, burn and fallout zones on the map, and what to do."
                onClick={() => { nuke.startFresh(); setView('map'); }} />
              <Card icon={CompassIcon} tone="text-cyan-300" title="Compass"
                text="True (geographic) north, with no connection." onClick={() => setView('compass')} />
              <Card icon={Paperclip} tone="text-lime-300" title="My files"
                text="Offline music player: audio and video you added or saved. Plays with no connection."
                onClick={() => setView('files')} />
              {meshAvailable() && (
                <Card icon={Radio} tone="text-orange-300" title="Nearby"
                  text="Message phones around you over Bluetooth. No internet." onClick={() => navigate('/nearby')} />
              )}
              <Card icon={ListMusic} tone="text-pink-300" title="Saved lists"
                text={lists.length ? `${lists.length} saved on this device.` : 'None saved yet.'}
                onClick={() => setView('lists')} />
            </div>
            <ApkDownload className="mt-6" />
            <IosDownload className="mt-6" />
            <Link to="/" className="inline-block mt-6 text-xs text-white/40 hover:text-white/70">
              {online ? 'Back to Truegle' : 'Try Truegle again'}
            </Link>
          </>
        )}

        <Suspense fallback={fallback}>
          {view === 'trail' && <TrailGame embedded onClose={() => setView(null)} onFound={() => navigate(GUIDE_PATH)} />}
          {view === 'games' && <GamesPanel onClose={() => setView(null)} />}
          {view === 'map' && (
            // Full screen, above the clock + Lite mode chip (z-9997) so they don't sit on
            // the map, with a close button that always sits on top of everything.
            <div className="fixed inset-0 z-[9999] bg-black">
              <MapViewWrapper isOpen onClose={closeMap} canPopOut={false} popOutStorageKey="truegle_offline_map_popped" />
              <button type="button" onClick={closeMap} aria-label="Close the map"
                className="fixed top-3 left-16 z-[100001] flex items-center gap-1.5 rounded-full bg-black/80 border border-white/20 px-3 py-2 text-sm font-semibold text-white hover:bg-white/10">
                <X size={16} /> Close
              </button>
            </div>
          )}
        </Suspense>

        {view === 'compass' && <Compass />}

        {view === 'files' && (
          <div className="space-y-3">
            <OfflineMiniPlayer />
            <div className="rounded-xl border border-white/10 bg-white/[0.04]"><PlayerFiles /></div>
          </div>
        )}

        {view === 'lists' && (
          <div className="space-y-3">
            {lists.length === 0 && <p className="text-sm text-white/50">No saved lists yet. Lists you save while online show up here.</p>}
            {lists.map((p) => (
              <div key={p.id} className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold">{p.name} <span className="text-white/40 font-normal">· {p.items.length}</span></div>
                  <button type="button" onClick={() => shareList(p.id, p.name).catch(() => {})}
                    className="rounded-full border border-white/20 px-3 py-1 text-xs hover:bg-white/10">Share</button>
                </div>
                <ul className="mt-2 space-y-1 text-[12px] text-white/60">
                  {p.items.slice(0, 50).map((it, i) => <li key={it.key || i} className="truncate">{it.title || it.src}</li>)}
                </ul>
              </div>
            ))}
            <p className="text-[11px] text-white/35">Videos stream, so they play again once you’re back online.</p>
          </div>
        )}
      </div>
    </div>
  );
}
