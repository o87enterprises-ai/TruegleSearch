import { useState } from 'react';
import { MapPin } from 'lucide-react';

// "near me" without a position: say why, and offer a typed place instead.
export default function NearMeNotice({ error, onRetry, onPlace }) {
  const [place, setPlace] = useState('');

  const submit = (e) => {
    e.preventDefault();
    if (place.trim()) onPlace(place.trim());
  };

  return (
    <div role="status" className="max-w-4xl mx-auto mb-4 rounded-xl border border-white/15 bg-white/5 p-4 text-left">
      <p className="flex items-center gap-2 text-sm font-medium text-white">
        <MapPin size={15} /> {error.title}
      </p>
      <p className="mt-1 text-xs text-white/70">{error.message}</p>
      <form onSubmit={submit} className="mt-3 flex flex-wrap gap-2">
        <input
          type="text"
          value={place}
          onChange={(e) => setPlace(e.target.value)}
          aria-label="Town or ZIP code"
          placeholder="Town or ZIP code"
          autoComplete="off"
          className="min-w-0 basis-full sm:basis-0 sm:flex-1 rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-white placeholder-white/40"
        />
        <button type="submit" className="rounded-lg bg-white/15 px-3 py-2 text-sm text-white hover:bg-white/25">
          Search there
        </button>
        {error.canRetry && (
          <button type="button" onClick={onRetry} className="rounded-lg border border-white/15 px-3 py-2 text-sm text-white/70 hover:bg-white/10">
            Try location again
          </button>
        )}
      </form>
    </div>
  );
}
