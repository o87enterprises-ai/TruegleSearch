# HANDOFF — Truegle Search (universal)

_Rewritten 2026-12-14 from the old 3,300-line session log and three side handoffs. Last real commit before the rewrite: `e570ff1`._
_Updated 2026-12-16 (Fire Stick / TV session): sections 1, 2A-2D and 4 reflect it. Anything marked 2026-12-14 and not touched is still as the old text left it._
_Old text is not lost: `git show e570ff1:HANDOFF.md` (also `SESSION-HANDOFF-2026-11-28-android-adb.md`, `apps/android/APK-0.3.0-BUILD-HANDOFF.md`, `docs/HANDOFF-osint-email-footprint.md`, `docs/development/UPDATED_TASKS.md`)._

## 🔴 Every APK ship needs a GitHub release, or phones get no update notice
The app only compares its own version with the **latest GitHub release**. Owner, 2026-12-24: no update notice on the phone for a long while, because builds were bumped and installed but never released (latest stayed `android-v0.3.10`). After signing, always run (change the version):

```powershell
gh release create android-v0.3.14 "$HOME\Downloads\truegle-0.3.14\truegle.apk" -R o87enterprises-ai/TruegleSearch --target main --title "Truegle for Android 0.3.14" --notes "What changed" --latest
```

Asset must be named `truegle.apk`. To test the notice, publish **before** installing, then fully close and reopen the app.

## How to use this file
- **Memory digest auto-loads** at session start (`node .claude/memory/mem.mjs digest`); it carries settled facts and decisions. 🔴 PERMANENT FACTS live in `CLAUDE.md`. Do not re-derive or re-ask them.
- **This file = what is NOT finished + the procedures you need.** It is not a diary. When you finish a task, delete its line here and `mem.mjs done <id>`. When you start one, add it. Keep the file under ~300 lines; history belongs in git and memory.
- Status words: **UNVERIFIED** = built/merged but never seen working on a real device or in production. **Not re-checked** = carried over from the old docs/memory on 2026-12-14; confirm before acting.
- Owner prefers slow, thorough explanations and 2-3 instructions at a time. Owner's laptop is **Windows PowerShell** (no `grep`; use `Select-String`; no `&&`; use `;`).

---

## 1. State of the world (updated 2026-12-24)
- **Merged #323 (live on web/backend once deploys finish, UNVERIFIED in production):** anonymous likes/dislikes reorder the social feed sitewide (`services/CommunityTaste.js`, 30 min cache; 5+ dislikes at 3:1 drops a post or creator; overrides "votes never hide" for the social feed only). Landing feed opens on Socials; Vibes is first and on by default. Collections fixed (`MediaService.list is not a function`).
- **APK 0.3.14 (314):** built unsigned to `Downloads\truegle-0.3.14-unsigned.apk`; needs signing. Phone runs 0.3.13. Latest GitHub release is still `android-v0.3.10`, which is why no update notice appears: the app compares against the latest release tag, so **every APK ship needs a release** (`android-vX.Y.Z`, asset `truegle.apk`, latest). Draft #322 (0.3.13 bump) is superseded.
- **Next feature: sitewide-taste algorithm (Tube + Feed) that also sources new content** (o87Dev tasks "Algorithm 1-5"). Exists already: `media_signals` (ups/downs/plays), `CommunityTaste.js`, Tube "Up next" pool (`/api/media/trending`).
- Baseline failure, not new: landing browser check "gap 24px".

## 1b. Older state (2026-12-23)
- **2026-12-23, confirmed on the Fire Stick:** the TV keyboard's action key runs the search, and full screen has a hide-controls (eye) button. Both are in the owner's locally built 0.3.12; not published as a release, phone not updated.
- **Android (2026-12-23, supersedes the APK line below):** releases are now **release-signed** (`apps/android/build-apk.ps1 -Sign` on the owner's laptop). Published: `android-v0.3.10`. Fire Stick runs 0.3.11; phone runs 0.3.10. `0.3.12` is bumped but not built or published. Older debug-signed installs need one uninstall. Store submission work: `APP-MARKET-HANDOFF.md`.
- **TV phone keyboard (2026-12-23, #317):** TV shows a QR code, typing on `truegle.info/k` fills the TV's text box. Relay `/api/type/:room` verified live on Render (~100 ms). **UNVERIFIED** on a real TV and phone; needs APK 0.3.12.
- **UNVERIFIED on the Fire Stick:** sideways-row scrolling with the arrow pointer, and the player's full-screen button in pop-out mode. Astro Guruji MJ blocked from English Local (#318), live feed not checked.
- **Web:** `truegle.info` on Cloudflare Pages, auto-deploys from `main`. **Backend:** Render (`api.truegle.info`), auto-deploys from `main`. Vercel standby is blocked ("Account is blocked"); its red status on every PR is expected, ignore it.
- **Shipped this week (all in `main`):** 3D "slab" landing cards (#274); tap-through in the full-screen player and Reels (a tap lifts the swipe layer 3 s; the "Interacting" label is non-pressable, top-centre, #276); Viral feed sort + 🔥 pill (landing/`/feed`, default OFF) and Reels viral mode (🔥 button, default ON); Nearby panel simplified to **Pair / Share location / Stop sharing** (one share = 8 h, `SHARE_HOURS`; code-match step kept; SMS share removed from the UI); Android bumped to **0.3.3 / 303** (#277).
- **APK:** latest GitHub release is **`android-v0.3.5`** (2026-12-16, asset `truegle.apk`, 49.8 MB, debug-signed, cert SHA-256 `A1:0C:A9:57:...:DB:29:1E`), installed on the owner's Fire Stick and phone. A rebuilt APK from a cloud container is signed with a DIFFERENT debug key and will not install over it: only the owner's laptop can build an updatable APK. **Tube Streaming chip** (#298, #299): first and default on Tube (hides the other player); frames Adult Swim / PBS; Tubi and Pluto open directly (Pluto's player never starts framed); on TVs the APK gives framed sites a remote pointer (`TruegleRemotePlugin`); show list refreshes with `node apps/frontend/scripts/build-streaming-catalog.mjs`. Playback inside the APK is untested.
- **Fire Stick / TV (2026-12-16, in `main` after PR #296, UNVERIFIED on the real stick):** the owner installed 0.3.3 on a Fire Stick via Downloader and it "works great", then reported the remote problems fixed here. Found by driving `/?tv=1` at 960x540 with arrow keys against a mocked `/api/social/feed`: (1) the rotating trending-search list removed the focused button, focus fell to `<body>` and the remote looped back to the top, so the feed was never reached; (2) the mode pill was unreachable; (3) floating widgets (feedback link, menu) hijacked moves. Fixes in `apps/frontend/src/utils/tvMode.js` (+ `data-tv-stop` on `PillModeRow`, `data-tv-region` on `LandingFeedFrame`): focus recovery to the nearest control, same-row/column-first scoring, pinned widgets only count when the page has nothing that way, the feed as ONE selectable scroll region (Up/Down scroll 80% of its height, OK enters the posts, arrows stay inside, Back steps out), and Back handling on the Android wrapper (parks one history entry; Back = close dialog > leave feed > return to pill > "Press Back again to exit" > app closes). Samsung/LG are excluded from the Back change (untested).
- **Short link:** `truegle.info/apk` 302s to `releases/latest/download/truegle.apk` (`apps/frontend/public/_redirects`; keep in step with `APK_URL` in `src/utils/apk.js`). Handy for typing in Downloader.
- **Top tab + Vibes (2026-12-15, branch `o87/kind-dirac-8iwufm`, UNVERIFIED in production):** landing Top is now an aggregate (social + Creators + News video + Markets video, one card per group in turn); landing's social posts are always Vibes (light-hearted: funny/wholesome/epic, no politics); `/feed` has a ✨ Vibes switch on Top and the Soc category. Filter = `apps/backend/services/VibeFilter.js` (seeds + blocklist, post-cache). The 6 AM cron now also pre-builds the Vibes entries (`:vibes` pills). No new env vars. Pre-existing, not mine: `landing:test` "gap 24px" check and `feedpage:test` typed-query timeout fail on baseline too.
- **Tests:** frontend vitest 191 passing (was 184). Known noise: intermittent `requestAnimationFrame is not defined` from background animations (tests still pass); ESLint `rules-of-hooks` errors in `LandingModules.jsx` `Tile` (early return before hooks, pre-existing).

---

## 2. Open tasks

### A. Owner-only (needs the laptop, a browser, or an account login)
0. **Billing lock routed around (2026-12-15):** the daily Top-feed cron (`cron-top-feed.yml`) has been dead since 2026-11-15, so `TopFeedCache` now serves the previous feed instantly (stale, up to 48 h) and rebuilds in the background: no cron needed. APKs build with `bash apps/android/build-apk.sh` (no Actions). Nothing here asks the owner for anything; see `NO-PAYMENT.md`.
1. **Build signed 0.3.12, then test on the Fire Stick:** phone keyboard (scan the QR), sideways rows, player full-screen button, Tube Streaming chip (checklist in B).
2. Add the release cert SHA-256 (`20ea0b0b...060e42`, full value in `APP-MARKET-HANDOFF.md`) to `public/.well-known/assetlinks.json`.
3. **Search Console + Bing:** set up, submit the sitemap (45 URLs). For the API: create a service account and add it as a GSC user. (Not re-checked: some threads say done, some open.)
4. **Cloudflare redirect rule `www` → apex** (301, preserve query string), then remove and re-add `sitemap.xml` in Search Console. Steps were in the old `docs/BROWSER-TASKS.md` (still in `docs/`). Not re-checked whether done.
5. **Rotate the production Neon DB password** (it was pasted in plaintext once). Do at pre-ship; steps in `docs/NEON-TASKS.md`. Update `DATABASE_URL` on BOTH hosts after.
6. **Lock the Render origin to Cloudflare** (otherwise per-IP rate limits can be dodged by hitting `*.onrender.com` directly).
7. **Free search keys:** sign up for Serper / Exa / Marginalia and set on BOTH hosts (Linkup, Firecrawl, Tavily are already on Render; Vercel lacks them).
8. **Deploy the Hugging Face search-gateway Space** (README in `services/search-gateway`), then set its 2 vars. And/or deploy **`services/osint-python`** (HF Spaces; plan `docs/OSINT-SERVICE-PLAN.md`; `OSINT_SERVICE_URL` + `OSINT_SERVICE_TOKEN`).
9. **OSINT email footprint:** on the laptop run `pip install holehe` then `holehe --only-used -NP <OWN email>`; note hits and how many `[x]` (blocked). Only then decide the three open questions: own-address-only vs any; server vs phone-side checks; free vs paid HIBP. **Constraints:** repo is MIT and holehe is GPL-3 (no code copy); no server-side Python (breaks the Vercel standby); never log the queried email; keep inside the OSINT gate.
10. **Content/assets from the owner:** True Tube logo file; the Winners' in-depth survival guide content; hidden survival-guide PDFs for the 404 page.
11. **Provider keys:** Mapbox token returns 401; YouTube daily quota exhausted at last check; Vercel standby needs `TOMTOM_API_KEY` before switching back.
12. **Stripe `/donate` link is still `REPLACE_ME`. Do not merge it.**

### B. Shipped but UNVERIFIED on a real device or in production
- **Fire Stick checklist after installing 0.3.4** (none of this has run on the real device): (1) Up from the search box and Down from "Open menu" both reach the mode pill; (2) pressing Down no longer loops back to the top near the trending suggestions; (3) Down reaches Features, Feed, Viral, then the feed itself; Left from Viral walks the Top/Creators/News/Markets tabs; (4) with the feed selected Up/Down scroll it, OK steps into the posts, OK on Play starts a video; (5) Back inside a post goes to the feed, Back again goes to the pill, Back at the pill shows "Press Back again to exit", one more Back closes the app; (6) Back after opening another page returns normally; (7) the "Share feedback" link and the Open-menu button are still reachable (Up/Left from the top of the page). Report anything that differs; the 960x540 browser test does not model the real WebView.
- **Known rough edges, not fixed:** Right from the last Videos/Shorts pill jumps to the tab row; Down inside the feed goes card, Play, next card (Stream / Add to queue / Open link are reached with Right); the Creators chips row was not exercised end to end; whole-page Down with no feed (empty or loading) just scrolls. In a plain browser the "Get the app" modal (`AppOffer.jsx`) traps the remote by design; it is suppressed inside the app.
- **Device tests:** Fire Stick: done once (0.3.3, works). Android tablet, iPhone, Samsung TV, LG TV: the owner has none, so all remain untested. Samsung signing (needs the TV DUID + Tizen Studio) and LG Developer Mode are parked for that reason; `apps/tv/` builds both packages (`bash apps/tv/build.sh`).
- This week's changes on the owner's phone (APK 0.3.3): 3D cards, tap-through on YouTube / Reddit / X posts (first tap opens a 3 s window, second tap lands on the embed), 🔥 Viral pill and Reels viral mode with real view counts, new Nearby panel. Live YouTube view counts have never been seen; tune Reels ordering if counts come back uneven.
- **Nearby beacons:** two-phone test of pair → share → location arriving; then the background foreground-service. Voice-note audio round trip.
- Android: true-north compass (0.3.2, simulated sensor only); Doom two-thumb controls on a real phone; TikTok relay inside the app (WebView third-party-cookie default may break it; if so `CookieManager.setAcceptThirdPartyCookies` in `MainActivity`, a **privacy call: ask the owner**); embed playback inside the app origin `https://localhost`.
- iPhone: ShareGate Play → Tube page fix awaiting a real-device check; long-form YouTube reportedly not playing (parked by owner). iPhone has no Nearby (web install only).
- Shelters / My range / nuke layer: verified with mocked Overpass only, not real Overpass or a phone.
- Production: video index (`video_index`, migration 030) verified on PGlite only, not on Neon; `GET /api/open-search/health` smoke on `api.truegle.info`; whether the Render deploy loads the Linkup/Firecrawl keys.

### C. Decisions waiting on the owner
- **In-feed autoplay player (owner idea 2026-12-16, brainstorm NOT started):** a separate feed mode where video posts autoplay inside their own card as you scroll (Facebook-style), so the remote or finger only scrolls. Code to start from: `hooks/useFeedAutoplay.js`, `hooks/useFeedFocus.js`, `components/feed/FeedCards.jsx` (today every card opens the full-screen player). Questions to settle with the owner: muted by default? one video at a time? which networks can play inline (YouTube embed rules, TikTok relay)? data use on a TV/phone? a TV needs focus-based playback because there is no scrolling momentum. Do a short design note before code (`openspec/AGENTS.md`).
- **Real Android release key: do it now or later?** Doing it later forces everyone (including the Fire Stick) to uninstall once. It is also the prerequisite for the free app marketplaces (IzzyOnDroid and Obtainium need a stable signing key; F-Droid signs with its own key). Steps: `apps/android/SIGNING.md`. Owner decides when.
- **Free marketplaces to ship to (research, requirements NOT verified live):** IzzyOnDroid (reads GitHub releases), F-Droid (builds from source, own signing key, slow review), Obtainium (no submission, reads GitHub releases), Amazon Appstore (Fire TV; confirm current terms), LG Content Store (free seller registration; may reject website wrappers), Samsung Galaxy Store (free registration unconfirmed). Google Play and the Apple App Store charge fees: excluded by `NO-PAYMENT.md`. Windows/Mac installers need those operating systems (CI is locked).
- **Viral pill default: DECIDED 2026-12-14, stays OFF** on the landing and `/feed` (owner tested: only Bluesky, Mastodon and Lemmy showed). Reels viral stays ON.
  - **Cause found 2026-12-14 (live API, Top networks, `sortBy:'viral'`): 156 posts, 8 platforms.** Only Bluesky, Mastodon and Lemmy (20 each) send a numeric `score`; they are `viral:true` and fill the first 60 posts. Reddit, TikTok, Facebook, Instagram, X are `viral:false` (score `null`) and start at post 61. Working as designed ("mixed" = ranked first, rest after), but it reads as only 3 networks.
  - **Reddit has no count** because we cannot read Reddit's API (blocked), so its score is `null` and it sorts last. Real Reddit counts need a credential or another route (blocked).
  - **Owner to pick:** (1) *interleave*, about 3 counted posts then 1 no-count, repeating, so every network appears near the top (recommended); (2) keep as is; (3) strict, counted networks only. Code: `apps/backend/services/FeedFilters.js` `viralOrder`, `apps/frontend/src/utils/feedFilters.js`.
- Nearby share length: 8 h (`SHARE_HOURS`) is the default. Change?
- **ON HOLD (owner, 2026-12-14): `claude/truegle-sharing-player-ux-t3hi43`** (15 commits, head `c07766a`, unmerged since 2026-08-24: Cloudflare in front of SearXNG so port 8080 can close, `security.txt`, player queue UX, key-free Overpass provider). Owner wants to review it first. Do not merge, rebase or delete it until they say so.
- Photon geocoder is called from the browser (same exposure as Nominatim); proxy it through the backend for privacy?
- Stale threads that are probably moot now that ads are gone: `adsterra-adult-confirm`, Games page "blocked on AD-POLICY". Confirm and close.

### D. Engineering backlog (code, no owner input needed)
**Security (from the 2026-11-26 review, not fixed):**
- Live site sends **no Content-Security-Policy** (`csp-dropped`).
- CORS allows any `*.vercel.app` / `*.pages.dev` / `*.ngrok*` origin with credentials; pin to the real hosts.
- `register-direct` lets anyone open a pending account for any email (squatting); Stripe webhook has no event-id dedupe; `apps/backend/public/test*.html` still served in prod; no minimum-length check on `JWT_SECRET`.
- Nephesh anti-injection security sub-agent (planned).
**Bugs:**
- **TV repro harness not committed:** the Playwright scripts used 2026-12-16 (mock `/api/social/feed`, Fire TV user agent, `localStorage truegle_app_offer_dismissed_at`, `history.back()` as Back) lived in the session scratch folder. `apps/frontend/scripts/verify-tv-mode.mjs` still passes (19/19) but does not cover the feed region or Back. Worth porting into a `verify-tv-feed.mjs`. (The repo script imports `playwright` as an ES module; in a cloud container link the preinstalled copy into the git-ignored `node_modules` first.)
- `schema_migrations` column mismatch (`filename` vs `id`): auto-migrate skipped every boot; `prompts` table missing.
- Community feed broken: `MediaService.list is not a function`.
- Search: ranking weights recency + diversity above relevance; ~11% 499s on `search.truegle.info` (4500 ms SearXNG timeout, bursty); chat map silent on location denial.
- Player: YouTube "Video unavailable" can hang; Tube page "playable only?"; Popular sort has no data until `media_signals` fills; `ResultCard` defined inline in `UniversalSearch` (remount loses state); Search "Open in app" full screen overlaps the clock.
- Tests failing at baseline: `relevanceGuard`, `new-endpoints` (needs a local Postgres), `seo:test` 2 failures (creator `terror-teds-tales` title; sitemap creator list). Fix the `Tile` hooks lint error.
- Sliding 90-day session: approved, not built.
- OSIRIS follow-ups: migration 022 must run; `vercel.json` `maxDuration` blocked.
**Features / product (planned, not started or paused):**
- OSINT: rebuild into one interactive module; agent headless-browser OSINT; cross-session saved investigations; email-footprint tool (task A9).
- Redesign phases; landing hero minimised/collapsible controls; Maps: fix components + live GPS navigation.
- Creator hub / YouTuber ambassador program (in design); Creator `?ref` weekly rotation; True Tube smart-TV app (`docs/TRUETUBE-TV-PLAN.md`); Games page (`docs/TRUEGLE-GAMES-PLAN.md`; ads are gone, so the old blocker may be moot); Truegle Browser (`docs/TRUEGLE-BROWSER-BLUEPRINT.md`); Truegle App Phase 1 (**on pause**, `docs/TRUEGLE-APP-PHASE1-PLAN.md`).
- Content: Phase 4-6 scaffold and long-tail blog batches; crawler audit "as Googlebot" never done (needs a browser).
- Nearby over internet/cellular: **deferred by owner**. Needs E2E first; plan in memory `nearby-internet-relay`.
- Other planned docs in `docs/`: `OWN-SERP-PLAN.md`, `PRE-PRODUCTION-BACKLOG.md` (P1/P2/P3 list from 2026-08-07, not re-triaged), `SERVICE-ACTIVATION.md`.

---

## 3. FUTURE — Bluetooth mesh network ("prepare anyone willing to download the app")
**Owner's goal (2026-12-14):** build a Bluetooth mesh of nodes out of **every compatible Bluetooth-capable device**, so people who have the app are connected and informed when networks fail. Things are heating up in the world; the point is preparedness for anyone willing to install.

**What already exists (do not rebuild):**
- BLE Nearby chat: native plugin `TruegleMeshPlugin.java` (scan, advertise, GATT), UI `pages/NearbyPage.jsx` + `mesh/*`. Android app only.
- Multi-hop store-and-forward relay engine `mesh/relay.js` (+ tests), emergency board `RelayBoard.jsx`: max 6 hops, 24 h life, 200 stored items, spray limit, duplicates dropped, 56-byte text. Spec: `openspec/changes/add-nearby-relay` (2 tasks open: 3-phone line test, 30-min battery test).
- Pairing with ECDH P-256 + 6-digit code, location beacons (`mesh/beacon.js`).
- Specs to read first: `openspec/changes/add-offline-mesh-chat` (20 tasks, all open: Noise XX, Ed25519 identity, Keystore), `add-nearby-relay`, `add-nearby-location-beacons`.

**What is missing / the real work (rough order):**
0. **Write an OpenSpec proposal** (`openspec/AGENTS.md`): `add-bluetooth-mesh-network`. This is an architecture shift, so it needs a proposal before code.
1. **Prove the radio first:** finish the two open relay tests on 3 real phones in a line (A and C out of range of each other) and the 30-minute battery test. Nothing else matters if this fails.
2. **Encryption + identity** before any wider rollout: messages are plaintext today. Implement the Noise/Ed25519 plan in `add-offline-mesh-chat`; keep keys in the Android Keystore. Signed public bulletins (so a stranger cannot forge an alert).
3. **Always-on node mode:** a foreground service that keeps scanning/advertising with the screen off (`TruegleKeepAliveService` exists; battery cost must be measured and the owner told honestly). An opt-in "be a relay" switch, off by default.
4. **Scale the routing:** rate limits and spam control (flood protection, per-origin quotas), rotating advertising IDs so devices cannot be tracked, dedupe tuned for hundreds of nodes, optional gateway nodes that bridge to the internet when it exists (needs E2E first; see `nearby-internet-relay`).
5. **Preparedness payload:** pre-seeded content carried by the mesh: survival guide pages, the shelter list for the area, and short official-style bulletins (signed). Keep the 56-byte limit in mind or add fragmentation.
6. **Reach more devices.** Be honest about limits (verify each before promising): Android with BLE peripheral support is the main target. **iPhone** cannot run a background BLE mesh without a native iOS app (needs the $99/yr Apple Developer account) and iOS limits background advertising. **Web Bluetooth** cannot advertise or act as a peripheral, so browsers cannot be nodes. Laptops and other BLE hardware would need a small separate app. "All compatible devices" therefore means phased: Android first, then evaluate iOS, then desktop.
7. **Evaluate prior art before designing** (from memory; confirm they exist and their licences before relying on them): Bitchat, Briar, Meshtastic (LoRa, needs extra hardware), Android Nearby Connections (needs Google Play Services, which conflicts with the no-Google-services stance).
**Constraints to keep:** no tracking, no accounts, $0 budget, works with no internet, honest UI about range (it only moves when phones move or sit in a chain), nothing sent off-device without the owner's decision.

---

## 4. Standing procedures

### Build and ship the Android APK (owner's Windows laptop; verified 2026-12-14)
The cloud container has no Android SDK and does not hold the signing key. **Never create a new keystore** (a different key = Android refuses the update = forced uninstall = lost data).
1. Merge to `main`; let Cloudflare deploy (the APK bundles the web build; the TikTok relay `/embed/tiktok` must be live).
2. Bump `versionCode`/`versionName` in `apps/android/android/app/build.gradle` (now 304 / 0.3.4, already in `main`) in a PR.
3. Laptop, PowerShell, repo root: `ls ~/.android/debug.keystore` (must exist; else STOP) → `git checkout main; git pull` → `Select-String -Path apps\android\android\app\build.gradle -Pattern "versionName|versionCode"`.
4. `npm ci` ; `npm --prefix apps/frontend run build` ; `cd apps/android; npx cap sync android; cd ../..`
5. `cd apps\android\android; .\gradlew.bat assembleDebug` (ends `BUILD SUCCESSFUL`; JDK 21 needed).
6. Install: `adb` is NOT on PATH here. SDK is `C:\Users\there\android-build\sdk`: `& "C:\Users\there\android-build\sdk\platform-tools\adb.exe" devices` (must say `device`; `unauthorized` = tap Allow on the phone), then `... install -r app\build\outputs\apk\debug\app-debug.apk` (`-r` keeps data). Signature-mismatch error: **do not uninstall** (wipes data); ask first.
7. Release (optional): tag `android-vX.Y.Z`, asset `truegle.apk`, marked latest. In-app prompt logic: `components/ui/UpdatePrompt.jsx` compares bundled `versionName` with the latest release tag.

> **RETIRED 2026-12-22 (owner): Vercel is no longer used; Render only.** Do not follow or maintain this checklist. Kept for history.

### Render ⇄ Vercel switch-back checklist (both backends, one codebase)

- **Why nothing is copied by hand:** Render (`truegle-backend`, `render.yaml`) and the Vercel project `backend` (`prj_4JvIr3WaQ9HiKghZrGwWaAmf61oI`, team `team_OyHR5YLtUy6gIs8HmvhXKSsj`) both deploy from `main` of `o87enterprises-ai/TruegleSearch`. A merge to `main` is the sync. Rule recorded in `CLAUDE.md` (🔴 TWO BACKENDS, ONE CODEBASE).
- **State today:** Render is live behind `https://api.truegle.info`. Vercel is **blocked ("Account is blocked", was 402)** and its last good deploy is `b8ad802` (#157); it is behind `main` by every backend commit since #158. Code is host-agnostic (`VERCEL`/`RENDER` guards in `server.js`, `utils/logger.js`; file logging off on both).
- **To switch back to Vercel:**
  1. Unblock the Vercel account (billing/plan, see the link on the failed Vercel check). Redeploy Production from `main` (Deployments → Redeploy, or push any commit).
  2. **Env vars (names only; set the SAME values on both hosts; nothing syncs via git):** `NODE_ENV, DATABASE_URL, JWT_SECRET, ENCRYPTION_KEY, FRONTEND_URL, CRON_SECRET, GROQ_ORG_1..4_KEYS, SEARCH_GATEWAY_URL, SEARXNG_URL, SEARXNG_PRIMARY, RESEND_API_KEY, RESEND_FROM_EMAIL, YOUTUBE_API_KEY, GEMINI_API_KEY, LASTFM_API_KEY, NEWS_API_KEY, NVIDIA_API_KEY`, plus the optional free-tier search top-ups `SERPER_API_KEY, TAVILY_API_KEY, EXA_API_KEY, LINKUP_API_KEY, FIRECRAWL_API_KEY, MARGINALIA_API_KEY` (added 2026-11-27, `services/freeSearchApis.js`; unset = provider skipped) and optional extended OSINT vars `OSINT_SERVICE_URL, OSINT_SERVICE_TOKEN, OSINT_SERVICE_TIMEOUT, OSINT_CLI_ENABLED, OSINT_PYTHON_BIN, PHONEINFOGA_URL, PHONEINFOGA_BIN, MOSINT_BIN, SHERLOCK_BIN, MAIGRET_BIN, HOLEHE_BIN, GHUNT_BIN, NUMVERIFY_API_KEY, GOOGLE_CSE_CX` (added 2026-12-06, `services/OsintServiceClient.js`; unset = inert). Mismatched `JWT_SECRET`/`ENCRYPTION_KEY` signs everyone out or breaks decryption. Missing `RESEND_API_KEY` makes sign-in 500.
  3. **Same database:** `DATABASE_URL` must be the same Neon string on both (project `neon-coquelicot-harbor`, db `neondb`), or users/data differ per host.
  4. **Repoint `api.truegle.info`** (Cloudflare DNS) to the Vercel deployment; nothing else changes, because the frontend build default (`apps/frontend/vite.config.js` `PROD_BACKEND_URL`) and `.github/workflows/cron-top-feed.yml` both call that hostname. Wait for the TLS cert to issue before cutting over.
  5. **Cron:** `apps/backend/vercel.json` crons and the GitHub Action both hit `/api/cron/refresh-top-feed` (idempotent: acts only in the 6 AM Pacific hour and only if today's entry is not built), so both running is harmless. `CRON_SECRET` must match the GitHub repo secret.
  6. Verify: `GET /api/health` 200; `POST /api/auth/request-code` 200; `POST /api/ai/chat`; one search.
  7. **Client-IP trust (2026-12-04, `middleware/cloudflare.js`):** the `CF-Connecting-IP` / `True-Client-IP` / `CF-Verified-Bot` headers are believed ONLY when `req.ip` (with `trust proxy` = 1) is inside Cloudflare's published ranges; otherwise they are ignored (they were a forgeable rate-limit/scraper-block bypass). That `req.ip` is the Cloudflare edge address was **verified on Render only** (Render overwrites a forged `X-Forwarded-For`). **On Vercel it is unverified.** If Vercel reports a non-Cloudflare `req.ip` behind Cloudflare, nothing is exploitable, but every visitor shares one rate-limit bucket (search 30/min, sign-in email cap 10/h for the whole site) — check this right after switching, before announcing it.
- **TomTom (2026-12-04, name only):** `TOMTOM_API_KEY` is set on **Render**. Add it to Vercel before switching back.
- **Free-search keys (2026-11-28, names only):** owner added `LINKUP_API_KEY` and `FIRECRAWL_API_KEY` on **Render** ("Save only"); this note's merge is the deploy that loads them. **Vercel (standby) does NOT have them yet**, so add both there before switching back. `TAVILY_API_KEY` was already live on Render (Tavily results seen in production 2026-11-28); Serper/Exa/Marginalia status unknown. They only show up when a page is thin and the earlier providers (Serper > Tavily > Exa) leave it short.
- **To switch back to Render:** repoint `api.truegle.info` at the Render service (custom domain on `truegle-backend`), then run the verify step above. Render free sleeps after ~15 min idle (first hit is slow).
- **Keeping it true:** when a change adds a `process.env.X`, add it to BOTH hosts and to the list above. When a change touches host config, update the other host's file (`render.yaml` / `Dockerfile` / `vercel.json`) in the same PR.
- **Not verifiable from the cloud session:** the values of either host's env vars (names only here), and whether Vercel's current env still matches Render's. Compare them in the two dashboards before cutting over.

---

### Leftover Vercel Preview variables (harmless, left on purpose)
Project `backend` (`prj_4JvIr3WaQ9HiKghZrGwWaAmf61oI`): `JWT_SECRET`, `ENCRYPTION_KEY`, `NODE_ENV=preview`.
- Created 2026-11-08 to make a branch preview boot. **Target = Preview only, bound to git branch `o87/admiring-einstein-asnduf`** — they cannot reach production (verified via `filter_project_envs`).
- JWT/ENCRYPTION values are throwaway randoms (write-only, never recorded). `NODE_ENV=preview` stops winston's file transport crashing on Vercel's read-only FS.
- The agent tools cannot delete env vars. To remove: Vercel → backend → Settings → Environment Variables → filter by that branch → delete the three. Optional.
- Effect: previews from that branch name now boot, but still lack `SEARXNG_*`, `DATABASE_URL`, `YOUTUBE_API_KEY` (production-only, write-only), so search-backed lanes return empty on those previews.

---

### Other standing rules and pointers
- **Operations (SearXNG recovery on the EC2 box, which deploy to run, Vercel logs, Reddit app steps):** `docs/RUNBOOK.md`. SearXNG outage signature: a full count of results with NOTHING but video and news cards.
- **No advertising, ever:** `docs/AD-POLICY.md`; `npm run check:ads` fails the build if a network reappears.
- **Secrets:** names only, never values, in chat or commits: `docs/SECRETS-MAP.md`.
- **Detail docs still in the repo** (reference, not task lists): `docs/NEON-TASKS.md`, `docs/BROWSER-TASKS.md`, `docs/PRE-PRODUCTION-BACKLOG.md`, `SERVICE-ACTIVATION.md`, `DEPLOYMENT-INFRA.md`, `DEV-SETUP.md`, `PROJECT-BLUEPRINT.md`. Their dates are 2026-08; treat their "TODO" lists as not re-checked.
- Branch per session; commit `.claude/memory/graph.json`; open a draft PR; Vercel's red check is the known account block.
