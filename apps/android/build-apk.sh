#!/usr/bin/env bash
# Build truegle.apk on any machine (or Claude session) with NO GitHub Actions. $0.
#
#   bash apps/android/build-apk.sh            # debug-signed APK (installable, not for the Play Store)
#   TRUEGLE_KEYSTORE=... TRUEGLE_KEYSTORE_PASSWORD=... TRUEGLE_KEY_ALIAS=... TRUEGLE_KEY_PASSWORD=... \
#     bash apps/android/build-apk.sh          # release-signed (see apps/android/SIGNING.md)
#
# Needs: JDK 21, Node 22, curl, unzip. The Android SDK is downloaded for you if ANDROID_HOME is
# unset/empty (free, from dl.google.com). Output: ./truegle.apk at the repo root.
# It runs the same TV-install checks as .github/workflows/android.yml and fails if they fail.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

say() { printf '\n==> %s\n' "$*"; }
retry() { # retry <n> cmd... : Maven Central sometimes answers 429; waiting fixes it
  local n=$1; shift; local i
  for i in $(seq 1 "$n"); do "$@" && return 0; echo "attempt $i/$n failed, retrying in $((i * 20))s"; sleep $((i * 20)); done
  return 1
}

# ---- 1. Android SDK (only if missing) -------------------------------------------------------
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/android-sdk}}"
if [ ! -x "$SDK/build-tools/35.0.0/aapt2" ] || [ ! -d "$SDK/platforms/android-35" ]; then
  say "Installing the Android SDK into $SDK (one-off, ~1 GB)"
  mkdir -p "$SDK"
  if [ ! -x "$SDK/cmdline-tools/latest/bin/sdkmanager" ]; then
    tmp="$(mktemp -d)"
    curl -fsSL -o "$tmp/cmdline-tools.zip" https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
    unzip -q "$tmp/cmdline-tools.zip" -d "$tmp"
    mkdir -p "$SDK/cmdline-tools"
    rm -rf "$SDK/cmdline-tools/latest"
    mv "$tmp/cmdline-tools" "$SDK/cmdline-tools/latest"
    rm -rf "$tmp"
  fi
  yes | "$SDK/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$SDK" --licenses >/dev/null || true
  "$SDK/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$SDK" "platforms;android-35" "build-tools;35.0.0" "platform-tools"
fi
export ANDROID_HOME="$SDK" ANDROID_SDK_ROOT="$SDK"

# ---- 2. Web build + Capacitor sync ----------------------------------------------------------
say "Building the web app"
[ -d node_modules ] || npm ci
npm --prefix apps/frontend run build

say "Syncing into the Android project"
[ -d apps/android/node_modules ] || npm --prefix apps/android install --no-audit --no-fund
(cd apps/android && ./node_modules/.bin/cap sync android)

# ---- 3. Gradle ------------------------------------------------------------------------------
cd apps/android/android
if [ -n "${TRUEGLE_KEYSTORE:-}" ]; then
  say "Building a RELEASE-signed APK"
  retry 4 sh ./gradlew assembleRelease --no-daemon
  cp app/build/outputs/apk/release/app-release.apk "$ROOT/truegle.apk"
else
  say "Building a DEBUG-signed APK (set TRUEGLE_KEYSTORE for a release build)"
  retry 4 sh ./gradlew assembleDebug --no-daemon
  cp app/build/outputs/apk/debug/app-debug.apk "$ROOT/truegle.apk"
fi
cd "$ROOT"

# ---- 4. Put back files the sync rewrites, so the git tree stays clean -----------------------
git checkout -- apps/android/android/capacitor.settings.gradle 2>/dev/null || true
rm -f apps/android/package-lock.json

# ---- 5. The same TV checks CI runs ----------------------------------------------------------
say "Checking the APK installs on TVs and streaming sticks"
AAPT2="$(ls -d "$SDK"/build-tools/*/aapt2 | sort -V | tail -1)"
"$AAPT2" dump badging truegle.apk > "${TMPDIR:-/tmp}/truegle-badging.txt"
BADGING="${TMPDIR:-/tmp}/truegle-badging.txt"
grep -q "^leanback-launchable-activity" "$BADGING" || { echo "FAIL: no TV launcher entry (LEANBACK_LAUNCHER)"; exit 1; }
# aapt2 indents features inside a "feature-group:" block, so allow leading spaces
bad="$(grep -E "^[[:space:]]*uses-(implied-)?feature: name='android\.hardware\.(touchscreen|faketouch|location|location\.gps|location\.network|bluetooth|camera|telephony)'" "$BADGING" || true)"
if [ -n "$bad" ]; then echo "FAIL: hardware a TV may lack is marked required:"; echo "$bad"; exit 1; fi

say "OK: $ROOT/truegle.apk ($(du -h truegle.apk | cut -f1)), TV checks passed"
echo "Share it: gh release create android-vX truegle.apk   (or just send the file; Obtainium reads GitHub Releases)"
