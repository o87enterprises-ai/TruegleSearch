# Handoff — OSINT "email footprint" tool + Android 0.2.9 release

_Written 2026-12-06 from a cloud session. Next session runs in the owner's in-app shell on their Windows laptop
(PowerShell, repo at `C:\Users\there\o87DevMobile\Builds\TruegleSearch`). Use `Select-String`, not `grep`._

Read the top of `HANDOFF.md` and the memory digest first; this doc only adds what is NOT there.

---

## PART 1 — Android 0.2.9 (TikTok fix): built, NOT yet installed or released

**Why:** TikTok's player and card both refuse a page on `https://localhost` (the app's origin) with
`onPlayerError 2001 "Unable to load player"`. Fix = relay page on truegle.info (`public/embed/tiktok/`),
switched on in the app only by `src/utils/tiktokRelay.js`. Merged as PR #240. Live relay verified: no
`x-frame-options`, own CSP allows `https://localhost`. Details: `HANDOFF.md` 2026-12-05 entry.

**State on the laptop right now**
- `main` pulled; `build.gradle` = versionCode 209 / versionName "0.2.9" (confirmed).
- `npm run apk` (in `apps\android`) = BUILD SUCCESSFUL.
- Copied to `.\truegle-0.2.9.apk` (repo root, 37,348,636 bytes). Do NOT commit it.
- Phone `RFCT907PXJY` showed **`unauthorized`** in `.\platform-tools\adb.exe devices`: the owner must tap
  "Allow USB debugging" on the phone (USB mode = File transfer), then `adb devices` must say `device`.

**Remaining steps (give the owner 2-3 at a time)**
1. `.\platform-tools\adb.exe install -r .\truegle-0.2.9.apk` (same debug key as earlier builds: data is kept).
2. Owner plays a TikTok from the feed on the phone. **This is the only unverified part** (real phone).
   - Plays → release (step 3).
   - Same error → suspect Android WebView blocking third-party cookies for TikTok's player.
     Fix would be `CookieManager.setAcceptThirdPartyCookies` in `MainActivity.java`: a PRIVACY call, ask the owner first.
3. Release: tag `android-v0.2.9`, asset named exactly `truegle.apk` (copy of the APK), marked **latest**
   (any other tag format marked latest silences the in-app update prompt). Build/release on the laptop; Actions is billing-locked.
   The in-app "update available" prompt only appears once this release exists (latest is still `android-v0.2.8`).

---

## PART 2 — OSINT page: email-to-services ("footprint") tool, on branch `osint-email-footprint`

**Owner's goal:** on the `/osint` page, enter an email and see which services it is registered to, like
holehe / Epieos. Owner wants to TRY the free open-source tools before ruling anything out. Scope: **OSINT page only.**

**Branch:** `osint-email-footprint` (cut from `origin/main` after PR #240). Only this doc is on it so far. No feature code yet.

### What was tried (cloud sandbox)
- `pip install holehe` works (v1.61). Run on a made-up address: 116 of 117 checks failed to connect in ~1 s.
  The sandbox network allowlist blocks the sites, so it says NOTHING about holehe. Cannot be tested from the cloud.
- Conclusion: **this must be tested from the laptop** (residential IP).

### First task for the new session (laptop)
1. `python --version` then `pip install holehe`.
2. `holehe --only-used -NP <the owner's OWN email>`; owner's own address only.
3. Record: "N websites checked in X s", the `[+]` hits, and how many lines are `[x]` (rate limited / blocked).
   Many `[x]` means a home connection is blocked too and the approach needs rethinking.
   Also try (free): Mailcat, Gravatar hash lookup. WhatsMyName JSON (CC-BY-SA) is a username list, not email.
4. From the results, pick the checks that reliably work, and only then write code.

### Hard constraints (do not re-derive)
- **Licence:** repo is MIT, holehe is GPL-3.0. Do NOT copy its code into the repo. Reimplement the technique
  (data-driven probes in Node) or run it as a separate program the owner invokes.
- **Two backends, one codebase** (`CLAUDE.md`): backend must run on Render AND Vercel. A Python/holehe subprocess
  on the server breaks the Vercel standby, so server-side holehe is out. Any new `process.env.X` goes on both hosts + the switch-back checklist.
- **$0 budget:** Have I Been Pwned email search needs a paid key (~$4/mo). Flag before any spend. Start free only.
- **Privacy / no tracking:** never log or store the queried email. Existing decision `d-osint-people-search`:
  server never fetches third-party people-search pages ("would leak the subject from our box").
- **Reliability:** sites change forms constantly and block datacenter IPs (Render). Expect flaky results from a server.
- **Abuse risk:** email to accounts is a stalking/doxxing vector. Show only found / not found; scrape no profile data;
  rate-limit; keep inside the existing OSINT gate (`OSINT_FREE_INVESTIGATIONS=1`, `config/access.js`, `utils/osintGate.js`).

### Decisions still OPEN (owner has not answered; ask 2-3 at a time)
1. **Who can it check?** Own address only (verified by emailing a code) vs any address. Recommendation: own address first.
2. **Where do checks run?** Server (simple, flaky, email passes through Truegle) vs phone-only via Capacitor native HTTP
   (home IP, email never reaches Truegle, app only) vs both. Recommendation: phone-side + server fallback.
3. **Data:** free only (recommended) vs paid HIBP.

### Existing code to extend (all under `apps/`)
- `backend/services/OsintLookups.js`: `emailIntel(email)` (line ~80, MX + avatar), `usernameCheck(username)` (~270).
- `backend/routes/osint.js`: `GET /email-intel` (~371), `POST /investigate` (~502, `optionalAuth` + `rateLimitSearch`).
- `backend/services/OsintToolbelt.js`: lets the AI run these lookups itself.
- `frontend/src/pages/OSINTTools.jsx` (page), `frontend/src/components/OSINTMode.jsx`, route `/osint` in `public/_redirects`.
- Tests live in `apps/backend/__tests__/` and `apps/frontend/scripts/verify-*.mjs`; add one for the new probes.

### Suggested plan once laptop results are in
1. Small data-driven probe list (about 20-30 checks that actually worked) + Gravatar, in a new `services/EmailFootprint.js`
   (pure functions + injectable fetch, so unit tests need no network).
2. `GET /api/osint/email-footprint` with rate limit, no logging of the email, 4xx on bad input.
3. A card on `/osint`: found / not found per service, a clear "only check addresses you own or are authorised to investigate"
   notice, and no auto-run.
4. Verify on the laptop with the owner's own email before merging. Update `HANDOFF.md` + memory (`node .claude/memory/mem.mjs add ...`).

### Workflow reminders
- Branch per session; commit `.claude/memory/graph.json`; open a DRAFT PR; never push to `main` directly.
- Windows PowerShell: no `grep`/`cat -n`; use `Select-String`, `Get-Content`.
- Owner prefers slow, thorough explanations and instructions given 2-3 at a time.
