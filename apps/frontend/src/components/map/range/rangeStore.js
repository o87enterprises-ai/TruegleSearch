import { useSyncExternalStore } from 'react';

// "My range": rings around where you are. Memory-only on purpose — your position is never
// written anywhere, and the layer is off every time the map opens.
let state = { on: false };
const ls = new Set();
const commit = (p) => { state = { ...state, ...p }; ls.forEach((l) => l()); };
export const range = { get: () => state, toggle() { commit({ on: !state.on }); }, turnOff() { commit({ on: false }); } };
export const useRange = () => useSyncExternalStore((l) => { ls.add(l); return () => ls.delete(l); }, range.get, range.get);

/** [km, label] — time is walking at 5 km/h, flat ground, no pack. */
export const RINGS = [[1, '12 min'], [5, '1 h'], [10, '2 h'], [25, '5 h']];
