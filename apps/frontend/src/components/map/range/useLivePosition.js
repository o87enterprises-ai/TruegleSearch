import { useEffect, useState } from 'react';

/**
 * The phone's GPS position, live. GPS is a satellite receiver: it needs NO internet. (An
 * indoor or first-start fix can be slow or missing — go outside, give it a minute.) Starts a
 * watch only while `enabled`; stops it when off. Nothing is stored or sent. `seed` is a fix
 * the map already has, used until the first reading.
 */
export default function useLivePosition(enabled, seed) {
  const [pos, setPos] = useState(seed ? { ...seed, acc: null } : null);
  const [err, setErr] = useState('');
  useEffect(() => { if (seed && !pos) setPos({ ...seed, acc: null }); }, [seed?.lat, seed?.lng]);
  useEffect(() => {
    if (!enabled) return undefined;
    if (!navigator.geolocation) { setErr('This device has no location sensor.'); return undefined; }
    const id = navigator.geolocation.watchPosition(
      (p) => { setErr(''); setPos({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }); },
      (e) => setErr(e.code === 1 ? 'Location is blocked. Allow it in your phone or browser settings.' : 'Waiting for a GPS fix… go outside or near a window.'),
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 60000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [enabled]);
  return { pos, err };
}
