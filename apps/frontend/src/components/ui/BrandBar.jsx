import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Menu, X, ArrowLeft, Cast } from 'lucide-react';
import { useCast } from '../../context/CastContext';
import { MODE_COLORS } from '../../config/modeTheme';
import { OPEN_INSTALL_EVENT } from './InstallTruegle';
import { useInstallState } from '../../utils/installPrompt';
import { APK_URL } from '../../utils/apk';
import { NuclearOptionButton } from './SessionWipe';
import LiteModeSwitch from './LiteModeSwitch';

// Global navigation — ONLY a hamburger button that opens a slide-out drawer.
// No logo, no search, no pill row: each page owns its own hero (logo + pill +
// search live in the page body, matching the search-page layout). This is the
// single always-reachable nav for the whole site.
const ITEMS = [
  { label: 'Search',       mode: 'blue',   path: '/search?mode=blue' },
  { label: 'Rabbit Hole',  mode: 'red',    path: '/red' },
  // Perspectives folded into the Rabbit Hole 2026-08-08 — its entry point is
  // now the re-ask fold on Red, so a separate nav item would lead to the same
  // page with a different name on it.
  { label: 'OSINT',        mode: 'ocean',  path: '/search?mode=ocean' },
  { label: 'Chat',         mode: 'black',  path: '/chat' },
  // Feed was restored to the yellow pill 2026-09-02 (see modeTheme.js) — the
  // aggregated feed needs a way in that isn't typing the URL. Creators isn't
  // lost: it's a Browse category inside Feed now, not a top-level pill.
  { label: 'Feed',         mode: 'yellow', path: '/feed' },
  // 'Shorts' removed 2026-08-09 — folded into Tube as the Shorts scope.
  { label: 'Tube',         mode: 'tube',   path: '/tube' },
  // 'Rewards' removed 2026-07-24 — ad-pay/rewards program paused.
];

// Munch, the texting coach and game. Opened in this same WebView (the Android app lists the host under
// server.allowNavigation in capacitor.config.json), so it stays in the app and Back returns here.
const MUNCH_URL = 'https://truegle.info/munch/';

// The owner's other apps. A different site, so it opens in a new tab (never inside the app's WebView),
// with no referrer and no opener handed over.
const O87_APPS_URL = 'https://o87-portfolio.pages.dev';

// Auth pages are focused flows with their own chrome — no menu there.
const HIDDEN_PATHS = new Set(['/auth/login', '/auth/signup']);

// The browser's own Back button doesn't reliably return here: this is a
// client-routed SPA, and a page that changes what's shown (a mode toggle, an
// opened panel, a pill switch) without pushing a new history entry leaves
// nothing for the browser's back button to land on — it skips straight past
// that state to whatever came before it, or off the site entirely from the
// first page landed on. This button keeps ITS OWN stack of full paths
// (pathname + query) as the app actually navigates, independent of the
// browser's history, and always has a real previous page to return to.
let ROUTE_HISTORY = [];

function useBackTarget() {
  const location = useLocation();
  const key = `${location.pathname}${location.search}`;
  const prevKeyRef = useRef(null);
  if (prevKeyRef.current !== key) {
    // A route change while this render commits — record it once, here,
    // rather than in an effect: an effect fires after paint, and the very
    // first click on the fresh page would still read the stale top-of-stack.
    if (ROUTE_HISTORY[ROUTE_HISTORY.length - 1] !== key) ROUTE_HISTORY.push(key);
    if (ROUTE_HISTORY.length > 50) ROUTE_HISTORY = ROUTE_HISTORY.slice(-50);
    prevKeyRef.current = key;
  }
  // The entry below the current page — null when this IS the first page,
  // which hides the button rather than sending someone off the site.
  return ROUTE_HISTORY.length > 1 ? ROUTE_HISTORY[ROUTE_HISTORY.length - 2] : null;
}

export default function BrandBar() {
  const [open, setOpen] = useState(false);
  const { installed } = useInstallState();
  const cast = useCast();
  const castOn = cast.status === 'on' || cast.status === 'lost';
  const navigate = useNavigate();
  const location = useLocation();
  const backTarget = useBackTarget();

  useEffect(() => { setOpen(false); }, [location.pathname, location.search]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  if (HIDDEN_PATHS.has(location.pathname)) return null;

  // Colour-coded to the CURRENT page's mode, same palette as the drawer's own
  // dots — a search page's back button reads blue, chat's reads the neutral
  // "black" chip, and so on. Falls back to a neutral grey off any mode page.
  const currentParams = new URLSearchParams(location.search);
  const currentModeKey = location.pathname === '/chat' ? 'black'
    : location.pathname.startsWith('/feed') ? 'yellow'
      : location.pathname === '/tube' ? 'tube'
        : location.pathname === '/red' ? 'red'
        : location.pathname === '/green' ? 'green'
        : location.pathname === '/search' ? (currentParams.get('mode') || 'blue')
          : null;
  const backColor = currentModeKey ? MODE_COLORS[currentModeKey] : '#9aa7b8';

  const isActive = (item) => {
    if (item.path === '/chat') return location.pathname === '/chat';
    // startsWith, not exact: /feed/tube and /feed/callback are still Feed.
    if (item.path === '/feed') return location.pathname.startsWith('/feed');
    if (item.path === '/rewards') return location.pathname === '/rewards';
    // Modes that own a route of their own, rather than a ?mode= on /search.
    if (item.path === '/tube' || item.path === '/red' || item.path === '/green') return location.pathname === item.path;
    const params = new URLSearchParams(location.search);
    return location.pathname === '/search' && (params.get('mode') || 'blue') === item.mode;
  };

  return (
    <>
      <motion.button
        type="button"
        onClick={() => setOpen(true)}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        aria-label="Open menu"
        className="fixed top-4 left-4 z-[9998] w-10 h-10 rounded-full bg-[#13131f]/90 border border-white/15 backdrop-blur-xl shadow-xl flex items-center justify-center text-white/80 hover:text-white hover:border-white/30 transition-colors"
      >
        <Menu size={18} />
      </motion.button>

      {/* Cast: on a phone or computer it links to a TV; on a TV it shows the code. */}
      <motion.button
        type="button"
        data-cast-button={castOn ? 'on' : 'off'}
        onClick={() => cast.setSheetOpen(true)}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        aria-label={castOn ? 'Casting to your TV' : 'Cast to a TV'}
        title={castOn ? 'Casting to your TV' : 'Cast to a TV'}
        className={`fixed top-4 left-16 z-[9998] w-10 h-10 rounded-full bg-[#13131f]/90 border backdrop-blur-xl shadow-xl flex items-center justify-center transition-colors ${castOn ? 'text-cyan-300 border-cyan-400/60' : 'text-white/80 border-white/15 hover:text-white hover:border-white/30'}`}
      >
        <Cast size={18} />
      </motion.button>

      {/* OPAQUE (not translucent like the hamburger) — the point is to read
          instantly as "the way back", not blend into the page behind it. */}
      {backTarget && (
        <motion.button
          type="button"
          onClick={() => {
            // Pop past the current entry too — the one just under it on the
            // stack is where "back" actually goes.
            ROUTE_HISTORY = ROUTE_HISTORY.slice(0, -1);
            navigate(backTarget);
          }}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          aria-label="Back"
          title="Back"
          className="fixed top-16 left-4 z-[9998] w-10 h-10 rounded-full bg-[#13131f] shadow-xl flex items-center justify-center text-white transition-colors"
          style={{ border: `1.5px solid ${backColor}` }}
        >
          <ArrowLeft size={18} style={{ color: backColor }} />
        </motion.button>
      )}

      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm"
              onClick={() => setOpen(false)}
            >
              <motion.nav
                role="dialog" aria-modal="true" aria-label="Menu"
                initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }}
                transition={{ type: 'spring', damping: 28, stiffness: 300 }}
                className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-[#0a0a12] border-r border-white/10 shadow-2xl flex flex-col"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between px-4 py-4 border-b border-white/10">
                  <span className="text-xs uppercase tracking-widest text-white/40 font-semibold">Menu</span>
                  <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="text-white/50 hover:text-white p-1 rounded-lg hover:bg-white/5 transition-colors">
                    <X size={18} />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto py-2">
                  {ITEMS.map((item) => {
                    const active = isActive(item);
                    const color = MODE_COLORS[item.mode];
                    return (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => navigate(item.path)}
                        aria-current={active ? 'page' : undefined}
                        className={`w-full flex items-center gap-3 px-4 py-3 text-sm font-medium transition-colors ${
                          active ? 'bg-white/10 text-white' : 'text-white/70 hover:bg-white/5 hover:text-white'
                        }`}
                      >
                        <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
                        {item.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => navigate('/history')}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium text-white/70 hover:bg-white/5 hover:text-white transition-colors"
                  >
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0 bg-rose-400/80" />
                    Watch History
                  </button>
                  <button
                    type="button"
                    data-menu-guide=""
                    onClick={() => navigate('/guide')}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium text-emerald-300/90 hover:bg-white/5 hover:text-emerald-200 transition-colors border-t border-white/10 mt-2"
                  >
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0 bg-emerald-400" />
                    Survival Guide
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/offline')}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium text-white/70 hover:bg-white/5 hover:text-white transition-colors"
                  >
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0 bg-amber-400/70" />
                    Works Offline
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/nearby')}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium text-white/70 hover:bg-white/5 hover:text-white transition-colors"
                  >
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0 bg-orange-400/80" />
                    Nearby
                  </button>
                  <button
                    type="button"
                    data-menu-munch=""
                    onClick={() => { setOpen(false); window.location.assign(MUNCH_URL); }}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium text-white/70 hover:bg-white/5 hover:text-white transition-colors"
                  >
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0 bg-pink-400/80" />
                    Munch: Texting Game
                  </button>
                  {!installed && (
                    <button
                      type="button"
                      data-menu-install=""
                      onClick={() => { setOpen(false); window.dispatchEvent(new Event(OPEN_INSTALL_EVENT)); }}
                      className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium text-emerald-300/90 hover:bg-white/5 hover:text-emerald-200 transition-colors border-t border-white/10 mt-2"
                    >
                      <span className="w-2.5 h-2.5 rounded-full flex-shrink-0 bg-emerald-400" />
                      Install Truegle
                    </button>
                  )}
                  {/* Always listed: some browsers and devices never show the install offer. */}
                  <a
                    href={APK_URL}
                    data-menu-apk=""
                    onClick={() => setOpen(false)}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium text-emerald-300/90 hover:bg-white/5 hover:text-emerald-200 transition-colors"
                  >
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0 bg-emerald-400" />
                    Get or update the Android app
                  </a>
                  <button
                    type="button"
                    onClick={() => navigate('/settings')}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium text-white/70 hover:bg-white/5 hover:text-white transition-colors border-t border-white/10 mt-2"
                  >
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0 bg-white/40" />
                    Settings
                  </button>
                  <LiteModeSwitch variant="row" />
                  <a
                    href={O87_APPS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-menu-o87=""
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium text-white/70 hover:bg-white/5 hover:text-white transition-colors border-t border-white/10 mt-2"
                  >
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0 bg-sky-400/80" />
                    more o87 Apps
                  </a>
                </div>
                {/* The Nuclear Option, reachable from every page — including the
                    full-screen ones (Tube, Chat, Map) that have no footer. */}
                <div className="px-4 pt-4 border-t border-white/10 flex justify-center">
                  <NuclearOptionButton size="md" asterisk className="w-full" />
                </div>
                <div className="px-4 py-4 text-[11px] text-white/30">
                  Truegle — private, unbiased search
                </div>
              </motion.nav>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}
