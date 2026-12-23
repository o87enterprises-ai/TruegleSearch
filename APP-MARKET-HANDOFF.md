# Handoff — open-source app market submissions (2026-12-23)

Pick this up in a new session. Full detail: `docs/APP-MARKET-SUBMISSION-PLAN.md` (read §1b–§4 first).
"Truegle" = the app the owner typed as "Trugo". Owner delegated all judgement calls: **don't ask
questions that have a sensible default; decide and record it.**

## Hard rules for this work
- **No spend, ever.** Free stores only. Google Play ($25) and Apple ($99/yr) are out.
- **No GitHub Actions, no Vercel.** Actions is billing-locked (owner will not pay). A red `apk` check
  on any PR is expected noise: do not investigate or comment. Build and sign **locally**.
- Truegle sets no cookies, no ads, no tracking. Store text must not claim anything the repo does not.
- Branch `o87/fervent-mccarthy-pny5h5`, draft PR #317 (docs + Android prep). Develop there.

## State right now
| Item | Status |
|---|---|
| Market research + plan | Done (`docs/APP-MARKET-SUBMISSION-PLAN.md`, PR #317) |
| Unused `com.google.gms:google-services` removed from `apps/android/android/build.gradle` | Done, **not built** (no Android SDK in cloud) |
| Store text in `apps/android/fastlane/metadata/android/en-US/` (title, short, full, changelog 306) | Done |
| Release signing key | **NOT created. Only the owner can do this, on their own computer** |
| Android build after the gradle change | **Not verified** |
| Screenshots | **Not done**: must be real captures of the running app |
| Any store submission | **None made** |

Repo facts: public, MIT. Android is a Capacitor shell, `info.truegle.app`, `versionName 0.3.9 /
versionCode 309` on main (the metadata changelog is for 306; **add `309.txt`** and refresh before
release). Desktop is a Tauri window onto the site; only a Linux `.deb` was ever built.

## Order of work (do in this order)
1. **Owner: make the signing key** on their own computer (SIGNING.md step 1 and 2 only):
   `keytool -genkeypair -v -keystore truegle-release.jks -alias truegle -keyalg RSA -keysize 4096 -validity 10000`
   Back it up in two offline places. Never put it in git or on a cloud machine.
   **Ignore SIGNING.md step 3 (GitHub secrets): Actions is dead.** Sign locally instead:
   ```bash
   TRUEGLE_KEYSTORE=/path/truegle-release.jks TRUEGLE_KEYSTORE_PASSWORD=... \
   TRUEGLE_KEY_ALIAS=truegle TRUEGLE_KEY_PASSWORD=... bash apps/android/build-apk.sh
   apksigner verify --print-certs truegle.apk   # must NOT say "Android Debug"
   ```
   The build script already supports this (`build-apk.sh` lines 4-6, 53-56). It also confirms the
   gradle change builds.
2. **Release on GitHub (no review):** `gh release create android-v0.3.9 truegle.apk` (tag scheme
   `android-v<versionName>`). This alone makes the app installable via **Obtainium**.
3. **IzzyOnDroid** (needs the signed APK on GitHub Releases): open a request in their GitLab
   inclusion project pointing at the repo. Re-check their current rules that day.
4. **F-Droid:** MR to `fdroiddata` with a metadata file (monorepo recipe, subdir `apps/android`,
   `UpdateCheckMode: Tags`, tag pattern `android-v.*`). Expect a "non-free network service" label
   (it needs api.truegle.info); that is allowed. Scanner must be clean (the Google line is gone).
   F-Droid re-signs with its own key, so F-Droid and GitHub installs can't update each other.
   Decision recorded: accept separate channels for now.
5. **Linux desktop:** GitHub Releases `.deb` first, then Flathub, Snap, AppImageHub, AUR.
   Risk: Flathub may push back on a website wrapper (unverified).
6. **Parked:** winget, Homebrew Cask (no Windows/macOS builds or signing), iOS (no free route; keep
   Add to Home Screen). Optional later: Accrescent, ZapStore, Komi Store, self-hosted F-Droid repo.

## Still to build (can be done without the owner)
- Real **screenshots** for `fastlane/metadata/android/en-US/images/phoneScreenshots/`. The backend
  is back up now (health 200, 2026-12-23), so capture the app at phone size with Playwright.
- Add `changelogs/309.txt`; icon `images/icon.png` (512x512; source `apps/frontend/public/truegle-maskable-512.png`, check it fits).
- README install section, `SECURITY.md`, privacy statement (plan items 0.6, 0.7).

## Not verified (check on the day, do not trust the plan blindly)
IzzyOnDroid, Accrescent, ZapStore, Komi Store, AUR submission steps; whether Flathub accepts a
website wrapper; AppImageHub/winget fees; AUR/Scoop/Chocolatey/Microsoft Store terms. The plan
lists these too.

## Background task, do not spend time on it: Graphify
Graphify (Claude memory agent) is installed from the plugin directory but **not yet authorised**.
Owner's onboarding text, verbatim:
> Add the Graphify MCP server at https://api.graphify.com/mcp and sign in when it asks.
> Most agents only load new MCP tools after a restart. If Graphify's tools don't show up yet, ask me
> to restart you; I'll then say "continue Graphify setup".
> Then call its setup_status tool and walk me through any step it lists.

I could not add an MCP server or sign in from the cloud session, so this is **unfinished**. When the
owner says "continue Graphify setup": check whether Graphify's tools are loaded, call `setup_status`,
relay its steps. Keep it short; no essays.

## Other open items (not market work)
- Render backend recovered on its own by 2026-12-23 (health 200, DB healthy); cause unknown.
  `RENDER-DEPLOY-HANDOFF.md` is now mostly obsolete.
- Social-feed connectors: `docs/SOCIAL-CONNECTORS-FEASIBILITY.md` (Bluesky and Mastodon feasible,
  YouTube with Google approval, rest no). No build started.
- Small bug seen: the same video appeared twice in the landing feed.
