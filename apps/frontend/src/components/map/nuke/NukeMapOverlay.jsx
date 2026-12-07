import { lazy, Suspense, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { nuke } from './nukeStore';

const MapViewWrapper = lazy(() => import('../MapViewWrapper'));

// The full-screen map the survival guide opens: the same Truegle map as everywhere else
// (so it is the OFFLINE map too: tiles already viewed, the world overview, and the rings,
// which are drawn on the map and need no network), with the nuke-radius layer already on.
// Ground zero starts at the reader's own position, so the first thing they see is "here".
//
// Above the guide (z 100000). Its way out is the map's own rail "Close" (or Escape), which
// returns to the guide.
export default function NukeMapOverlay({ onClose }) {
  // On while this screen is open, and OFF again when it closes: a blast zone should only be on
  // a map somebody asked for it on.
  useEffect(() => { nuke.startFresh(); return () => nuke.turnOff(); }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[100002] bg-black" data-nuke-overlay="">
      <Suspense fallback={<div className="absolute inset-0 flex items-center justify-center text-white/50 text-sm">Opening the map…</div>}>
        {/* The map card is a fixed 600 px by design; here it should fill the screen. */}
        <MapViewWrapper
          isOpen onClose={onClose} popOutStorageKey="truegle_nuke_map_popped"
          className="h-full [&>div:first-child]:!h-full [&>div:first-child]:!rounded-none [&>div:first-child]:!border-0"
        />
      </Suspense>
    </div>,
    document.body,
  );
}
