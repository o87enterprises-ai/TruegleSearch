// The app's one beacon engine, wired to the Bluetooth plugin and the phone's GPS. It lives
// outside any page so positions keep arriving while you are on the map.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { createBeacon } from './beacon';
import { meshAvailable, meshStatus, meshSendChunks, meshOn } from './native';
import { keepAliveAvailable, nativeGeo } from './keepAlive';

let lock = null;
// Sharing only runs while the app is open, so keep the screen from sleeping while it is on.
const keepAwake = async (on) => {
  try {
    if (on) lock = await navigator.wakeLock?.request('screen');
    else { await lock?.release(); lock = null; }
  } catch { /* not supported */ }
};

// In the Android app a foreground service keeps sharing alive with the screen off and owns the
// GPS (see keepAlive.js); there the screen wake lock is not needed. Elsewhere fall back to the
// page's own geolocation plus a screen wake lock (older builds, and tests).
const native = keepAliveAvailable();
const geo = native ? nativeGeo() : (typeof navigator !== 'undefined' ? navigator.geolocation : null);

export const beacon = createBeacon({
  send: meshSendChunks,
  getFp: () => meshStatus().then((s) => s.fingerprint),
  storage: typeof localStorage !== 'undefined' ? localStorage : { getItem: () => null, setItem: () => {} },
  geo,
  onActive: native ? () => {} : keepAwake,
});

let started = false;
export function initBeacon() {
  if (started || !meshAvailable()) return;
  started = true;
  meshOn('peer', (p) => beacon.seen(p.peer));
  meshOn('data', (d) => beacon.receive(d.bytes));
  if (native) {
    geo.onStop(() => beacon.stopAll()); // "Stop sharing" in the notification
    // Back on screen: take the fixes the service buffered while the page was asleep, and catch up.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') geo.replay().then(() => beacon.tick());
    });
  }
  setInterval(() => beacon.tick(), 10000);
  beacon.tick();
}

/** Engine state, re-rendering on change and every 15 s so "4 min ago" stays honest. */
export default function useBeacon() {
  useSyncExternalStore(beacon.subscribe, beacon.version, beacon.version);
  const [, setTick] = useState(0);
  useEffect(() => { const id = setInterval(() => setTick((n) => n + 1), 15000); return () => clearInterval(id); }, []);
  return beacon.state();
}
