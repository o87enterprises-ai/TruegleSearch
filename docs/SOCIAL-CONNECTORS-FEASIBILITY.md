# Can users add their OWN social feeds to Truegle's feed? — feasibility (2026-12-23)

**Short answer: partly.** Yes for the open networks (Bluesky, Mastodon) and, with an extra
approval step, YouTube. **No** for the big closed networks: their official APIs do not give a
third-party app a user's home feed, and the unofficial routes are against their terms and against
Truegle's own rules.

## Where we are today
Every pill in the feed is a **public source** (`status: 'open'` in
`apps/frontend/src/config/socialProviders.js`). `apps/backend/routes/socialAuth.js` is a **demo**
OAuth handshake: the state and redirect shape are real, but it accepts any code and returns demo
data. No real account connector exists. The repo already records the key fact: reading someone's
own feed "is not purchasable at any price on most of these platforms".

## Verdict per platform
Sources are secondary (blogs and docs summaries found by search); confirm on each platform's
official docs before building.

| Platform | Official way to read the user's own home/following feed? | Cost | Verdict |
|---|---|---|---|
| **Bluesky** | Yes. AT Protocol OAuth, `app.bsky.feed.getTimeline`. Exact scope string not confirmed (granular `rpc:` scopes are replacing "transitional" ones). | Free | **Feasible** |
| **Mastodon** | Yes. `GET /api/v1/timelines/home`, user token with `read:statuses` ([docs](https://docs.joinmastodon.org/methods/timelines/)). App registration is per instance. | Free | **Feasible** |
| **YouTube** | Yes. `subscriptions.list` and `activities.list` with OAuth, 1 quota unit each, default 10,000 units/day. More quota needs a compliance audit, not payment ([quota](https://developers.google.com/youtube/data/determine_quota_cost)). Google likely requires app verification for the read scope (not confirmed here). | Free | **Feasible with approval work** |
| **Lemmy** | Login returns a JWT, but there is no OAuth; it needs the user's password or a pasted token. | Free | **Possible, but conflicts with our rule never to hold passwords. Skip for now.** |
| **X** | A home-timeline endpoint exists, but reads are pay-per-use (about $0.005 per post, per blogs; no free read tier). | Not free | **Not feasible under the $0 / no-payment rule** |
| **Instagram** | No. Basic Display API shut 2024-12-04. Graph API reads only a business or creator account's own data. | n/a | **Not possible officially** |
| **Facebook** | No consumer feed API found. (Not directly confirmed in my search.) | n/a | **Not possible officially** |
| **Threads** | No. API returns only the signed-in user's own posts; no home/following feed. | n/a | **Not possible officially** |
| **TikTok** | No. Login Kit and Display API cover the authorising user's own profile and videos, with app review. No following/feed endpoint found. | Free | **Not possible officially** |
| **Pinterest** | No home feed in API v5; own pins and boards only, with app review for wider access. | Free | **Not possible officially** |
| **Reddit** | Closed. New API apps need Reddit's approval; the repo already records registration is shut to non-moderation tools. | n/a | **Closed to us** |
| **Truth Social, Rumble** | No official API. | n/a | **Not possible** |

## The unofficial route, and why not
Scrapers and "log in with the user's cookies or password" tools exist for the closed networks. They
break without warning, breach those platforms' terms, and need Truegle to hold credentials to
accounts it does not own. `socialAuth.js` already states that as a rule. **Recommendation: do not
build this.**

## Recommended design if we build it
1. **Keep tokens in the user's browser, not on our server.** Bluesky and Mastodon tokens can call
   their APIs directly from the browser, so Truegle never stores or sees them. This fits the
   no-tracking promise and avoids holding a database of tokens. (Needs a browser-side OAuth client
   for each; localStorage is not a cookie.)
2. **Merge client-side:** fetch the user's own timeline in the page and interleave it into the
   feed the page already has, labelled as "Your Bluesky / Your Mastodon".
3. **Build order:** Bluesky first (single open network, one OAuth flow), then Mastodon (needs
   per-instance app registration), then YouTube (needs Google verification, so start the
   application early because it is the slow part).
4. **Honest UI:** keep the greyed pills for networks that cannot work, with the real reason, as
   `socialProviders.js` already does.

## What I did not verify
- Bluesky's exact permission string for reading the timeline.
- Mastodon's programmatic app registration and CORS behaviour on arbitrary instances.
- Whether Google requires verification (and how long it takes) for the YouTube read scope.
- Current X pricing (several sources disagree).
- Facebook's current user-feed permissions.
