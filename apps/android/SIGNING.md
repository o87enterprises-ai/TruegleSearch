# Signing the Android app (free, one time, do it on YOUR computer)

Today the APK is **debug-signed**. That works, but a debug key is not yours and can't be kept
safely. Before the app is widely distributed, sign releases with a real key. Doing it later means
every existing install must be uninstalled once, because Android refuses an update signed with a
different key. **Whoever holds this key controls updates to the app, so create it yourself and keep
it off cloud machines and out of git.**

Cost: $0. `keytool` ships with any Java install.

## 1. Create the key (once, on your own computer)

```bash
keytool -genkeypair -v -keystore truegle-release.jks -alias truegle \
  -keyalg RSA -keysize 4096 -validity 10000
```

It asks for a password (the keystore password) and some details. Use a long random password and
write it down. Press Enter at the key-password prompt to reuse the same password.

## 2. Back it up (do not skip)

Copy `truegle-release.jks` and the password to **two separate offline places** (for example an
encrypted USB stick and a password manager). **If the key is lost, nobody can ever update the app
again; the only way out is a new app listing and a reinstall for every user.**

## 3. Give it to GitHub Actions

Repo -> Settings -> Secrets and variables -> Actions -> New repository secret. Add four:

| Secret name | Value |
|---|---|
| `ANDROID_KEYSTORE_B64` | the key file, base64-encoded: `base64 -w0 truegle-release.jks` (on a Mac: `base64 -i truegle-release.jks`) |
| `ANDROID_KEYSTORE_PASSWORD` | the keystore password |
| `ANDROID_KEY_ALIAS` | `truegle` |
| `ANDROID_KEY_PASSWORD` | the key password (same as the keystore password if you pressed Enter) |

## 3b. What changes once the secrets exist

- Tag builds (`android-v*`) and manual runs of "Android APK" are **release-signed**.
- Pull-request builds are never signed.
- The first release-signed APK can't update a debug-signed install: users uninstall once and
  reinstall. Existing in-app updates keep working only between builds signed by the same key.

## 4. Check a build

```bash
apksigner verify --print-certs truegle.apk
```

The certificate owner should be the one you entered in step 1, not "Android Debug".
