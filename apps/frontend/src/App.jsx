import { useState, useEffect, lazy, Suspense } from 'react';
// Import order: React first, then third-party, then internal modules, then types/hooks last.
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useLocation,
} from 'react-router-dom';
import LiteMotion from './components/LiteMotion';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { AuthProvider, useAuth } from './context/AuthContext';
import { TokenProvider } from './context/TokenContext';
import { RewardsProvider } from './context/RewardsContext';
import { SearchModeProvider } from './context/SearchModeContext';
import { PlayerProvider } from './context/PlayerContext';
import { StreamingProvider } from './context/StreamingContext';
import { SearchStashProvider } from './context/SearchStashContext';
import { TutorialProvider } from './context/TutorialContext';
// Direct file, not the './components/map' barrel: the barrel drags maplibre-gl (1 MB) into the first download.
import { MapProvider } from './components/map/context/MapContext';
import { ToastProvider } from './components/ui/ToastProvider';
import { SettingsProvider } from './context/SettingsContext';
import RefCapture from './components/RefCapture';
import TruegleLogo from './components/ui/TruegleLogo';
import Footer from './components/Footer';
// REWARDS FEATURE: Temporarily disabled (no S2S postback support) — see the
// commented-out /rewards route below and the manual-verification workflow.
// import RewardsDashboard from './pages/RewardsDashboard';
import LandingPage from './pages/LandingPage';
import EmbedPlayer from './pages/EmbedPlayer';
import NotFound from "./pages/NotFound";
import { warmOfflinePack } from './utils/offlinePack';
import RootErrorBoundary from './components/ui/RootErrorBoundary';
import RouteBoundary from './components/ui/RouteBoundary';
import { MODE_PATHS, searchPath } from './utils/modeRoute';
import PreProductionBanner from './components/ui/PreProductionBanner';
import BrandBar from './components/ui/BrandBar';
import PageClock from './components/ui/PageClock';
import MiniPlayer from './components/ui/MiniPlayer';
import StreamingMiniPlayer from './components/ui/StreamingMiniPlayer';
import InstallTruegle from './components/ui/InstallTruegle';
import OfflinePrompt from './components/ui/OfflinePrompt';
import TrailGuideOffer from './components/ui/TrailGuideOffer';
import AppOffer from './components/ui/AppOffer';
import WindowsDownload from './components/ui/WindowsDownload';
import ProfileImport from './components/ui/ProfileImport';
import UpdatePrompt from './components/ui/UpdatePrompt';
import CastSheet from './components/ui/CastSheet';
import { CastProvider } from './context/CastContext';
const CastReceiver = lazy(() => import('./components/tv/CastReceiver'));
const TvPage = lazy(() => import('./pages/CastPages').then((m) => ({ default: m.TvPage })));
const CastPage = lazy(() => import('./pages/CastPages').then((m) => ({ default: m.CastPage })));
const PhoneKeyboard = lazy(() => import('./components/tv/PhoneKeyboard'));
import SafeSearchLockModal from './components/ui/SafeSearchLockModal';
import TutorialModal from './components/ui/TutorialModal';
import { useTutorials } from './context/TutorialContext';
import { FREE_ACCESS_MODE } from './config/access';

// CODE SPLITTING (2026-11-19, load-time work): only the landing page and 404 ship in the first
// download; every other page is fetched when its route is visited. UniversalSearch (search,
// /tube, /red, /green) is the usual next stop, so it is fetched in the background once the
// landing page is up. The SEO prerender (scripts/prerender-entry.jsx) imports pages directly
// and is unaffected.
const ResultsPage = lazy(() => import('./components/ResultsPage'));
const SettingsPage = lazy(() => import('./components/SettingsPage'));
const OnboardingPage = lazy(() => import('./components/auth/OnboardingPage'));
const SignInPage = lazy(() => import('./pages/SignInPage'));
const SignUpPage = lazy(() => import('./pages/SignUpPage'));
const UniversalSearch = lazy(() => import('./pages/UniversalSearch'));
const TruegleChat = lazy(() => import('./pages/TruegleChat'));
const SharedThread = lazy(() => import('./pages/SharedThread'));
const WatchPage = lazy(() => import('./pages/WatchPage'));
const VideoRedirectPage = lazy(() => import('./pages/VideoRedirectPage'));
const LinkPage = lazy(() => import('./pages/LinkPage'));
const TypePage = lazy(() => import('./pages/TypePage'));
const FeelingBiasedPage = lazy(() => import('./pages/FeelingBiasedPage'));
const ExtractPage = lazy(() => import('./pages/ExtractPage'));
const FeedPage = lazy(() => import('./pages/FeedPage'));
const FeedCallback = lazy(() => import('./pages/FeedCallback'));
const FeedTubePage = lazy(() => import('./pages/FeedTubePage'));
const HistoryPage = lazy(() => import('./pages/HistoryPage'));
const CreatorPage = lazy(() => import('./pages/CreatorPage'));
const CreatorsPage = lazy(() => import('./pages/CreatorsPage'));
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'));
const TermsOfService = lazy(() => import('./pages/TermsOfService'));
const About = lazy(() => import('./pages/About'));
const Transparency = lazy(() => import('./pages/Transparency'));
const PrivacyResourceHub = lazy(() => import('./pages/PrivacyResourceHub'));
const Developers = lazy(() => import('./pages/Developers'));
const Blog = lazy(() => import('./pages/Blog'));
const BlogPost = lazy(() => import('./pages/BlogPost'));
const GuidePage = lazy(() => import('./pages/GuidePage'));
const OfflineHub = lazy(() => import('./pages/OfflineHub'));
const GetTruegle = lazy(() => import('./pages/GetTruegle'));
const NearbyPage = lazy(() => import('./pages/NearbyPage'));
const ArcadePage = lazy(() => import('./pages/ArcadePage'));
if (typeof window !== 'undefined') {
  const warm = () => { import('./pages/UniversalSearch').catch(() => {}); };
  if (window.requestIdleCallback) window.requestIdleCallback(warm, { timeout: 4000 }); else setTimeout(warm, 2500);
}
// Info Wizard Prompt
const InfoWizardPrompt = ({
  webStack,
  shell,
  qwenIntegration,
  executionMode,
  security,
  onProceed,
}) => (
  <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-900 via-black to-gray-900">
    <div className="max-w-lg w-full mx-auto bg-white/95 rounded-lg shadow-lg p-8 flex flex-col gap-6 items-center border border-blue-400/20">
      <h2 className="text-xl font-bold mb-2 text-blue-800 flex items-center gap-2">
        Environment Details
        <span aria-label="wizard-magic" className="ml-1">
          🧙‍♂️
        </span>
      </h2>
      <ul className="text-base text-gray-900 w-full space-y-2">
        <li>
          <span className="font-semibold text-gray-700">Web Stack:</span>{' '}
          <span className="ml-1">
            {webStack ? (
              webStack
            ) : (
              <em className="text-gray-500">Not provided</em>
            )}
          </span>
        </li>
        <li>
          <span className="font-semibold text-gray-700">Shell:</span>{' '}
          <span className="ml-1">
            {shell ? shell : <em className="text-gray-500">Not provided</em>}
          </span>
        </li>
        <li>
          <span className="font-semibold text-gray-700">Qwen Integration:</span>{' '}
          <span className="ml-1">
            {qwenIntegration ? (
              qwenIntegration
            ) : (
              <em className="text-gray-500">Not provided</em>
            )}
          </span>
        </li>
        <li>
          <span className="font-semibold text-gray-700">Execution Mode:</span>{' '}
          <span className="ml-1">
            {executionMode ? (
              executionMode
            ) : (
              <em className="text-gray-500">Not provided</em>
            )}
          </span>
        </li>
        <li>
          <span className="font-semibold text-gray-700">Security:</span>{' '}
          <span className="ml-1">
            {security ? (
              security
            ) : (
              <em className="text-gray-500">Not provided</em>
            )}
          </span>
        </li>
      </ul>
      <button
        className="mt-2 px-5 py-2 bg-gradient-to-r from-blue-500 to-purple-500 text-white rounded font-semibold hover:shadow-lg transition-shadow"
        onClick={onProceed}
      >
        Proceed
      </button>
    </div>
  </div>
);

/**
 * Main App Component
 * This is the top-level component that manages the initial info wizard prompt
 * and renders the main application content based on authentication state.
 * It wraps the application with Router and AuthProvider for navigation and
 * authentication context management.
 */
const App = () => {
  return (
    <RootErrorBoundary>
    <LiteMotion>
    <Router basename="/" future={{
      v7_startTransition: true,
      v7_relativeSplatPath: true
    }}>
      <AuthProvider>
        <TokenProvider>
          <RewardsProvider>
          <SearchModeProvider>
            <PlayerProvider>
            <CastProvider>
            <StreamingProvider>
            {/* Inside PlayerProvider: the stash exists so the PLAYER can put a
                search list down and hand it back (SearchStashContext). */}
            <SearchStashProvider>
            <SettingsProvider>
              <MapProvider>
                <TutorialProvider>
                  <ToastProvider position="top-right">
                    {/* Skip to content link for accessibility */}
                    <a href="#main-content" className="skip-to-content">
                      Skip to main content
                    </a>
                    <RefCapture />
                    {/* TODO(landing-flow): re-enable once the pill/chat mode
                        flow is finalized and we've decided where the ads
                        opt-in prompt should live (was auto-popping over the
                        landing controls mid-iteration). */}
                    <AppContent />
                  </ToastProvider>
                </TutorialProvider>
              </MapProvider>
            </SettingsProvider>
            </SearchStashProvider>
            </StreamingProvider>
            </CastProvider>
            </PlayerProvider>
          </SearchModeProvider>
          </RewardsProvider>
        </TokenProvider>
      </AuthProvider>
    </Router>
    </LiteMotion>
    </RootErrorBoundary>
  );
};

// Protected route pattern following project conventions.
// Onboarding is now optional - users go directly to search results after auth.
const ProtectedRoute = ({ children }) => {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation(); // Get current location to preserve redirect info

  // Pre-production: auth is bypassed so every page is reachable without login.
  if (FREE_ACCESS_MODE) return children;

  if (loading) {
    return (
      <div className="min-h-screen bg-black flex flex-col items-center justify-center relative overflow-hidden">
        {/* Star-speckled background */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          {Array.from({ length: 80 }).map((_, i) => (
            <div
              key={i}
              className="absolute rounded-full bg-white animate-pulse"
              style={{
                left: `${Math.random() * 100}%`,
                top: `${Math.random() * 100}%`,
                width: `${Math.random() * 2 + 1}px`,
                height: `${Math.random() * 2 + 1}px`,
                opacity: Math.random() * 0.6 + 0.1,
                animationDelay: `${Math.random() * 3}s`,
                animationDuration: `${Math.random() * 2 + 2}s`,
              }}
            />
          ))}
        </div>
        <div className="relative z-10 flex flex-col items-center gap-6">
          <TruegleLogo size="large" />
          <div className="flex gap-1.5">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-bounce"
                style={{ animationDelay: `${i * 0.15}s` }}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    // Preserve the attempted location for redirect after login
    // Use 'redirectTo' key to match what auth pages expect
    return <Navigate to="/auth/login" state={{ redirectTo: location.pathname + location.search }} replace />;
  }

  return children;
};

// Single global onboarding tutorial — auto-opens once after signup,
// otherwise only reachable via the "Tutorial" link in the footer.
// An old /search?mode=red or ?mode=green link lands on the mode's own path
// (/red, /green) BEFORE the search page mounts, so the page only ever opens
// once, on the right address.
const SearchRoute = () => {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const mode = params.get('mode');
  if (MODE_PATHS[mode]) return <Navigate to={searchPath(mode, params)} replace />;
  return <RouteBoundary><UniversalSearch /></RouteBoundary>;
};

const TutorialModalRoot = () => {
  const { activeTutorial, closeTutorial, dismissTutorialPermanently } = useTutorials();
  return (
    <TutorialModal
      isOpen={activeTutorial === 'main'}
      onClose={closeTutorial}
      onDontShowAgain={() => dismissTutorialPermanently('main')}
    />
  );
};

// Main application routes/content
const AppContent = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState({
    sortBy: 'relevance',
    order: 'desc',
    category: 'all',
    dateRange: 'any',
    bias: 'all',
  });
  const handleSearch = (query, newFilters = {}) => {
    setSearchQuery(query);
    setFilters((prev) => ({ ...prev, ...newFilters }));
  };

  const routerLocation = useLocation();
  const isOnline = useOnlineStatus();
  // WITH NO NETWORK AT ALL, every route past the app shell needs a live
  // backend to be anything but a blank/loading state — search, chat, maps,
  // creators, all of it. Rather than let each one render its own half-broken
  // "stuck loading" separately, route straight to the one page built to be
  // worth landing on with nothing behind it: the 404 page and its offline
  // easter egg (see NotFound.jsx, and the service worker that now makes it
  // reachable with zero network — public/sw.js).
  //
  // Only the MATCH changes, via a synthetic pathname `<Routes>` cannot
  // otherwise resolve to any real route — the actual address bar is never
  // touched, so reconnecting resumes exactly the page it already said. This
  // is client-side routing standing in for a redirect on purpose: a real
  // navigation would itself need the network that just went away.
  // The pages that work from this device alone stay where they are when the network
  // drops; every other route lands on the offline hub (guide, Trail, Game Boy, map,
  // saved lists), which links to those.
  const OFFLINE_OK = ['/guide', '/offline', '/nearby', '/arcade', '/this-does-not-exist'];
  const location = isOnline || OFFLINE_OK.includes(routerLocation.pathname)
    ? routerLocation
    : { ...routerLocation, pathname: '/offline', key: 'offline' };

  // Once online and idle, quietly save the offline pack (code, games, world map overview).
  useEffect(() => {
    if (!isOnline) return undefined;
    const run = () => { warmOfflinePack().catch(() => {}); };
    const id = typeof requestIdleCallback === 'function' ? requestIdleCallback(run, { timeout: 15000 }) : setTimeout(run, 8000);
    return () => { if (typeof cancelIdleCallback === 'function' && typeof id === 'number') cancelIdleCallback(id); else clearTimeout(id); };
  }, [isOnline]);

  // The player alone, framed by a static page: none of the app's bars, banners or offers.
  if (routerLocation.pathname === '/embed/player') return <EmbedPlayer />;

  // All pages should allow scrolling with min-h-screen
  const containerClassNames = "relative w-screen min-h-screen bg-black overflow-y-auto";

  return (
    <div id="main-content" className={containerClassNames}>
      <BrandBar />
      <OfflinePrompt />
      <PageClock />
      <MiniPlayer />
      <StreamingMiniPlayer />
      <PreProductionBanner />
      <SafeSearchLockModal />
      <TutorialModalRoot />
      <InstallTruegle />
      <TrailGuideOffer />
      <AppOffer />
      <WindowsDownload floating />
      <ProfileImport />
      <UpdatePrompt />
      {/* TV only: type into the focused box from a phone or computer. */}
      {document.documentElement.classList.contains('tv') && <Suspense fallback={null}><PhoneKeyboard /><CastReceiver /></Suspense>}
      <CastSheet />
      {/* NOTE: Do NOT wrap <Routes> in <AnimatePresence mode="wait">. The route
          elements have no motion exit variants, and the landing page runs several
          infinite framer-motion animations; mode="wait" then holds the new route
          until an exit that never completes, so navigating (e.g. landing search →
          /search) changed the URL but left the old page mounted. Plain Routes with
          a pathname key remounts reliably on every navigation. */}
      <Suspense fallback={<div style={{ minHeight: '60vh' }} aria-busy="true" />}>
      <Routes location={location} key={location.pathname}>
        {/* Public Routes */}
        <Route path="/auth/login" element={<RouteBoundary><SignInPage /></RouteBoundary>} />
        <Route path="/auth/signup" element={<RouteBoundary><SignUpPage /></RouteBoundary>} />

        {/* Universal Search Route */}
        <Route path="/search" element={<SearchRoute />} />
        <Route path="/chat" element={<RouteBoundary><TruegleChat /></RouteBoundary>} />
        <Route path="/s/:id" element={<RouteBoundary><SharedThread /></RouteBoundary>} />
        {/* Shared Truegle player link — opens straight into the sandboxed player */}
        <Route path="/w" element={<RouteBoundary><WatchPage /></RouteBoundary>} />
        <Route path="/v/:id" element={<RouteBoundary><VideoRedirectPage /></RouteBoundary>} />
        {/* /shorts folded into the player 2026-08-09. It was a second copy of
            a vertical swipe feed the player already had, with its own layout,
            its own search bar and its own drift. The route still resolves —
            people have shared it — and lands on Tube with the Shorts scope
            selected, which reaches the same submitted-reels pool the page did. */}
        <Route path="/shorts" element={<Navigate to="/tube?scope=shorts" replace />} />
        {/* The sending half of "Type from phone" on a TV */}
        {/* Casting: /tv turns a TV's own browser into the cast screen, /cast#CODE links a phone. */}
        <Route path="/tv" element={<RouteBoundary><TvPage /></RouteBoundary>} />
        <Route path="/cast" element={<RouteBoundary><CastPage /></RouteBoundary>} />
        <Route path="/k" element={<RouteBoundary><TypePage /></RouteBoundary>} />
        {/* Shared Truegle link to a non-media page — lands on Truegle first */}
        <Route path="/l" element={<RouteBoundary><LinkPage /></RouteBoundary>} />

        {/* Rabbit Hole and Green (AI-free) own their paths — the links people
            share. Ordinary search pages, pill included; /search?mode=red|green
            is moved onto these. */}
        <Route path="/red" element={<RouteBoundary><UniversalSearch pathMode="red" /></RouteBoundary>} />
        <Route path="/green" element={<RouteBoundary><UniversalSearch pathMode="green" /></RouteBoundary>} />

        {/* True Tube — a real route, not an alias, so truegle.info/tube is what
            people actually share and what they land back on. Same page and
            layout as every other search mode; only the pill is pinned. */}
        <Route path="/tube" element={<RouteBoundary><UniversalSearch lockedTube /></RouteBoundary>} />

        {/* Legacy Routes - Redirect to Universal Search */}
        <Route path="/search-portal" element={<Navigate to="/search" replace />} />
        <Route path="/search-results" element={<Navigate to="/search" replace />} />
        <Route path="/results" element={<Navigate to="/search" replace />} />
        <Route path="/biased" element={<Navigate to="/search?mode=purple" replace />} />
        <Route path="/osint" element={<Navigate to="/search?mode=ocean" replace />} />
        <Route path="/osint/search" element={<Navigate to="/search?mode=ocean" replace />} />
        <Route path="/osint/tools" element={<Navigate to="/search?mode=ocean" replace />} />

        {/* Feeling Biased Page - Keep as entry point */}
        <Route path="/feeling-biased" element={<RouteBoundary><FeelingBiasedPage /></RouteBoundary>} />
        {/* The feed. /feed/callback is where a provider (or, in demo, our own
            start route) returns to.

            SEPARATE COMPONENTS, deliberately. <Routes> above is keyed on
            location.pathname, so every navigation remounts the tree. When one
            component served both paths, cleaning the spent code out of the URL
            remounted the page it had just filled — the feed was discarded and
            page one refetched on every connect. FeedCallback owns the
            handshake; FeedPage mounts once, on /feed, already connected. */}
        <Route path="/feed" element={<RouteBoundary><FeedPage /></RouteBoundary>} />
        <Route path="/feed/callback" element={<RouteBoundary><FeedCallback /></RouteBoundary>} />
        {/* Tube on the new feed layout. A sibling route, not a flag on
            /tube: the player-over-grid shape is not a variant of the
            search results list, and /tube keeps working untouched. */}
        <Route path="/history" element={<RouteBoundary><HistoryPage /></RouteBoundary>} />
        <Route path="/feed/tube" element={<RouteBoundary><FeedTubePage /></RouteBoundary>} />
        {/* PARKED, not deleted. The yellow pill and the hamburger point at
            /feed now, so nothing links here, but a direct link should still
            work rather than 404 — the extraction tool is waiting to be folded
            into Tube (docs/PRE-PRODUCTION-BACKLOG.md). */}
        <Route path="/extract" element={<RouteBoundary><ExtractPage /></RouteBoundary>} />

        {/* Legal / Info Pages (required for OAuth publishing + AdSense) */}
        <Route path="/privacy" element={<RouteBoundary><PrivacyPolicy /></RouteBoundary>} />
        <Route path="/terms" element={<RouteBoundary><TermsOfService /></RouteBoundary>} />
        <Route path="/transparency" element={<RouteBoundary><Transparency /></RouteBoundary>} />
        <Route path="/about" element={<RouteBoundary><About /></RouteBoundary>} />
        {/* Content-hub pillar page (privacy + OSINT) */}
        <Route path="/privacy-resource-hub" element={<RouteBoundary><PrivacyResourceHub /></RouteBoundary>} />
        {/* Retired 2026-09-28: Truegle carries no ads (docs/AD-POLICY.md). The 301
            in public/_redirects covers crawlers; this covers in-app links. */}
        <Route path="/advertise" element={<Navigate to="/about" replace />} />
        {/* Public documentation for the search API. Prerendered — it has to be
            readable without running JavaScript, because the people who most
            need to read it are reviewers and crawlers. */}
        <Route path="/developers" element={<RouteBoundary><Developers /></RouteBoundary>} />

        {/* Blog / editorial content (crawlable publisher content for SEO + ads) */}
        <Route path="/blog" element={<RouteBoundary><Blog /></RouteBoundary>} />
        <Route path="/blog/:slug" element={<RouteBoundary><BlogPost /></RouteBoundary>} />
        {/* The roster, and where the Creators pill lands. /creator/:slug
            below is one creator; this is the set of them. */}
        <Route path="/creators" element={<RouteBoundary><CreatorsPage /></RouteBoundary>} />
        <Route path="/creator/:slug" element={<RouteBoundary><CreatorPage /></RouteBoundary>} />
        {/* Onboarding Route */}
        <Route
          path="/onboarding"
          element={
            <ProtectedRoute>
              <RouteBoundary><OnboardingPage /></RouteBoundary>
            </ProtectedRoute>
          }
        />
        {/* The guide's own address, and the offline hub (guide, games, map, lists). */}
        <Route path="/guide" element={<RouteBoundary><GuidePage /></RouteBoundary>} />
        <Route path="/get" element={<RouteBoundary><GetTruegle /></RouteBoundary>} />
        <Route path="/offline" element={<RouteBoundary><OfflineHub /></RouteBoundary>} />
        <Route path="/nearby" element={<RouteBoundary><NearbyPage /></RouteBoundary>} />
        <Route path="/arcade" element={<RouteBoundary><ArcadePage /></RouteBoundary>} />
        {/* Landing Page */}
        <Route path="/" element={<RouteBoundary><LandingPage /></RouteBoundary>} />
        {/* Localized landing routes (de/es/fr). The build prerenders a
            translated, hreflang-tagged SEO snapshot at each of these paths for
            crawlers; the live SPA renders the standard landing over it so the
            route is never a 404. */}
        <Route path="/de" element={<RouteBoundary><LandingPage /></RouteBoundary>} />
        <Route path="/es" element={<RouteBoundary><LandingPage /></RouteBoundary>} />
        <Route path="/fr" element={<RouteBoundary><LandingPage /></RouteBoundary>} />
        <Route path="/nl" element={<RouteBoundary><LandingPage /></RouteBoundary>} />
        <Route path="/pt" element={<RouteBoundary><LandingPage /></RouteBoundary>} />
        {/* Settings */}
        <Route
          path="/settings"
          element={
            <ProtectedRoute>
              <RouteBoundary>
                <SettingsPage />
                <Footer />
              </RouteBoundary>
            </ProtectedRoute>
          }
        />
        {/* REWARDS FEATURE: disabled. The program was funded by ad revenue, and
            advertising was removed from Truegle on 2026-08-24 — so there is no
            funding source and nothing to credit. The scaffolding is kept (a
            manual admin-credit path exists at /api/admin/rewards/credit) in case
            a non-ad funding model appears. Route hidden so the dashboard is
            neither visible nor reachable.
        <Route
          path="/rewards"
          element={
            <ProtectedRoute>
              <RouteBoundary>
                <RewardsDashboard />
                <Footer />
              </RouteBoundary>
            </ProtectedRoute>
          }
        /> */}
        {/* Catch all */}
        <Route path="*" element={<RouteBoundary><NotFound /></RouteBoundary>} />
      </Routes>
      </Suspense>
    </div>
  );
};

export default App;
