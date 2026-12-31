import { useEffect, useRef, useState } from 'react';

// A POST HAS NO END (owner, 2026-12-31: Stream should autoplay "in order in video
// after the next"). Reddit, X and Truth Social tell us nothing about what they are
// playing, so a stream that reached one stopped there for good. In a stream a post
// gets this long, then the run moves to the next video. Touching the post, or
// Stay, means it is being used, and the countdown is off for that post.
export const POST_DWELL_MS = 15000;

export default function PostPause({ onAdvance, active = true }) {
  const [stay, setStay] = useState(false);
  const [left, setLeft] = useState(POST_DWELL_MS);
  const moved = useRef(false);

  useEffect(() => {
    if (stay || !active) return undefined;
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') setLeft((ms) => Math.max(0, ms - 1000));
    }, 1000);
    return () => clearInterval(t);
  }, [stay, active]);
  useEffect(() => {
    if (!stay && left <= 0 && !moved.current) { moved.current = true; onAdvance?.(); }
  }, [stay, left, onAdvance]);
  // A touch inside a frame never reaches us; focus moving into it does.
  useEffect(() => {
    const onBlur = () => { if (document.activeElement?.tagName === 'IFRAME') setStay(true); };
    window.addEventListener('blur', onBlur);
    return () => window.removeEventListener('blur', onBlur);
  }, []);

  if (stay) return null;
  return (
    <div data-post-pause="" className="absolute inset-x-0 top-14 z-30 flex justify-center pointer-events-none">
      <span className="pointer-events-auto flex items-center gap-2 pl-3 pr-1 py-1 rounded-full bg-black/75 text-white text-xs">
        Next video in {Math.ceil(left / 1000)}s
        <button type="button" data-post-stay="" onClick={() => setStay(true)}
          className="px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 font-semibold">Stay</button>
      </span>
    </div>
  );
}
