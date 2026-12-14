import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, MoreHorizontal } from 'lucide-react';
import useBeacon, { beacon } from './useBeacon';
import { useKeepAliveStatus, requestBatteryExemption } from './keepAlive';

// How long one press of "Share location" lasts. It used to be a choice of 1, 8 or 24 h; the
// owner wanted none (2026-12-13: "no time frame … just a share button"). It still ends by
// itself — a forgotten share must never run forever — and "Stop sharing" ends it sooner.
export const SHARE_HOURS = 8;

const btn = 'rounded-full border border-white/20 px-3 py-1 text-xs hover:bg-white/10 disabled:opacity-40 disabled:hover:bg-transparent';
const primary = 'rounded-full px-4 py-1.5 text-sm font-semibold disabled:opacity-40';

// "Find each other", cut down to two buttons (owner, 2026-12-13): one row per device with ONE
// main button that follows the state — Pair → Share location → Stop sharing. Nothing else is
// on the page until it is needed:
//   • while a pairing is in progress, its prompt takes the button's place (the
//     "same code on both phones?" check is a security step and stays);
//   • a map pin appears once their location has arrived;
//   • "…" holds the rare actions (Unpair, Clear trails).
// `people` is Nearby's device list: [{ fp, label, near }].
function DeviceRow({ fp, label, near, pair, req, on, onError }) {
  const [more, setMore] = useState(false);
  const run = (p) => p.catch((e) => onError(String(e?.message || e)));
  const last = pair?.trail[pair.trail.length - 1];
  const sharing = !!pair && pair.until > Date.now();

  return (
    <div data-beacon-row={fp} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 px-3 py-2.5">
      <span className="flex-1 min-w-0 truncate text-sm font-semibold">
        <span aria-hidden="true" className={`mr-2 inline-block h-2 w-2 rounded-full ${near ? 'bg-emerald-400' : 'bg-white/25'}`} />
        {label}
      </span>

      {req?.stage === 'request' && (
        <>
          <span className="text-xs text-white/60">wants to pair</span>
          <button type="button" className={btn} onClick={() => run(beacon.accept(fp))}>Accept</button>
          <button type="button" className={btn} onClick={() => beacon.cancel(fp)}>Ignore</button>
        </>
      )}
      {req?.stage === 'waiting' && (
        <>
          <span className="text-xs text-white/60">Waiting…</span>
          <button type="button" className={btn} onClick={() => beacon.cancel(fp)}>Cancel</button>
        </>
      )}
      {req?.stage === 'code' && (
        <div className="basis-full flex flex-wrap items-center justify-between gap-2">
          <span data-beacon-code="" className="font-mono text-2xl tracking-widest">{req.code}</span>
          <span className="flex items-center gap-2 text-xs text-white/60">
            Same on both phones?
            <button type="button" className={btn} onClick={() => beacon.confirm(fp)}>Yes</button>
            <button type="button" className={btn} onClick={() => beacon.cancel(fp)}>No</button>
          </span>
        </div>
      )}

      {!req && (
        <>
          {!pair && (
            <button type="button" data-beacon-pair="" disabled={!on} onClick={() => run(beacon.invite(fp))}
              className={`${primary} bg-orange-500 text-black`}>Pair</button>
          )}
          {pair && (sharing ? (
            <button type="button" data-beacon-share="stop" onClick={() => beacon.share(fp, 0)}
              className={`${primary} bg-emerald-500 text-black`}>Stop sharing</button>
          ) : (
            <button type="button" data-beacon-share="start" disabled={!on} onClick={() => beacon.share(fp, SHARE_HOURS)}
              className={`${primary} bg-orange-500 text-black`}>Share location</button>
          ))}
          {last && (
            <Link to={`/offline?view=map&friend=${fp}`} aria-label={`Show ${label} on the map`} title="Show on map"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 text-orange-300 hover:bg-white/10">
              <MapPin size={15} />
            </Link>
          )}
          {pair && (
            <button type="button" aria-label="More" aria-expanded={more} onClick={() => setMore((v) => !v)}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 text-white/60 hover:bg-white/10">
              <MoreHorizontal size={15} />
            </button>
          )}
        </>
      )}

      {more && pair && !req && (
        <div className="basis-full flex flex-wrap gap-2">
          <button type="button" className={btn} onClick={() => { setMore(false); beacon.unpair(fp); }}>Unpair</button>
          <button type="button" className={btn} onClick={() => { setMore(false); beacon.clearTrails(); }}>Clear all trails</button>
        </div>
      )}
    </div>
  );
}

export default function BeaconPanel({ people, on }) {
  const { pairs, pending, error } = useBeacon();
  const keep = useKeepAliveStatus(); // null off Android / on older builds
  const [failed, setFailed] = useState('');

  const known = new Set(people.map((p) => p.fp));
  const rows = [...people, ...Object.keys(pairs).filter((fp) => !known.has(fp)).map((fp) => ({ fp, label: fp.slice(0, 8), near: false }))]
    .filter(({ fp, near }) => pairs[fp] || pending[fp] || near);
  const anySharing = Object.values(pairs).some((p) => p.until > Date.now());

  if (!rows.length && !failed && !error) return null;
  return (
    <section data-beacon-panel aria-label="Pair and share location" className="space-y-2">
      {(failed || error) && <p className="text-xs text-red-300" role="alert">{failed || error}</p>}
      {rows.map((r) => (
        <DeviceRow key={r.fp} {...r} pair={pairs[r.fp]} req={pending[r.fp]} on={on} onError={setFailed} />
      ))}
      {/* Only while sharing, and only if the phone would otherwise stop the app with the
          screen off. One button, no explanation: the system dialog says the rest. */}
      {anySharing && keep && !keep.ignoringBattery && (
        <button type="button" data-keepalive="" className={`${btn} text-amber-200`}
          onClick={() => requestBatteryExemption().catch((e) => setFailed(String(e?.message || e)))}>
          Allow background use
        </button>
      )}
    </section>
  );
}
