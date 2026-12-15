# Change: Truegle on every device that can run it (multi-device builds)

## Why
Truegle ships as a website, an installable PWA and one debug-signed Android APK. The owner wants it
on phones, tablets, laptops, desktops, Fire TV / Android TV and, where possible, smart TVs. Most of
that reach is cheap if we sequence it: the web app already runs everywhere, so the work is install
quality, one Android build that also targets TVs, and a desktop wrapper. Only iPhone native apps and
signed desktop installers cost money, and those stay gated on owner approval.

This is the **reach** track. It is separate from the Bluetooth mesh (`add-bluetooth-mesh-network`),
which is the **node** track: an app on a device is not the same as a device that can relay. The
installs can ship ahead of the radio work.

## What Changes (tiered; each tier ships on its own)
- **Tier 0, install quality everywhere ($0, small).** Fix the PWA so it fits every form factor:
  drop `orientation: portrait-primary` from the manifest (it locks tablets, laptops and TVs to
  portrait); add tablet and desktop layout checks; keyboard and gamepad-friendly focus. Covers
  Windows, macOS, Linux, ChromeOS, iPad and iPhone through the browser's install.
- **Tier 1, Android family from one APK ($0, medium).** Add a `LEANBACK_LAUNCHER` entry and
  `uses-feature` flags (touchscreen, leanback not required) so the same APK installs on Fire TV,
  Google TV and Android tablets; add a remote-friendly mode (D-pad focus order, visible focus
  ring, 10-foot sizing). Decide the Fire OS 5 floor (minSdk is 23 today, which excludes the
  oldest sticks).
- **Tier 2, packaged desktop app ($0, unsigned).** Tauri (small) preferred over Electron (large)
  for Windows, macOS and Linux. Needed mainly for a desktop Bluetooth relay; plain use is already
  covered by Tier 0. Unsigned builds show a one-time OS warning. macOS signing needs the Apple
  account below.
- **Tier 3, native iPhone / iPad app ($99/yr). WON'T DO: the owner pays for nothing (`NO-PAYMENT.md`).** Listed so the cost is visible. Needs
  the owner's explicit spend approval, and App Store review is likely to scrutinise the adult-content
  toggle and the OSINT tools. iOS background Bluetooth is also too limited for a relay node.
- **Tier 4, Samsung / LG smart TVs (viewer only, lowest priority).** A web wrapper for Tizen and
  webOS. Free developer accounts (to be confirmed). Cannot be a mesh node.

### Shared enablers (do before wide distribution)
1. **One tagged release builds every artifact** (extend `android.yml` into a build matrix).
2. **A device-aware "Get Truegle" page** that detects the device and offers the right install,
   unifying the existing `ApkDownload`, `IosDownload`, `InstallTruegle` and `AppOffer` pieces.
3. **A real Android release signing key.** The APK is debug-signed today. Changing the signing key
   later forces every user to uninstall and reinstall, so this is a one-way door: do it first.

## Assumptions (owner has not answered; confirm before Tier 2+)
- Devices first: laptops, tablets, desktops and iPhone through the web install (Tier 0), then Fire
  Stick and Android tablets (Tier 1).
- Unsigned desktop builds and web-only iPhone are acceptable to stay at $0.

## Out of scope
- The mesh radio, encryption and relay work (see `add-bluetooth-mesh-network`).
- Paid developer accounts, app-store listings and signing certificates, until approved.
- Any ad, tracker or cookie in any wrapper (`docs/AD-POLICY.md` still applies to every build).

## Impact
- Affected specs: `app-distribution` (new).
- Affected code (when implemented, not in this change): `apps/frontend/public/manifest.webmanifest`,
  `apps/android/android/app/src/main/AndroidManifest.xml`, `.github/workflows/android.yml`, the
  install components above, a new desktop wrapper folder.
- Cost: $0 for Tiers 0, 1, 2 and 4. Tier 3 is $99/yr and needs approval (flag to the financial skill).
- Risk: TV remotes make the UI hard to use without focus work (mitigated by Tier 1's remote mode);
  unsigned desktop warnings may deter some users (mitigated by clear install copy); the Android
  signing key must be backed up or updates break.
