// THE VIBES SWITCH (owner, 2026-12-15). On: the social posts are the light-hearted
// kind only — funny, wholesome, satisfying, epic — with politics and bad news left
// out. Off: the feed as it always was. It touches the social networks only; News,
// Markets, Creators and Tube are never filtered by it. The filter itself runs on
// the server (backend/services/VibeFilter.js).
//
// `locked` is the landing page, where Top's social posts are always light-hearted:
// it shows as a quiet label rather than a control.
export default function VibesToggle({ on, onChange, locked = false }) {
  if (locked) {
    return (
      <span data-feed-vibes-locked="" title="Social posts here are always funny, wholesome and epic. Switch Vibes off on the Socials tab of /feed."
        className="px-2.5 py-0.5 rounded-full text-[11px] whitespace-nowrap border border-white/10 text-white/50">
        ✨ Light vibes
      </span>
    );
  }
  return (
    <button
      type="button"
      data-feed-vibes-toggle=""
      aria-pressed={on}
      onClick={() => onChange(!on)}
      title="Vibes: only funny, wholesome and epic social posts — no politics or bad news. Social networks only."
      className={`px-2.5 py-0.5 rounded-full text-[11px] whitespace-nowrap border transition-colors ${on ? 'text-black' : 'text-white/60 hover:text-white border-white/10'}`}
      style={on ? { background: '#f472b6', borderColor: '#f472b6' } : undefined}
    >
      ✨ Vibes
    </button>
  );
}
