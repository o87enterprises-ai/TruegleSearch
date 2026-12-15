# Truegle for desktop

A small Tauri shell (about 4.5 MB installer) that opens **https://truegle.info** in its own window.
It is the same Truegle as the website, so it is always up to date. No ads, no tracking, no cookies.

**What it can and cannot do.** The site gets *no* native permissions (`src-tauri/capabilities/default.json`
is empty, there are no plugins and no commands). It cannot read your files or run anything on your
computer; it is a browser window with Truegle's icon. It needs a connection: when offline it says so
and offers a retry (`ui/index.html`). Bluetooth Nearby chat is Android-only for now.

## Install (unsigned, $0)

These builds are **not code-signed** (signing certificates cost money), so the OS warns once:

- **Windows:** SmartScreen says "Windows protected your PC": click **More info → Run anyway**.
- **macOS:** right-click the app → **Open** → **Open** (or System Settings → Privacy & Security → *Open Anyway*).
- **Linux:** `sudo apt install ./Truegle_0.1.0_amd64.deb` (Debian/Ubuntu), or run the AppImage.

Prefer no warning at all? Install the web version instead: open truegle.info in Chrome/Edge and use
the install icon in the address bar (or Safari: File → Add to Dock).

## Build it yourself (no CI needed)

An installer can only be built on its own operating system. Needs Node 22 and Rust (https://rustup.rs).

    cd apps/desktop
    npm install
    npm run bundle              # writes src-tauri/target/release/bundle/…

- **Linux** first: `sudo apt install libwebkit2gtk-4.1-dev build-essential libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf`
  (gives a `.deb`; add `-- --bundles appimage` for an AppImage).
- **Windows:** needs "Microsoft C++ Build Tools" (free) and WebView2 (already on Windows 10/11). Gives an `.msi`/`.exe`.
- **macOS:** needs Xcode command line tools (free). Gives a `.dmg`/`.app`.

The Linux `.deb` was built and launched on Ubuntu 24.04 (it opens truegle.info). **Windows and macOS builds
have not been built or run by us**; if you try one, tell us what happens.
