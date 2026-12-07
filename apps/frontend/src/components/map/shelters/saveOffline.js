import { loadArea } from './sheltersData';
import { saveTiles } from './tilePack';

/** One press = the places AND the map picture for a box, on the device. */
export async function saveOffline(bbox, { zmin = 10, onProgress } = {}) {
  onProgress?.('places');
  const places = await loadArea(bbox, { force: true });
  const tiles = await saveTiles(bbox, { zmin, onProgress: (d, t) => onProgress?.('map', d, t) });
  return { places, tiles };
}

/** A square box `km` from a point on each side → [w, s, e, n]. */
export function boxAround(lat, lng, km) {
  const dLat = km / 111.2; const dLng = km / (111.2 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  return [lng - dLng, lat - dLat, lng + dLng, lat + dLat];
}

export function savedMessage({ places, tiles }) {
  if (tiles.topZ === null) return `Saved ${places.features.length} places, but this area is too big to save the map picture — zoom in closer and save again`;
  const bits = [`${places.features.length} places`, `${tiles.saved + tiles.already} map tiles (detail to zoom ${tiles.topZ})`];
  const bad = places.missing + tiles.failed;
  return `Saved ${bits.join(' + ')}${bad ? ` (${bad} part${bad === 1 ? '' : 's'} could not be reached — try again with signal)` : ''}`;
}
