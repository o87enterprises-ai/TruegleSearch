# Handoff — build & release Truegle Android APK 0.3.0 (on the owner's laptop)

**Why this is a laptop job:** the cloud container has no Android SDK, and the APK must be signed
with the SAME (debug) key as the app already on phones. That key lives only on the owner's laptop.
A different key = Android refuses the update = forced uninstall = users lose their saved data.
**Do not create a new keystore. Do not build this anywhere else.**

## State when this was written (2026-12-07)
- Version already bumped in `apps/android/android/app/build.gradle`: **versionName `0.3.0`, versionCode `300`**
  (applicationId `info.truegle.app`). Nothing to edit.
- All code is merged to `main` (PR #252) and the Cloudflare Pages deploy of `main` succeeded
  (`https://truegle.info`). The APK bundles the web build, so **build from an up-to-date `main`**.
- Backend untouched (Render/Vercel unaffected).

## What 0.3.0 contains (for the release notes)
- Offline survival guide: new **Part IX "Surviving a Nuclear Detonation"** (survival zones, megaton blast
  radii, casualty expectancy, "blast map" diagram, plan checklist).
- **Nuke radius** layer on every map (street, globe, azimuthal, local-results map).
- **Shelters & supplies** layer: public OpenStreetMap bunkers/tunnels, caves, silos/food banks, water towers
  and springs, lakes & rivers, reserves/parks, hunting areas, with "what is typically here" notes.
  "Save this area for offline" keeps places + map tiles on the device (cap 450 tiles per press).
- **My range** layer: GPS rings (1/5/10/25 km with on-foot times) and "nearest saved places" — works with no signal.
- Shelter pins on the 3D globe and azimuthal map (saved places only).
- TikTok relay (`/embed/tiktok`) from the unreleased 0.2.9.

## Prerequisites on the laptop
- Node 20+ and npm; **JDK 21**; Android SDK (Android Studio's SDK is fine) with `ANDROID_HOME` set.
- The existing debug keystore (`~/.android/debug.keystore`) — the one used for earlier releases. Confirm it is
  there BEFORE building: `ls ~/.android/debug.keystore`. If it is missing, STOP and ask the owner; do not continue.
- `gh` CLI logged in to `o87enterprises-ai/TruegleSearch` (for the release step).

## Steps
1. **Get latest main**
   ```
   git clone https://github.com/o87enterprises-ai/TruegleSearch.git   # or: git checkout main && git pull
   cd TruegleSearch && git checkout main && git pull
   grep -n "versionName\|versionCode" apps/android/android/app/build.gradle   # expect 0.3.0 / 300
   ```
2. **Confirm the site deploy is live** (the TikTok relay must be up before the app ships):
   ```
   curl -sI https://truegle.info/embed/tiktok/ | grep -i "x-frame-options"   # expect NO output
   ```
3. **Build** (bash; on Windows use Git Bash, or swap `./gradlew` for `gradlew.bat`):
   ```
   npm ci
   npm --prefix apps/frontend ci            # if the frontend has its own install
   npm --prefix apps/frontend run build     # writes apps/frontend/dist
   (cd apps/android && npm ci && npx cap sync android)
   (cd apps/android/android && ./gradlew assembleDebug)
   ```
   Output: `apps/android/android/app/build/outputs/apk/debug/app-debug.apk`
4. **Verify before releasing**
   - Version: `$ANDROID_HOME/build-tools/<ver>/aapt dump badging app-debug.apk | grep -E "versionName|versionCode"` → `0.3.0` / `300`.
   - Signature matches the old releases: `apksigner verify --print-certs app-debug.apk` and compare the SHA-256
     with the currently released APK (`gh release download android-v0.2.1 -p truegle.apk -D /tmp/old` then the same command).
     **If the SHA-256 differs, do NOT release.**
   - Install over the existing app on a real phone: `adb install -r app-debug.apk` — it must say Success
     WITHOUT uninstalling. Then spot-check: Guide → Part IX → "Open the blast map at my location";
     map → Layers → Nuke radius / Shelters & supplies / My range; turn on airplane mode and confirm the guide and map still open.
5. **Release** (the file MUST be named `truegle.apk`; tag format MUST be `android-v0.3.0`; mark latest — the in-app
   UpdatePrompt reads the latest release tag):
   ```
   cp apps/android/android/app/build/outputs/apk/debug/app-debug.apk truegle.apk
   gh release create android-v0.3.0 truegle.apk --repo o87enterprises-ai/TruegleSearch \
     --title "Truegle for Android 0.3.0" --latest \
     --notes "Nuclear-detonation survival guide, Nuke radius map layer, Shelters & supplies, My range (GPS rings, works offline), offline map download."
   ```
   (GitHub Actions is billing-locked; releases by hand still work. Distribution stays $0.)
6. **After release**: open the old app on a phone → the update prompt should offer 0.3.0. Then add a line to
   `HANDOFF.md` ("APK 0.3.0 released <date>") and `node .claude/memory/mem.mjs add decision apk-0-3-0 "APK 0.3.0 released" "..."`,
   commit on a new branch, PR to `main`.

## Known limits / not yet verified (be honest in any notes)
- Nothing here has been run on a real phone or against the live Overpass servers — only a headless browser with mocked data.
- Offline map download uses OpenStreetMap's free tile server, which discourages bulk use; kept small (450 tiles/press).
  A real offline pack needs our own tile hosting (a spend — ask the owner first).
- Shelter data is OpenStreetMap: incomplete, sometimes wrong, mostly private property. Popups say so. Keep that wording.
- The app is still DEBUG-signed. A proper release keystore is a future decision (it forces one reinstall) — don't do it now.
- Pre-existing, unverified: WebView third-party-cookie default vs TikTok's player. If TikTok videos fail in-app, the fix is
  `CookieManager.setAcceptThirdPartyCookies` in `MainActivity` — a privacy call for the owner.

## Project rules to keep (from CLAUDE.md)
$0 budget (flag any spend), no ads, no tracking/cookies, terse output, develop on a branch + PR (never push to `main` directly),
keep `HANDOFF.md` and `.claude/memory` current.
