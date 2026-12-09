// SHELTERS & SUPPLIES — public places a person might head for, from OpenStreetMap.
//
// WHAT THIS IS: a read-only view of what OpenStreetMap volunteers have mapped (bunkers,
// named tunnels, cave entrances, grain silos and food banks, water towers and springs, named
// lakes and rivers, nature reserves and parks, hunting / game-management areas and stands).
// WHAT IT IS NOT: permission to be there. Most of these are private, military, utility or
// farm property; many are locked, flooded or dangerous. Every popup says so and shows the
// mapped `access` tag. OSM is also incomplete and sometimes wrong — treat a pin as a lead
// to check, never as a promise.
//
// OFFLINE: results are cached per 0.5° cell in IndexedDB the first time an area is viewed,
// and "Save this area" fetches every cell in view on purpose. The cache is never expired
// while offline. PRIVACY: the only network call is Overpass (already used by the map's place
// search); it sees the box being viewed, nothing else, and nothing is stored server-side.
// The copy on the device is the reader's own.

import { getStatic, getManifest, unpackFeature, BLOCK_ZOOM } from './sheltersStatic.js'; // explicit .js: scripts/shelters/build.mjs imports this file under plain Node

export const SHELTER_MIN_ZOOM = 9;
export const CELL = 0.5;
const MAX_CELLS = 12;
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const FRESH_MS = 30 * 24 * 3600 * 1000;

export const CATEGORIES = {
  underground: {
    label: 'Bunkers & tunnels', colour: '#c084fc',
    warn: 'Many bunkers are military or sealed, and old tunnels flood, collapse or hold bad air. Do not enter without permission or if it is marked unsafe. Blast shelters work only if they are structurally sound and ventilated.',
  },
  cave: {
    label: 'Caves', colour: '#fb923c',
    warn: 'Caves can have bad air, sudden flooding, falls and disease (bats). They protect from fallout only if deep; stay out of flood-prone ones. Never go alone, never without light and a way to find the exit.',
  },
  food: {
    label: 'Food stores & silos', colour: '#facc15',
    warn: 'Almost always private property. Grain silos are deadly to enter (engulfment, dust explosions, toxic gas). Treat it as a place to ask the owner or a food bank, not a place to take from.',
  },
  water: {
    label: 'Water towers & springs', colour: '#38bdf8',
    warn: 'Towers belong to a utility and are not for entry or climbing. A spring or well may be contaminated; settle, filter and boil it before drinking.',
  },
  fresh: {
    label: 'Lakes & rivers', colour: '#22d3ee',
    warn: 'A natural source of water and fish, but never drink it untreated: filter and boil. Shores may be private, flooded or unsafe, and cold water kills quickly.',
  },
  reserve: {
    label: 'Reserves & parks', colour: '#4ade80',
    warn: 'Public land with wildlife, water and shelter, but rules often forbid hunting, fires or camping. Boundaries are approximate: check signs and the managing agency.',
  },
  hunting: {
    label: 'Hunting areas', colour: '#f87171',
    warn: 'Hunting needs a licence, an open season and a safe backstop. Other hunters may be present: wear blaze orange in season. Boundaries and rules vary; ask the agency that manages it.',
  },
};

// [tag test, category]. First match wins, in this order.
const RULES = [
  [(t) => t.emergency === 'fallout_shelter' || t.amenity === 'shelter' && t.shelter_type === 'fallout_shelter', 'underground'],
  [(t) => t.military === 'bunker' || t.building === 'bunker' || t.bunker_type, 'underground'],
  [(t) => t.tunnel === 'yes' && t.name || t.man_made === 'adit' || t.railway === 'abandoned' && t.tunnel, 'underground'],
  [(t) => t.amenity === 'hunting_stand' || ((t.boundary || t.leisure) && /wildlife management|game (land|reserve|management|area)|hunting|state game/i.test(`${t.protection_title || ''} ${t.name || ''}`)) || (t.hunting === 'yes' && t.name), 'hunting'],
  [(t) => t.name && (t.leisure === 'nature_reserve' || t.boundary === 'national_park' || t.boundary === 'protected_area'), 'reserve'],
  [(t) => t.name && t.salt !== 'yes' && ((t.natural === 'water' && !/^(wastewater|basin|reflecting_pool|moat|fountain)$/.test(t.water || '')) || t.waterway === 'river'), 'fresh'],
  [(t) => t.natural === 'cave_entrance', 'cave'],
  [(t) => t.man_made === 'silo' || t.building === 'silo' || t.building === 'granary' || t.building === 'grain_bin' || t.amenity === 'food_bank' || (t.man_made === 'storage_tank' && /grain|food/.test(t.content || '')), 'food'],
  [(t) => t.man_made === 'water_tower' || t.natural === 'spring' || t.man_made === 'water_well', 'water'],
];

export function categorize(tags = {}) {
  for (const [test, cat] of RULES) if (test(tags)) return cat;
  return null;
}

const NAMES = {
  fallout_shelter: 'Fallout shelter', bunker: 'Bunker', cave_entrance: 'Cave entrance', silo: 'Silo', granary: 'Granary',
  grain_bin: 'Grain bin', food_bank: 'Food bank', water_tower: 'Water tower', spring: 'Spring', water_well: 'Water well', adit: 'Mine adit',
};
function kind(t, cat) {
  if (cat === 'hunting') return t.amenity === 'hunting_stand' ? 'Hunting stand' : 'Hunting / game area';
  if (cat === 'reserve') return t.boundary === 'national_park' ? 'National park' : t.leisure === 'nature_reserve' ? 'Nature reserve' : 'Protected area';
  if (cat === 'fresh') return t.waterway ? 'River' : ({ lake: 'Lake', reservoir: 'Reservoir', pond: 'Pond', river: 'River', oxbow: 'Oxbow lake' })[t.water] || 'Water body';
  return NAMES[t.emergency] || (t.military === 'bunker' || t.building === 'bunker' ? NAMES.bunker : null) || NAMES[t.natural] || NAMES[t.man_made] || NAMES[t.building] || NAMES[t.amenity]
    || (t.tunnel ? 'Tunnel' : 'Place');
}

export function normalise(el) {
  const t = el.tags || {};
  const cat = categorize(t);
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (!cat || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return {
    id: `${el.type}/${el.id}`, lat, lng, cat, kind: kind(t, cat), name: t.name || '',
    access: t.access || t['access:conditional'] || '', operator: t.operator || '', species: t.species || t['species:en'] || '', description: t.description || t.note || '',
  };
}

const q = (s, w, n, e) => `[out:json][timeout:25];(`
  + `nwr["emergency"="fallout_shelter"](${s},${w},${n},${e});`
  + `nwr["military"="bunker"](${s},${w},${n},${e});nwr["building"="bunker"](${s},${w},${n},${e});nwr["bunker_type"](${s},${w},${n},${e});`
  + `nwr["tunnel"="yes"]["name"](${s},${w},${n},${e});nwr["man_made"="adit"](${s},${w},${n},${e});`
  + `nwr["natural"="cave_entrance"](${s},${w},${n},${e});`
  + `nwr["man_made"="silo"](${s},${w},${n},${e});nwr["building"~"^(silo|granary|grain_bin)$"](${s},${w},${n},${e});nwr["amenity"="food_bank"](${s},${w},${n},${e});`
  + `nwr["man_made"="storage_tank"]["content"~"grain|food"](${s},${w},${n},${e});`
  + `nwr["man_made"="water_tower"](${s},${w},${n},${e});nwr["natural"="spring"](${s},${w},${n},${e});nwr["man_made"="water_well"](${s},${w},${n},${e});`
  + `nwr["natural"="water"]["name"](${s},${w},${n},${e});nwr["waterway"="river"]["name"](${s},${w},${n},${e});`
  + `nwr["leisure"="nature_reserve"]["name"](${s},${w},${n},${e});nwr["boundary"="national_park"]["name"](${s},${w},${n},${e});nwr["boundary"="protected_area"]["name"](${s},${w},${n},${e});`
  + `nwr["amenity"="hunting_stand"](${s},${w},${n},${e});nwr["hunting"="yes"]["name"](${s},${w},${n},${e});`
  + `);out center tags 3000;`;

/** A river is many mapped segments with one name: keep one pin per name per ~0.1°. */
export function dedupe(list) {
  const seen = new Map();
  for (const f of list) {
    const k = f.kind === 'River' ? `${f.name}|${Math.round(f.lat / 0.1)}|${Math.round(f.lng / 0.1)}` : f.id;
    if (!seen.has(k)) seen.set(k, f);
  }
  return [...seen.values()];
}

/** The 0.5° cells covering [w, s, e, n], or null when that is too many (zoom in). */
export function cellsFor(bbox) {
  const [w, s, e, n] = bbox;
  const x0 = Math.floor(w / CELL); const x1 = Math.floor(e / CELL);
  const y0 = Math.floor(s / CELL); const y1 = Math.floor(n / CELL);
  if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_CELLS) return null;
  const out = [];
  for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) out.push({ key: `v2_${x}_${y}`, w: x * CELL, s: y * CELL, e: (x + 1) * CELL, n: (y + 1) * CELL });
  return out;
}

// ── IndexedDB (one tiny store; falls back to memory when private mode forbids it) ──
let dbp = null;
const mem = new Map();
function db() {
  dbp ||= new Promise((resolve) => {
    try {
      const r = indexedDB.open('truegle_shelters', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('cells');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbp;
}
async function idbGet(key) {
  const d = await db();
  if (!d) return mem.get(key);
  return new Promise((res) => { const r = d.transaction('cells').objectStore('cells').get(key); r.onsuccess = () => res(r.result); r.onerror = () => res(undefined); });
}
async function idbPut(key, val) {
  const d = await db();
  if (!d) { mem.set(key, val); return; }
  await new Promise((res) => { const tx = d.transaction('cells', 'readwrite'); tx.objectStore('cells').put(val, key); tx.oncomplete = res; tx.onerror = res; });
}

async function fetchCell(c) {
  let last;
  for (const url of ENDPOINTS) {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 20000);
      const res = await fetch(url, { method: 'POST', body: `data=${encodeURIComponent(q(c.s, c.w, c.n, c.e))}`, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      clearTimeout(t);
      if (!res.ok) throw new Error(`overpass ${res.status}`);
      const json = await res.json();
      return (json.elements || []).map(normalise).filter(Boolean);
    } catch (err) { last = err; }
  }
  throw last;
}

/** One cell from the prebuilt static set: the list, [] when the set says nothing is mapped
 *  there, or null when the set does not cover it (so the caller asks Overpass instead). */
async function fromStatic(c) {
  const m = await getManifest();
  if (!m) return null;
  const x = Math.round(c.w / CELL); const y = Math.round(c.s / CELL);
  if (m.cells.has(`${x}_${y}`)) {
    const rows = await getStatic(`c/${x}_${y}.json`);
    return Array.isArray(rows) ? rows.map(unpackFeature) : null;
  }
  return m.blocks.has(`${Math.floor(c.w / m.block)}_${Math.floor(c.s / m.block)}`) ? [] : null;
}

/**
 * Features for the cells in `bbox`: from the device when saved (and fresh, or we cannot reach
 * the network), else the prebuilt static set, else Overpass; saved on the device either way.
 * `force` re-fetches (the "Save this area" button).
 * Returns { features, missing } — `missing` counts cells with neither cache nor network.
 */
export async function loadArea(bbox, { force = false, onProgress } = {}) {
  const cells = cellsFor(bbox);
  if (!cells) return { features: [], missing: 0, tooBig: true };
  const seen = new Map(); let missing = 0; let done = 0;
  for (const c of cells) {
    const hit = await idbGet(c.key);
    let list = hit?.features;
    if (force || !hit || Date.now() - hit.t > FRESH_MS) {
      try {
        list = (await fromStatic(c)) ?? (await fetchCell(c));
        await idbPut(c.key, { t: Date.now(), features: list });
      } catch { /* keep a stale copy if there is one */ if (!hit) missing += 1; }
    }
    for (const f of list || []) seen.set(f.id, f);
    done += 1; onProgress?.(done, cells.length);
  }
  return { features: dedupe([...seen.values()]), missing, tooBig: false };
}

/** Saved places within `km` of a point, nearest first. Reads ONLY the device — no network —
 *  so it works with no signal. `cellsMissing` counts cells never saved. */
export async function nearbyCached(lat, lng, km = 25, limit = 8) {
  const dLat = km / 111.2; const dLng = km / (111.2 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  const cells = cellsFor([lng - dLng, lat - dLat, lng + dLng, lat + dLat]);
  if (!cells) return { items: [], cellsMissing: 0 };
  const all = new Map(); let cellsMissing = 0;
  for (const c of cells) {
    const hit = await idbGet(c.key);
    if (!hit) cellsMissing += 1;
    for (const f of hit?.features || []) all.set(f.id, f);
  }
  const rad = Math.PI / 180;
  const items = dedupe([...all.values()]).map((f) => {
    const dy = (f.lat - lat) * 111.2; const dx = (f.lng - lng) * 111.2 * Math.cos(lat * rad);
    return { ...f, km: Math.hypot(dx, dy), bearing: (Math.atan2(dx, dy) / rad + 360) % 360 };
  }).filter((f) => f.km <= km).sort((a, b) => a.km - b.km);
  return { items: items.slice(0, limit), cellsMissing };
}

export const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const compass = (deg) => COMPASS[Math.round(deg / 45) % 8];

/** Every place saved on this device (all cells), for the world views. Device only, no network. */
export async function loadAllCached(max = 2500) {
  const d = await db();
  const lists = [];
  if (!d) mem.forEach((v, k) => { if (k.startsWith('v2_')) lists.push(v.features || []); });
  else {
    await new Promise((res) => {
      const r = d.transaction('cells').objectStore('cells').openCursor();
      r.onsuccess = () => { const c = r.result; if (c) { if (String(c.key).startsWith('v2_')) lists.push(c.value?.features || []); c.continue(); } else res(); };
      r.onerror = res;
    });
  }
  const all = dedupe(lists.flat());
  if (all.length <= max) return all;
  const step = all.length / max; // thin evenly rather than cut a region off
  return Array.from({ length: max }, (_, i) => all[Math.floor(i * step)]);
}

const inBox = (f, [w, s, e, n]) => f.lat >= s && f.lat <= n && f.lng >= w && f.lng <= e;

/** A static overview / block file, kept on the device; an old copy beats nothing when offline. */
async function pickStatic(key, rel) {
  const hit = await idbGet(key);
  if (hit && Date.now() - hit.t < FRESH_MS) return hit.features;
  const rows = await getStatic(rel);
  if (Array.isArray(rows)) { const features = rows.map(unpackFeature); await idbPut(key, { t: Date.now(), features }); return features; }
  return hit?.features ?? null;
}

/**
 * Save the WHOLE prebuilt set on this device so every zoom works with no signal: the overview,
 * every block and every cell. Already-saved (fresh) cells are skipped, so it resumes after an
 * interruption. { ok, count, failed } — `ok` false means the set could not be reached at all.
 */
export async function saveAllStatic({ onProgress } = {}) {
  const m = await getManifest();
  if (!m) return { ok: false, count: 0, failed: 0 };
  const jobs = [
    () => pickStatic('ov1', 'overview.json'),
    ...[...m.blocks].map((k) => () => pickStatic(`b1_${k}`, `b/${k}.json`)),
    ...[...m.cells].map((k) => async () => {
      const hit = await idbGet(`v2_${k}`);
      if (hit && Date.now() - hit.t < FRESH_MS) return hit.features;
      const rows = await getStatic(`c/${k}.json`);
      if (!Array.isArray(rows)) return null;
      const features = rows.map(unpackFeature);
      await idbPut(`v2_${k}`, { t: Date.now(), features });
      return features;
    }),
  ];
  let next = 0; let done = 0; let failed = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const job = jobs[next]; next += 1;
      try { if (!(await job())) failed += 1; } catch { failed += 1; }
      done += 1;
      if (done % 20 === 0 || done === jobs.length) onProgress?.(done, jobs.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return { ok: true, count: m.count || 0, failed };
}

/**
 * The zoomed-out picture (below SHELTER_MIN_ZOOM): the most useful places across the view from
 * the prebuilt static set, kept on the device after the first look so it works offline too.
 * Falls back to whatever the person has saved. { features, source: 'static' | 'saved' }
 */
export async function loadOverview(bbox, zoom) {
  const pick = pickStatic;
  const [w, s, e, n] = bbox;
  let list = null;
  const bx0 = Math.floor(w / 2); const bx1 = Math.floor(e / 2); const by0 = Math.floor(s / 2); const by1 = Math.floor(n / 2);
  if (zoom >= BLOCK_ZOOM && (bx1 - bx0 + 1) * (by1 - by0 + 1) <= 24) {
    const m = await getManifest();
    for (let x = bx0; x <= bx1; x += 1) {
      for (let y = by0; y <= by1; y += 1) {
        const k = `${x}_${y}`;
        if (m && !m.blocks.has(k)) continue; // nothing mapped in that block
        const got = await pick(`b1_${k}`, `b/${k}.json`);
        if (got) list = (list || []).concat(got);
      }
    }
  } else {
    list = await pick('ov1', 'overview.json');
  }
  if (list) return { features: list.filter((f) => inBox(f, bbox)).slice(0, 6000), source: 'static' };
  return { features: (await loadAllCached()).filter((f) => inBox(f, bbox)), source: 'saved' };
}
