import { useEffect, useState } from 'react';
import { Compass as CompassIcon, X } from 'lucide-react';
import geomagnetism from 'geomagnetism';
import { magneticHeading, trueHeading, cardinal } from './heading';

// A TRUE-NORTH compass that needs no network: the phone's magnetometer gives magnetic north,
// and the World Magnetic Model (bundled) gives the correction for where you are. GPS works
// offline too. The position stays on this device.

const KEY = 'truegle_compass_pos_v1';

const saved = () => {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
};

function declinationAt(pos) {
  try {
    // Past the model's end date an old correction still beats none.
    return geomagnetism.model(new Date(), { allowOutOfBoundsModel: true }).point([pos.lat, pos.lng]).decl;
  } catch { return null; }
}

/** `fallback` is a {lat, lng} to use when there is no GPS fix and none was ever saved. */
export default function Compass({ fallback }) {
  const [heading, setHeading] = useState(null);
  const [gps, setGps] = useState(null);
  const [silent, setSilent] = useState(false);
  // iOS only hands out the sensor from a tap: null (not asked) | 'granted' | 'denied'.
  const [permission, setPermission] = useState(null);
  const canAsk = typeof window.DeviceOrientationEvent?.requestPermission === 'function';

  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(
      ({ coords }) => {
        const p = { lat: coords.latitude, lng: coords.longitude };
        setGps(p);
        try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode */ }
      },
      () => {},
      { timeout: 30000, maximumAge: 3600000 },
    );
  }, []);

  useEffect(() => {
    const name = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    const onTurn = (e) => {
      const h = magneticHeading(e, window.screen?.orientation?.angle || 0);
      if (h !== null) setHeading(h);
    };
    window.addEventListener(name, onTurn);
    const timer = setTimeout(() => setSilent(true), 3000);
    return () => { window.removeEventListener(name, onTurn); clearTimeout(timer); };
  }, [permission]);

  const enable = async () => {
    try {
      setPermission((await window.DeviceOrientationEvent.requestPermission()) === 'granted' ? 'granted' : 'denied');
    } catch { setPermission('denied'); }
  };

  const last = saved();
  const pos = gps || last || fallback || null;
  const source = gps ? 'your location' : last ? 'your last location' : 'the map centre';
  const decl = pos ? declinationAt(pos) : null;
  const north = heading !== null && decl !== null ? trueHeading(heading, decl) : null;

  return (
    <div className="flex flex-col items-center gap-2 text-center text-white">
      <svg viewBox="0 0 100 100" className="w-40 h-40" role="img"
        aria-label={north === null ? 'Compass, no reading' : `Heading ${Math.round(north) % 360} degrees true`}>
        <circle cx="50" cy="50" r="47" fill="rgba(0,0,0,0.6)" stroke="rgba(255,255,255,0.25)" />
        <g transform={`rotate(${-(north ?? 0)} 50 50)`} opacity={north === null ? 0.3 : 1}>
          <polygon points="50,14 56,50 44,50" fill="#f87171" />
          <polygon points="50,86 56,50 44,50" fill="#9ca3af" />
          {[['N', 50, 12], ['E', 90, 53], ['S', 50, 95], ['W', 10, 53]].map(([t, x, y]) => (
            <text key={t} x={x} y={y} textAnchor="middle" fontSize="9" fontWeight="700" fill="white">{t}</text>
          ))}
        </g>
        {/* The fixed mark: where the top of the phone points. */}
        <polygon points="50,0 54,6 46,6" fill="#22d3ee" />
      </svg>

      <div className="text-xl font-bold tabular-nums">
        {north === null ? '—' : `${Math.round(north) % 360}° ${cardinal(north)}`}
      </div>
      <div className="text-[11px] text-white/60 max-w-[15rem]">
        {heading === null && canAsk && permission === null ? (
          <button type="button" onClick={enable} className="rounded-full border border-white/30 px-3 py-1.5 text-xs text-white">
            Turn on compass
          </button>
        ) : heading === null && permission === 'denied' ? (
          'Motion sensor access was refused. Allow it in your browser settings. The map is always drawn with true north up.'
        ) : heading === null ? (
          silent ? 'No compass sensor on this device. The map is always drawn with true north up.' : 'Reading the sensor…'
        ) : decl === null ? (
          'Allow location once so Truegle can correct to true north.'
        ) : (
          `True (geographic) north, corrected ${Math.abs(decl).toFixed(1)}° ${decl < 0 ? 'W' : 'E'} for ${source}. Hold the phone flat, away from metal.`
        )}
      </div>
    </div>
  );
}

/** The round button on the map that opens the compass. */
export function CompassButton({ getCenter, className = '' }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={className}>
      <div className="flex justify-end">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-label={open ? 'Close compass' : 'Open compass'}
          className="rounded-full bg-black/80 border border-white/20 p-2.5 text-white hover:bg-white/10">
          {open ? <X size={18} /> : <CompassIcon size={18} />}
        </button>
      </div>
      {open && (
        <div className="mt-2 rounded-2xl bg-neutral-900/95 border border-white/15 p-3 shadow-2xl">
          <Compass fallback={getCenter?.()} />
        </div>
      )}
    </div>
  );
}
