import { describe, it, expect } from 'vitest';
import { packFeature, unpackFeature } from './sheltersStatic';

describe('prebuilt shelters records', () => {
  it('round-trips a full feature', () => {
    const f = { id: 'relation/972003', lat: 44.1, lng: -121.3, cat: 'reserve', kind: 'National park', name: 'Crater Lake', access: 'yes', operator: 'NPS', species: '', description: 'Deep lake' };
    expect(unpackFeature(packFeature(f))).toEqual(f);
  });

  it('cuts trailing empty fields and restores them', () => {
    const f = { id: 'node/34926156', lat: 43.52284, lng: -120.86566, cat: 'cave', kind: 'Cave entrance', name: 'Derrick Cave', access: '', operator: '', species: '', description: '' };
    const a = packFeature(f);
    expect(a).toEqual(['n34926156', 43.52284, -120.86566, 'cave', 'Cave entrance', 'Derrick Cave']);
    expect(unpackFeature(a)).toEqual(f);
  });

  it('keeps way and relation ids distinct from nodes', () => {
    for (const id of ['node/1', 'way/1', 'relation/1']) {
      const f = { id, lat: 1, lng: 2, cat: 'water', kind: 'Spring', name: '', access: '', operator: '', species: '', description: '' };
      expect(unpackFeature(packFeature(f)).id).toBe(id);
    }
  });
});
