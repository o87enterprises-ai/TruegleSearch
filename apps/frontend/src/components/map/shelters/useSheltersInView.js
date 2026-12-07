import { useEffect, useRef, useState } from 'react';
import { loadArea, cellsFor, SHELTER_MIN_ZOOM } from './sheltersData';

/** Features for what the map is showing; debounced, and quiet when too far out. */
export default function useSheltersInView({ enabled, bbox, zoom }) {
  const [features, setFeatures] = useState([]);
  const [status, setStatus] = useState({ state: 'idle' });
  const [saving, setSaving] = useState(null); // null | { done, total } | { result }
  const timer = useRef(null);
  const key = bbox ? bbox.map((n) => n.toFixed(2)).join(',') : '';

  useEffect(() => {
    clearTimeout(timer.current);
    if (!enabled || !bbox) { setFeatures([]); setStatus({ state: 'idle' }); return undefined; }
    if (zoom < SHELTER_MIN_ZOOM || !cellsFor(bbox)) { setStatus({ state: 'zoom' }); return undefined; }
    let cancelled = false;
    setStatus({ state: 'loading' });
    timer.current = setTimeout(async () => {
      const r = await loadArea(bbox);
      if (cancelled) return;
      setFeatures(r.features);
      setStatus({ state: 'ready', missing: r.missing });
    }, 500);
    return () => { cancelled = true; clearTimeout(timer.current); };
  }, [enabled, key, zoom]);

  const saveArea = async () => {
    if (!bbox) return;
    setSaving({ done: 0, total: 1 });
    const r = await loadArea(bbox, { force: true, onProgress: (done, total) => setSaving({ done, total }) });
    setFeatures(r.features);
    setSaving({ result: r.missing ? `Saved, but ${r.missing} part${r.missing === 1 ? '' : 's'} could not be reached` : `Saved ${r.features.length} places for offline` });
    setTimeout(() => setSaving(null), 5000);
  };

  return { features, status, saving, saveArea };
}
