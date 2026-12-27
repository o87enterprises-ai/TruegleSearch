import { useState } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';

// ONE "FILTERS" BUTTON ABOVE THE FEED'S SEARCH BAR (owner, 2026-12-27): every
// feed control lives in here instead of rows of pills around the bar. `summary`
// says what is on screen, so a closed menu never hides where you are.
export default function FeedMenu({ summary, children }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-2">
      <button
        type="button"
        data-feed-menu-toggle=""
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
          open
            ? 'bg-yellow-500/15 text-yellow-300 border-yellow-500/30'
            : 'bg-neutral-800/60 text-neutral-300 border-neutral-700/40 hover:border-neutral-600'
        }`}
      >
        <SlidersHorizontal size={13} aria-hidden="true" />
        <span>Filters</span>
        {summary && <span className="text-white/40">· {summary}</span>}
        <ChevronDown size={12} aria-hidden="true" className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div data-feed-menu="" className="mt-2 rounded-xl border border-white/15 bg-[#0b0e12]/95 p-3 space-y-3">
          {children}
        </div>
      )}
    </div>
  );
}
