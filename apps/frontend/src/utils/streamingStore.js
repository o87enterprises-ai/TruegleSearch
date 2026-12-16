import { useSyncExternalStore } from 'react';

// ── Watch History ──────────────────────────────────────────────────────────
const HIST_KEY = 'truegle_streaming_history_v1';
const HIST_CAP = 200;

function readHist() {
  try {
    const raw = JSON.parse(localStorage.getItem(HIST_KEY) || 'null');
    return Array.isArray(raw) ? raw.slice(0, HIST_CAP) : [];
  } catch { return []; }
}

let histEntries = readHist();
let histVer = 0;
const histListeners = new Set();

function commitHist(next) {
  histEntries = next;
  histVer += 1;
  try { localStorage.setItem(HIST_KEY, JSON.stringify(histEntries)); } catch { /* private mode */ }
  histListeners.forEach((fn) => fn());
}

export function recordStreamingWatch(show) {
  if (!show?.url) return;
  const rest = histEntries.filter((e) => e.url !== show.url);
  commitHist([{ title: show.title, url: show.url, service: show.service, at: Date.now() }, ...rest].slice(0, HIST_CAP));
}

export function clearStreamingHistory() {
  if (histEntries.length) commitHist([]);
}

const histSub = (fn) => { histListeners.add(fn); return () => histListeners.delete(fn); };
const histSnap = () => histVer;

export function useStreamingHistory() {
  useSyncExternalStore(histSub, histSnap, () => 0);
  return histEntries;
}

// ── Playlists ──────────────────────────────────────────────────────────────
const PL_KEY = 'truegle_streaming_playlists_v1';
const PL_CAP = 50;
const ITEM_CAP = 300;

function readPl() {
  try {
    const raw = JSON.parse(localStorage.getItem(PL_KEY) || 'null');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((p) => p?.id)
      .map((p) => ({
        id: p.id,
        name: p.name || 'Untitled',
        createdAt: Number(p.createdAt) || Date.now(),
        items: Array.isArray(p.items) ? p.items.slice(0, ITEM_CAP) : [],
      }))
      .slice(0, PL_CAP);
  } catch { return []; }
}

let plEntries = readPl();
let plVer = 0;
const plListeners = new Set();

function commitPl(next) {
  plEntries = next;
  plVer += 1;
  try { localStorage.setItem(PL_KEY, JSON.stringify(plEntries)); } catch { /* private mode */ }
  plListeners.forEach((fn) => fn());
}

export function createStreamingPlaylist(name) {
  const id = `sp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  commitPl([...plEntries, { id, name, createdAt: Date.now(), items: [] }].slice(0, PL_CAP));
  return id;
}

export function addToStreamingPlaylist(listId, show) {
  if (!show?.url) return;
  commitPl(plEntries.map((p) => {
    if (p.id !== listId || p.items.some((i) => i.url === show.url)) return p;
    return { ...p, items: [...p.items, { title: show.title, url: show.url, service: show.service }].slice(0, ITEM_CAP) };
  }));
}

export function removeFromStreamingPlaylist(listId, url) {
  commitPl(plEntries.map((p) => (p.id !== listId ? p : { ...p, items: p.items.filter((i) => i.url !== url) })));
}

export function deleteStreamingPlaylist(listId) {
  commitPl(plEntries.filter((p) => p.id !== listId));
}

export function renameStreamingPlaylist(listId, name) {
  commitPl(plEntries.map((p) => (p.id !== listId ? p : { ...p, name })));
}

const plSub = (fn) => { plListeners.add(fn); return () => plListeners.delete(fn); };
const plSnap = () => plVer;

export function useStreamingPlaylists() {
  useSyncExternalStore(plSub, plSnap, () => 0);
  return plEntries;
}
