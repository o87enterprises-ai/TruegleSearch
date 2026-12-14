import { useMemo } from 'react';
import { Source, Layer, Popup } from 'react-map-gl/maplibre';
import { useState } from 'react';
import { X, DownloadCloud, Loader2, ChevronDown, ChevronUp } from 'lucide-react';
import { useShelters, shelters } from './sheltersStore';
import { CATEGORIES, SHELTER_MIN_ZOOM } from './sheltersData';
import { fieldNote } from './fieldGuide';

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
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 2.5, 6, 3.5, 9, 4, 13, 7, 17, 10],
          'circle-color': colourExpr, 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 2, 0.75, 9, 2], 'circle-stroke-color': '#0b0b0b', 'circle-opacity': 0.95,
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
  const note = fieldNote({ ...p, lat, lng });
  return (
    <Popup longitude={lng} latitude={lat} anchor="bottom" closeButton={false} onClose={onClose} maxWidth="300px" className="truegle-popup-shell" style={{ zIndex: 60 }}>
      <div data-shelter-popup="" className="relative min-w-[220px] max-w-[280px] max-h-[250px] overflow-y-auto rounded-xl border border-white/10 bg-neutral-900/95 p-2.5 text-xs leading-snug text-white shadow-xl [&_p]:text-xs [&_p]:leading-snug">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute top-1 right-1 p-1 rounded text-neutral-400 hover:text-white"><X size={13} /></button>
        <p className="font-semibold text-white pr-5 leading-snug">{p.name || p.kind}</p>
        <p className="text-neutral-400 mb-1.5"><span style={{ color: cat.colour }}>●</span> {p.kind} · {cat.label}</p>
        <p className={`mb-1.5 rounded px-1.5 py-1 ${closed ? 'bg-red-500/20 text-red-100' : 'bg-white/10 text-white/80'}`}>
          Access (as mapped): <strong>{p.access || 'not stated — assume you may not enter'}</strong>{p.operator ? ` · ${p.operator}` : ''}
        </p>
        {p.description && <p className="text-neutral-300 mb-1.5">{p.description}</p>}
        {note && (
          <div data-field-note="" className="mb-1.5 rounded bg-emerald-500/10 px-1.5 py-1">
            <p className="font-semibold text-emerald-200 mb-0.5">{note.title}</p>
            {note.lines.map(([k, v]) => <p key={k} className="text-neutral-200 leading-snug"><strong>{k}:</strong> {v}</p>)}
            <p className="mt-0.5 !text-[10px] text-neutral-400">General knowledge for this kind of place, not a survey of this one. Seasons, licences and bans vary.</p>
          </div>
        )}
        <p className="text-neutral-300 leading-snug">{cat.warn}</p>
        <p className="mt-2 pt-2 border-t border-white/10 !text-[10px] text-neutral-500 tabular-nums">{lat.toFixed(4)}, {lng.toFixed(4)} · OpenStreetMap, may be wrong</p>
      </div>
    </Popup>
  );
}

/** Switches, status and "Save this area". Sits top-left, under the search bar. */
export function ShelterPanel({ features, status, saving, onSave, savingAll, onSaveAll }) {
  const s = useShelters();
  const [min, setMin] = useState(false);
  if (!s.on) return null;
  const counts = Object.fromEntries(Object.keys(CATEGORIES).map((c) => [c, features.filter((f) => f.cat === c).length]));
  return (
    <section data-shelter-panel="" aria-label="Shelters and supplies"
      className="w-full shrink-0 rounded-2xl border border-white/10 bg-neutral-900/95 backdrop-blur-xl shadow-2xl text-white p-2.5"
      onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-2">
        <h3 className="text-xs font-semibold flex-1">Shelters &amp; supplies</h3>
        <button type="button" onClick={() => setMin(!min)} aria-label={min ? 'Expand the panel' : 'Minimise the panel'} aria-expanded={!min} className="p-1 rounded-lg hover:bg-white/10">{min ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>
        <button type="button" onClick={() => shelters.turnOff()} aria-label="Turn shelters and supplies off" className="p-1 rounded-lg hover:bg-white/10"><X size={14} /></button>
      </div>
      {!min && <>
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
        {status.state === 'overview' && (features.length
          ? `${features.length} of the most useful places shown. Zoom in to about city size (zoom ${SHELTER_MIN_ZOOM}+) for every place${status.source === 'saved' ? ' (showing only what you saved)' : ''}.`
          : `Nothing in the prebuilt set here. Zoom in to about city size (zoom ${SHELTER_MIN_ZOOM}+) to look it up live.`)}
        {status.state === 'loading' && <span className="inline-flex items-center gap-1"><Loader2 size={11} className="animate-spin" /> Looking…</span>}
        {status.state === 'ready' && (features.length ? `${features.length} mapped places in view.` : 'Nothing mapped in view.')}
        {status.state === 'ready' && status.missing > 0 && ' Part of this view is not saved and you appear to be offline.'}
      </p>
      <button type="button" onClick={onSave} disabled={!!saving?.total || status.state === 'overview'}
        className="mt-1.5 w-full flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold bg-sky-500/20 text-sky-100 hover:bg-sky-500/30 disabled:opacity-40">
        <DownloadCloud size={13} />
        {saving?.total ? (saving.what === 'map' ? `Saving map ${saving.done}/${saving.total}…` : 'Saving places…') : saving?.result || 'Save this area for offline (map + places)'}
      </button>
      {onSaveAll && (
        <button type="button" data-shelter-save-all="" onClick={onSaveAll} disabled={!!savingAll?.total}
          className="mt-1 w-full flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-60">
          <DownloadCloud size={13} />
          {savingAll?.total ? `Saving all places… ${Math.round((savingAll.done / savingAll.total) * 100)}%` : savingAll?.result || 'Save ALL places for offline (large, use Wi-Fi)'}
        </button>
      )}
      <p className="mt-1.5 text-[9px] text-white/40 leading-snug">
        Public OpenStreetMap data. A pin is a lead, not permission: most of these are private, locked or unsafe. Tap one for its access and hazards.
      </p>
      </>}
    </section>
  );
}
