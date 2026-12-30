import { useCallback, useEffect, useRef, useState } from 'react';

/** Should a video start by itself? Not on Data Saver, not with reduced motion. */
export const autoplayOk = () => !navigator.connection?.saveData
  && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Is at least half of card `index` on screen? Counts clipping by a scroll frame. */
export function useOnScreen(index) {
  const nodes = useRef(new Map());
  const [visible, setVisible] = useState(false);
  const watch = useCallback((i, el) => { if (el) nodes.current.set(i, el); else nodes.current.delete(i); }, []);

  useEffect(() => {
    setVisible(false);
    const el = nodes.current.get(index);
    if (!el) return undefined;
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return undefined; }
    const io = new IntersectionObserver(([e]) => {
      // A card taller than the screen can never be half visible; half a screenful counts.
      const need = Math.min(e.boundingClientRect.height, window.innerHeight * 0.7) / 2;
      setVisible(e.isIntersecting && e.intersectionRect.height >= need);
    }, { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] });
    io.observe(el);
    return () => io.disconnect();
  }, [index]);

  return { visible, watch };
}
