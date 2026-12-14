import { useEffect, useRef, useState } from 'react';
import { loadArea, loadOverview, saveAllStatic, cellsFor, SHELTER_MIN_ZOOM } from './sheltersData';
import { saveOffline, savedMessage } from './saveOffline';

/** Features for what the map is showing; debounced. Zoomed out it shows the prebuilt overview
 *  (the most useful places), zoomed in it shows every place in the cells in view. */
export default function useSheltersInView({ enabled, bbox, zoom }) {
  const [features, setFeatures] = useState([]);
  const [status, setStatus] = useState({ state: 'idle' });
  const [saving, setSaving] = useState(null); // null | { done, total } | { result }
  const timer = useRef(null);
  const key = bbox ? bbox.map((n) => n.toFixed(2)).join(',') : '';

  useEffect(() => {
    clearTimeout(timer.current);
    if (!enabled || !bbox) { setFeatures([]); setStatus({ state: 'idle' }); return undefined; }
    const far = zoom < SHELTER_MIN_ZOOM || !cellsFor(bbox);
    let cancelled = false;
    setStatus({ state: 'loading' });
    timer.current = setTimeout(async () => {
      if (far) {
        const r = await loadOverview(bbox, zoom);
        if (cancelled) return;
        setFeatures(r.features);
        setStatus({ state: 'overview', source: r.source });
        return;
      }
      const r = await loadArea(bbox);
      if (cancelled) return;
      setFeatures(r.features);
      setStatus({ state: 'ready', missing: r.missing });
    }, far ? 250 : 500);
    return () => { cancelled = true; clearTimeout(timer.current); };
  }, [enabled, key, zoom]);

  const saveArea = async () => {
    if (!bbox) return;
    setSaving({ done: 0, total: 1, what: 'places' });
    const r = await saveOffline(bbox, {
      zmin: Math.max(9, Math.floor(zoom)),
      onProgress: (what, done, total) => setSaving({ done: done || 0, total: total || 1, what }),
    });
    setFeatures(r.places.features);
    setSaving({ result: savedMessage(r) });
    setTimeout(() => setSaving(null), 6000);
  };

  // "Save all": the whole prebuilt set, for use with no signal anywhere.
  const [savingAll, setSavingAll] = useState(null); // null | { done, total } | { result }
  const saveAll = async () => {
    setSavingAll({ done: 0, total: 1 });
    const r = await saveAllStatic({ onProgress: (done, total) => setSavingAll({ done, total }) });
    setSavingAll({
      result: !r.ok ? 'Could not reach the places list. Try again with a connection.'
        : r.failed ? `Saved most of it, but ${r.failed} parts failed. Tap again to finish.`
          : `All ${r.count.toLocaleString()} places are now saved on this device.`,
    });
    setTimeout(() => setSavingAll(null), 8000);
  };

  return { features, status, saving, saveArea, savingAll, saveAll };
}
