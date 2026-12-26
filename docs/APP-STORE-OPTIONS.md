# Where the Android app can be listed (checked 2026-12-26)

Constraints: no spend; Truegle's code is written with an LLM; the app depends on api.truegle.info and Groq-backed AI.

## Read this first: Android developer verification

Google will require developers to verify identity and register apps for installs on certified Android
devices. Global rollout begins January 2027 and reaches all install sources "over several months"
([announcement, 2026-11-19](https://developer.android.com/blog/posts/android-developer-verification-2027)).
This affects GitHub downloads, Obtainium and every store below, not only Google Play.

- Unregistered apps can still be installed through Android's "advanced flow", with extra warnings.
- A free limited distribution account covers up to 50 devices: not enough for a public app.
- Full distribution needs an Android Developer Console account with ID verification and a
  [$25 fee](https://support.google.com/android-developer-console/answer/16561738?hl=en). That breaks the no-spend rule.
  **Owner's decision; nothing has been registered.**

## Stores

| Store | Status for Truegle | Notes |
|---|---|---|
| Obtainium (not a store) | **Works today** | Installs and updates from GitHub releases. No review |
| Own F-Droid repo | **Possible, free** | See FDROID-REPO-PLAN.md |
| Zapstore | **Likely possible, free** | No human review; needs a Nostr key and one signing with the release keystore. Its publishing tool runs on macOS and Linux only ([help](https://zapstore.dev/help/publish)). Content rules not found |
| F-Droid main repo | **Uncertain** | No LLM rule in the [inclusion policy](https://f-droid.org/en/docs/Inclusion_Policy/); forum users have asked for one |
| IzzyOnDroid | **No** | [Rejects](https://izzyondroid.org/docs/general/AppInclusionPolicy/#ai-policy) LLM-written code and LLM-integrated apps |
| Accrescent | **Closed** | [Not accepting new developers](https://accrescent.app/docs/guide/getting-started/new-app/) |

## F-Droid main repo: what it would take

- F-Droid builds from source, including the web build (Node) before Gradle.
- Expect a non-free network service label (AI answers come from Groq).
- The in-app update prompt should be switched off in the F-Droid build.
- "Actively developed for 6 months in public" or proven users: the repo dates from May 2026, the Android app is newer.
- F-Droid signs with its own key, so its installs and GitHub installs cannot update each other.

Not checked: Uptodown, APKPure, Aptoide, Samsung Galaxy Store, Komi Store.
