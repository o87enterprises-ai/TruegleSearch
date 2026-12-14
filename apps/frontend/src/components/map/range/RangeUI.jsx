import { useEffect, useMemo, useState } from 'react';
import { Source, Layer, Marker } from 'react-map-gl/maplibre';
import { X, DownloadCloud, Navigation, ChevronDown, ChevronUp } from 'lucide-react';
import { useRange, range, RINGS } from './rangeStore';
import { circleRing } from '../nuke/nukeModel';
import { nearbyCached, compass, CATEGORIES } from '../shelters/sheltersData';
import { saveOffline, boxAround, savedMessage } from '../shelters/saveOffline';

const km2mi = (km) => km * 0.621371;

/** Rings + accuracy disc, as GeoJSON vectors: drawn on-device, no tiles, no network. */
export function RangeMapLayer({ pos }) {
  const s = useRange();
  const data = useMemo(() => {
    if (!s.on || !pos) return null;
    const features = RINGS.map(([km]) => ({ type: 'Feature', properties: { km }, geometry: { type: 'LineString', coordinates: circleRing(pos.lat, pos.lng, km, 120) } }));
    if (pos.acc && pos.acc > 15) features.push({ type: 'Feature', properties: { acc: true }, geometry: { type: 'Polygon', coordinates: [circleRing(pos.lat, pos.lng, pos.acc / 1000, 48)] } });
    return { type: 'FeatureCollection', features };
  }, [s.on, pos?.lat, pos?.lng, pos?.acc]);
  if (!data) return null;
  return (
    <>
      <Source id="range-rings" type="geojson" data={data}>
        <Layer id="range-acc" type="fill" filter={['==', ['get', 'acc'], true]} paint={{ 'fill-color': '#3b82f6', 'fill-opacity': 0.15 }} />
        <Layer id="range-lines" type="line" filter={['!=', ['get', 'acc'], true]} paint={{ 'line-color': '#2563eb', 'line-width': 2, 'line-opacity': 0.85, 'line-dasharray': [3, 2] }} />
      </Source>
      {RINGS.map(([km, t]) => {
        const [lng, lat] = circleRing(pos.lat, pos.lng, km, 4)[0]; // due north of me
        return (
          <Marker key={km} longitude={lng} latitude={lat} anchor="bottom">
            <div data-range-label="" className="pointer-events-none rounded-full bg-blue-700/90 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow">{km} km · {t}</div>
          </Marker>
        );
      })}
    </>
  );
}

/** Status, nearest saved places, and "save around me". Bottom-left, above the scale bar. */
export function RangePanel({ pos, err, onFly }) {
  const s = useRange();
  const [near, setNear] = useState({ items: [], cellsMissing: 0 });
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState('');
  const [min, setMin] = useState(false);
  const key = pos ? `${pos.lat.toFixed(2)},${pos.lng.toFixed(2)}` : '';
  useEffect(() => {
    if (!s.on || !pos) return undefined;
    let off = false;
    nearbyCached(pos.lat, pos.lng, 25, 6).then((r) => { if (!off) setNear(r); });
    return () => { off = true; };
  }, [s.on, key, msg]);
  if (!s.on) return null;

  const save = async () => {
    if (!pos) return;
    setBusy('Saving places…'); setMsg('');
    const r = await saveOffline(boxAround(pos.lat, pos.lng, 20), {
      zmin: 10, onProgress: (what, d, t) => setBusy(what === 'map' ? `Saving map ${d}/${t}…` : 'Saving places…'),
    });
    setBusy(null); setMsg(savedMessage(r));
  };

  return (
    <section data-range-panel="" aria-label="My range"
      className="w-full shrink-0 rounded-2xl border border-white/10 bg-neutral-900/95 backdrop-blur-xl shadow-2xl text-white p-2.5"
      onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-2">
        <h3 className="text-xs font-semibold flex-1">My range</h3>
        <button type="button" onClick={() => setMin(!min)} aria-label={min ? 'Expand the panel' : 'Minimise the panel'} aria-expanded={!min} className="p-1 rounded-lg hover:bg-white/10">{min ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>
        <button type="button" onClick={() => range.turnOff()} aria-label="Turn my range off" className="p-1 rounded-lg hover:bg-white/10"><X size={14} /></button>
      </div>
      {!min && <>
      <p className="mt-1 text-[11px] text-white/70 leading-snug">
        {pos ? `Rings at ${RINGS.map(([k]) => k).join(', ')} km (about ${km2mi(1).toFixed(1)}, ${km2mi(5).toFixed(0)}, ${km2mi(10).toFixed(0)}, ${km2mi(25).toFixed(0)} mi) — times are on foot, flat ground, no pack.${pos.acc ? ` GPS ±${Math.round(pos.acc)} m.` : ''}`
          : (err || 'Looking for your position…')}
      </p>
      <p className="mt-1 text-[10px] text-white/40 leading-snug">GPS works with no signal. Rings are drawn on your phone — nothing is sent anywhere.</p>
      {pos && (
        <>
          <p className="mt-2 text-[11px] font-semibold text-white/80">Nearest saved places</p>
          {near.items.length === 0 ? (
            <p className="text-[11px] text-white/50 leading-snug">None saved here yet. Save the area below while you have signal.</p>
          ) : (
            <ul className="mt-1 space-y-0.5">
              {near.items.map((f) => (
                <li key={f.id}>
                  <button type="button" onClick={() => onFly?.({ lat: f.lat, lng: f.lng })} className="w-full flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-left hover:bg-white/10">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: CATEGORIES[f.cat]?.colour }} />
                    <span className="flex-1 min-w-0 truncate text-[11px]">{f.name || f.kind}<span className="text-white/40"> · {f.kind}</span></span>
                    <span className="shrink-0 text-[10px] tabular-nums text-white/60 inline-flex items-center gap-0.5"><Navigation size={9} style={{ transform: `rotate(${f.bearing - 45}deg)` }} />{f.km.toFixed(1)} km {compass(f.bearing)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {near.cellsMissing > 0 && near.items.length > 0 && <p className="mt-0.5 text-[10px] text-amber-200/70">Part of this 25 km circle is not saved.</p>}
          <button type="button" onClick={save} disabled={!!busy}
            className="mt-2 w-full flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold bg-sky-500/20 text-sky-100 hover:bg-sky-500/30 disabled:opacity-50">
            <DownloadCloud size={13} />{busy || 'Save map + places within 20 km of me'}
          </button>
          {msg && <p className="mt-1 text-[10px] text-emerald-200/80 leading-snug">{msg}</p>}
        </>
      )}
      </>}
    </section>
  );
}
