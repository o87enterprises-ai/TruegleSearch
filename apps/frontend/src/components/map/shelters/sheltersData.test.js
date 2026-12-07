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

import { dedupe, compass } from './sheltersData';
import { tilesFor } from './tilePack';
import { fieldNote, bandFor } from './fieldGuide';

describe('lakes, reserves, hunting, offline tiles', () => {
  it('categorises the new kinds', () => {
    expect(categorize({ natural: 'water', water: 'lake', name: 'Lake X' })).toBe('fresh');
    expect(categorize({ natural: 'water', water: 'lake' })).toBeNull(); // unnamed
    expect(categorize({ natural: 'water', name: 'Salt Pan', salt: 'yes' })).toBeNull();
    expect(categorize({ waterway: 'river', name: 'Big River' })).toBe('fresh');
    expect(categorize({ leisure: 'nature_reserve', name: 'Pine Reserve' })).toBe('reserve');
    expect(categorize({ boundary: 'national_park', name: 'Some NP' })).toBe('reserve');
    expect(categorize({ boundary: 'protected_area', name: 'Smith Wildlife Management Area' })).toBe('hunting');
    expect(categorize({ amenity: 'hunting_stand' })).toBe('hunting');
  });
  it('keeps one pin per river name per area', () => {
    const r = (id, lat) => ({ id, name: 'Big River', kind: 'River', lat, lng: 5 });
    expect(dedupe([r('a', 1), r('b', 1.01), r('c', 1.5)])).toHaveLength(2);
  });
  it('gives climate-band notes and says it is general', () => {
    expect(bandFor(5)).toBe('tropical'); expect(bandFor(-45)).toBe('cool'); expect(bandFor(70)).toBe('arctic');
    const n = fieldNote({ cat: 'hunting', lat: 40, lng: 0 });
    expect(n.lines.map((l) => l[0])).toContain('Game');
    expect(fieldNote({ cat: 'cave', lat: 1, lng: 1 })).toBeNull();
  });
  it('plans a bounded tile list, adding whole zoom levels', () => {
    const box = [-98.1, 38.4, -98.0, 38.5];
    const { tiles, topZ } = tilesFor(box, 10, 17, 450);
    expect(tiles.length).toBeLessThanOrEqual(450); expect(topZ).toBeGreaterThanOrEqual(10);
    expect(tilesFor(box, 10, 17, 1).tiles).toHaveLength(0); // first level over the cap: nothing, not a partial level
    expect(tilesFor(box, 10, 17, 1).topZ).toBeNull();
    expect(compass(0)).toBe('N'); expect(compass(95)).toBe('E');
  });
});
