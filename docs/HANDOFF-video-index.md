# Handoff — persistent plain-text video index (reduce YouTube API quota use)

> **SUPERSEDED 2026-12-07:** another session already built this and merged it as PR #249 (migration `030_video_index.sql`,
> `services/VideoIndex.js`, `openspec/changes/add-video-index/`; cap 500k rows, YouTube API rows expire after 30 days,
> read only when YouTube is degraded or results are thin). Use `HANDOFF.md` (2026-12-06 entry) for current state.
> Kept below for the measured sizing numbers only.

_Written 2026-12-07 from a cloud session. No feature code exists yet: this doc is the plan and the measured facts._
Read the top of `HANDOFF.md` and the memory digest first; this doc only adds what is NOT there.
Owner prefers slow, thorough explanations and instructions given 2-3 at a time.

## Owner's goal (verbatim intent)
Store ALL WATCHED OR SEARCHED videos as plain-text embed links in our own database, so frequently searched
videos stop costing YouTube API quota, and so Truegle builds its own index over time. Few people register
accounts, so this must be an anonymous, shared catalogue (nothing per-user).

## Why it matters now
Tube results on the owner's phone showed only Dailymotion for the artist "Celly Cel". Server and website
returned YouTube fine, so the phone cause is unconfirmed (see "Still unanswered"). Independently, the keyed
YouTube Data API trips breaker `youtube_api` on quota until Pacific midnight, and `AgeGate` / `AudioLang`
fail open. A local index lets search keep returning YouTube rows when quota is out.

## Measured facts (do not re-derive)
- **Neon free plan = 1 GB Postgres storage per project** (was 0.5 GB; older repo notes may say 0.5). Over the cap,
  writes fail and nothing is billed. All tables share the 1 GB.
- **Live DB today (owner ran the query 2026-12-07): about 13 MB total, ~1.3% used.** Largest tables:
  `search_queries` 3.8 MB, `move_links` 3.2 MB, `feed_cache` 1.8 MB, `osiris_cache` 1.6 MB,
  `media_signals` 888 kB (~1,500 rows), `channel_videos` 632 kB, `shared_threads` 616 kB.
- **Row cost (scratch Postgres, 200k rows, indexes included):**
  - Full row (key, title, page_url, poster, channel, embed_url, source, fetched_at + GIN full-text index): **588 B/row**.
  - Slim row (key, title, channel, source SMALLINT, fetched_at DATE + PK + GIN full-text): **359 B/row**.
  - Capacity: 300 MB budget ≈ 535k full / 876k slim; 500 MB ≈ 891k / 1.46M. Plan ~20% less for upsert bloat.
- For YouTube, page URL, thumbnail and embed URL are derivable from the 11-char id, so the slim row loses nothing.

## Existing code (all under `apps/backend/`)
- Table `media_signals` (migrations `019_media_signals.sql`, `020_media_broken.sql`): `media_key` PK like `youtube:<id>`,
  kind, title, page_url, poster, channel, ups/downs/plays/broken counters, hidden. **Anonymous by design** (no user/session/IP).
- `services/MediaService.js`: `signal()` (~417, a play/vote upsert), `index(videos)` (~493, no-overwrite upsert, YouTube-only,
  id shape `^[\w-]{11}$`, capped by `INDEX_MAX`=200, only caller is the playlist import at `routes/creators.js:578`),
  `trending()` (~637, popularity ranking only, no text search).
- `services/SearchService.js`: `performYoutubeSearch` (~1854; keyed API, then `YouTubeGateway` Invidious pool, plus SearXNG),
  in-memory `youtubeCache` (12 h, 300 entries, lost on restart). Response carries `degraded: ['youtube']` when the keyed API is out.
- Tests: `__tests__/mediaIndex.test.js` (mocks `../db/connection` query). Extend it; mirror its style.
- Migrations are `apps/backend/migrations/NNN_*.sql`; the latest is `029_move_links.sql`, so the next is `030_*.sql`.

## Settled decisions (owner confirmed)
- **Leave the `search_queries` table alone.** The owner created it to cut API calls for common queries. Do not audit or change it.
- Anonymous catalogue only: no user, session or IP columns, and **no storing of who searched or watched**.

## Recommended design (owner approved the direction; cap not yet explicitly confirmed)
1. **Migration `030_video_index.sql`**: add slim index columns (or a new `video_index` table) with `source`, `fetched_at`,
   and a GIN full-text index on title + channel. Use `IF NOT EXISTS` so it is idempotent.
2. **Write path:** after each `/api/search` response, a non-blocking background call indexes every video result from every
   provider. Reuse the no-overwrite upsert (never touch counters or `hidden`). Widen `index()` beyond YouTube with per-platform
   id validation (Dailymotion, Vimeo, etc.; match `MediaService.classifyMedia`). Raise or batch `INDEX_MAX`. Never throw,
   never delay the response. Also index on a play (that already goes through `signal()`).
3. **Read path:** a title/channel full-text query, merged into Tube search when `degraded` includes `youtube` or results are thin.
   Fresh results stay preferred in normal operation (owner has not confirmed degraded-only vs always-blend; recommendation is degraded or thin only).
4. **Cap + eviction:** recommended ~300 MB / ~500k slim rows; evict unplayed, stale rows first (a scheduled delete or an on-write check).
   Owner has NOT confirmed the 300 MB figure; the live DB is only 13 MB so any reasonable cap fits.
5. **Privacy test:** assert the new SQL has no user/session/IP/query columns.

## Risks and open checks
- **YouTube API Services terms may limit how long API-sourced metadata (titles, channels) may be retained (believed ~30 days; NOT yet
  verified).** Verify before shipping the expiry rule. Plan: record `source` per row. Keyed-API rows get refreshed or expire;
  Invidious / Dailymotion / SearXNG / played rows can stay. A bare video id is low risk.
- **Two-backend rule (`CLAUDE.md`):** no host-specific logic; any new `process.env.X` goes on Render AND Vercel and in the
  `HANDOFF.md` switch-back checklist. Migration 030 must be applied to the production Neon DB (git does not sync the DB).
  Owner-friendly path: Neon SQL Editor, pasting the migration SQL. Give steps 2-3 at a time.
- **$0 budget:** nothing here costs money; flag it if that changes.

## Workflow
- New branch per session from `main`; commit `.claude/memory/graph.json`; open a DRAFT PR; never push to `main`.
- Consider `openspec/AGENTS.md` (new capability).
- Update `HANDOFF.md` and memory (`node .claude/memory/mem.mjs add ...`; mark thread done when finished).
- Windows PowerShell on the owner's laptop: use `Select-String`, not `grep`.

## Still unanswered by the owner (re-ask briefly, 2-3 at a time)
1. Tube page on the phone: is there a provider chip at the top, does truegle.info/tube in the phone's browser show YouTube,
   and what exact words were searched?
2. Android 0.2.9 (TikTok fix): has USB debugging been allowed so `.\platform-tools\adb.exe install -r .\truegle-0.2.9.apk` can run?
   Then test a TikTok and publish release `android-v0.2.9` (asset `truegle.apk`, marked latest). See `docs/HANDOFF-osint-email-footprint.md` Part 1.
3. Cap and degraded-only-vs-always-blend choices above.
