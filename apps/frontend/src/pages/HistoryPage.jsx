import { HistoryTab } from '../components/player/PlayerLibrary';
import { useWatchHistory, clearWatchHistory } from '../utils/watchHistory';

// Watch history on its own page, reachable from the menu everywhere. It also
// lives in the player's list, but that list is only on screen on Tube or with
// the player popped out.
export default function HistoryPage() {
  const count = useWatchHistory().length;
  return (
    <main className="min-h-screen bg-[#0a0a12] px-3 pt-36 pb-40">
      <div className="mx-auto max-w-xl">
        <div className="flex items-center justify-between px-2 pb-3">
          <h1 className="text-lg font-semibold text-white">Watch history</h1>
          {count > 0 && (
            <button type="button" onClick={clearWatchHistory}
              className="px-3 h-8 rounded-lg border border-white/20 text-xs text-white/60 hover:text-white">
              Clear
            </button>
          )}
        </div>
        <p className="px-2 pb-3 text-xs text-white/40">Saved on this device only.</p>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] py-1">
          <HistoryTab rowH="py-2" maxH="" />
        </div>
      </div>
    </main>
  );
}