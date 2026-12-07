// Save map pictures for offline.
//
// WHY: the street map is raster tiles fetched live from OpenStreetMap's public tile server.
// public/sw.js already keeps tiles you have LOOKED AT; this saves a whole area on purpose, so
// an area you never visited still draws with no signal. It writes to the same Cache API store
// the service worker reads (`truegle-tiles-v1`), so a saved tile is served with no network
// whether or not the worker is running.
//
// FAIR USE: tile.openstreetmap.org is donated infrastructure and its policy discourages bulk
// downloading. So this is deliberately small: a hard cap per press (default 450 tiles, a few
// MB), four at a time, only when the person asks, and never in the background. For anything
// bigger, host your own tiles (a $0-budget item to revisit — see HANDOFF).

export const TILE_CACHE = 'truegle-tiles-v1';
const TILE_URL = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
export const MAX_TILE_ZOOM = 17;

const xOf = (lng, z) => Math.floor(((lng + 180) / 360) * 2 ** z);
const yOf = (lat, z) => {
  const r = (Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};

/** Tile list covering [w, s, e, n] from `zmin` upward, adding whole zoom levels while they
 *  fit under `cap`. Always includes at least `zmin`'s level if it fits. */
export function tilesFor(bbox, zmin, zmax = MAX_TILE_ZOOM, cap = 450) {
  const [w, s, e, n] = bbox;
  const out = []; let topZ = null;
  for (let z = zmin; z <= Math.min(zmax, MAX_TILE_ZOOM); z += 1) {
    const x0 = xOf(w, z); const x1 = xOf(e, z); const y0 = yOf(n, z); const y1 = yOf(s, z);
    const count = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (out.length + count > cap) break;
    for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) out.push({ z, x, y });
    topZ = z;
  }
  return { tiles: out, topZ };
}

/** Download them. Returns { saved, already, failed, topZ }. Never throws. */
export async function saveTiles(bbox, { zmin = 10, zmax = MAX_TILE_ZOOM, cap = 450, onProgress } = {}) {
  const { tiles, topZ } = tilesFor(bbox, zmin, zmax, cap);
  let saved = 0; let already = 0; let failed = 0; let i = 0; let done = 0;
  let cache = null;
  try { cache = await caches.open(TILE_CACHE); } catch { return { saved: 0, already: 0, failed: tiles.length, topZ }; }
  const worker = async () => {
    while (i < tiles.length) {
      const { z, x, y } = tiles[i]; i += 1;
      const url = TILE_URL(z, x, y);
      try {
        if (await cache.match(url)) already += 1;
        else {
          const res = await fetch(url, { credentials: 'omit' });
          if (!res.ok) throw new Error(String(res.status));
          await cache.put(url, res);
          saved += 1;
        }
      } catch { failed += 1; }
      done += 1; onProgress?.(done, tiles.length);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return { saved, already, failed, topZ };
}
