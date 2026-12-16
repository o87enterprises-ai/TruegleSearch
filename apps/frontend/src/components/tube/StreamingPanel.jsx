import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark, BookmarkCheck, ExternalLink, History,
  ListVideo, Lock, Maximize2, Minimize2, Minus, PictureInPicture2,
  Plus, Shuffle, SkipBack, SkipForward, Tv, Trash2, X,
} from 'lucide-react';
import SHOWS from '../../data/streamingShows.json';
import { useStreaming } from '../../context/StreamingContext';
import {
  recordStreamingWatch, useStreamingHistory, clearStreamingHistory,
  useStreamingPlaylists, createStreamingPlaylist, addToStreamingPlaylist,
  removeFromStreamingPlaylist, deleteStreamingPlaylist,
} from '../../utils/streamingStore';

// Free streaming services — framed or new-tab depending on X-Frame-Options.
const SERVICES = [
  { id: 'adultswim', label: 'Adult Swim', home: 'https://www.adultswim.com/videos', frame: true },
  { id: 'pbs', label: 'PBS', home: 'https://www.pbs.org/shows/', frame: true },
  { id: 'pluto', label: 'Pluto TV', home: 'https://pluto.tv/', frame: false },
  { id: 'tubi', label: 'Tubi', home: 'https://tubitv.com/', frame: false, search: (q) => `https://tubitv.com/search/${encodeURIComponent(q)}` },
];
const BY_ID = Object.fromEntries(SERVICES.map((s) => [s.id, s]));
const LIMIT = 60;

const FRAME_ATTRS = {
  sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation',
  allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture',
  allowFullScreen: true,
};

const tvPointer = () => (typeof document !== 'undefined' && document.documentElement.classList.contains('tv')
  ? window.Capacitor?.Plugins?.TruegleRemote : null);

const pill = (on) => `flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] border whitespace-nowrap transition-colors ${
  on ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400' : 'bg-neutral-800/40 border-neutral-700/30 text-neutral-400 hover:text-cyan-400'
}`;

const iconBtn = (active = false) => `flex items-center justify-center w-8 h-8 rounded-lg transition-colors ${
  active ? 'text-cyan-400 bg-cyan-500/15' : 'text-neutral-400 hover:text-white hover:bg-white/10'
}`;

// ── Module-level sub-components (avoid iframe remount on parent re-render) ──

function ControlBar({ open, playlists, fullscreen, floatMode, compact,
  onPrev, onNext, onRandom, onSaveClick, onToggleFullscreen, onPopOut, onMinimize, onLock, onClose }) {
  const isSaved = playlists.some((p) => p.items.some((i) => i.url === open?.url));
  return (
    <div className={`flex items-center gap-0.5 px-2 ${compact ? 'h-10' : 'h-11'} bg-black/90 border-t border-neutral-800 shrink-0`}>
      <button type="button" onClick={onPrev} title="Previous show" className={iconBtn()}>
        <SkipBack size={14} />
      </button>
      <div className="flex-1 min-w-0 mx-1">
        <span className="block truncate text-[11px] text-white/70">{open?.title || '—'}</span>
      </div>
      <button type="button" onClick={onNext} title="Next show" className={iconBtn()}>
        <SkipForward size={14} />
      </button>
      <button type="button" onClick={onRandom} title="Random unwatched" className={iconBtn()}>
        <Shuffle size={14} />
      </button>
      {open && (
        <button type="button" onClick={onSaveClick} title="Save to playlist" className={iconBtn(isSaved)}>
          {isSaved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
        </button>
      )}
      {!compact && (
        <>
          <button type="button" onClick={onToggleFullscreen} title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'} className={iconBtn(fullscreen)}>
            {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
          <button type="button" onClick={onPopOut} title="Pop out" className={iconBtn(floatMode === 'popped')}>
            <PictureInPicture2 size={14} />
          </button>
          <button type="button" onClick={onMinimize} title="Minimize to widget" className={iconBtn(floatMode === 'mini')}>
            <Minus size={14} />
          </button>
        </>
      )}
      <button type="button" onClick={onLock} title="Lock screen" className={iconBtn()}>
        <Lock size={14} />
      </button>
      {open?.url && (
        <a href={open.url} target="_blank" rel="noopener noreferrer" title="Open in new tab" className={iconBtn()}>
          <ExternalLink size={13} />
        </a>
      )}
      <button type="button" onClick={onClose} title="Close" className={iconBtn()}>
        <X size={14} />
      </button>
    </div>
  );
}

function LockOverlay({ title, lockHold, onPointerDown, onPointerUp, onPointerLeave }) {
  return (
    <div
      className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/90 select-none touch-none"
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerLeave}
    >
      <Lock size={32} className="text-cyan-400 mb-3" />
      <span className="text-white text-sm">{title}</span>
      <span className="text-neutral-400 text-xs mt-1">Hold to unlock</span>
      {lockHold > 0 && (
        <div className="mt-3 w-32 h-1 bg-neutral-800 rounded-full overflow-hidden">
          <div className="h-full bg-cyan-400 transition-none" style={{ width: `${lockHold}%` }} />
        </div>
      )}
    </div>
  );
}

function TabBar({ tab, onTab }) {
  const tabs = [
    { id: 'browse', icon: <Tv size={11} />, label: 'Browse' },
    { id: 'history', icon: <History size={11} />, label: 'History' },
    { id: 'playlists', icon: <ListVideo size={11} />, label: 'Playlists' },
  ];
  return (
    <div className="flex border-b border-neutral-800 shrink-0">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onTab(t.id)}
          className={`flex-1 flex items-center justify-center gap-1 py-2 text-[11px] transition-colors ${
            tab === t.id ? 'text-cyan-400 border-b-2 border-cyan-400' : 'text-neutral-500 hover:text-neutral-300'
          }`}
        >
          {t.icon} {t.label}
        </button>
      ))}
    </div>
  );
}

function BrowseTab({ picked, open, q, service, matches, onChoose, onOpenShow }) {
  return (
    <div className="p-2 space-y-2 overflow-y-auto">
      <div className="flex gap-1.5 overflow-x-auto scrollbar-hide pb-0.5">
        {SERVICES.map((s) => (s.frame ? (
          <button key={s.id} type="button" onClick={() => onChoose(s)} aria-pressed={picked === s.id} className={pill(picked === s.id)}>
            {s.label}
          </button>
        ) : (
          <a key={s.id} href={q && s.search ? s.search(q) : s.home} target="_blank" rel="noopener noreferrer" className={pill(false)}>
            {s.label} <ExternalLink size={11} />
          </a>
        )))}
      </div>
      <p className="text-[11px] text-neutral-400">
        Streaming is provided by third-party services. You may see their ads and cookie prompts; Truegle does not place or control them.
      </p>
      <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
        {matches.slice(0, LIMIT).map((s) => (
          <button key={s.url} type="button" onClick={() => onOpenShow(s)} className={pill(open?.url === s.url)}>
            {s.title}
            {!service && <span className="text-neutral-600 ml-1">{BY_ID[s.service]?.label}</span>}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-neutral-500">
        {matches.length
          ? `${Math.min(matches.length, LIMIT)} of ${matches.length} shows`
          : `No show titles match "${q}".`}
      </p>
    </div>
  );
}

function HistoryTab({ history, onOpenShow }) {
  return (
    <div className="p-2 space-y-1 max-h-56 overflow-y-auto">
      {history.length === 0 ? (
        <p className="text-[11px] text-neutral-500 px-1">No streaming history yet.</p>
      ) : (
        <>
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] text-neutral-400">{history.length} shows watched</span>
            <button type="button" onClick={clearStreamingHistory} className="text-[10px] text-red-400 hover:text-red-300">
              Clear
            </button>
          </div>
          {history.map((h) => (
            <button
              key={h.url}
              type="button"
              onClick={() => onOpenShow(h)}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left hover:bg-white/5 transition-colors"
            >
              <Tv size={12} className="text-neutral-500 shrink-0" />
              <span className="flex-1 min-w-0 text-[11px] text-neutral-300 truncate">{h.title}</span>
              <span className="text-[10px] text-neutral-600">{BY_ID[h.service]?.label || h.service}</span>
            </button>
          ))}
        </>
      )}
    </div>
  );
}

function PlaylistsTab({ playlists, newListName, onNameChange, onCreateList, onOpenShow, onDeleteList, onRemoveItem }) {
  const [expanded, setExpanded] = useState(null);
  return (
    <div className="p-2 space-y-2 max-h-56 overflow-y-auto">
      <form onSubmit={onCreateList} className="flex gap-1.5">
        <input
          value={newListName}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder="New playlist name…"
          className="flex-1 min-w-0 bg-neutral-800 border border-neutral-700 rounded-lg px-2.5 py-1 text-[11px] text-white placeholder-neutral-500 outline-none focus:border-cyan-500/50"
        />
        <button type="submit" disabled={!newListName.trim()} className="px-2 py-1 rounded-lg bg-cyan-500/20 text-cyan-400 text-[11px] disabled:opacity-30">
          <Plus size={12} />
        </button>
      </form>
      {playlists.length === 0 ? (
        <p className="text-[11px] text-neutral-500 px-1">No playlists yet.</p>
      ) : (
        playlists.map((pl) => (
          <div key={pl.id} className="rounded-lg border border-neutral-800 overflow-hidden">
            <div className="flex items-center gap-2 px-2.5 py-1.5 bg-neutral-900">
              <button
                type="button"
                onClick={() => setExpanded(expanded === pl.id ? null : pl.id)}
                className="flex-1 text-left text-[11px] text-white/80"
              >
                {pl.name} <span className="text-neutral-500">({pl.items.length})</span>
              </button>
              <button type="button" onClick={() => onDeleteList(pl.id)} className="text-neutral-600 hover:text-red-400">
                <Trash2 size={11} />
              </button>
            </div>
            {expanded === pl.id && pl.items.map((item) => (
              <div key={item.url} className="flex items-center gap-1 px-2.5 py-1 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={() => onOpenShow(item)}
                  className="flex-1 text-left text-[10px] text-neutral-400 hover:text-white truncate"
                >
                  {item.title}
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveItem(pl.id, item.url)}
                  className="text-neutral-600 hover:text-red-400"
                >
                  <X size={10} />
                </button>
              </div>
            ))}
          </div>
        ))
      )}
    </div>
  );
}

function SaveSheet({ savingTo, playlists, onSave, onClose }) {
  if (!savingTo) return null;
  return (
    <div className="absolute inset-0 z-40 bg-black/80 flex items-end" onClick={onClose}>
      <div className="w-full bg-neutral-900 border-t border-neutral-800 p-3 space-y-2" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-white">Save &ldquo;{savingTo.title}&rdquo;</span>
          <button type="button" onClick={onClose}><X size={14} className="text-neutral-400" /></button>
        </div>
        {playlists.length === 0 && (
          <p className="text-[11px] text-neutral-500">Create a playlist first in the Playlists tab.</p>
        )}
        {playlists.map((pl) => {
          const inList = pl.items.some((i) => i.url === savingTo.url);
          return (
            <button
              key={pl.id}
              type="button"
              onClick={() => onSave(pl.id)}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white/5 text-left"
            >
              {inList ? <BookmarkCheck size={12} className="text-cyan-400" /> : <Bookmark size={12} className="text-neutral-500" />}
              <span className="text-[11px] text-white/80">{pl.name}</span>
              {inList && <span className="text-[10px] text-neutral-500 ml-auto">Already saved</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Main component ──────────────────────────────────────────────────────────

export default function StreamingPanel({ query = '' }) {
  // Cross-page state lives in StreamingContext; local state is UI-only.
  const ctx = useStreaming();
  const { current: open, floatMode, locked, closeShow: ctxClose, setFloat, setLocked } = ctx;

  const [picked, setPicked] = useState(null);
  const [tab, setTab] = useState('browse');
  const [lockHold, setLockHold] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [savingTo, setSavingTo] = useState(null);
  const wrapRef = useRef(null);
  const lockTimerRef = useRef(null);

  const history = useStreamingHistory();
  const playlists = useStreamingPlaylists();

  const q = query.trim();
  const needle = q.toLowerCase();
  const service = picked && BY_ID[picked];

  const matches = SHOWS.filter((s) =>
    (!picked || s.service === picked) &&
    (needle ? s.title.toLowerCase().includes(needle) : true),
  );

  // TV remote back listener
  const remote = open ? tvPointer() : null;
  useEffect(() => {
    if (!remote) return undefined;
    const cameFrom = document.activeElement;
    cameFrom?.blur?.();
    const listener = remote.addListener('back', () => ctxClose());
    remote.pointer({ on: true });
    return () => {
      Promise.resolve(listener).then((l) => l?.remove?.());
      remote.pointer({ on: false });
      setTimeout(() => {
        window.dispatchEvent(new Event('focus'));
        if (cameFrom?.isConnected) cameFrom.focus();
      }, 0);
    };
  }, [remote, ctxClose]);

  // Fullscreen sync
  useEffect(() => {
    const onFsChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const openShow = useCallback((show) => {
    const svc = BY_ID[show.service];
    if (svc && !svc.frame) {
      window.open(show.url, '_blank', 'noopener,noreferrer');
      return;
    }
    ctx.openShow(show);
    recordStreamingWatch(show);
  }, [ctx]);

  const closeShow = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    ctxClose();
  }, [ctxClose]);

  const toggleFullscreen = useCallback(() => {
    if (!wrapRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      wrapRef.current.requestFullscreen().catch(() => {});
    }
  }, []);

  const pickNext = useCallback(() => {
    if (!matches.length) return;
    if (!open) { openShow(matches[0]); return; }
    const idx = matches.findIndex((s) => s.url === open.url);
    openShow(matches[(idx + 1) % matches.length]);
  }, [matches, open, openShow]);

  const pickPrev = useCallback(() => {
    if (!matches.length) return;
    if (!open) { openShow(matches[matches.length - 1]); return; }
    const idx = matches.findIndex((s) => s.url === open.url);
    openShow(matches[(idx - 1 + matches.length) % matches.length]);
  }, [matches, open, openShow]);

  const pickRandom = useCallback(() => {
    if (!matches.length) return;
    const unwatched = matches.filter((s) => !history.some((h) => h.url === s.url));
    const pool = unwatched.length ? unwatched : matches;
    openShow(pool[Math.floor(Math.random() * pool.length)]);
  }, [matches, history, openShow]);

  // Screen lock: hold to unlock
  const startUnlock = useCallback(() => {
    lockTimerRef.current = setInterval(() => {
      setLockHold((v) => {
        if (v >= 100) {
          clearInterval(lockTimerRef.current);
          setLocked(false);
          return 0;
        }
        return v + 10;
      });
    }, 50);
  }, [setLocked]);

  const stopUnlock = useCallback(() => {
    clearInterval(lockTimerRef.current);
    setLockHold(0);
  }, []);

  const choose = useCallback((s) => {
    const next = picked === s.id ? null : s.id;
    setPicked(next);
    ctx.pickService(next);
    if (next && s.frame && !open) {
      const show = { title: s.label, url: s.home, service: s.id };
      ctx.openShow(show);
      recordStreamingWatch(show);
    }
  }, [picked, open, ctx]);

  const handleCreateList = useCallback((e) => {
    e.preventDefault();
    if (newListName.trim()) {
      createStreamingPlaylist(newListName.trim());
      setNewListName('');
    }
  }, [newListName]);

  const handleSaveToList = useCallback((listId) => {
    if (savingTo) addToStreamingPlaylist(listId, savingTo);
    setSavingTo(null);
  }, [savingTo]);

  const ctrlProps = {
    open, playlists, fullscreen, floatMode,
    onPrev: pickPrev,
    onNext: pickNext,
    onRandom: pickRandom,
    onSaveClick: () => setSavingTo(open),
    onToggleFullscreen: toggleFullscreen,
    onPopOut: () => setFloat('popped'),
    onMinimize: () => setFloat('mini'),
    onLock: () => setLocked(true),
    onClose: closeShow,
  };

  // When floating, StreamingMiniPlayer (mounted in AppContent) handles the UI.
  // Show a placeholder banner so the panel isn't empty.
  if (floatMode === 'popped' && open) {
    return (
      <div className="mt-2 px-1">
        <div className="rounded-lg border border-cyan-500/20 bg-neutral-900/40 px-3 py-2 flex items-center gap-2">
          <PictureInPicture2 size={14} className="text-cyan-400" />
          <span className="text-[11px] text-neutral-400 flex-1">
            Playing &ldquo;{open.title}&rdquo; in floating window
          </span>
          <button type="button" onClick={() => setFloat(null)} className="text-[11px] text-cyan-400 hover:text-cyan-300">
            Bring back
          </button>
        </div>
      </div>
    );
  }

  if (floatMode === 'mini' && open) {
    return (
      <div className="mt-2 px-1">
        <div className="rounded-lg border border-cyan-500/20 bg-neutral-900/40 px-3 py-2 flex items-center gap-2">
          <Minus size={14} className="text-cyan-400" />
          <span className="text-[11px] text-neutral-400 flex-1">
            &ldquo;{open.title}&rdquo; minimized
          </span>
          <button type="button" onClick={() => setFloat(null)} className="text-[11px] text-cyan-400 hover:text-cyan-300">
            Expand
          </button>
        </div>
      </div>
    );
  }

  // ── Main panel ────────────────────────────────────────────────────────────
  return (
    <div className="mt-2 rounded-xl border border-neutral-800 overflow-hidden bg-neutral-950" data-tube-streaming="">
      {open && (
        <div className="relative flex flex-col" ref={wrapRef}>
          <iframe
            key={open.url}
            src={open.url}
            title={open.title}
            className="w-full"
            style={{ height: '65vh' }}
            {...FRAME_ATTRS}
          />
          {locked && (
            <LockOverlay
              title={open.title}
              lockHold={lockHold}
              onPointerDown={startUnlock}
              onPointerUp={stopUnlock}
              onPointerLeave={stopUnlock}
            />
          )}
          <ControlBar {...ctrlProps} compact={false} />
          <SaveSheet
            savingTo={savingTo}
            playlists={playlists}
            onSave={handleSaveToList}
            onClose={() => setSavingTo(null)}
          />
        </div>
      )}

      <TabBar tab={tab} onTab={setTab} />

      {tab === 'browse' && (
        <BrowseTab
          picked={picked}
          open={open}
          q={q}
          service={service}
          matches={matches}
          onChoose={choose}
          onOpenShow={openShow}
        />
      )}
      {tab === 'history' && (
        <HistoryTab history={history} onOpenShow={openShow} />
      )}
      {tab === 'playlists' && (
        <PlaylistsTab
          playlists={playlists}
          newListName={newListName}
          onNameChange={setNewListName}
          onCreateList={handleCreateList}
          onOpenShow={openShow}
          onDeleteList={deleteStreamingPlaylist}
          onRemoveItem={removeFromStreamingPlaylist}
        />
      )}
    </div>
  );
}
