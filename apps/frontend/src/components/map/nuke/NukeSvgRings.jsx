import { useMemo } from 'react';
import { geoCircle } from 'd3-geo';
import { useNuke } from './nukeStore';
import { zonesFor, falloutFor, falloutRing } from './nukeModel';

// The nuke-radius layer on the AZIMUTHAL world map (an SVG drawn with d3-geo). Mount inside
// the <svg>, after the land and before the markers, passing the view's `projection` and
// `path`. Rings are true to scale (a great-circle `geoCircle`), so on a whole-world view they
// are a few pixels wide — the pulsing beacon keeps ground zero findable, and the control
// panel's "Zoom to the blast" hands over to the street map where the rings can be read.

const KM_PER_DEG = 111.195;

export default function NukeSvgRings({ projection, path }) {
  const s = useNuke();
  const shapes = useMemo(() => {
    if (!s.on || !s.gz) return [];
    const out = [];
    const f = falloutFor({ kt: s.kt, burst: s.burst });
    if (f) {
      const d = path({ type: 'Polygon', coordinates: [falloutRing(s.gz.lat, s.gz.lng, f, s.wind)] });
      if (d) out.push({ id: 'fallout', d, colour: f.colour, fill: 0.14, dashed: true });
    }
    for (const z of zonesFor({ kt: s.kt, burst: s.burst })) {
      const d = path(geoCircle().center([s.gz.lng, s.gz.lat]).radius(z.radiusKm / KM_PER_DEG).precision(2)());
      if (d) out.push({ id: z.id, d, colour: z.colour, fill: z.fill, dashed: !!z.dashed });
    }
    return out;
  }, [s.on, s.gz, s.kt, s.burst, s.wind, path]);

  if (!s.on || !s.gz) return null;
  const xy = projection([s.gz.lng, s.gz.lat]);

  return (
    <g data-nuke-rings="">
      {shapes.map((z) => (
        <path
          key={z.id} d={z.d} fill={z.fill ? z.colour : 'none'} fillOpacity={z.fill}
          stroke={z.colour} strokeWidth={1.5} strokeDasharray={z.dashed ? '4 3' : undefined}
        />
      ))}
      {xy && (
        <g transform={`translate(${xy[0]}, ${xy[1]})`} pointerEvents="none">
          <circle r={16} fill="#ef4444" fillOpacity={0.4} stroke="#ef4444" strokeWidth={2}>
            <animate attributeName="r" values="12;24;12" dur="2s" repeatCount="indefinite" />
          </circle>
          <circle r={5} fill="#dc2626" stroke="white" strokeWidth={1.5} />
        </g>
      )}
    </g>
  );
}
