/**
 * Keyless place lookup (OpenStreetMap Nominatim), used when Mapbox is
 * unavailable: no token, a rejected token (401), or an outage.
 *
 * Why this exists: with the Mapbox token rejected in production every place
 * lookup failed — "Sacramento, CA", a zip code, "near me" with a typed town —
 * so the map never opened. A place lookup needs no key, so it should not
 * depend on one.
 *
 * Returns the SAME shape MapboxService.formatGeocodeResults does, so callers
 * (the routes, the frontend) cannot tell which provider answered:
 *   { address, position: { lon, lat }, type, relevance, context }
 *
 * Nominatim usage policy (https://operations.osmfoundation.org/policies/nominatim/):
 *   - at most 1 request per second          -> serialised through `gate`
 *   - an identifying User-Agent             -> project name + site, no person
 *   - cache results                         -> one hour, in memory only
 *   - no bulk / autocomplete-as-you-type    -> callers are one lookup per search
 * Results are attributed "© OpenStreetMap contributors" (ODbL); the attribution
 * is carried in `attribution` on the response objects' parent route, and the
 * map already credits OpenStreetMap.
 *
 * Nothing here is persisted: memory cache only, lost on restart.
 */
const axios = require('axios');

const BASE_URL = 'https://nominatim.openstreetmap.org';
const USER_AGENT = 'TruegleSearch/1.0 (+https://truegle.info)';
const TTL_MS = 60 * 60 * 1000;
const MAX_CACHE = 500;
const MIN_GAP_MS = 1100; // policy is 1 req/s; leave a margin

const cache = new Map();
let gate = Promise.resolve();

// unref: the pause must never be the thing that keeps a process alive.
const sleep = (ms) => new Promise((r) => { const t = setTimeout(r, ms); if (t.unref) t.unref(); });

/** Run `fn` no sooner than MIN_GAP_MS after the previous call started. */
function throttled(fn) {
  const run = gate.then(fn, fn);
  gate = run.then(() => sleep(MIN_GAP_MS), () => sleep(MIN_GAP_MS));
  return run;
}

function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > TTL_MS) { cache.delete(key); return undefined; }
  return hit.value;
}

function cacheSet(key, value) {
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), value });
}

/** Nominatim's address granularity -> the type names the app already uses. */
function typeOf(item) {
  const t = item.addresstype || item.type || '';
  if (/^(city|town|village|hamlet|suburb|neighbourhood|municipality|county|state|postcode|country|administrative)$/.test(t)) return 'place';
  if (/^(house|building|road|residential|street|house_number)$/.test(t)) return 'address';
  return 'poi';
}

function formatItem(item) {
  const lat = parseFloat(item.lat);
  const lon = parseFloat(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const a = item.address || {};
  const context = [];
  const town = a.city || a.town || a.village || a.hamlet;
  if (town) context.push({ type: 'place', text: town });
  if (a.state) context.push({ type: 'region', text: a.state });
  if (a.postcode) context.push({ type: 'postcode', text: a.postcode });
  return {
    address: item.display_name,
    position: { lon, lat },
    type: typeOf(item),
    // Nominatim's `importance` (0-1) is the closest honest equivalent. It is
    // deliberately NOT inflated: the frontend only opens a map unprompted for
    // a bare phrase when relevance >= 0.85, and OSM rarely says that, which
    // keeps ordinary searches from sprouting maps.
    relevance: Number.isFinite(item.importance) ? item.importance : 0.5,
    context,
  };
}

/**
 * Forward geocode. Same call shape as MapboxService.geocode(address, options).
 * Returns [] when nothing matches; throws on a network / HTTP failure.
 */
async function geocode(address, options = {}) {
  const q = String(address || '').trim();
  if (!q) return [];
  const { limit = 1, country = 'us', proximity = null } = options;

  const params = {
    q,
    format: 'jsonv2',
    addressdetails: 1,
    limit: Math.min(Math.max(parseInt(limit, 10) || 1, 1), 10),
  };
  if (country) params.countrycodes = String(country).toLowerCase();
  // Bias (not filter) toward the visitor: a ~1 degree box, bounded=0.
  if (Array.isArray(proximity) && proximity.length === 2
    && Number.isFinite(proximity[0]) && Number.isFinite(proximity[1])) {
    const [lon, lat] = proximity;
    params.viewbox = `${lon - 0.5},${lat + 0.5},${lon + 0.5},${lat - 0.5}`;
    params.bounded = 0;
  }

  const key = `f:${JSON.stringify(params)}`;
  const cached = cacheGet(key);
  if (cached) return cached;

  const response = await throttled(() => axios.get(`${BASE_URL}/search`, {
    params,
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    timeout: 10000,
  }));
  const out = (Array.isArray(response.data) ? response.data : []).map(formatItem).filter(Boolean);
  cacheSet(key, out);
  return out;
}

/**
 * Reverse geocode. Same call shape as MapboxService.reverseGeocode(lon, lat).
 * Returns null when nothing is there.
 */
async function reverseGeocode(lon, lat) {
  const nLon = Number(lon);
  const nLat = Number(lat);
  if (!Number.isFinite(nLon) || !Number.isFinite(nLat)) return null;

  // ~100 m grid: neighbours share an answer, and the key never holds a
  // precise position longer than the in-memory TTL.
  const key = `r:${nLat.toFixed(3)},${nLon.toFixed(3)}`;
  const cached = cacheGet(key);
  if (cached !== undefined) return cached;

  const response = await throttled(() => axios.get(`${BASE_URL}/reverse`, {
    params: { lat: nLat, lon: nLon, format: 'jsonv2', addressdetails: 1, zoom: 18 },
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    timeout: 10000,
  }));
  const item = response.data && !response.data.error ? formatItem(response.data) : null;
  const out = item ? { address: item.address, type: item.type, context: item.context } : null;
  cacheSet(key, out);
  return out;
}

function _resetForTests() {
  cache.clear();
  gate = Promise.resolve();
}

module.exports = { geocode, reverseGeocode, _resetForTests, USER_AGENT };
