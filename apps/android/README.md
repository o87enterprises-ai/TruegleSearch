# Truegle for Android

A Capacitor shell that bundles the web build (`apps/frontend/dist`), so it opens and works offline
(guide, Trail, Game Boy games, map tiles you've viewed, saved lists). No Google services, no Firebase,
no tracking. API calls go to `https://api.truegle.info` (the backend must allow the origin `https://localhost`).

Build with no CI, $0 (needs JDK 21 + Node 22; the Android SDK is fetched for you):

    bash apps/android/build-apk.sh     # writes ./truegle.apk and runs the Fire TV / Android TV install checks

GitHub Actions is billing-locked (see NO-PAYMENT.md), so that script is the build path. Step by step:

    npm install
    npm run sync        # builds the web app and copies it into android/
    npm run apk         # android/app/build/outputs/apk/debug/app-debug.apk

Distribution, $0: GitHub Releases (Obtainium), IzzyOnDroid, then F-Droid (needs a release-signing key).
