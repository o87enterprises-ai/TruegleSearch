import { useState, useEffect, useCallback, useRef } from 'react';
import api from '../services/api';

// What has been fetched, per channel, for this session.
// `next`: '' = nothing fetched yet, a token = more to come, null = the end.
const cache = new Map(); // channelId -> { videos, next }

// A page that remounts mid-request joins it instead of asking twice.
const pending = new Map(); // url + token -> promise
function getOnce(url, params) {
  const key = `${url} ${params.pageToken || ''}`;
  if (!pending.has(key)) pending.set(key, api.get(url, { params }).finally(() => pending.delete(key)));
  return pending.get(key);
}

/**
 * A creator's uploads, fetched ON DEMAND to spare YouTube quota.
 *
 * Browsing fetches one page of 50 at a time (1 quota unit), and only once
 * `want` goes past what is already here. `all` (a search) fetches the rest of
 * the channel, 500 per request, because searching only covers loaded videos.
 *
 * Returns { videos, done, loading, error, retry }
 */
export function useAllChannelVideos(channelId, { want, all }) {
  const [data, setData] = useState(() => cache.get(channelId) || { videos: [], next: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const busy = useRef(false);

  const done = data.next === null;
  const need = !done && !error && (all || data.videos.length < want);

  useEffect(() => {
    if (!channelId || !need || busy.current) return;
    // Another copy of the page may have fetched since this one first rendered.
    const known = cache.get(channelId);
    if (known && known !== data) { setData(known); return; }
    busy.current = true;
    setLoading(true);
    const params = data.next ? { pageToken: data.next, pages: all ? 10 : 1 } : { pages: 1 };
    getOnce(`/creators/${channelId}/videos/all`, params)
      .then(({ data: res }) => {
        if (res?.unavailable) throw new Error('unavailable');
        // A new upload shifts the server's offsets by one, so drop repeats.
        const seen = new Set(data.videos.map((v) => v.videoId));
        const fresh = (res?.videos || []).filter((v) => !seen.has(v.videoId));
        const merged = { videos: [...data.videos, ...fresh], next: res?.nextPageToken || null };
        cache.set(channelId, merged);
        setData(merged);
        // The same token back means that page failed server-side.
        if (merged.next && merged.next === data.next) setError(true);
      })
      .catch(() => setError(true))
      .finally(() => { busy.current = false; setLoading(false); });
  }, [channelId, need, all, data, loading]);

  const retry = useCallback(() => setError(false), []);

  return { videos: data.videos, done, loading, error, retry };
}

export default useAllChannelVideos;
