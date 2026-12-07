import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Circle, Polygon, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Radiation } from 'lucide-react';
import { useNuke, nuke } from '../map/nuke/nukeStore';
import { YIELD_PRESETS, zonesFor, falloutFor, falloutRing, distanceKm, formatYield, formatDistance } from '../map/nuke/nukeModel';

// The small satellite map beside the local results — numbered pins that match
// the numbered cards. Loaded lazily (see LocalPackCard) so Leaflet only
// downloads when a local card actually shows. Satellite is the default here;
// the full Truegle Maps work (layers, directions) is its own item.
const pin = (n, active) => L.divIcon({
  className: '',
  html: `<div style="width:24px;height:24px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${active ? '#22d3ee' : '#ef4444'};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center"><span style="transform:rotate(45deg);color:#fff;font:700 11px system-ui">${n}</span></div>`,
  iconSize: [24, 24],
  iconAnchor: [12, 24],
});

// The nuke-radius layer (shared with every other Truegle map — see map/nuke/nukeStore.js).
// This little map has no layers menu, so it carries its own switch. Rings are centred on
// ground zero if that is near these results, otherwise on the middle of the results — a
// ground zero picked on a map of another city would draw off-screen here.
function nukeCentre(s, center) {
  if (s.gz && distanceKm(s.gz.lat, s.gz.lng, center.lat, center.lng) < 50) return s.gz;
  return center;
}

function NukeRings({ center }) {
  const s = useNuke();
  const map = useMap();
  const at = nukeCentre(s, center);
  const zones = zonesFor({ kt: s.kt, burst: s.burst });
  const fallout = falloutFor({ kt: s.kt, burst: s.burst });
  const outer = Math.max(...zones.map((z) => z.radiusKm));

  // Frame the whole blast whenever the size, kind or place changes.
  useEffect(() => {
    if (!s.on) return;
    const r = outer * 1000;
    map.fitBounds(L.latLng(at.lat, at.lng).toBounds(r * 2.2), { animate: false });
  }, [s.on, s.kt, s.burst, at.lat, at.lng]);

  if (!s.on) return null;
  return (
    <>
      {fallout && (
        <Polygon
          positions={falloutRing(at.lat, at.lng, fallout, s.wind).map(([lng, lat]) => [lat, lng])}
          pathOptions={{ color: fallout.colour, weight: 2, dashArray: '5 4', fillOpacity: 0.14 }}
        />
      )}
      {zones.map((z) => (
        <Circle
          key={z.id} center={[at.lat, at.lng]} radius={z.radiusKm * 1000}
          pathOptions={{ color: z.colour, weight: 2, dashArray: z.dashed ? '5 4' : undefined, fillColor: z.colour, fillOpacity: z.fill }}
        />
      ))}
    </>
  );
}

function NukeControl({ center }) {
  const s = useNuke();
  const stop = (e) => e.stopPropagation();
  const key = ['heavy', 'moderate', 'light'];
  const zones = zonesFor({ kt: s.kt, burst: s.burst }).filter((z) => key.includes(z.id));
  return (
    <div className="absolute left-1.5 top-1.5 z-[1000] flex flex-col gap-1 items-start" onClick={stop} onPointerDown={stop}>
      <button
        type="button" data-nuke-toggle="" aria-pressed={s.on}
        onClick={() => nuke.toggle(center)}
        className={`flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold border shadow ${s.on ? 'bg-red-600 border-red-300 text-white' : 'bg-black/70 border-white/30 text-white/85'}`}
        title="Show how far a nuclear blast would reach from here"
      >
        <Radiation size={12} /> Nuke radius {s.on ? 'On' : 'Off'}
      </button>
      {s.on && (
        <div className="rounded-lg bg-black/80 border border-red-400/40 p-1.5 text-[10px] text-white/85 max-w-[11rem]">
          <select
            value={s.kt} onChange={(e) => nuke.set({ kt: Number(e.target.value) })} aria-label="Bomb size"
            className="w-full rounded bg-neutral-800 border border-white/20 px-1 py-0.5 text-[10px]"
          >
            {YIELD_PRESETS.map((p) => <option key={p.id} value={p.kt}>{p.label} — {p.name}</option>)}
            {!YIELD_PRESETS.some((p) => p.kt === s.kt) && <option value={s.kt}>{formatYield(s.kt)}</option>}
          </select>
          <ul className="mt-1 space-y-0.5">
            {zones.map((z) => (
              <li key={z.id} className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm" style={{ background: z.colour }} />
                <span className="flex-1">{z.gauge}</span>
                <span className="tabular-nums">{formatDistance(z.radiusKm, s.unit)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function LocalPackMap({ places, center, activeIndex, onPick }) {
  const pts = places.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  const bounds = pts.length > 1 ? L.latLngBounds(pts.map((p) => [p.lat, p.lng])).pad(0.25) : null;
  return (
    <div className="relative w-full h-full">
    <NukeControl center={center} />
    <MapContainer
      center={[center.lat, center.lng]}
      zoom={13}
      bounds={bounds || undefined}
      scrollWheelZoom={false}
      zoomControl={false}
      attributionControl={false}
      className="w-full h-full"
      style={{ background: '#0b1220' }}
    >
      <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" maxZoom={19} />
      <NukeRings center={center} />
      {places.map((p, i) => (Number.isFinite(p.lat) && Number.isFinite(p.lng) ? (
        <Marker
          key={`${p.name}|${p.address}`}
          position={[p.lat, p.lng]}
          icon={pin(String.fromCharCode(65 + i), i === activeIndex)}
          eventHandlers={{ click: () => onPick?.(i) }}
          title={p.name}
        />
      ) : null))}
    </MapContainer>
    </div>
  );
}
