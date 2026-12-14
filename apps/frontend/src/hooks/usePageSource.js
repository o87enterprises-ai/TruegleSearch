import { useEffect, useState } from 'react';

// A video result no player could be read from ({ kind: 'page', src: <its page> }).
// When it is the one on screen, the backend reads that page for the embed it offers
// (EmbedDiscovery.js). Only then, so a search never hits dozens of sites.
const BACKEND = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001';
const answers = new Map(); // page url -> media, or null when the page offers none

/** @returns {{ source, finding: boolean, none: boolean }} */
export function usePageSource(given) {
  const page = given?.kind === 'page' ? given.src : null;
  const [, setTick] = useState(0);
  const [failed, setFailed] = useState(null);

  useEffect(() => {
    if (!page || answers.has(page)) return undefined;
    let live = true;
    setFailed(null);
    fetch(`${BACKEND}/api/media/resolve?url=${encodeURIComponent(page)}`)
      .then((r) => { if (!r.ok && r.status >= 500) throw new Error('server'); return r.json(); })
      .then((d) => { answers.set(page, d?.media?.src ? d.media : null); if (live) setTick((n) => n + 1); })
      .catch(() => { if (live) setFailed(page); }); // not cached: trying again may work
    return () => { live = false; };
  }, [page]);

  if (!page) return { source: given, finding: false, none: false };
  const m = answers.get(page);
  if (m) return { source: { ...given, kind: m.kind, src: m.src, vertical: !!m.vertical }, finding: false, none: false };
  const none = answers.has(page) || failed === page;
  return { source: given, finding: !none, none };
}
