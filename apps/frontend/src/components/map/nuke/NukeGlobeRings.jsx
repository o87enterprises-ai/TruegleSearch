import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useNuke } from './nukeStore';
import { zonesFor, falloutFor, falloutRing, circleRing } from './nukeModel';

// The nuke-radius layer on the 3D GLOBE. Mount inside the globe's rotating <group>, so the
// rings turn with the planet. Uses the same lat/lng → sphere mapping as GlobeMarker.
//
// Rings are true to scale. On a whole-planet view a 17 km ring is a fraction of a pixel, so
// ground zero gets a pulsing beacon that is always visible; "Zoom to the blast" in the panel
// hands over to the street map for the readable picture.

const toVec = (lat, lng, r) => {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lng + 180) * Math.PI) / 180;
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
};

function shapeObjects(ring, lat, lng, colour, fill, dashed, radius) {
  const pts = ring.map(([lo, la]) => toVec(la, lo, radius));
  const objects = [];
  const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
  const lineMat = dashed
    ? new THREE.LineDashedMaterial({ color: colour, dashSize: 0.02, gapSize: 0.02 })
    : new THREE.LineBasicMaterial({ color: colour });
  const line = new THREE.Line(lineGeo, lineMat);
  if (dashed) line.computeLineDistances();
  objects.push(line);
  if (fill > 0) {
    // A triangle fan from ground zero out to the ring.
    const centre = toVec(lat, lng, radius);
    const verts = [];
    for (let i = 0; i < pts.length - 1; i += 1) verts.push(centre.x, centre.y, centre.z, pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: fill, side: THREE.DoubleSide, depthWrite: false }));
    objects.push(mesh);
  }
  return objects;
}

export default function NukeGlobeRings({ globeRadius = 5 }) {
  const s = useNuke();
  const beacon = useRef();

  const objects = useMemo(() => {
    if (!s.on || !s.gz) return [];
    const { lat, lng } = s.gz;
    const out = [];
    const f = falloutFor({ kt: s.kt, burst: s.burst });
    // Just above the surface; each inner zone a hair higher so the worse zone wins the z-fight.
    let r = globeRadius * 1.0015;
    if (f) out.push(...shapeObjects(falloutRing(lat, lng, f, s.wind), lat, lng, f.colour, 0.14, true, r));
    for (const z of zonesFor({ kt: s.kt, burst: s.burst })) {
      r += globeRadius * 0.00015;
      out.push(...shapeObjects(circleRing(lat, lng, z.radiusKm, 72), lat, lng, z.colour, z.fill, !!z.dashed, r));
    }
    return out;
  }, [s.on, s.gz, s.kt, s.burst, s.wind, globeRadius]);

  useFrame(({ clock }) => {
    if (beacon.current) beacon.current.scale.setScalar(1 + 0.3 * Math.sin(clock.elapsedTime * 3));
  });

  if (!s.on || !s.gz) return null;
  const at = toVec(s.gz.lat, s.gz.lng, globeRadius * 1.02);
  return (
    <group name="nuke-radius-layer">
      {objects.map((o, i) => <primitive key={`${s.kt}-${s.burst}-${i}`} object={o} />)}
      {/* A translucent red halo, bigger than the blue "me" pin that usually sits on the same
          spot, so ground zero is never hidden under it. */}
      <mesh ref={beacon} position={at.toArray()}>
        <sphereGeometry args={[0.42, 24, 24]} />
        <meshBasicMaterial color="#ef4444" transparent opacity={0.55} depthWrite={false} />
      </mesh>
    </group>
  );
}
