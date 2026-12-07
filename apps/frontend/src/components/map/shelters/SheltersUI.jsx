import { useMemo } from 'react';
import { Source, Layer, Popup } from 'react-map-gl/maplibre';
import { X, DownloadCloud, Loader2 } from 'lucide-react';
import { useShelters, shelters } from './sheltersStore';
import { CATEGORIES, SHELTER_MIN_ZOOM } from './sheltersData';

export const SHELTER_LAYER_ID = 'shelter-pts';
const colourExpr = ['match', ['get', 'cat'], ...Object.entries(CATEGORIES).flatMap(([k, v]) => [k, v.colour]), '#ffffff'];

/** The dots. Mount inside <BaseMap>. */
export function ShelterMapLayer({ features }) {
  const s = useShelters();
  const data = useMemo(() => ({
    type: 'FeatureCollection',
    features: features.filter((f) => !s.hidden.includes(f.cat)).map((f) => ({
      type: 'Feature', properties: { ...f }, geometry: { type: 'Point', coordinates: [f.lng, f.lat] },
    })),
  }), [features, s.hidden]);
  if (!s.on) return null;
  return (
    <Source id="shelters" type="geojson" data={data}>
      <Layer
        id={SHELTER_LAYER_ID} type="circle"
        paint={{
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 4, 13, 7, 17, 10],
          'circle-color': colourExpr, 'circle-stroke-width': 2, 'circle-stroke-color': '#0b0b0b', 'circle-opacity': 0.95,
        }}
      />
    </Source>
  );
}

export function ShelterPopup({ feature, onClose }) {
  if (!feature) return null;
  const p = feature.properties;
  const cat = CATEGORIES[p.cat];
  const [lng, lat] = feature.geometry.coordinates;
  const closed = /^(private|no|customers|permit)$/.test(p.access);
  return (
    <Popup longitude={lng} latitude={lat} anchor="bottom" closeButton={false} onClose={onClose} maxWidth="300px" className="osiris-popup">
      <div data-shelter-popup="" className="relative min-w-[220px] max-w-[280px] text-xs">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute -top-1 -right-1 p-1 rounded text-neutral-400 hover:text-white"><X size={13} /></button>
        <p className="font-semibold text-white pr-5 leading-snug">{p.name || p.kind}</p>
        <p className="text-neutral-400 mb-1.5"><span style={{ color: cat.colour }}>●</span> {p.kind} · {cat.label}</p>
        <p className={`mb-1.5 rounded px-1.5 py-1 ${closed ? 'bg-red-500/20 text-red-100' : 'bg-white/10 text-white/80'}`}>
          Access (as mapped): <strong>{p.access || 'not stated — assume you may not enter'}</strong>{p.operator ? ` · ${p.operator}` : ''}
        </p>
        {p.description && <p className="text-neutral-300 mb-1.5">{p.description}</p>}
        <p className="text-neutral-300 leading-snug">{cat.warn}</p>
        <p className="mt-2 pt-2 border-t border-white/10 text-neutral-500 tabular-nums">{lat.toFixed(4)}, {lng.toFixed(4)} · OpenStreetMap, may be wrong</p>
      </div>
    </Popup>
  );
}

/** Switches, status and "Save this area". Sits top-left, under the search bar. */
export function ShelterPanel({ features, status, saving, onSave }) {
  const s = useShelters();
  if (!s.on) return null;
  const counts = Object.fromEntries(Object.keys(CATEGORIES).map((c) => [c, features.filter((f) => f.cat === c).length]));
  return (
    <section data-shelter-panel="" aria-label="Shelters and supplies"
      className="absolute left-2 top-16 z-[46] w-[min(18rem,calc(100%-82px))] rounded-2xl border border-white/10 bg-neutral-900/95 backdrop-blur-xl shadow-2xl text-white p-2.5"
      onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-2">
        <h3 className="text-xs font-semibold flex-1">Shelters &amp; supplies</h3>
        <button type="button" onClick={() => shelters.turnOff()} aria-label="Turn shelters and supplies off" className="p-1 rounded-lg hover:bg-white/10"><X size={14} /></button>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1">
        {Object.entries(CATEGORIES).map(([id, c]) => {
          const off = s.hidden.includes(id);
          return (
            <button key={id} type="button" aria-pressed={!off} onClick={() => shelters.toggleCat(id)}
              className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${off ? 'border-white/10 text-white/35' : 'border-white/25 text-white/90'}`}>
              <span className="w-2 h-2 rounded-full" style={{ background: off ? '#555' : c.colour }} />{c.label}{status.state === 'ready' ? ` · ${counts[id]}` : ''}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-[11px] text-white/60 leading-snug">
        {status.state === 'zoom' && `Zoom in to about city size (zoom ${SHELTER_MIN_ZOOM}+) to load places.`}
        {status.state === 'loading' && <span className="inline-flex items-center gap-1"><Loader2 size={11} className="animate-spin" /> Looking…</span>}
        {status.state === 'ready' && (features.length ? `${features.length} mapped places in view.` : 'Nothing mapped in view.')}
        {status.state === 'ready' && status.missing > 0 && ' Part of this view is not saved and you appear to be offline.'}
      </p>
      <button type="button" onClick={onSave} disabled={!!saving?.total || status.state === 'zoom'}
        className="mt-1.5 w-full flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold bg-sky-500/20 text-sky-100 hover:bg-sky-500/30 disabled:opacity-40">
        <DownloadCloud size={13} />
        {saving?.total ? `Saving ${saving.done}/${saving.total}…` : saving?.result || 'Save this area for offline'}
      </button>
      <p className="mt-1.5 text-[9px] text-white/40 leading-snug">
        Public OpenStreetMap data. A pin is a lead, not permission: most of these are private, locked or unsafe. Tap one for its access and hazards.
      </p>
    </section>
  );
}
