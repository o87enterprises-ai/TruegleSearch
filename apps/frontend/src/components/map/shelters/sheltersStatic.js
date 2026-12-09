// Prebuilt Shelters & supplies data (built offline from OpenStreetMap by scripts/shelters/build.mjs).
//
// WHY: asking Overpass for a whole region is impossible, so zoomed-out views were empty. The
// build step reads a regional OSM extract once and writes static files; the app just fetches
// the few it needs. First-party, no third party sees the request, and it caches for offline.
//
//   overview.json       whole region, ~1 place per degree           (zoom < BLOCK_ZOOM)
//   b/<bx>_<by>.json    2 degree block, the most useful ~350 places  (BLOCK_ZOOM .. 9)
//   c/<x>_<y>.json      every place in one 0.5 degree cell           (the normal street-map load)
//   manifest.json       which cells / blocks exist ("not listed" = nothing mapped there)
//
// Kept free of browser-only imports so the Node build script can share pack/unpack.

export const BLOCK_ZOOM = 6.5;
const FIELDS = ['id', 'lat', 'lng', 'cat', 'kind', 'name', 'access', 'operator', 'species', 'description'];
const SHORT = { node: 'n', way: 'w', relation: 'r' };
const LONG = { n: 'node', w: 'way', r: 'relation' };

/** feature -> compact array (trailing empty strings cut). */
export function packFeature(f) {
  const a = FIELDS.map((k) => (k === 'id' ? `${SHORT[f.id.split('/')[0]] || 'n'}${f.id.split('/')[1]}` : f[k] ?? ''));
  while (a.length > 5 && a[a.length - 1] === '') a.pop();
  return a;
}

/** compact array -> feature, the shape normalise() returns. */
export function unpackFeature(a) {
  const f = {};
  FIELDS.forEach((k, i) => { f[k] = i === 0 ? `${LONG[a[0][0]] || 'node'}/${a[0].slice(1)}` : (a[i] ?? ''); });
  return f;
}

/** Where the files live: same origin on the web; the live site from the Android app (the files
 *  are not bundled into the APK, they would add tens of MB). */
export function staticBase() {
  const native = typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.();
  return native ? 'https://truegle.info/shelters/' : '/shelters/';
}

/** JSON from the static set, or null (404, offline, bad file). Never throws. */
export async function getStatic(rel, timeoutMs = 15000) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    const res = await fetch(staticBase() + rel, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    clearTimeout(t);
    if (!res.ok) return null;
    const j = await res.json();
    return Array.isArray(j) || (j && typeof j === 'object') ? j : null;
  } catch { return null; }
}

let manifestP = null;
/** { cells:Set, blocks:Set, block, cell, built, count } or null when the set is unreachable. */
export function getManifest() {
  manifestP ||= getStatic('manifest.json').then((m) => {
    if (!m || !m.cells) { manifestP = null; return null; }
    return { ...m, cells: new Set(m.cells), blocks: new Set(m.blocks) };
  });
  return manifestP;
}
