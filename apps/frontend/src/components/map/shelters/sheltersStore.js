import { useSyncExternalStore } from 'react';

// On/off and which categories are shown, shared by the layers menu, the panel and the map
// layer. Memory-only, like the nuke layer: nothing here says where anyone has been.
let state = { on: false, hidden: [] };
const ls = new Set();
const commit = (p) => { state = { ...state, ...p }; ls.forEach((l) => l()); };
export const shelters = {
  get: () => state,
  toggle() { commit({ on: !state.on }); },
  turnOff() { commit({ on: false }); },
  toggleCat(c) { commit({ hidden: state.hidden.includes(c) ? state.hidden.filter((x) => x !== c) : [...state.hidden, c] }); },
};
export const useShelters = () => useSyncExternalStore((l) => { ls.add(l); return () => ls.delete(l); }, shelters.get, shelters.get);
