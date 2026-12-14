import { useEffect, useRef } from 'react';
import { Source, Layer, Marker, useMap } from 'react-map-gl/maplibre';
import useBeacon from './useBeacon';
import { getContacts } from './store';
import { ago, away } from './describe';

// Friends' trails and last known positions, plus my own path. Drawn from data on the phone,
// so it shows with no connection (over a blank background where no tiles are saved).
export default function BeaconMapLayer() {
  const { pairs, mine } = useBeacon();
  const contacts = getContacts();
  const { current: map } = useMap();

  // "Show on map" (?friend=<id>) jumps to that person once.
  const jumped = useRef(false);
  useEffect(() => {
    const trail = pairs[new URLSearchParams(window.location.search).get('friend')]?.trail;
    const last = trail?.[trail.length - 1];
    if (!map || !last || jumped.current) return undefined;
    const go = () => { jumped.current = true; map.jumpTo({ center: [last[2], last[1]], zoom: 15 }); };
    const id = setTimeout(go, 1500); // after the map's own first move to your position
    return () => clearTimeout(id);
  }, [map, pairs]);
  const me = mine[mine.length - 1];
  const line = (trail, who) => ({ type: 'Feature', properties: { who }, geometry: { type: 'LineString', coordinates: trail.map((p) => [p[2], p[1]]) } });
  const features = [
    ...(mine.length > 1 ? [line(mine, 'me')] : []),
    ...Object.values(pairs).filter((p) => p.trail.length > 1).map((p) => line(p.trail, 'them')),
  ];

  return (
    <>
      {features.length > 0 && (
        <Source id="beacon-trails" type="geojson" data={{ type: 'FeatureCollection', features }}>
          <Layer id="beacon-mine" type="line" filter={['==', ['get', 'who'], 'me']} paint={{ 'line-color': '#2563eb', 'line-width': 3, 'line-dasharray': [1, 1.5] }} />
          <Layer id="beacon-theirs" type="line" filter={['==', ['get', 'who'], 'them']} layout={{ 'line-join': 'round', 'line-cap': 'round' }} paint={{ 'line-color': '#f97316', 'line-width': 4 }} />
        </Source>
      )}
      {Object.entries(pairs).map(([fp, p]) => {
        const last = p.trail[p.trail.length - 1];
        if (!last) return null;
        const name = contacts[fp]?.alias || contacts[fp]?.name || fp.slice(0, 8);
        return (
          <Marker key={fp} longitude={last[2]} latitude={last[1]} anchor="bottom">
            <div data-beacon-pin className="pointer-events-none flex flex-col items-center">
              <div className="rounded-lg bg-orange-600 px-2 py-1 text-[11px] font-semibold text-white shadow whitespace-nowrap">
                {name} · {ago(last[0])}{away(me, last) && ` · ${away(me, last)}`}
              </div>
              <div className="h-3 w-3 rounded-full border-2 border-white bg-orange-600" />
            </div>
          </Marker>
        );
      })}
    </>
  );
}
