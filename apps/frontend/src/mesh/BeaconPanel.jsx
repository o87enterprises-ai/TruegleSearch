import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import useBeacon, { beacon } from './useBeacon';
import { ago, away } from './describe';
import { useKeepAliveStatus, requestBatteryExemption } from './keepAlive';

const btn = 'rounded-full border border-white/20 px-3 py-1 text-xs hover:bg-white/10';

// "Find each other": pair, share my location for a while, and see where the others were last.
// `people` is Nearby's device list: [{ fp, label, near }].
export default function BeaconPanel({ people, on }) {
  const { pairs, pending, mine, error } = useBeacon();
  const keep = useKeepAliveStatus(); // null off Android / on older builds
  const [failed, setFailed] = useState('');
  const run = (p) => { setFailed(''); p.catch((e) => setFailed(String(e?.message || e))); };
  const me = mine[mine.length - 1];

  // Opens the phone's own text app with the position filled in. Works on cell signal without data.
  const textLocation = () => navigator.geolocation?.getCurrentPosition(
    ({ coords }) => {
      const at = `${coords.latitude.toFixed(5)},${coords.longitude.toFixed(5)}`;
      window.location.href = `sms:?body=${encodeURIComponent(`I'm here: ${at} (within ${Math.round(coords.accuracy)} m)`)}`;
    },
    () => setFailed('No GPS fix yet. Go outside or near a window.'),
    { enableHighAccuracy: true, timeout: 30000 },
  );

  const known = new Set(people.map((p) => p.fp));
  const rows = [...people, ...Object.keys(pairs).filter((fp) => !known.has(fp)).map((fp) => ({ fp, label: fp.slice(0, 8), near: false }))];

  return (
    <section data-beacon-panel aria-label="Find each other" className="rounded-xl border border-white/10 bg-white/[0.04] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold"><MapPin size={14} className="text-orange-300" /> Find each other</h2>
        <Link to="/offline?view=map" className={btn}>Open map</Link>
      </div>
      {!on && <p className="text-xs text-amber-300">Turn Nearby on to pair or to send and receive locations.</p>}
      {(failed || error) && <p className="text-xs text-red-300" role="alert">{failed || error}</p>}

      {rows.map(({ fp, label, near }) => {
        const pair = pairs[fp];
        const req = pending[fp];
        const last = pair?.trail[pair.trail.length - 1];
        const sharing = pair?.until > Date.now();
        if (!pair && !req && !near) return null;
        return (
          <div key={fp} className="rounded-lg border border-white/10 p-3 space-y-2">
            <div className="text-sm font-semibold">{label} <span className="text-white/40 font-normal text-xs">{near ? 'in range' : 'out of range'}</span></div>
            {pair && (
              <p className="text-xs text-white/60">
                {last ? <>Last known: {ago(last[0])}{away(me, last) && ` · ${away(me, last)}`} · {last[1].toFixed(5)}, {last[2].toFixed(5)}</> : 'No location received from them yet.'}
              </p>
            )}
            {req?.stage === 'request' && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                Wants to pair.
                <button type="button" className={btn} onClick={() => run(beacon.accept(fp))}>Accept</button>
                <button type="button" className={btn} onClick={() => beacon.cancel(fp)}>Ignore</button>
              </div>
            )}
            {req?.stage === 'waiting' && (
              <div className="flex items-center gap-2 text-xs text-white/60">
                Waiting for their phone…
                <button type="button" className={btn} onClick={() => beacon.cancel(fp)}>Cancel</button>
              </div>
            )}
            {req?.stage === 'code' && (
              <div className="space-y-2 text-xs">
                <div>Check that both phones show this code:</div>
                <div className="font-mono text-2xl tracking-widest">{req.code}</div>
                <div className="flex gap-2">
                  <button type="button" className={btn} onClick={() => beacon.confirm(fp)}>It matches</button>
                  <button type="button" className={btn} onClick={() => beacon.cancel(fp)}>It doesn’t</button>
                </div>
              </div>
            )}
            {!req && (
              <div className="flex flex-wrap items-center gap-2">
                {!pair && <button type="button" className={btn} disabled={!on} onClick={() => run(beacon.invite(fp))}>Pair</button>}
                {pair && (sharing ? (
                  <>
                    <span className="text-xs text-emerald-300">Sharing my location for {Math.ceil((pair.until - Date.now()) / 3600000)} h or less</span>
                    <button type="button" className={btn} onClick={() => beacon.share(fp, 0)}>Stop</button>
                  </>
                ) : (
                  <>
                    <span className="text-xs text-white/50">Share my location:</span>
                    {[1, 8, 24].map((h) => <button key={h} type="button" className={btn} onClick={() => beacon.share(fp, h)}>{h} h</button>)}
                  </>
                ))}
                {last && <Link to={`/offline?view=map&friend=${fp}`} className={btn}>Show on map</Link>}
                {pair && <button type="button" className={`${btn} text-white/50`} onClick={() => beacon.unpair(fp)}>Unpair</button>}
              </div>
            )}
          </div>
        );
      })}

      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={textLocation}>Send my location by text</button>
        <button type="button" className={btn} onClick={beacon.clearTrails}>Clear all trails</button>
      </div>
      {keep && (
        <div data-keepalive="" className="rounded-lg border border-white/10 p-3 space-y-1.5 text-xs">
          <p className={keep.running ? 'text-emerald-300' : 'text-white/60'}>
            {keep.running ? 'Running with the screen off. You will see “Truegle Nearby is on” in your notifications.' : 'While you share, Truegle keeps running with the screen off and shows a notification with a Stop button.'}
          </p>
          {!keep.ignoringBattery && (
            <div className="flex flex-wrap items-center gap-2 text-amber-200/90">
              Some phones stop apps anyway to save battery. Allow Truegle to run in the background for best results.
              <button type="button" className={btn} onClick={() => requestBatteryExemption().catch((e) => setFailed(String(e?.message || e)))}>Allow background use</button>
            </div>
          )}
          {!keep.notifications && <p className="text-amber-200/90">Notifications are off for Truegle. It still runs, but you will not see the notice or its Stop button.</p>}
        </div>
      )}
      <p className="text-[11px] text-white/40">
        {keep
          ? 'Works within Bluetooth range (tens of metres) and keeps going with the screen off while you are sharing. Out of range you see where they were last and their path up to then. GPS is weak indoors, and a phone that is switched off or out of battery cannot be found.'
          : 'Works only while Truegle is open with Nearby on, and only within Bluetooth range (tens of metres). Out of range you see where they were last and their path up to then. GPS is weak indoors.'}
      </p>
    </section>
  );
}
