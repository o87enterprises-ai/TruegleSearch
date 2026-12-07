import { describe, it, expect } from 'vitest';
import { categorize, normalise, cellsFor } from './sheltersData';

describe('shelters data', () => {
  it('sorts OSM tags into the four categories', () => {
    expect(categorize({ military: 'bunker' })).toBe('underground');
    expect(categorize({ emergency: 'fallout_shelter' })).toBe('underground');
    expect(categorize({ tunnel: 'yes', name: 'Old Rail Tunnel' })).toBe('underground');
    expect(categorize({ tunnel: 'yes' })).toBeNull(); // unnamed road tunnels are noise
    expect(categorize({ natural: 'cave_entrance' })).toBe('cave');
    expect(categorize({ man_made: 'silo' })).toBe('food');
    expect(categorize({ amenity: 'food_bank' })).toBe('food');
    expect(categorize({ man_made: 'storage_tank', content: 'grain' })).toBe('food');
    expect(categorize({ man_made: 'storage_tank', content: 'oil' })).toBeNull();
    expect(categorize({ man_made: 'water_tower' })).toBe('water');
    expect(categorize({ natural: 'spring' })).toBe('water');
    expect(categorize({ shop: 'bakery' })).toBeNull();
  });
  it('normalises nodes and ways (centre), keeps the mapped access, drops unplaceable ones', () => {
    const n = normalise({ type: 'node', id: 1, lat: 1, lon: 2, tags: { man_made: 'water_tower', access: 'private' } });
    expect(n).toMatchObject({ id: 'node/1', cat: 'water', kind: 'Water tower', access: 'private', lat: 1, lng: 2 });
    expect(normalise({ type: 'way', id: 2, center: { lat: 3, lon: 4 }, tags: { military: 'bunker' } }).kind).toBe('Bunker');
    expect(normalise({ type: 'way', id: 3, tags: { military: 'bunker' } })).toBeNull();
  });
  it('plans 0.5° cells and refuses a continent', () => {
    expect(cellsFor([-98.2, 38.1, -97.8, 38.4])).toHaveLength(2); // straddles a cell edge
    expect(cellsFor([-120, 30, -80, 45])).toBeNull();
  });
});
