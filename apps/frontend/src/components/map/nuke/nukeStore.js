import { useSyncExternalStore } from 'react';

// ONE NUKE-RADIUS SETTING FOR EVERY MAP.
//
// Truegle draws maps in four different renderers (MapLibre street map, the 3D globe, the
// azimuthal world map, the small Leaflet map beside local results). Each one reads this
// store, so turning the layer on in one place turns it on in all of them and a yield or
// ground-zero you pick follows you from the search page to the offline hub.
//
// WHAT IS REMEMBERED, AND WHAT IS NOT. The yield, burst type, wind, density and unit are
// preferences and live in localStorage. Whether the layer is ON, and WHERE ground zero is,
// live in memory only: a saved ground zero would be a saved location, and a layer that
// switches itself back on at the next visit would put a blast zone on a map nobody asked
// for it on. Nothing here is ever sent anywhere.

const KEY = 'truegle_nuke_prefs';
const PERSISTED = ['kt', 'burst', 'wind', 'density', 'unit'];

const defaults = {
  on: false, // the layer is drawn
  panel: false, // the control panel is open
  placing: false, // the next map tap sets ground zero
  gz: null, // { lat, lng } — set the first time the layer is switched on
  kt: 1000, // one megaton
  burst: 'air', // 'air' | 'surface'
  wind: 90, // degrees the wind blows TOWARD (fallout, ground burst only)
  density: 'city',
  unit: 'mi',
};

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    const out = {};
    if (Number.isFinite(raw.kt) && raw.kt >= 0.1 && raw.kt <= 100000) out.kt = raw.kt;
    if (raw.burst === 'air' || raw.burst === 'surface') out.burst = raw.burst;
    if (Number.isFinite(raw.wind)) out.wind = ((raw.wind % 360) + 360) % 360;
    if (typeof raw.density === 'string') out.density = raw.density;
    if (raw.unit === 'km' || raw.unit === 'mi') out.unit = raw.unit;
    return out;
  } catch { return {}; }
}

let state = { ...defaults, ...load() };
const listeners = new Set();

function commit(patch) {
  state = { ...state, ...patch };
  if (PERSISTED.some((k) => k in patch)) {
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(PERSISTED.map((k) => [k, state[k]])))); } catch { /* private mode */ }
  }
  listeners.forEach((l) => l());
}

const valid = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng);

export const nuke = {
  get: () => state,
  /** Switch the layer on. `from` is where ground zero goes if none is set yet (the map's
   *  current centre) — an existing ground zero is kept, so toggling does not lose it. */
  turnOn(from) {
    commit({ on: true, panel: true, gz: valid(state.gz) ? state.gz : (valid(from) ? { lat: from.lat, lng: from.lng } : state.gz) });
  },
  /** Open the layer for a map that does not know where it is yet (the guide's full-screen
   *  map, the offline hub card): ground zero is cleared and the map fills it in with the
   *  person's own position, or the middle of the view if there is none. */
  startFresh() { commit({ on: true, panel: true, placing: false, gz: null }); },
  turnOff() { commit({ on: false, panel: false, placing: false }); },
  toggle(from) { if (state.on) nuke.turnOff(); else nuke.turnOn(from); },
  openPanel(open) { commit({ panel: !!open }); },
  set(patch) { commit(patch); },
  setGz(p) { if (valid(p)) commit({ gz: { lat: p.lat, lng: p.lng }, placing: false }); },
  place(on) { commit({ placing: !!on }); },
  /** A map's tap handler calls this first: true means "that tap placed ground zero". */
  consumeTap(p) {
    if (!state.on || !state.placing || !valid(p)) return false;
    nuke.setGz(p);
    return true;
  },
};

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };

/** The current settings, re-rendering the caller on any change. */
export const useNuke = () => useSyncExternalStore(subscribe, nuke.get, nuke.get);
