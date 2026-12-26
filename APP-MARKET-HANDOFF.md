# Handoff — open-source app market submissions (updated 2026-12-23)

Pick this up in a new session. Full detail: `docs/APP-MARKET-SUBMISSION-PLAN.md` (read §1b–§4 first;
its version numbers are stale). "Truegle" = the app the owner typed as "Trugo". Owner delegated all
judgement calls: **don't ask questions that have a sensible default; decide and record it.**
Publishing a release and merging to `main` still need the owner's yes.

> **2026-12-26:** IzzyOnDroid is out (it rejects LLM-written and LLM-integrated apps) and Accrescent is
> closed to new developers. Current options: `docs/APP-STORE-OPTIONS.md`. This replaces steps 2 and 5 below.

## Hard rules for this work
- **No spend, ever.** Free stores only. Google Play ($25) and Apple ($99/yr) are out.
- **No GitHub Actions, no Vercel.** A red `apk` check on a PR is expected noise. Build and sign locally.
- Truegle sets no cookies, no ads, no tracking. Store text must not claim anything the repo does not.

## State
| Item | Status |
|---|---|
| Release signing key | Done. Owner's laptop, `%USERPROFILE%\truegle-release.jks`, alias `truegle`, two USB backups. Password is the owner's only |
| Signing cert SHA-256 | `20ea0b0bbb2e5e812ebb741b247bc9e073cb7f382c20e1a0dda70b8b32060e42` |
| Signed GitHub release | `android-v0.3.10` published (`truegle.info/apk` serves it; Obtainium works) |
| Newer builds | `0.3.11` on the Fire Stick only, not published. `0.3.12` / 312 is on branch, not built |
| Store text + changelogs (306, 310, 311, 312) | Done, in `apps/android/fastlane/metadata/android/en-US/` |
| PR #317 (store prep) | Merged |
| Screenshots, 512x512 `images/icon.png` | **Not done** (screenshots must be real captures) |
| README install section, `SECURITY.md`, privacy statement | **Not done** (plan items 0.6, 0.7) |
| Any store submission | **None made** |

## Signed build (owner runs it; it prompts for the password)
```powershell
& "<repo>\apps\android\build-apk.ps1" -Sign
```
Output `truegle.apk` at the repo root; it must show `CN=Truegle`, never `Android Debug`.
Release tag scheme: `android-v<versionName>`, asset name `truegle.apk`.

## Order of work
1. Screenshots, icon, README install, `SECURITY.md`, privacy statement.
2. **IzzyOnDroid:** open a request in their GitLab inclusion project pointing at the repo. Re-check
   their rules that day.
3. **F-Droid:** MR to `fdroiddata` (monorepo recipe, subdir `apps/android`, `UpdateCheckMode: Tags`,
   tag pattern `android-v.*`). Expect a "non-free network service" label (needs api.truegle.info).
   F-Droid re-signs, so F-Droid and GitHub installs can't update each other (accepted).
4. **Linux desktop:** Releases `.deb` first, then Flathub, Snap, AppImageHub, AUR. Flathub may push
   back on a website wrapper (unverified).
5. **Parked:** winget, Homebrew Cask, iOS. Optional later: Accrescent, ZapStore, Komi Store,
   self-hosted F-Droid repo.

## Not verified (check on the day)
Submission steps for IzzyOnDroid, Accrescent, ZapStore, Komi Store, AUR; whether Flathub accepts a
website wrapper; AppImageHub/winget fees; AUR/Scoop/Chocolatey/Microsoft Store terms.

## Other open items (not market work)
- Add the signing cert SHA-256 to `apps/frontend/public/.well-known/assetlinks.json`.
- Social-feed connectors: `docs/SOCIAL-CONNECTORS-FEASIBILITY.md`. No build started.
- Small bug seen: the same video appeared twice in the landing feed.
- Graphify setup is done (owner, 2026-12-23).
