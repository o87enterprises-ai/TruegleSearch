## Why
The YouTube Data API allows about 100 searches a day. Once it is out, Tube search can lose YouTube entirely.

## What Changes
- New anonymous `video_index` table (migration 030): key, title, channel, source, date.
- Written from search results (not Safe-Search-off ones) and from plays (title via the platform's oEmbed).
- Read only to top up a Videos/Tube search when YouTube is degraded or results are thin.
- Cap 500,000 rows; YouTube API data expires after 30 days (developer policy III.E.4).
- YouTube, Vimeo and Dailymotion only (URL rebuildable from the id).

## Impact
- Affected specs: video-index (new)
- Affected code: `services/VideoIndex.js`, `routes/search.js`, `routes/media.js`
- No new env vars, no cost. Migration applies itself at server boot on both hosts.
