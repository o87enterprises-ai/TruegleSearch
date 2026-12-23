# Truegle — open-source app market submission plan

Drafted 2026-12-23. Scope: every free / open-source market that fits Truegle. Budget is **$0**
(`NO-PAYMENT.md`): nothing here costs money, and anything that would (Google Play $25, Apple
$99/yr, code-signing certificates) is out of scope.

"Trugo" in the request is taken to mean **Truegle**.

## 1. What we actually have (checked in the repo, 2026-12-23)

| Item | Fact | Consequence |
|---|---|---|
| Source | Public repo `o87enterprises-ai/TruegleSearch`, **MIT** | Passes every store's licence rule. |
| Android app | Capacitor shell, `applicationId info.truegle.app`, `versionName 0.3.6`, `versionCode 306`, minSdk 23, targetSdk 35 | Real, installable, versioned. |
| Android deps | Capacitor core + androidx only. **No Capacitor plugins, no Firebase, no Play Services.** | F-Droid-friendly. |
| One blemish | `apps/android/android/build.gradle:11` still has `classpath 'com.google.gms:google-services'` (Capacitor template default). It is only applied if `google-services.json` exists, and none does. | F-Droid's scanner flags that line. **Delete it.** |
| Android signing | Releases are **debug-signed today**. No release key exists yet (`apps/android/SIGNING.md`). | **Blocker for IzzyOnDroid and Obtainium updates.** |
| Android build | `bash apps/android/build-apk.sh` locally. `android.yml` exists but GitHub Actions is **billing-locked**. | Releases are built on the owner's machine. |
| Desktop app | Tauri shell that opens `https://truegle.info`, `v0.1.0`, id `info.truegle.desktop`, **unsigned**. Only the Linux `.deb` was ever built and run. Windows and macOS were **never built**. | Linux is submittable; Windows and macOS are not ready. |
| Store metadata | None. No `fastlane/`, no `.metainfo.xml`, no `.desktop` file. | Must be written for most stores. |
| iOS | No free route. Add to Home Screen card already exists. | Out of scope, see section 6. |

## 1b. Decisions (owner delegated all judgement calls on 2026-12-23)

| Question | Decision | Why |
|---|---|---|
| One signing key across channels, or reproducible builds? | **Separate channels for now.** Release-sign for GitHub, Obtainium and IzzyOnDroid. F-Droid signs its own copy. | Reproducible builds add large effort for little first-release gain. Revisit later. |
| Which stores first? | GitHub Releases + Obtainium, IzzyOnDroid, F-Droid, then Linux desktop (Flathub, Snap). | Fastest and cheapest first. |
| Optional Android stores (Accrescent, ZapStore, Komi) and a self-hosted F-Droid repo? | **Later**, after the three above are live. | Submission steps unverified; low gain now. |
| Windows, macOS, iOS? | **Parked.** | No builds, no free signing, no free iOS route. |
| Tag scheme | Android `android-v<versionName>`, desktop `desktop-v<version>`. | Matches `android.yml`. |
| Store text | Written from claims the repo's own docs support only. | Stores penalise inaccurate listings. |

## 1c. Progress
- [x] 0.2 Removed the unused `com.google.gms:google-services` classpath line.
- [x] 0.3 (text part) Store metadata drafted in `apps/android/fastlane/metadata/android/en-US/`
      (title, short and full description, changelog for versionCode 306).
- [ ] 0.3 (images) **Screenshots**: must be real captures. Wait until the backend is back up (the
      Render deploy is failing), then capture the app at phone size.
- [ ] 0.1 / 0.5 **Release signing key and first signed release**: owner, on their own computer
      (`apps/android/SIGNING.md`). This is the only step that cannot be done for you.
- [ ] 0.6 / 0.7 Privacy statement, `SECURITY.md`, README install section.
- Not built or verified here: an Android build after the gradle change (no Android SDK in this
  environment). Run `bash apps/android/build-apk.sh` once to confirm before releasing.

## 2. Gate 0 — shared prerequisites (do these once, before any submission)

| # | Task | Who | Notes |
|---|---|---|---|
| 0.1 | **Create the release signing key** following `apps/android/SIGNING.md` | **Owner, on their own computer** | The key must never touch a cloud machine or git. Back it up in two offline places. Losing it means a new app listing. |
| 0.2 | Delete the `com.google.gms:google-services` classpath line | Claude | One-line PR, verify the APK still builds. |
| 0.3 | Write store metadata: title, short and full description, icon, screenshots, changelog, in `fastlane/metadata/android/en-US/` | Claude drafts, owner approves wording | Reused by F-Droid and IzzyOnDroid. Screenshots must be real captures of the app. |
| 0.4 | Decide the **version and tag scheme** and keep it. Android tags are `android-v<versionName>` (matches `android.yml`). | Owner decides | F-Droid and Izzy detect new versions from tags or Releases. |
| 0.5 | Build the first **release-signed** APK and publish it as a GitHub Release | Owner builds locally, Claude can script the steps | Verify with `apksigner verify --print-certs`. |
| 0.6 | Add a short public **privacy statement** (zero cookies, no tracking, what leaves the device: calls to `api.truegle.info`) | Claude drafts | Stores ask where data goes. Source: existing policy docs. |
| 0.7 | Add `SECURITY.md` and a repo `README` section "Install" listing every channel | Claude | Needed for credibility with reviewers. |

**Known trade-off to decide up front (0.4/0.5):** F-Droid re-signs apps with **its own key** unless
the build is *reproducible*. IzzyOnDroid, Obtainium and GitHub Releases use **your** key. Android
refuses updates across different keys, so a user who installs from F-Droid cannot later update from a
GitHub APK. Options: (a) accept that each channel is separate, or (b) make the build reproducible so
F-Droid can ship your signature. (a) is simpler and is the recommendation for a first submission.

## 3. Android markets

Recommended order: easiest and fastest first, so users can install early while slower reviews run.

### 3.1 GitHub Releases + Obtainium — no submission
- **Needs:** Gate 0 (signed APK).
- **Steps:** tag `android-v0.3.6`, `gh release create` with the APK and its SHA-256 checksum, add an "Install with Obtainium" link and the repo URL to truegle.info and the README.
- **Effort:** small. **Review:** none. **Risk:** low.

### 3.2 IzzyOnDroid
- **Needs:** developer-signed APK in a public GitHub Release, open-source licence, no proprietary libraries, metadata.
- **Steps:** confirm the current requirements on the IzzyOnDroid site, then open an inclusion request in their tracker pointing at the repo and release.
- **Effort:** small once 3.1 is done. **Review:** days to weeks. **Risk:** low.
- **Not verified:** the exact submission mechanism. My search did not return it. Read their current instructions first.

### 3.3 F-Droid (main repo)
- **Needs:** everything in [F-Droid's inclusion policy](https://www.f-droid.org/en/docs/Inclusion_Policy/): FOSS licence, builds from public source with a free toolchain, no proprietary libraries, unique app ID, maintained.
- **Truegle-specific work:**
  1. Remove the google-services line (0.2).
  2. Write a **build recipe** (metadata file) for `fdroiddata`. This is a monorepo: the Android project lives in `apps/android/android`, and the web bundle has to be built first (`npm --prefix apps/frontend run build`, then `cap sync`). The recipe needs a prebuild step for that. Test it locally with `fdroidserver` before submitting.
  3. Use `UpdateCheckMode: Tags` with the pattern `android-v.*`.
  4. Expect an **anti-feature label**. The app depends on a hosted network service (`api.truegle.info`), which F-Droid typically labels "NonFreeNet" unless the service is considered free. Note the backend is MIT in the same repo, which helps, but it also reads third-party sources. State this honestly in the submission.
- **Steps:** fork `fdroiddata` on GitLab, add the recipe and metadata, run their lint and local build, open a merge request, respond to reviewer feedback.
- **Effort:** medium, the largest Android item. **Review:** weeks. **Risk:** medium. The build recipe is the likely sticking point.
- **Not verified:** current merge-request mechanics. Re-read their "Submitting to F-Droid" guide at the time.

### 3.4 Accrescent, ZapStore, Komi Store (optional, later)
- All three came up as open-source Android stores. My search did **not** return how to publish to any of them.
- **Plan:** skip for now. After 3.1 to 3.3 are live, read each one's developer docs and add the cheap ones. A signed APK and metadata should cover most of the work.

### 3.5 Self-hosted F-Droid repo (optional)
- Run `fdroidserver` on GitHub Pages so users can add one URL. Free, and you control timing. Useful if F-Droid review drags. Not needed for a first release.

## 4. Desktop markets

**Honest status:** the desktop app is a thin window onto the website. That raises two risks I could not confirm: some stores discourage "website wrapper" apps (Flathub in particular may ask for justification, though you are the site's own developer), and Windows and macOS builds do not exist yet. So the plan is **Linux first**.

| Order | Market | Platform | Needs | Steps | Risk |
|---|---|---|---|---|---|
| 4.1 | **GitHub Releases** (`.deb`, AppImage) | Linux | Build on Linux (works today) | Attach artifacts and checksums to a `desktop-v0.1.0` release | Low |
| 4.2 | **Flathub** | Linux | Flatpak manifest, app ID, AppStream `.metainfo.xml`, desktop file, icons | Fork `flathub/flathub`, open a PR. CI builds it and checks the app ID. | Medium. Wrapper-app policy unconfirmed. |
| 4.3 | **Snap Store** | Linux | Free Snapcraft account, `snapcraft.yaml` | Register the name, upload with the `snapcraft` CLI. Strict confinement avoids manual review. | Low to medium |
| 4.4 | **AppImageHub** | Linux | An AppImage build | Community catalog. Check its current submission page. | Low |
| 4.5 | **AUR** | Arch | A `PKGBUILD` | Create an AUR account and push the package. Not covered by my search. | Low |
| 4.6 | **winget** | Windows | A Windows installer at a public URL, and in practice a **signed** installer | PR to `microsoft/winget-pkgs`, manual review | **Blocked**: no Windows build, no signing certificate (costs money) |
| 4.7 | **Homebrew Cask** | Mac | A macOS build with URL, version and sha256 | PR to `homebrew-cask` | **Blocked**: no macOS build. Notability rules not verified. |

**Decision for the owner:** do 4.1 to 4.3 now. Park 4.6 and 4.7 until someone builds and tests on
Windows and macOS, and accept the unsigned-installer warning (already documented in the desktop
README) or find a free signing route. I have not verified whether a free route exists.

## 5. Web and directory listings (no review, discovery only)
Free listings that help people find the apps: AlternativeTo, and the "awesome" lists for privacy and
open-source search. Do these last, after at least one store is live, so each listing has a real
install link. Not covered by my searches in detail.

## 6. iOS
No free open-source market exists. AltStore and SideStore are sideloading tools that need the user's
own Apple ID, not places to publish. The existing Add to Home Screen card stays as the iOS answer.
Revisit only if the owner approves the $99/yr Apple program (it currently violates the no-payment rule).

## 7. Suggested timeline

| Phase | Work | Depends on |
|---|---|---|
| **A** | Gate 0, then 3.1 GitHub Release + Obtainium | Owner creates the signing key |
| **B** | 3.2 IzzyOnDroid, 4.1 desktop release | Phase A |
| **C** | 3.3 F-Droid recipe, tested locally, then submitted | 0.2, 0.3 |
| **D** | 4.2 Flathub, 4.3 Snap, 4.4 and 4.5 | A Linux package that passes each store's checks |
| **E** | Optional stores (3.4, 3.5), directories (section 5) | Earlier phases live |
| **Parked** | Windows and macOS (4.6, 4.7), iOS | Builds, signing, or spend approval |

## 8. What I could not verify (check before acting)
- Exact IzzyOnDroid, Accrescent, ZapStore, Komi Store and AUR submission steps.
- Whether Flathub accepts a website-wrapper app from its own developer.
- Homebrew Cask notability requirements, Microsoft Store terms, and whether a free Windows signing route exists.
- Current F-Droid merge-request mechanics and how it will label the network dependency.
- Store terms change. Re-read each store's own docs on the day of submission.

## 9. Related
- `apps/android/README.md`, `apps/android/SIGNING.md`, `apps/desktop/README.md`
- `openspec/changes/add-multi-device-builds/` (proposed `app-distribution` spec; this plan could become that change if you want it formalised)
- `NO-PAYMENT.md`
