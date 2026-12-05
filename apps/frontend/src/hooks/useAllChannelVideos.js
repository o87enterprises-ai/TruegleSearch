import { useState, useEffect, useCallback } from 'react';
import api from '../services/api';

// One fetched catalog per channel per session.
const done = new Map(); // channelId -> videos

/**
 * A creator's WHOLE uploads list. Loads every page without being asked, because
 * searching only works over what has been loaded: the first 50 arrive at once,
 * then 500 at a time.
 *
 * Returns { videos, loading, error, retry }
 */
export function useAllChannelVideos(channelId) {
  const [videos, setVideos] = useState(() => done.get(channelId) || []);
  const [loading, setLoading] = useState(() => !done.has(channelId));
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!channelId || done.has(channelId)) return undefined;
    let live = true;
    (async () => {
      setLoading(true);
      setError(false);
      const all = [];
      let pageToken = '';
      try {
        do {
          const params = pageToken ? { pageToken, pages: 10 } : { pages: 1 };
          const { data } = await api.get(`/creators/${channelId}/videos/all`, { params });
          if (!live) return;
          if (data?.unavailable) throw new Error('unavailable');
          all.push(...(data?.videos || []));
          setVideos([...all]);
          // The same token back means that page failed server-side.
          if (data?.nextPageToken && data.nextPageToken === pageToken) throw new Error('stalled');
          pageToken = data?.nextPageToken || '';
        } while (pageToken);
        done.set(channelId, all);
      } catch {
        if (live) setError(true);
      }
      if (live) setLoading(false);
    })();
    return () => { live = false; };
  }, [channelId, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return { videos, loading, error, retry };
}

export default useAllChannelVideos;
