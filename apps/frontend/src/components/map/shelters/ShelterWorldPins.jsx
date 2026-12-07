import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { useShelters } from './sheltersStore';
import { CATEGORIES, loadAllCached } from './sheltersData';

// The Shelters layer on the 3D globe and the azimuthal map. Whole-world views cannot ask the
// network for every cell, so they show what is SAVED on this device (use "Save this area" on
// the street map). Nothing here touches the network.

function useSaved() {
  const s = useShelters();
  const [list, setList] = useState([]);
  useEffect(() => {
    if (!s.on) { setList([]); return undefined; }
    let off = false;
    loadAllCached().then((l) => { if (!off) setList(l); });
    return () => { off = true; };
  }, [s.on]);
  return { s, list: useMemo(() => list.filter((f) => !s.hidden.includes(f.cat)), [list, s.hidden]) };
}

const toVec = (lat, lng, r) => {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lng + 180) * Math.PI) / 180;
  return [-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta)];
};

/** Mount inside the globe's rotating group. */
export function ShelterGlobePins({ globeRadius = 5 }) {
  const { s, list } = useSaved();
  const geo = useMemo(() => {
    const pos = []; const col = [];
    for (const f of list) {
      pos.push(...toVec(f.lat, f.lng, globeRadius * 1.006));
      const c = new THREE.Color(CATEGORIES[f.cat]?.colour || '#ffffff'); col.push(c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }, [list, globeRadius]);
  if (!s.on || !list.length) return null;
  return (
    <points name="shelter-pins" geometry={geo}>
      <pointsMaterial vertexColors size={7} sizeAttenuation={false} depthWrite={false} />
    </points>
  );
}

/** Mount inside the azimuthal <svg>, after the land. */
export function ShelterSvgPins({ projection }) {
  const { s, list } = useSaved();
  if (!s.on || !list.length) return null;
  return (
    <g data-shelter-pins="" pointerEvents="none">
      {list.map((f) => {
        const xy = projection([f.lng, f.lat]);
        return xy ? <circle key={f.id} cx={xy[0]} cy={xy[1]} r={3} fill={CATEGORIES[f.cat]?.colour} stroke="#0b0b0b" strokeWidth={1} /> : null;
      })}
    </g>
  );
}
