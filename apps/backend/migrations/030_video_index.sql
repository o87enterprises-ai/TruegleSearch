-- Truegle's own plain-text video index (openspec/changes/add-video-index).
--
-- Videos that came back from a search, or were played, kept so Tube search can
-- still answer when the YouTube Data API is out of quota. A shared catalogue of
-- videos, not of people: no user, session, IP or search-query column, ever.
--
-- Separate from media_signals on purpose: that table is the "Up next" pool every
-- visitor is offered, and one person's search must not push rows into it.
--
-- URL, thumbnail and embed are derived from the key, so they are not stored.
-- source: 1 = YouTube API data (deleted after 30 days unless seen again, per
-- YouTube's developer policy III.E.4), 0 = anything else.

CREATE TABLE IF NOT EXISTS video_index (
  media_key   TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  channel     TEXT,
  source      SMALLINT NOT NULL DEFAULT 0,
  fetched_at  DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE INDEX IF NOT EXISTS idx_video_index_fts
  ON video_index USING GIN (to_tsvector('simple', title || ' ' || COALESCE(channel, '')));
