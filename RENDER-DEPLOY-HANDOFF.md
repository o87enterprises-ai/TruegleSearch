# Render deploy failing — handoff (2026-12-22)

**Symptom:** landing/Feed "Top" tab spins forever ("Surfing top posts may take +10 seconds…").
**Cause (known):** the backend is down. `https://api.truegle.info/api/health` and
`https://truegle-backend.onrender.com/api/health` both accept a connection and never answer
(timed out at 2 min). Render's last two deploys FAILED within ~30–45 s.

## Evidence
| Commit | What | Render deploy |
|---|---|---|
| `768affd` | PR #305 (language filter) | **failure** (06:59 UTC Dec 22) |
| `4032618` | PR #308 (channel blocklist) | **failure** (05:32 UTC Dec 22) |
| `1f32fdb` | PR #301 (Tube / stricter Local) | success (Dec 16) — last good deploy |

Failures began at #308, before #305, so #305 is not shown to be the cause. A failure this fast
means a build or startup step failed, not slow feed code.

## Already ruled out (from this session)
- `npm ci --omit=dev` using `apps/backend/package.json` + lockfile: **succeeds** (lock in sync).
- Booting current `main` with no database: every module loads, server only stops at the DB
  connection (expected locally). So no crash on load.
- NOT verified: a full boot with a database. Could not finish (a local privacy hook blocked it).

## Your task (Render dashboard, in the app browser)
1. Open the Render dashboard → service **truegle-backend** (free plan, Docker, `apps/backend`).
2. Go to **Events / Deploys**, open the failed deploy for `768affd` (and `4032618`).
3. Copy the **last ~20–30 lines of its log** and the failing step's name
   (build / `npm ci` / start / health check).
4. Also note: current service status (Live / Suspended / Failed) and the **env vars list names
   only** (not values). Confirm `DATABASE_URL`, `JWT_SECRET`, `ENCRYPTION_KEY` are present.
5. Send the log lines + status back to Claude.

## What the log most likely says → what to do
- **`npm ci` / node-gyp error** → build toolchain (Dockerfile installs python3/make/g++).
- **DB connection / `ECONNREFUSED` / SSL / auth error** → `DATABASE_URL` expired or wrong; fix the
  env var in Render (do not paste the value anywhere).
- **Health check failed on `/api/health`** → app started but did not listen on `PORT=10000`.
- **Out of memory / killed** → free-plan RAM limit.
- Nothing in the log, just "failed" → try **Manual Deploy → Deploy latest commit**, or
  **Clear build cache & deploy**.

## Notes / rules
- **Render is the ONLY backend host** (owner 2026-12-22). Ignore Vercel statuses on PRs.
- **NO PAYMENT**: do not upgrade the plan to fix this. Free-tier options only.
- Don't paste secret values into chat.
- Config: `render.yaml` (service `truegle-backend`, `healthCheckPath: /api/health`,
  `autoDeploy: true`, branch `main`) and `apps/backend/Dockerfile` (node:24-slim).
- After the backend is up, verify: `curl https://api.truegle.info/api/health`, then reload the
  landing page with **Local · EN** selected.

## Separate, expected after it's back
First feed load after a cold start may show fewer YouTube videos under Local · EN until the
background spoken-language lookups finish (by design, PR #305).
