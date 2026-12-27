# HANDOFF — Truegle Search (universal)

_Rewritten 2026-12-14 from the old 3,300-line session log and three side handoffs. Last real commit before the rewrite: `e570ff1`._
_Updated 2026-12-16 (Fire Stick / TV session): sections 1, 2A-2D and 4 reflect it. Anything marked 2026-12-14 and not touched is still as the old text left it._
_Old text is not lost: `git show e570ff1:HANDOFF.md` (also `SESSION-HANDOFF-2026-11-28-android-adb.md`, `apps/android/APK-0.3.0-BUILD-HANDOFF.md`, `docs/HANDOFF-osint-email-footprint.md`, `docs/development/UPDATED_TASKS.md`)._

## 🔴 Every APK ship needs a GitHub release, or phones get no update notice
The app compares its version with the **latest GitHub release**. `ship-apk.ps1` does the release (see section 4).

## How to use this file
- **Memory digest auto-loads** at session start (`node .claude/memory/mem.mjs digest`); it carries settled facts and decisions. 🔴 PERMANENT FACTS live in `CLAUDE.md`. Do not re-derive or re-ask them.
- **This file = what is NOT finished + the procedures you need.** It is not a diary. When you finish a task, delete its line here and `mem.mjs done <id>`. When you start one, add it. Keep the file under ~300 lines; history belongs in git and memory.
- Status words: **UNVERIFIED** = built/merged but never seen working on a real device or in production. **Not re-checked** = carried over from the old docs/memory on 2026-12-14; confirm before acting.
- Owner prefers slow, thorough explanations and 2-3 instructions at a time. Owner's laptop is **Windows PowerShell** (no `grep`; use `Select-String`; no `&&`; use `;`).

---

## 1. State of the world (2026-12-26)
- **Android 0.3.15 is released** (`android-v0.3.15`, asset `truegle.apk`, release-signed, 2026-12-26). Not yet checked on a phone.
- **Web** (`truegle.info`, Cloudflare Pages) and **backend** (`api.truegle.info`, Render) deploy from `main`. Vercel is retired; its red check on PRs is noise.
- **Merged today:** #328 (Viral removed; lock button with hidden controls), #329 (feed pill rows wrap on desktop), #330 (one vote per visitor per day, Vibes seed words only from indexed titles, 2 s limit on the vote lookup, TV keyboard room cap), #331 (Obtainium button on `/get`, README install steps), #332 (`/get` returns 200, `/k` served as a page).
- **App stores:** IzzyOnDroid is out (rejects LLM-written code), Accrescent is closed to new developers. Options: `docs/APP-STORE-OPTIONS.md`, `docs/FDROID-REPO-PLAN.md`.
- **⚠ Android developer verification:** global rollout starts January 2027 and will reach all install sources. Unregistered apps still install through the "advanced flow" with warnings. Full registration needs ID and $25, against NO-PAYMENT. **Owner decision; nothing registered.**
- **Tests (2026-12-26):** backend jest green; frontend vitest green apart from `IosDownload.test.jsx`, which can time out in a full run and passes alone.

---

## 2. Open tasks
The o87Dev dashboard (project Truegle) is the task list; this section holds the detail.

### ▶ Start here next session (from 2026-12-27): guide the owner through these
**How:** 2-3 steps at a time. Give the link AND the full click path, say what the page should show, and wait for the owner to confirm before the next step. No step that assumes they can find it themselves. Claude cannot drive their browser from a cloud session.

Cloudflare (dashboard paths are from Cloudflare's docs, not yet seen in this account; account ID `1052be08b0c9382768667a9254936f9c`):
1. **Web Analytics injection.** Open https://dash.cloudflare.com/?to=/:account/web-analytics → sign in → pick the account → find the `truegle.info` card → **Manage site** → choose **Enable with JS Snippet installation** → **Update**. Do NOT choose Disable (the app loads its own copy). Check the next day that visits still show up.
2. **Network Error Logging.** https://dash.cloudflare.com/?to=/:account/home → click `truegle.info` → left sidebar **Network** → **Network Error Logging** → switch **Off**. Verify from a session: `curl -sI https://truegle.info/` should show no `nel:` header (cached up to 7 days in browsers).
3. **Global API Key.** Profile icon (top right) → **Settings** → **User settings** → **API credentials** → **API keys** → **View** next to Global API Key (https://dash.cloudflare.com/?to=/:account/settings/profile/api-keys). One key per user, already full access. **Change** replaces it and breaks anything using the old one. The stored key was rejected on 2026-12-27 (code 9103): also check the login email on the profile page.
4. **Save it for the projects.** Claude Code on the web → a session's environment menu (title bar) → **Edit** → set `CLOUDFLARE_GLOBAL_TOKEN`. Once per environment (the `Truegle` one also covers `optimo-dash`); new sessions pick it up. Never paste the key in chat.

Also owner-only:
5. GitHub repo → **Settings** → **Advanced Security** (or "Code security") → enable **Private vulnerability reporting**.
6. Windows: `C:\Users\there\android-build\ship-apk.ps1` (`-Check` first) for the 2026-12-27 web changes.
7. Phone: check the new Filters menu on `/feed` and the landing feed.

For Claude: security review not yet done for social/creator routes, maps, Cloudflare functions, dependencies, Android and desktop. Watch for "Too many requests" reports after the new per-route limits (`middleware/rateLimit.js`).

### A. Owner-only (needs the laptop, a browser, or an account login)
1. **Phone check of 0.3.15:** update notice appears, lock button works with controls hidden, no Viral option, "Add to Obtainium" adds the app.
2. **Decide on Android developer verification** (section 1).
3. **Stores:** say whether to build the F-Droid repo (needs a new public repo and an index keystore password) and whether to list on Zapstore (needs a Nostr key, one signing with the release keystore, macOS or Linux).
4. **Search Console + Bing:** set up and submit the sitemap. (Not re-checked.)
5. **Rotate the production Neon DB password** (pasted in plaintext once): `docs/NEON-TASKS.md`, then update `DATABASE_URL` on Render.
6. **Lock the Render origin to Cloudflare**, or per-IP limits (votes, TV keyboard, search) can be dodged via `*.onrender.com`.
7. **Free search keys** (Serper / Exa / Marginalia) on Render.
8. **Deploy `services/search-gateway` and/or `services/osint-python`** to HF Spaces (`docs/OSINT-SERVICE-PLAN.md`).
9. **OSINT email footprint:** `pip install holehe`, `holehe --only-used -NP <own email>`; then decide own-address-only vs any, server vs phone, free vs paid. holehe is GPL-3 (no code copy); never log the queried email.
10. **Content:** True Tube logo, Winners' survival guide, hidden guide PDFs for the 404 page.
11. **Provider keys:** Mapbox token returned 401; YouTube daily quota exhausted at last check. (Not re-checked.)
12. **Stripe `/donate`:** `_redirects` now has a real payment link. Confirm it is the one you want.

### B. Shipped but UNVERIFIED on a real device or in production
- **Fire Stick checklist after installing 0.3.4** (none of this has run on the real device): (1) Up from the search box and Down from "Open menu" both reach the mode pill; (2) pressing Down no longer loops back to the top near the trending suggestions; (3) Down reaches Features, Feed, then the feed itself; Left walks the Top/Creators/News/Markets tabs; (4) with the feed selected Up/Down scroll it, OK steps into the posts, OK on Play starts a video; (5) Back inside a post goes to the feed, Back again goes to the pill, Back at the pill shows "Press Back again to exit", one more Back closes the app; (6) Back after opening another page returns normally; (7) the "Share feedback" link and the Open-menu button are still reachable (Up/Left from the top of the page). Report anything that differs; the 960x540 browser test does not model the real WebView.
- **Known rough edges, not fixed:** Right from the last Videos/Shorts pill jumps to the tab row; Down inside the feed goes card, Play, next card (Stream / Add to queue / Open link are reached with Right); the Creators chips row was not exercised end to end; whole-page Down with no feed (empty or loading) just scrolls. In a plain browser the "Get the app" modal (`AppOffer.jsx`) traps the remote by design; it is suppressed inside the app.
- **Device tests:** Fire Stick: done once (0.3.3, works). Android tablet, iPhone, Samsung TV, LG TV: the owner has none, so all remain untested. Samsung signing (needs the TV DUID + Tizen Studio) and LG Developer Mode are parked for that reason; `apps/tv/` builds both packages (`bash apps/tv/build.sh`).
- This week's changes on the owner's phone (APK 0.3.3): 3D cards, tap-through on YouTube / Reddit / X posts (first tap opens a 3 s window, second tap lands on the embed), new Nearby panel.
- **Nearby beacons:** two-phone test of pair → share → location arriving; then the background foreground-service. Voice-note audio round trip.
- Android: true-north compass (0.3.2, simulated sensor only); Doom two-thumb controls on a real phone; TikTok relay inside the app (WebView third-party-cookie default may break it; if so `CookieManager.setAcceptThirdPartyCookies` in `MainActivity`, a **privacy call: ask the owner**); embed playback inside the app origin `https://localhost`.
- iPhone: ShareGate Play → Tube page fix awaiting a real-device check; long-form YouTube reportedly not playing (parked by owner). iPhone has no Nearby (web install only).
- Shelters / My range / nuke layer: verified with mocked Overpass only, not real Overpass or a phone.
- Production: video index (`video_index`, migration 030) verified on PGlite only, not on Neon; `GET /api/open-search/health` smoke on `api.truegle.info`; whether the Render deploy loads the Linkup/Firecrawl keys.

### C. Decisions waiting on the owner
- **In-feed autoplay player** (not started): muted by default, which networks can play inline, data use, TV focus behaviour. Start from `hooks/useFeedAutoplay.js`, `components/feed/FeedCards.jsx`; write an OpenSpec note first.
- Nearby share length: 8 h (`SHARE_HOURS`). Change?
- **ON HOLD (owner, 2026-12-14): `claude/truegle-sharing-player-ux-t3hi43`.** Do not merge, rebase or delete until the owner says so.
- Proxy the Photon geocoder through the backend for privacy?

### D. Engineering backlog (code, no owner input needed)
**Next, from today:**
- `public/.well-known/assetlinks.json` still lists the old **debug** certificate; replace with the release one (`20:EA:0B:...:06:0E:42`, full value in README).
- Store assets: screenshots (real captures), 512px icon, `SECURITY.md`, privacy statement.
- F-Droid repo per `docs/FDROID-REPO-PLAN.md` (after A3).
- Confirm `video_index` exists on production Neon; without it Vibes gets no community seed words.
- Vote limits are per address and in memory: several addresses can still reach the drop threshold, and a restart forgets counted votes.
- Browser checks: `feed:test` and `player:test` do not build on Windows (path escaping); `tubephone:test` times out looking for a Play button (cause unknown); `landing:test` "gap 24px" and `feedpage:test` timeout are old failures; `seo:test` has 2 (creator title, sitemap creator list).
- Old open PRs to close or finish: #322, #297, #268, #248, #220, #207, #159, #147, #69, #41, #38, #10.
- **Sitewide-taste algorithm** for Tube and Feed (o87Dev "Algorithm 1-5").

**Security (from the 2026-11-26 review, not fixed):**
- Live site sends **no Content-Security-Policy** (`csp-dropped`).
- CORS allows any `*.vercel.app` / `*.pages.dev` / `*.ngrok*` origin with credentials; pin to the real hosts.
- `register-direct` lets anyone open a pending account for any email (squatting); Stripe webhook has no event-id dedupe; `apps/backend/public/test*.html` still served in prod; no minimum-length check on `JWT_SECRET`.
- Nephesh anti-injection security sub-agent (planned).
**Bugs:**
- **TV repro harness not committed:** the Playwright scripts used 2026-12-16 (mock `/api/social/feed`, Fire TV user agent, `localStorage truegle_app_offer_dismissed_at`, `history.back()` as Back) lived in the session scratch folder. `apps/frontend/scripts/verify-tv-mode.mjs` still passes (19/19) but does not cover the feed region or Back. Worth porting into a `verify-tv-feed.mjs`. (The repo script imports `playwright` as an ES module; in a cloud container link the preinstalled copy into the git-ignored `node_modules` first.)
- `schema_migrations` column mismatch (`filename` vs `id`): auto-migrate skipped every boot; `prompts` table missing.
- Search: ranking weights recency + diversity above relevance; ~11% 499s on `search.truegle.info` (4500 ms SearXNG timeout, bursty); chat map silent on location denial.
- Player: YouTube "Video unavailable" can hang; Tube page "playable only?"; Popular sort has no data until `media_signals` fills; `ResultCard` defined inline in `UniversalSearch` (remount loses state); Search "Open in app" full screen overlaps the clock.
- ESLint: `Tile` hooks error in `LandingModules.jsx`.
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

### Build and ship the Android APK (owner's Windows laptop)
After any `gh pr merge`, a Claude hook opens a window running `~\android-build\ship-apk.ps1`; the owner types the keystore password. It builds from `origin/main` and publishes `android-vX.Y.Z` with `truegle.apk` when `versionName` in `apps/android/android/app/build.gradle` is newer than the last release. `-Check` and `-BuildOnly` are also available. **Never create a new keystore** (users would have to uninstall).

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
