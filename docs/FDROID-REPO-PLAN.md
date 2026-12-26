# Plan: our own F-Droid repository (nothing built yet)

A "binary repo": F-Droid's tools index the APK we already sign. No review, no rebuild, no new app signature,
so people can move between GitHub and this repo without reinstalling.
Reference: [Setup an F-Droid App Repo](https://f-droid.org/en/docs/Setup_an_F-Droid_App_Repo/).

## Hosting

GitHub Pages in a separate repo (`truegle-fdroid`), served at `.../truegle-fdroid/fdroid/repo`.
Free and needs no card. Cloudflare Pages is out: its per-file limit (25 MiB) is below the APK (about 45 MiB).
Keep only the newest two APKs and rewrite the branch history, or the repo grows by 45 MiB a release.

## Steps

1. Install `fdroidserver` on the laptop (WSL is the safer route on Windows; not tried).
2. `fdroid init` in a folder outside this repository. It creates a **second keystore** that signs the index.
   Owner types its password and backs it up. Losing it means everyone must re-add the repo.
3. Copy the signed `truegle.apk` into `repo/`, add `metadata/info.truegle.app.yml` from the Fastlane text.
4. `fdroid update`, then push `repo/` to the Pages repo. Never push `config.yml` or a keystore.
5. Add the repo address and fingerprint to README and truegle.info/get.
6. Add step 3 and 4 to ship-apk.ps1 so each release updates the repo.

## Needs the owner

Creating the public repo, the index keystore password, and the first publish.

## Limits

Users must add the repo by hand, so it brings little discovery. GitHub Pages has soft limits of
1 GB site size and 100 GB traffic a month (about 2,000 downloads of this APK; not re-checked).
