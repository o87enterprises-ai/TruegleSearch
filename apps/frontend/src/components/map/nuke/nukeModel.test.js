import { describe, it, expect } from 'vitest';
import {
  zonesFor, falloutFor, estimateCasualties, verdictAt, circleRing, distanceKm,
  zonesGeoJSON, blastBounds, roundPeople, warningText, formatDistance, formatYield,
} from './nukeModel';

const r = (kt, id, burst = 'air') => zonesFor({ kt, burst }).find((z) => z.id === id).radiusKm;

describe('nukeModel — reproduces the published Glasstone & Dolan air-burst ranges', () => {
  // The four yields in the table are anchors, so the model must return them exactly.
  const table = {
    1: { heavy: 0.2, moderate: 0.6, light: 1.7, burn: 0.6 },
    20: { heavy: 0.6, moderate: 1.7, light: 4.7, burn: 2.5 },
    1000: { heavy: 2.4, moderate: 6.2, light: 17, burn: 12 },
    20000: { heavy: 6.4, moderate: 17, light: 47, burn: 38 },
  };
  for (const [kt, row] of Object.entries(table)) {
    for (const [id, km] of Object.entries(row)) {
      it(`${kt} kt ${id} = ${km} km`, () => expect(r(Number(kt), id)).toBeCloseTo(km, 6));
    }
  }

  it('grows with yield, and the zones nest', () => {
    for (const kt of [0.5, 5, 15, 100, 300, 1000, 5000, 50000, 100000]) {
      const z = Object.fromEntries(zonesFor({ kt }).map((x) => [x.id, x.radiusKm]));
      expect(z.fireball).toBeLessThan(z.heavy);
      expect(z.heavy).toBeLessThan(z.moderate);
      expect(z.moderate).toBeLessThan(z.light);
      expect(z.radiation).toBeLessThanOrEqual(z.heavy * 1.05 + 1e-9);
    }
    expect(r(300, 'moderate')).toBeGreaterThan(r(100, 'moderate'));
  });

  it('a 1 Mt fireball is about 0.87 km in radius (5,700 ft across)', () => {
    expect(r(1000, 'fireball')).toBeCloseTo(0.87, 2);
  });

  it('a ground burst has smaller blast rings than an air burst of the same yield', () => {
    expect(r(1000, 'moderate', 'surface')).toBeLessThan(r(1000, 'moderate'));
    expect(r(1000, 'fireball', 'surface')).toBeGreaterThan(r(1000, 'fireball'));
  });

  it('only a ground burst has a fallout plume', () => {
    expect(falloutFor({ kt: 1000, burst: 'air' })).toBeNull();
    const f = falloutFor({ kt: 1000, burst: 'surface' });
    expect(f.lengthKm).toBeCloseTo(120, 5);
    expect(f.widthKm).toBeLessThan(f.lengthKm);
  });
});

describe('nukeModel — people', () => {
  it('a megaton on a dense city kills hundreds of thousands in day one, and more are hurt', () => {
    const c = estimateCasualties({ kt: 1000, burst: 'air', perKm2: 4000 });
    expect(c.killed).toBeGreaterThan(300_000);
    expect(c.killed).toBeLessThan(1_000_000);
    expect(c.injured).toBeGreaterThan(c.killed * 0.5);
    expect(c.exposed).toBeGreaterThan(c.killed + c.injured);
  });
  it('empty land has no casualties', () => {
    expect(estimateCasualties({ kt: 1000, perKm2: 0 }).killed).toBe(0);
  });
  it('rounds to two figures, never false precision', () => {
    expect(roundPeople(566_432)).toBe('570,000');
    expect(roundPeople(41)).toBe('41');
    expect(roundPeople(0)).toBe('0');
  });
});

describe('nukeModel — survival verdicts', () => {
  it('puts distances in the right band', () => {
    const o = { kt: 1000, burst: 'air' };
    expect(verdictAt(0.5, o).band.id).toBe('fireball');
    expect(verdictAt(2, o).band.id).toBe('heavy');
    expect(verdictAt(5, o).band.id).toBe('moderate');
    expect(verdictAt(10, o).band.id).toBe('light');
    expect(verdictAt(30, o).band).toBeNull();
    expect(verdictAt(10, o).burned).toBe(true);
    expect(verdictAt(15, o).burned).toBe(false);
  });
  it('says how long the warning is', () => {
    expect(warningText(17)).toMatch(/50 seconds/);
    expect(warningText(0.5)).toMatch(/no warning/);
  });
});

describe('nukeModel — geometry', () => {
  it('a drawn ring really is radiusKm from the centre, and closes', () => {
    const ring = circleRing(40.7, -74, 6.2, 60);
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    for (const [lng, lat] of ring) expect(distanceKm(40.7, -74, lat, lng)).toBeCloseTo(6.2, 1);
  });
  it('builds GeoJSON for every zone, plus the plume for a ground burst', () => {
    const air = zonesGeoJSON({ lat: 0, lng: 0, kt: 1000, burst: 'air', windToDeg: 90 });
    const gnd = zonesGeoJSON({ lat: 0, lng: 0, kt: 1000, burst: 'surface', windToDeg: 90 });
    expect(air.features).toHaveLength(6);
    expect(gnd.features).toHaveLength(7);
    // The plume runs east: its easternmost point is far east of ground zero.
    const plume = gnd.features.find((f) => f.properties.id === 'fallout');
    expect(Math.max(...plume.geometry.coordinates[0].map((p) => p[0]))).toBeGreaterThan(0.9);
  });
  it('bounds contain the outermost ring', () => {
    const [w, s, e, n] = blastBounds({ lat: 10, lng: 20, kt: 1000, burst: 'air' });
    expect(n - s).toBeGreaterThan(0.25); // 34 km ≈ 0.31°
    expect(e).toBeGreaterThan(20);
    expect(w).toBeLessThan(20);
  });
  it('formats distances and yields', () => {
    expect(formatDistance(6.2, 'km')).toBe('6.2 km');
    expect(formatDistance(6.2, 'mi')).toBe('3.9 mi');
    expect(formatDistance(0.05, 'km')).toBe('50 m');
    expect(formatYield(1000)).toBe('1 Mt');
    expect(formatYield(15)).toBe('15 kt');
    expect(formatYield(50000)).toBe('50 Mt');
  });
});
