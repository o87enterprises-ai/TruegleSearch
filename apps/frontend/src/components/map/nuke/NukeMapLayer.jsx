import { useMemo } from 'react';
import { Source, Layer, Marker } from 'react-map-gl/maplibre';
import { Radiation } from 'lucide-react';
import { useNuke, nuke } from './nukeStore';
import { zonesGeoJSON } from './nukeModel';

// The nuke-radius layer on the MapLibre street map. Mount INSIDE <BaseMap>.
//
// The rings are real geodesic circles (nukeModel.circleRing) drawn as GeoJSON, so they are
// vectors: no tiles, no network — they draw on the offline map exactly as they do online,
// over whatever basemap tiles are cached. Fills stack outermost-first so the worse zone is
// always on top; the flash-burn and radiation rings are outline-only (they overlap the
// others) and dashed to say so.

export default function NukeMapLayer() {
  const s = useNuke();
  const data = useMemo(
    () => (s.on && s.gz ? zonesGeoJSON({ lat: s.gz.lat, lng: s.gz.lng, kt: s.kt, burst: s.burst, windToDeg: s.wind }) : null),
    [s.on, s.gz, s.kt, s.burst, s.wind],
  );
  if (!data) return null;

  return (
    <>
      <Source id="nuke-zones" type="geojson" data={data}>
        <Layer
          id="nuke-fill" type="fill"
          paint={{ 'fill-color': ['get', 'colour'], 'fill-opacity': ['get', 'fill'] }}
        />
        <Layer
          id="nuke-line-solid" type="line" filter={['!=', ['get', 'dashed'], true]}
          paint={{ 'line-color': ['get', 'colour'], 'line-width': 2, 'line-opacity': 0.95 }}
        />
        <Layer
          id="nuke-line-dashed" type="line" filter={['==', ['get', 'dashed'], true]}
          paint={{ 'line-color': ['get', 'colour'], 'line-width': 2, 'line-opacity': 0.95, 'line-dasharray': [2, 2] }}
        />
      </Source>
      <Marker
        longitude={s.gz.lng} latitude={s.gz.lat} anchor="center" draggable
        onDragEnd={(e) => nuke.setGz({ lat: e.lngLat.lat, lng: e.lngLat.lng })}
      >
        <div
          data-nuke-gz="" title="Ground zero — drag to move"
          className="flex items-center justify-center w-8 h-8 rounded-full bg-red-600 border-2 border-white shadow-[0_0_0_6px_rgba(239,68,68,0.35)] cursor-grab"
        >
          <Radiation size={18} className="text-white" />
        </div>
      </Marker>
    </>
  );
}
