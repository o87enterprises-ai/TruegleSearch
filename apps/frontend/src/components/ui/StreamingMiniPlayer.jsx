import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import {
  Bookmark, BookmarkCheck, GripHorizontal, Lock, Maximize2,
  Minimize2, PictureInPicture2, Shuffle, SkipBack, SkipForward, X,
} from 'lucide-react';
import { useStreaming } from '../../context/StreamingContext';
import { useStreamingHistory, useStreamingPlaylists, addToStreamingPlaylist, recordStreamingWatch } from '../../utils/streamingStore';

// Visual parity with MiniPlayer (z-[9994], one below native z-[9996])
const ACCENT = '#9aa7b8';
const RING   = `${ACCENT}8c`;
const TINT   = `${ACCENT}1f`;

const UNDER_CLOCK_TOP = 84;
const HOLD_MS = 350;
const DEFAULT_W = 380;

const FRAME_ATTRS = {
  sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation',
  allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture',
  allowFullScreen: true,
};

// Identical to MiniPlayer's ctrl class
const ctrl = 'flex items-center justify-center w-9 h-9 rounded-lg text-white/60 enabled:hover:text-white enabled:hover:bg-white/10 disabled:opacity-25 transition-colors';

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function readGeom() {
  try { return JSON.parse(localStorage.getItem('truegle_streaming_geom') || 'null'); } catch { return null; }
}
function saveGeom(g) {
  try { localStorage.setItem('truegle_streaming_geom', JSON.stringify(g)); } catch { /* noop */ }
}
function readPark() {
  try { return JSON.parse(localStorage.getItem('truegle_streaming_park') || 'null'); } catch { return null; }
}
function savePark(p) {
  try { localStorage.setItem('truegle_streaming_park', JSON.stringify(p)); } catch { /* noop */ }
}

export default function StreamingMiniPlayer() {
  const { current, floatMode, locked, setFloat, setLocked, closeShow, pickNext, pickPrev, pickRandom } = useStreaming();
  const history = useStreamingHistory();
  const playlists = useStreamingPlaylists();

  const [geom, setGeomState] = useState(() => {
    const g = readGeom();
    return g || { x: window.innerWidth - DEFAULT_W - 16, y: UNDER_CLOCK_TOP, w: DEFAULT_W };
  });
  const [parked, setParked] = useState(() => readPark() ?? true);
  const [lockHold, setLockHold] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);

  const dragRef = useRef(null);
  const resizeRef = useRef(null);
  const holdRef = useRef(null);
  const lockTimerRef = useRef(null);
  const wrapRef = useRef(null);

  const { pathname } = useLocation();
  const lastPath = useRef(pathname);

  // Auto-minimize on route change (identical to MiniPlayer)
  useEffect(() => {
    if (pathname !== lastPath.current) {
      lastPath.current = pathname;
      if (current && floatMode === 'popped') setFloat('mini');
    }
  }, [pathname, current, floatMode, setFloat]);

  // Fullscreen sync
  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const updateGeom = useCallback((next) => {
    setGeomState(next);
    saveGeom(next);
  }, []);

  const updateParked = useCallback((v) => {
    setParked(v);
    savePark(v);
  }, []);

  // ── Drag (grab bar) ──────────────────────────────────────────────────────
  const onGrabDown = useCallback((e) => {
    if (parked) {
      // Hold-to-drag for parked widget
      holdRef.current = setTimeout(() => {
        updateParked(false);
        holdRef.current = null;
      }, HOLD_MS);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startY: e.clientY, ox: geom.x, oy: geom.y };
  }, [parked, geom, updateParked]);

  const onGrabMove = useCallback((e) => {
    if (holdRef.current) { clearTimeout(holdRef.current); holdRef.current = null; }
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const nx = clamp(dragRef.current.ox + dx, 0, window.innerWidth - geom.w);
    const ny = clamp(dragRef.current.oy + dy, 0, window.innerHeight - 60);
    updateGeom({ ...geom, x: nx, y: ny });
  }, [geom, updateGeom]);

  const onGrabUp = useCallback(() => {
    if (holdRef.current) { clearTimeout(holdRef.current); holdRef.current = null; }
    dragRef.current = null;
  }, []);

  // ── Resize (corner grip) ─────────────────────────────────────────────────
  const onResizeDown = useCallback((e) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    resizeRef.current = { startX: e.clientX, ow: geom.w };
  }, [geom.w]);

  const onResizeMove = useCallback((e) => {
    if (!resizeRef.current) return;
    const dw = e.clientX - resizeRef.current.startX;
    updateGeom({ ...geom, w: clamp(resizeRef.current.ow + dw, 240, 640) });
  }, [geom, updateGeom]);

  const onResizeUp = useCallback(() => { resizeRef.current = null; }, []);

  // ── Lock ─────────────────────────────────────────────────────────────────
  const startUnlock = useCallback(() => {
    lockTimerRef.current = setInterval(() => {
      setLockHold((v) => {
        if (v >= 100) { clearInterval(lockTimerRef.current); setLocked(false); return 0; }
        return v + 10;
      });
    }, 50);
  }, [setLocked]);

  const stopUnlock = useCallback(() => {
    clearInterval(lockTimerRef.current);
    setLockHold(0);
  }, []);

  // ── Fullscreen ───────────────────────────────────────────────────────────
  const toggleFullscreen = useCallback(() => {
    if (!wrapRef.current) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else wrapRef.current.requestFullscreen().catch(() => {});
  }, []);

  const isSaved = current && playlists.some((p) => p.items.some((i) => i.url === current.url));

  const handleSave = useCallback(() => {
    if (!current || !playlists.length) return;
    const first = playlists[0];
    if (first.items.some((i) => i.url === current.url)) return;
    addToStreamingPlaylist(first.id, current);
  }, [current, playlists]);

  const handlePickRandom = useCallback(() => pickRandom(history), [pickRandom, history]);

  // Only render when floating
  if (!current || (floatMode !== 'popped' && floatMode !== 'mini')) return null;

  const h = Math.round(geom.w * 9 / 16);
  const totalH = floatMode === 'popped' ? h + 44 + 44 : 44; // header + iframe + controls OR mini bar

  const ring = `${RING}`;
  const outerStyle = {
    position: 'fixed',
    left: geom.x,
    top: parked ? UNDER_CLOCK_TOP : geom.y,
    width: geom.w,
    zIndex: 9994,
    background: ring,
    padding: '1.5px',
    borderRadius: 12,
    boxShadow: '0 8px 32px rgba(0,0,0,0.7)',
    touchAction: 'none',
    userSelect: 'none',
  };

  const innerStyle = {
    background: '#0d0d14',
    borderRadius: 10,
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
  };

  return createPortal(
    <div ref={wrapRef} style={outerStyle} data-streaming-mini="">
      <div style={innerStyle}>
        {/* Grab bar */}
        <div
          className="sticky top-0 z-40 flex items-center gap-1 px-2 bg-[#0d0d14]/95"
          style={{ minHeight: 44, cursor: parked ? 'default' : 'move', touchAction: 'none' }}
          onPointerDown={onGrabDown}
          onPointerMove={onGrabMove}
          onPointerUp={onGrabUp}
          onPointerCancel={onGrabUp}
        >
          <GripHorizontal size={14} style={{ color: ACCENT, opacity: 0.6, flexShrink: 0 }} />
          <span className="flex-1 min-w-0 text-[11px] truncate" style={{ color: `${ACCENT}cc` }}>
            {current.title}
          </span>
          {/* Float mode toggle */}
          <button
            type="button"
            className={ctrl}
            title={floatMode === 'mini' ? 'Pop out' : 'Minimize'}
            onClick={() => setFloat(floatMode === 'mini' ? 'popped' : 'mini')}
          >
            {floatMode === 'mini' ? <PictureInPicture2 size={15} /> : <Minimize2 size={15} />}
          </button>
          <button type="button" className={ctrl} title="Close" onClick={() => closeShow()}>
            <X size={15} />
          </button>
        </div>

        {/* iframe — only in popped mode */}
        {floatMode === 'popped' && (
          <iframe
            key={current.url}
            src={current.url}
            title={current.title}
            style={{ width: '100%', aspectRatio: '16/9', display: 'block', border: 'none' }}
            {...FRAME_ATTRS}
          />
        )}

        {/* Controls */}
        <div
          className="flex items-center gap-0.5 px-2"
          style={{ height: 44, background: '#0d0d14/90', borderTop: `1px solid ${TINT}` }}
        >
          <button type="button" className={ctrl} onClick={pickPrev} title="Previous">
            <SkipBack size={15} />
          </button>
          <button type="button" className={ctrl} onClick={handlePickRandom} title="Random unwatched">
            <Shuffle size={15} />
          </button>
          <button type="button" className={ctrl} onClick={pickNext} title="Next">
            <SkipForward size={15} />
          </button>
          <button type="button" className={ctrl} onClick={handleSave} title="Save to first playlist">
            {isSaved ? <BookmarkCheck size={15} style={{ color: ACCENT }} /> : <Bookmark size={15} />}
          </button>
          {floatMode === 'popped' && (
            <>
              <button type="button" className={ctrl} onClick={toggleFullscreen} title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}>
                {fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
              <button type="button" className={ctrl} title="Lock screen" onClick={() => setLocked(true)}>
                <Lock size={15} />
              </button>
            </>
          )}
          {/* Corner resize grip */}
          {floatMode === 'popped' && (
            <div
              style={{ marginLeft: 'auto', cursor: 'nwse-resize', padding: 4, touchAction: 'none' }}
              onPointerDown={onResizeDown}
              onPointerMove={onResizeMove}
              onPointerUp={onResizeUp}
              onPointerCancel={onResizeUp}
            >
              <svg width={10} height={10} viewBox="0 0 10 10" fill="none">
                <path d="M9 1L1 9M9 5L5 9M9 9" stroke={`${ACCENT}66`} strokeWidth={1.5} strokeLinecap="round" />
              </svg>
            </div>
          )}
        </div>

        {/* Lock overlay */}
        {locked && floatMode === 'popped' && (
          <div
            className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/90 select-none touch-none"
            onPointerDown={startUnlock}
            onPointerUp={stopUnlock}
            onPointerLeave={stopUnlock}
          >
            <Lock size={28} style={{ color: ACCENT, marginBottom: 8 }} />
            <span className="text-white text-sm">{current.title}</span>
            <span className="text-neutral-400 text-xs mt-1">Hold to unlock</span>
            {lockHold > 0 && (
              <div className="mt-3 w-28 h-1 bg-neutral-800 rounded-full overflow-hidden">
                <div className="h-full transition-none" style={{ width: `${lockHold}%`, background: ACCENT }} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
