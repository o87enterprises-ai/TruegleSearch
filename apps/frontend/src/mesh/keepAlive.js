// Bridge to the native TruegleKeepAlive plugin (Android app only): a foreground service that keeps
// Nearby location sharing running with the screen off, and owns the GPS while it does (the
// WebView stops delivering geolocation when hidden). On web / older builds it reports
// "unavailable" and beacon.js falls back to navigator.geolocation + a screen wake lock.
// See openspec/changes/add-nearby-location-beacons.
import { useEffect, useState } from 'react';

const plugin = () => (typeof window !== 'undefined' ? window.Capacitor?.Plugins?.TruegleKeepAlive : undefined);

export function keepAliveAvailable() {
  try { return !!window.Capacitor?.isNativePlatform?.() && !!plugin(); } catch { return false; }
}

export const keepAliveStatus = () => plugin().status();
export const requestBatteryExemption = () => plugin().requestBattery();

/**
 * A geolocation-shaped adapter (getCurrentPosition / watchPosition / clearWatch) backed by the
 * service. Watching starts the service (asking for location + notification permission the first
 * time) and stopping the last watch stops it. `replay()` feeds in fixes the page missed while the
 * screen was off, with their real timestamps, so the trail has no gap.
 * `onStop(cb)`: the person tapped "Stop sharing" in the notification.
 */
export function nativeGeo() {
  const watchers = new Map();
  let nextId = 1;
  let lastT = 0;
  let subFix = null;
  let subStop = null;

  const pos = (f) => ({ coords: { latitude: f.lat, longitude: f.lng, accuracy: f.acc }, timestamp: f.t });
  const emit = (f) => {
    if (!f || f.t <= lastT) return;
    lastT = f.t;
    watchers.forEach((w) => w.ok(pos(f)));
  };
  const fail = (e) => watchers.forEach((w) => w.err?.({ code: /location|permission/i.test(String(e?.message || e)) ? 1 : 2 }));
  const replay = async () => {
    try { (await plugin().fixes({ since: lastT })).fixes.forEach(emit); } catch { /* service not running */ }
  };

  return {
    replay,
    // Promise.resolve: on a native plugin addListener can return a bare handle, not a Promise.
    onStop(cb) { subStop?.remove(); Promise.resolve(plugin().addListener('stop', cb)).then((h) => { subStop = h; }).catch(() => {}); },
    watchPosition(ok, err) {
      const id = nextId;
      nextId += 1;
      watchers.set(id, { ok, err });
      plugin().start()
        .then(async () => { if (!subFix) subFix = await plugin().addListener('fix', emit); await replay(); })
        .catch(fail);
      return id;
    },
    clearWatch(id) {
      watchers.delete(id);
      if (watchers.size) return;
      subFix?.remove(); subFix = null;
      plugin().stop().catch(() => {});
    },
    // The newest fix the service has; none yet means "still waiting for GPS".
    getCurrentPosition(ok, err) {
      plugin().fixes({ since: 0 })
        .then(({ fixes }) => (fixes.length ? ok(pos(fixes[fixes.length - 1])) : err?.({ code: 2 })))
        .catch(() => err?.({ code: 2 }));
    },
  };
}

/** Service state for the panel: { running, ignoringBattery, notifications } or null off Android. */
export function useKeepAliveStatus(poll = 5000) {
  const [s, setS] = useState(null);
  useEffect(() => {
    if (!keepAliveAvailable()) return undefined;
    let off = false;
    const load = () => keepAliveStatus().then((v) => { if (!off) setS(v); }).catch(() => {});
    load();
    const id = setInterval(load, poll);
    const vis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', vis);
    return () => { off = true; clearInterval(id); document.removeEventListener('visibilitychange', vis); };
  }, [poll]);
  return s;
}
