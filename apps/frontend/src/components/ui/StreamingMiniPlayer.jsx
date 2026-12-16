import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import {
  Bookmark, BookmarkCheck, GripHorizontal, Lock, Maximize2,
  Minimize2, Minus, PictureInPicture2, Shuffle, SkipBack, SkipForward, X,
} from 'lucide-react';
import { useStreaming } from '../../context/StreamingContext';
import { useStreamingHistory, useStreamingPlaylists, addToStreamingPlaylist } from '../../utils/streamingStore';

// THE one streaming frame. The <iframe> lives here and only here, mounted above
// <Routes>: removing or re-parenting an iframe reloads it, so docking, popping
// out, shrinking to the widget and changing page only ever restyle this node.
// Docked = laid over StreamingPanel's [data-streaming-slot].

const ACCENT = '#9aa7b8';
const RING   = `${ACCENT}8c`;
const TINT   = `${ACCENT}1f`;

const DEFAULT_W = 380;
const MINI_W = 280;
const POS_KEY = 'truegle_streaming_geom';

const FRAME_ATTRS = {
  sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation',
  allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture',
  allowFullScreen: true,
};

const ctrl = 'flex items-center justify-center w-9 h-9 rounded-lg text-white/60 enabled:hover:text-white enabled:hover:bg-white/10 disabled:opacity-25 transition-colors';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function readGeom() {
  try { return JSON.parse(localStorage.getItem(POS_KEY) || 'null') || {}; } catch { return {}; }
}

// Where the panel's slot sits, in page coordinates, so an absolute frame scrolls
// with the page. null = no slot on screen.
function useSlot(active) {
  const [slot, setSlot] = useState(null);
  useEffect(() => {
    if (!active) { setSlot(null); return undefined; }
    const measure = () => {
      const el = document.querySelector('[data-streaming-slot]');
      if (!el) { setSlot(null); return; }
      const r = el.getBoundingClientRect();
      const body = document.body;
      const o = getComputedStyle(body).position === 'static'
        ? { left: -window.scrollX, top: -window.scrollY }
        : body.getBoundingClientRect();
      const next = { left: r.left - o.left, top: r.top - o.top, width: r.width, height: r.height };
      setSlot((p) => (p && Object.keys(next).every((k) => Math.abs(p[k] - next[k]) < 0.5) ? p : next));
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, { passive: true, capture: true });
    const poll = setInterval(measure, 250);
    return () => {
      clearInterval(poll);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, { capture: true });
    };
  }, [active]);
  return slot;
}

export default function StreamingMiniPlayer() {
  const { current, floatMode, locked, setFloat, setLocked, closeShow, pickNext, pickPrev, pickRandom } = useStreaming();
  const history = useStreamingHistory();
  const playlists = useStreamingPlaylists();

  const [geom, setGeom] = useState(readGeom); // { x?, y?, w? } — no x/y = bottom-right
  const [lockHold, setLockHold] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const dragRef = useRef(null);
  const lockTimerRef = useRef(null);
  const wrapRef = useRef(null);

  const slot = useSlot(!!current && !floatMode);
  const docked = !!slot && !floatMode;
  const popped = floatMode === 'popped';
  const mini = !docked && !popped; // includes "nowhere to dock"

  // Leaving a page shrinks to the widget, like the native player.
  const { pathname } = useLocation();
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (pathname === lastPath.current) return;
    lastPath.current = pathname;
    if (current && floatMode !== 'mini') setFloat('mini');
  }, [pathname, current, floatMode, setFloat]);

  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement && document.fullscreenElement === wrapRef.current);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    try { localStorage.setItem(POS_KEY, JSON.stringify(geom)); } catch { /* private mode */ }
  }, [geom]);

  useEffect(() => () => clearInterval(lockTimerRef.current), []);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 360;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 640;
  const width = Math.min(mini ? MINI_W : geom.w || DEFAULT_W, vw - 24);
  const height = Math.round(width * 9 / 16) + 44 + (mini ? 0 : 44);

  // Drag (grab bar) and resize (corner grip) share one pointer tracker.
  const startDrag = (mode) => (e) => {
    if (e.target.closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = wrapRef.current.getBoundingClientRect();
    dragRef.current = { mode, x: e.clientX, y: e.clientY, left: r.left, top: r.top, w: r.width };
  };
  const onDragMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    if (d.mode === 'move') {
      setGeom((g) => ({
        ...g,
        x: clamp(d.left + e.clientX - d.x, 0, vw - width),
        y: clamp(d.top + e.clientY - d.y, 0, vh - 60),
      }));
    } else {
      setGeom((g) => ({ ...g, x: d.left, y: d.top, w: clamp(d.w + e.clientX - d.x, 240, 640) }));
    }
  };
  const endDrag = () => { dragRef.current = null; };
  const dragHandlers = (mode) => ({
    onPointerDown: startDrag(mode), onPointerMove: onDragMove, onPointerUp: endDrag, onPointerCancel: endDrag,
  });

  const startUnlock = useCallback(() => {
    clearInterval(lockTimerRef.current);
    let v = 0;
    lockTimerRef.current = setInterval(() => {
      v += 10;
      if (v > 100) { clearInterval(lockTimerRef.current); setLockHold(0); setLocked(false); } else setLockHold(v);
    }, 50);
  }, [setLocked]);
  const stopUnlock = useCallback(() => { clearInterval(lockTimerRef.current); setLockHold(0); }, []);

  if (!current) return null;

  const isSaved = playlists.some((p) => p.items.some((i) => i.url === current.url));
  const save = () => { if (!isSaved && playlists[0]) addToStreamingPlaylist(playlists[0].id, current); };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else wrapRef.current?.requestFullscreen().catch(() => {});
  };
  const chrome = !docked || fullscreen; // docked, the panel supplies the controls

  const place = docked
    ? { position: 'absolute', left: slot.left, top: slot.top, width: slot.width, height: slot.height, zIndex: 30 }
    : {
      position: 'fixed',
      width,
      zIndex: 9994,
      borderRadius: 12,
      padding: 1.5,
      background: RING,
      boxShadow: '0 8px 32px rgba(0,0,0,0.7)',
      ...(Number.isFinite(geom.x)
        ? { left: clamp(geom.x, 0, Math.max(0, vw - width - 4)), top: clamp(geom.y, 0, Math.max(0, vh - height - 4)) }
        : { right: 12, bottom: 12 }),
    };

  return createPortal(
    <>
      <div ref={wrapRef} style={place} data-streaming-mini={docked ? 'docked' : mini ? 'mini' : 'popped'}>
        <div
          className="flex flex-col overflow-hidden bg-[#0d0d14]"
          style={{ height: docked || fullscreen ? '100%' : undefined, borderRadius: docked ? 0 : 10 }}
        >
          {chrome && (
            <div
              className="flex items-center gap-1 px-2 shrink-0 select-none"
              style={{ minHeight: 44, cursor: fullscreen ? 'default' : 'move', touchAction: 'none' }}
              {...(fullscreen ? {} : dragHandlers('move'))}
            >
              <GripHorizontal size={14} className="shrink-0" style={{ color: ACCENT, opacity: 0.6 }} />
              <span className="flex-1 min-w-0 text-[11px] truncate" style={{ color: `${ACCENT}cc` }}>
                {current.title}
              </span>
              {fullscreen ? (
                <button type="button" className={ctrl} title="Exit fullscreen" onClick={toggleFullscreen}>
                  <Minimize2 size={15} />
                </button>
              ) : mini ? (
                <button type="button" className={ctrl} title="Pop out" onClick={() => setFloat('popped')}>
                  <PictureInPicture2 size={15} />
                </button>
              ) : (
                <button type="button" className={ctrl} title="Minimize to widget" onClick={() => setFloat('mini')}>
                  <Minus size={15} />
                </button>
              )}
              <button type="button" className={ctrl} title="Close" onClick={closeShow}>
                <X size={15} />
              </button>
            </div>
          )}

          <iframe
            key={current.url}
            src={current.url}
            title={current.title}
            className={`w-full block border-0 ${docked || fullscreen ? 'flex-1 min-h-0' : ''}`}
            style={docked || fullscreen ? undefined : { aspectRatio: '16/9' }}
            {...FRAME_ATTRS}
          />

          {chrome && !mini && !fullscreen && (
            <div className="flex items-center gap-0.5 px-2 shrink-0" style={{ height: 44, borderTop: `1px solid ${TINT}` }}>
              <button type="button" className={ctrl} onClick={pickPrev} title="Previous"><SkipBack size={15} /></button>
              <button type="button" className={ctrl} onClick={() => pickRandom(history)} title="Random unwatched"><Shuffle size={15} /></button>
              <button type="button" className={ctrl} onClick={pickNext} title="Next"><SkipForward size={15} /></button>
              <button type="button" className={ctrl} onClick={save} title="Save to first playlist">
                {isSaved ? <BookmarkCheck size={15} style={{ color: ACCENT }} /> : <Bookmark size={15} />}
              </button>
              <button type="button" className={ctrl} onClick={toggleFullscreen} title="Fullscreen"><Maximize2 size={15} /></button>
              <button type="button" className={ctrl} title="Lock screen" onClick={() => setLocked(true)}><Lock size={15} /></button>
              <div style={{ marginLeft: 'auto', cursor: 'nwse-resize', padding: 8, touchAction: 'none' }} title="Drag to resize" {...dragHandlers('resize')}>
                <span className="block w-3 h-3 border-r-2 border-b-2" style={{ borderColor: `${ACCENT}66` }} />
              </div>
            </div>
          )}
        </div>
      </div>

      {locked && (
        <div
          className="fixed inset-0 z-[9998] flex flex-col items-center justify-center bg-black/90 select-none touch-none"
          onPointerDown={startUnlock}
          onPointerUp={stopUnlock}
          onPointerCancel={stopUnlock}
          onPointerLeave={stopUnlock}
        >
          <Lock size={28} style={{ color: ACCENT, marginBottom: 8 }} />
          <span className="text-white text-sm">{current.title}</span>
          <span className="text-neutral-400 text-xs mt-1">Hold to unlock</span>
          {lockHold > 0 && (
            <div className="mt-3 w-28 h-1 bg-neutral-800 rounded-full overflow-hidden">
              <div className="h-full" style={{ width: `${lockHold}%`, background: ACCENT }} />
            </div>
          )}
        </div>
      )}
    </>,
    document.body,
  );
}
