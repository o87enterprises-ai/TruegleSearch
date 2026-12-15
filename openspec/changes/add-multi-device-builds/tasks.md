## 1. Shared enablers
- [ ] 1.1 Create the real Android release keystore; store it as a GitHub secret AND an offline backup
- [ ] 1.2 Turn `android.yml` into one tagged release that builds every artifact
- [ ] 1.3 Device-aware "Get Truegle" page replacing the four separate install components

## 2. Tier 0: install quality everywhere
- [x] 2.1 Remove `orientation: portrait-primary` from the manifest; add `id`, `launch_handler`, install screenshots (guarded by `manifest.test.js`)
- [x] 2.2 Layout audit (`npm run devices:audit`): 6 pages x 5 sizes, no overflow, nothing to fix
- [ ] 2.2b Keyboard and gamepad focus pass (belongs with Tier 1 remote mode, 3.2)
- [ ] 2.2c Pinch-zoom: viewport meta has `user-scalable=no, maximum-scale=1`, which blocks zoom for low-vision users on tablets and laptops. Needs a decision: iOS zooms into inputs under 16px, so inputs must be checked first
- [x] 2.3 Per-platform install copy already exists in `InstallTruegle.jsx` (iPhone, Android, Safari on Mac, Firefox, Edge, Chrome); no change needed
- [ ] 2.4 Check the maskable icon: `/truegle.png` is used for both `any` and `maskable`, so Android may crop the wordmark. Needs a padded icon

## 3. Tier 1: Android family
- [ ] 3.1 `LEANBACK_LAUNCHER`, banner image, `uses-feature` flags (touchscreen, leanback optional)
- [ ] 3.2 Remote-friendly mode: D-pad focus order, focus ring, 10-foot sizing
- [ ] 3.3 Decide the minSdk floor for older Fire sticks
- [ ] 3.4 Test on a real Fire Stick and an Android tablet

## 4. Tier 2: desktop wrapper
- [ ] 4.1 Tauri shell for Windows, macOS, Linux, built in CI
- [ ] 4.2 Unsigned install copy explaining the OS warning

## 5. Needs owner approval (do not start)
- [ ] 5.1 Tier 3: Apple developer account ($99/yr), native iOS app, App Store review plan
- [ ] 5.2 Tier 4: Samsung / LG TV wrappers and developer accounts
