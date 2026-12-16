import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, X } from 'lucide-react';
import SHOWS from '../../data/streamingShows.json';

// Free streaming services, watched on their OWN pages: we frame the service's
// site, we never touch its video. `frame: false` = the service refuses framing
// (Tubi, X-Frame-Options) or its player never starts inside a frame (Pluto): it opens in a new tab. Shows are listed only for
// services that publish a public show index (scripts/build-streaming-catalog.mjs).
const SERVICES = [
  { id: 'adultswim', label: 'Adult Swim', home: 'https://www.adultswim.com/videos', frame: true },
  { id: 'pbs', label: 'PBS', home: 'https://www.pbs.org/shows/', frame: true },
  { id: 'pluto', label: 'Pluto TV', home: 'https://pluto.tv/', frame: false },
  { id: 'tubi', label: 'Tubi', home: 'https://tubitv.com/', frame: false, search: (q) => `https://tubitv.com/search/${encodeURIComponent(q)}` },
];
const BY_ID = Object.fromEntries(SERVICES.map((s) => [s.id, s]));
const LIMIT = 60;

// In the Android app on a TV the framed site can only be worked with an on-screen pointer (native
// TruegleRemotePlugin), so the frame takes the whole screen and Back closes it.
const tvPointer = () => (typeof document !== 'undefined' && document.documentElement.classList.contains('tv')
  ? window.Capacitor?.Plugins?.TruegleRemote : null);

// No allow-top-navigation: the framed site cannot take over Truegle.
const FRAME = {
  sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation',
  allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture',
  allowFullScreen: true,
};

const pill = (on) => `flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] border whitespace-nowrap ${
  on ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400' : 'bg-neutral-800/40 border-neutral-700/30 text-neutral-400 hover:text-cyan-400'
}`;

export default function StreamingPanel({ query = '' }) {
  const [picked, setPicked] = useState(null); // null = every service
  const [open, setOpen] = useState(null); // { title, url } in the frame
  const q = query.trim();
  const needle = q.toLowerCase();
  const matches = SHOWS.filter((s) => (!picked || s.service === picked) && s.title.toLowerCase().includes(needle));
  const service = picked && BY_ID[picked];
  const remote = open ? tvPointer() : null;

  useEffect(() => {
    if (!remote) return undefined;
    const cameFrom = document.activeElement;
    cameFrom?.blur?.(); // arrows belong to the pointer now
    const listener = remote.addListener('back', () => setOpen(null));
    remote.pointer({ on: true });
    return () => {
      Promise.resolve(listener).then((l) => l?.remove?.());
      remote.pointer({ on: false });
      // After the frame is gone: hand focus back, and let tvMode drop the history entry it parked for it.
      setTimeout(() => { window.dispatchEvent(new Event('focus')); if (cameFrom?.isConnected) cameFrom.focus(); }, 0);
    };
  }, [remote]);

  const choose = (s) => {
    const next = picked === s.id ? null : s.id;
    setPicked(next);
    setOpen(next && s.frame ? { title: s.label, url: s.home } : null);
  };

  return (
    <div className="mt-2 px-1 space-y-2" data-tube-streaming="">
      <div className="flex gap-1.5 overflow-x-auto scrollbar-hide">
        {SERVICES.map((s) => (s.frame ? (
          <button key={s.id} type="button" data-tv-stop="" onClick={() => choose(s)} aria-pressed={picked === s.id} className={pill(picked === s.id)}>
            {s.label}
          </button>
        ) : (
          <a key={s.id} href={q && s.search ? s.search(q) : s.home} target="_blank" rel="noopener noreferrer" className={pill(false)}>
            {s.label} <ExternalLink size={11} />
          </a>
        )))}
      </div>

      <p className="text-[11px] text-neutral-400" data-tube-streaming-notice="">
        Streaming is provided by third-party services. You may see their ads and cookie prompts; Truegle does not place or control them.
      </p>

      {open && remote && createPortal(
        <div className="fixed inset-0 z-[2147483000] flex flex-col bg-black" data-tv-stream-screen="">
          <p className="px-4 py-1 text-xs text-neutral-300 truncate">
            {open.title} · Arrows move the pointer, OK clicks, Back closes. Third-party services may show ads.
          </p>
          <iframe key={open.url} src={open.url} title={open.title} className="flex-1 w-full" {...FRAME} />
        </div>,
        document.body,
      )}

      {open && !remote && (
        <div className="rounded-lg overflow-hidden border border-neutral-700/40 bg-black">
          <div className="flex items-center justify-between gap-2 px-2 py-1 text-[11px] text-neutral-300">
            <span className="truncate">{open.title}</span>
            <span className="flex items-center gap-3 shrink-0">
              <a href={open.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:text-cyan-400">
                Open in tab <ExternalLink size={11} />
              </a>
              <button type="button" onClick={() => setOpen(null)} aria-label="Close" className="hover:text-cyan-400"><X size={14} /></button>
            </span>
          </div>
          <iframe key={open.url} src={open.url} title={open.title} className="w-full h-[70vh]" {...FRAME} />
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
        {matches.slice(0, LIMIT).map((s) => (
          <button key={s.url} type="button" onClick={() => setOpen({ title: s.title, url: s.url })} className={pill(open?.url === s.url)}>
            {s.title}{!service && <span className="text-neutral-600">{BY_ID[s.service].label}</span>}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-neutral-500">
        {matches.length ? `${Math.min(matches.length, LIMIT)} of ${matches.length} shows` : `No show titles match “${q}”.`}
      </p>
    </div>
  );
}
