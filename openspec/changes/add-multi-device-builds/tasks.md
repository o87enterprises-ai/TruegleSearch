## 1. Shared enablers
- [ ] 1.1 OWNER: create the release keystore on your own computer and add the 4 `ANDROID_*` GitHub secrets (steps in `apps/android/SIGNING.md`). CI + Gradle already sign releases when the secrets exist; until then builds stay debug-signed
- [ ] 1.2 Turn `android.yml` into one tagged release that builds every artifact
- [x] 1.3a Fire Stick / Android TV install steps + copyable APK address in the Get Truegle dialog, shown on every device (`InstallTruegle.test.jsx`)
- [x] 1.3 Device-aware `/get` page (`pages/GetTruegle.jsx`, `utils/device.js`): this device's install first, every device below, `?device=` to view another (copy the Fire Stick address on a laptop). Reuses the existing install pieces, so the four components stay (dialog links to `/get`). `npm run get:test` (14 checks)

## 2. Tier 0: install quality everywhere
- [x] 2.1 Remove `orientation: portrait-primary` from the manifest; add `id`, `launch_handler`, install screenshots (guarded by `manifest.test.js`)
- [x] 2.2 Layout audit (`npm run devices:audit`): 6 pages x 5 sizes, no overflow, nothing to fix
- [ ] 2.2b Keyboard and gamepad focus pass (belongs with Tier 1 remote mode, 3.2)
- [x] 2.2c Pinch-zoom restored: viewport tag no longer blocks zoom; touch text fields forced to 16px so iPhone does not zoom into them (`viewport.test.js`, `devices:audit` checks fields). `public/doom/index.html` keeps its own lock (a game page, left alone)
- [x] 2.3 Per-platform install copy already exists in `InstallTruegle.jsx` (iPhone, Android, Safari on Mac, Firefox, Edge, Chrome); no change needed
- [x] 2.4 Maskable icon: dedicated padded `truegle-maskable-512/192.png` (logo inside the 80% safe zone, blended into a blurred copy of itself); `any` icon unchanged. Guarded by `manifest.test.js`

## 3. Tier 1: Android family
- [x] 3.1 `LEANBACK_LAUNCHER`, 320x180 banner, `uses-feature` optional for touchscreen, leanback, GPS/location, Bluetooth (otherwise Fire TV refuses the install: INSTALL_FAILED_MISSING_FEATURE)
- [x] 3.2 Remote-friendly mode (`utils/tvMode.js`): D-pad focus walking, OK presses div-buttons, 4px focus ring, 125% type; on for Fire TV / Android TV / any Android with no pointer, or `?tv=1`. `npm run tv:test` (13 checks)
- [x] 3.3 minSdk stays 23 (Android 6.0): Capacitor requires it. Excludes only Fire OS 5 sticks (2014-2016 models); every Fire TV from about 2017 (Fire OS 6/7) works. Not changeable at $0 without dropping Capacitor
- [x] 3.4 CI (`android.yml`) builds on PRs touching `apps/android` and fails if the TV launcher is missing or any TV-lacking hardware is marked required (`aapt2 dump badging`)
- [ ] 3.5 (APK `android-v0.3.3` built from main and handed to the owner; GitHub blocks release creation from Claude sessions, so the owner publishes it) Test on a real Fire Stick and an Android tablet (nothing replaces this): sideload `truegle.apk`, check the launcher row, D-pad walk, typing in search with the on-screen keyboard
- [x] 3.6 (done, `tv:test` checks 7) Follow-up: the Trending suggestions list stays open after focus leaves the search box (it only closes on a mouse click). Fix for remote use
- [x] 3.7 (done: Back hands focus back from a player, `tv:test` checks 8; unproven on a real stick) Follow-up: YouTube/iframe players swallow arrow keys, so focus can get stuck inside a player on TV

## 4. Tier 2: desktop wrapper
- [x] 4.1 Tauri shell in `apps/desktop` (window onto truegle.info, zero native permissions). Linux `.deb` built and launched here. Windows/macOS installers can only be built on those systems (CI is locked): `apps/desktop/README.md` has the steps, nothing built yet
- [x] 4.2 Unsigned install copy explaining the OS warnings (`apps/desktop/README.md`)

## 5. Dropped or deferred
- [x] 5.1 Tier 3 (native iOS, $99/yr): WON'T DO. Owner pays for nothing (`NO-PAYMENT.md`). iPhone stays web-install only. Also answered: unsigned desktop builds are fine
- [x] 5.2 Tier 4: `apps/tv` builds an LG `.ipk` and an unsigned Samsung `.wgt` (`bash apps/tv/build.sh`), both a launcher onto truegle.info; Tizen Back key handled in TV mode. NOT run on a real TV; Samsung needs a free certificate to sign; store listings not attempted; likely 2022+ TVs only (site targets Chrome 87+)
