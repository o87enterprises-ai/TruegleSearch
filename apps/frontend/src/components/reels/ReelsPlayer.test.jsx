import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import ReelsPlayer from './ReelsPlayer';

// Owner, 2026-12-13: a TAP on a reel lifts the swipe layer for 3 s so the
// player underneath can be used; after that, swiping works again.
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const reel = { src: 'https://www.youtube.com/embed/abc', title: 't', channel: 'c', url: 'https://youtu.be/abc' };
let host; let root;
const layer = () => host.querySelector('[data-reel-swipe-layer]');
const ptr = (el, type, x, y) => act(() => {
  el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
});
const tap = (el) => { ptr(el, 'pointerdown', 100, 300); ptr(el, 'pointerup', 101, 301); };
const swipeUp = (el) => { ptr(el, 'pointerdown', 100, 400); ptr(el, 'pointerup', 100, 200); };

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  // framer-motion keeps a frame loop alive; drain it before jsdom goes away.
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('ReelsPlayer tap-through', () => {
  it('swipes while the layer is closed, tap lifts it, 3 s later swiping returns', () => {
    const onNext = vi.fn();
    act(() => root.render(<ReelsPlayer reel={reel} onNext={onNext} onPrev={() => {}} hasPrev />));

    expect(layer().dataset.reelSwipeLayer).toBe('closed');
    swipeUp(layer());
    expect(onNext).toHaveBeenCalledTimes(1);          // swipe still works

    tap(layer());
    expect(onNext).toHaveBeenCalledTimes(1);          // a tap is not a swipe
    expect(layer().dataset.reelSwipeLayer).toBe('open');
    expect(layer().style.pointerEvents).toBe('none'); // touches now reach the player
    expect(host.querySelector('[data-reel-through]')).not.toBeNull();

    act(() => { vi.advanceTimersByTime(2900); });
    expect(layer().dataset.reelSwipeLayer).toBe('open');
    act(() => { vi.advanceTimersByTime(200); });
    expect(layer().dataset.reelSwipeLayer).toBe('closed');
    expect(layer().style.pointerEvents).toBe('');

    swipeUp(layer());
    expect(onNext).toHaveBeenCalledTimes(2);          // swiping is back
  });

  it('a blur that is not the player does not extend the 3 s window', () => {
    act(() => root.render(<ReelsPlayer reel={reel} onNext={() => {}} onPrev={() => {}} />));
    tap(layer());
    act(() => { vi.advanceTimersByTime(2000); });
    act(() => { window.dispatchEvent(new Event('blur')); }); // focus not in iframe → no restart
    expect(layer().dataset.reelSwipeLayer).toBe('open');
    act(() => { vi.advanceTimersByTime(1100); });
    expect(layer().dataset.reelSwipeLayer).toBe('closed');
  });
});
