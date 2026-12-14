// The arcade's files (about 31 MB). Too big for the automatic offline pack, so they are kept
// only when the player is opened or "Save for offline" is pressed. public/sw.js serves them.
// The Android app ships them inside the APK.
export const ARCADE_CACHE = 'truegle-arcade-v3'; // keep in step with public/sw.js
export const DOOM_PAGE = '/doom/index.html';
const FILES = [DOOM_PAGE, ...['boot.js', 'engine.js', 'index.wasm', 'index.data', 'freedoom1.wad.part1', 'freedoom1.wad.part2']
  .map((f) => `/doom/${f}`)];

export async function arcadeSaved() {
  if (typeof caches === 'undefined') return false;
  const cache = await caches.open(ARCADE_CACHE);
  const hits = await Promise.all(FILES.map((f) => cache.match(f, { ignoreVary: true })));
  return hits.every(Boolean);
}

export async function saveArcade() {
  const cache = await caches.open(ARCADE_CACHE);
  await Promise.all(FILES.map(async (f) => {
    const res = await fetch(f);
    if (!res.ok) throw new Error(`${f} ${res.status}`);
    // Cloudflare Pages redirects *.html; a "redirected" response cannot answer a page load.
    await cache.put(f, res.redirected ? new Response(await res.blob(), { headers: res.headers }) : res);
  }));
}
