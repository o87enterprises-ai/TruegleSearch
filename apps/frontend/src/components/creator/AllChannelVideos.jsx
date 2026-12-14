import { memo, useMemo, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { useAllChannelVideos } from '../../hooks/useAllChannelVideos';
import { MODE_COLORS } from '../../config/modeTheme';

const STEP = 50; // cards added per "Load 50 more" — one YouTube page

/**
 * A creator's uploads, newest first, 50 at a time, with a search box over all of
 * their titles. Older ones are only fetched when reached or searched for. Each
 * search word has to appear in the title.
 */
const AllChannelVideos = memo(({ channelId, name, onSelect }) => {
  const [term, setTerm] = useState('');
  const [shown, setShown] = useState(STEP);
  // Two letters before a search pulls the whole channel.
  const { videos, done, loading, error, retry } = useAllChannelVideos(channelId, {
    want: shown,
    all: term.trim().length >= 2,
  });

  const matches = useMemo(() => {
    const words = term.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return videos;
    return videos.filter((v) => {
      const title = (v.title || '').toLowerCase();
      return words.every((w) => title.includes(w));
    });
  }, [videos, term]);

  const accent = MODE_COLORS.tube;
  const label = `Search all of ${name}'s videos`;

  return (
    <section className="space-y-3" data-creator-catalog="">
      <label className="flex items-center gap-2 rounded-full border bg-white/[0.04] px-4 h-11" style={{ borderColor: `${accent}59` }}>
        <Search size={15} className="text-white/40 shrink-0" />
        <input
          type="search"
          value={term}
          onChange={(e) => { setTerm(e.target.value); setShown(STEP); }}
          placeholder={label}
          aria-label={label}
          className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder-white/35 focus:outline-none"
        />
      </label>

      <div className="flex items-center gap-2 flex-wrap text-xs text-white/45" aria-live="polite">
        {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
        <span>
          {term.trim()
            ? `${matches.length} of ${videos.length} videos match`
            : done ? `${videos.length} videos` : 'Newest first'}
          {loading && (term.trim() ? ' — still searching older ones' : ' — loading')}
        </span>
        {error && !loading && (
          <>
            <span className="text-amber-300/80">Couldn&apos;t load more videos.</span>
            <button type="button" onClick={retry} className="underline text-white/70 hover:text-white">Try again</button>
          </>
        )}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {matches.slice(0, shown).map((v) => (
          <button
            key={v.videoId}
            type="button"
            onClick={() => onSelect?.(v, matches)}
            className="group text-left rounded-lg overflow-hidden border border-white/10 hover:border-white/30 bg-white/[0.03] transition-colors focus:outline-none focus-visible:ring-2"
            data-video-cell={v.videoId}
          >
            <span className="block aspect-video bg-black/60 overflow-hidden">
              {v.thumbnail && <img src={v.thumbnail} alt="" loading="lazy" className="w-full h-full object-cover" />}
            </span>
            <span className="block p-2">
              <span className="block text-xs text-white/90 line-clamp-2">{v.title}</span>
              {v.published && (
                <span className="block text-[10px] text-white/40 mt-1">{new Date(v.published).toLocaleDateString()}</span>
              )}
            </span>
          </button>
        ))}
      </div>

      {(matches.length > shown || (!done && !term.trim())) && (
        <div className="flex justify-center py-2">
          <button
            type="button"
            onClick={() => setShown((n) => n + STEP)}
            disabled={loading}
            className="px-4 py-2 rounded-lg border border-white/20 text-sm font-medium text-white/80 hover:text-white hover:border-white/40 transition-colors"
          >
            Load 50 more
          </button>
        </div>
      )}
    </section>
  );
});

AllChannelVideos.displayName = 'AllChannelVideos';
export default AllChannelVideos;
