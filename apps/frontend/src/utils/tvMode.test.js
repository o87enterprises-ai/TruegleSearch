import { describe, it, expect, vi } from 'vitest';
import { detectTv, pickNext, pickNearest, backAction, pushRow } from './tvMode';

const box = (left, top, w = 100, h = 50) => ({ left, top, right: left + w, bottom: top + h });

describe('detectTv', () => {
  const FIRE = 'Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7233) AppleWebKit/537.36 Chrome/110 Mobile Safari/537.36';
  const PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
  const LAPTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36';

  it('recognises Fire TV, Android TV and smart-TV user agents', () => {
    expect(detectTv({ ua: FIRE })).toBe(true);
    expect(detectTv({ ua: 'Mozilla/5.0 (Linux; Android 11; BRAVIA 4K GB) Chrome/100' })).toBe(true);
    expect(detectTv({ ua: 'Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) Chrome/76' })).toBe(true);
    expect(detectTv({ ua: 'Mozilla/5.0 (Web0S; Linux/SmartTV) Chrome/79' })).toBe(true);
  });

  it('leaves phones, tablets and laptops alone', () => {
    expect(detectTv({ ua: PHONE })).toBe(false);
    expect(detectTv({ ua: LAPTOP })).toBe(false);
    expect(detectTv({ ua: PHONE, anyPointerNone: false })).toBe(false);
  });

  it('treats an Android device with no pointing device as a remote-driven TV, but not a laptop', () => {
    expect(detectTv({ ua: PHONE, anyPointerNone: true })).toBe(true);
    expect(detectTv({ ua: LAPTOP, anyPointerNone: true })).toBe(false);
  });

  it('lets ?tv=1 / ?tv=0 and the remembered choice override', () => {
    expect(detectTv({ ua: LAPTOP, search: '?tv=1' })).toBe(true);
    expect(detectTv({ ua: FIRE, search: '?tv=0' })).toBe(false);
    expect(detectTv({ ua: LAPTOP, stored: '1' })).toBe(true);
    expect(detectTv({ ua: LAPTOP, stored: '1', search: '?tv=0' })).toBe(false);
  });
});

describe('pickNext', () => {
  // a 3-column grid, plus a wide bar underneath
  const rects = [
    box(0, 0), box(150, 0), box(300, 0),
    box(0, 100), box(150, 100), box(300, 100),
    box(0, 200, 400, 40),
  ];

  it('moves to the neighbour in each direction', () => {
    expect(pickNext(rects[4], 'right', rects)).toBe(5);
    expect(pickNext(rects[4], 'left', rects)).toBe(3);
    expect(pickNext(rects[4], 'up', rects)).toBe(1);
    expect(pickNext(rects[4], 'down', rects)).toBe(6);
  });

  it('prefers the item in line over a nearer one off to the side', () => {
    const from = box(0, 0, 100, 50);
    const inLine = box(400, 0, 100, 50);       // 400 away, same row
    const offAxis = box(120, 180, 100, 50);    // closer in x, but a row below
    expect(pickNext(from, 'right', [offAxis, inLine])).toBe(1);
  });

  it('returns -1 when nothing lies that way', () => {
    expect(pickNext(rects[0], 'left', rects)).toBe(-1);
    expect(pickNext(rects[0], 'up', rects)).toBe(-1);
    expect(pickNext(rects[6], 'down', rects)).toBe(-1);
  });

  it('never picks something level with or behind where it is', () => {
    expect(pickNext(rects[1], 'down', [rects[1]])).toBe(-1);
  });
});

// The landing page's real layout (960x540 screen, measured): the mode pill sits left of centre, the
// search bar's "Safe" toggle sits at the right, and the big logo is straight above "Safe". Going up from
// "Safe" the pill is the nearest control, but sideways drift used to hand the move to the logo.
describe('pickNext with a data-tv-stop (pull) target', () => {
  const safe = { left: 661, top: 590, right: 714, bottom: 617 };
  const logo = { left: 256, top: 54, right: 704, bottom: 502 };
  const pill = { left: 412, top: 532, right: 548, bottom: 569 };

  it('without the flag the big logo above steals the move (the bug)', () => {
    expect(pickNext(safe, 'up', [logo, pill])).toBe(0);
  });

  it('with the flag the pill is reached going up', () => {
    expect(pickNext(safe, 'up', [logo, { ...pill, pull: true }])).toBe(1);
  });

  it('still respects direction: a flagged control behind is never picked', () => {
    expect(pickNext(safe, 'down', [{ ...pill, pull: true }])).toBe(-1);
  });
});

describe('pull applies to up/down only', () => {
  it('a flagged control is not "in line" for a left/right move', () => {
    const from = { left: 760, top: 1205, right: 860, bottom: 1237 };
    const tab = { left: 224, top: 1205, right: 296, bottom: 1237 };
    const pill = { left: 412, top: 532, right: 548, bottom: 569, pull: true };
    expect(pickNext(from, 'left', [pill, tab])).toBe(1);
  });
});

describe('pickNext prefers the same row or column', () => {
  // The landing feed header (measured): tabs and the Viral toggle share a row; "Open full feed" is one row up.
  const viral = { left: 760, top: 1205, right: 860, bottom: 1237 };
  const openFull = { left: 700, top: 1170, right: 800, bottom: 1190 };
  const newsTab = { left: 224, top: 1205, right: 296, bottom: 1237 };

  it('Left goes to the far tab in its own row, not the nearer link one row up', () => {
    expect(pickNext(viral, 'left', [openFull, newsTab])).toBe(1);
  });

  it('falls back to the weighted score when nothing is in line', () => {
    const diag = { left: 700, top: 1300, right: 800, bottom: 1330 };
    expect(pickNext(viral, 'left', [diag])).toBe(0);
  });
});

describe('pickNearest', () => {
  const rects = [box(0, 0), box(300, 0), box(0, 300)];
  it('returns the control whose centre is closest to the point', () => {
    expect(pickNearest({ x: 340, y: 20 }, rects)).toBe(1);
    expect(pickNearest({ x: 20, y: 280 }, rects)).toBe(2);
  });
  it('returns -1 when there is nothing to choose from', () => {
    expect(pickNearest({ x: 0, y: 0 }, [])).toBe(-1);
  });
});

describe('backAction (what one press of Back does on the landing page)', () => {
  it('closes an open dialog before anything else', () => {
    expect(backAction({ modalOpen: true, insideRegion: true, scrollY: 900 })).toBe('close-dialog');
  });

  it('steps out of the feed to the feed itself', () => {
    expect(backAction({ insideRegion: true, focusAway: true, scrollY: 900 })).toBe('to-region');
  });

  it('backs out to the mode pill when scrolled down or on some other control', () => {
    expect(backAction({ scrollY: 900, focusAway: true })).toBe('to-top');
    expect(backAction({ scrollY: 0, focusAway: true })).toBe('to-top');      // on the search box, say
    expect(backAction({ scrollY: 300 })).toBe('to-top');                      // scrolled, nothing focused
  });

  it('only warns about exiting once it is back at the pill (or nothing is going on)', () => {
    expect(backAction({ onPill: true, focusAway: true, scrollY: 29 })).toBe('warn-exit');
    expect(backAction({ scrollY: 0 })).toBe('warn-exit');                     // freshly opened, nothing focused
  });

  it('every press moves toward exit: no state loops forever', () => {
    // from deep in the feed: region -> pill -> warn
    const steps = [
      { insideRegion: true, focusAway: true, scrollY: 1500 },
      { focusAway: true, scrollY: 1500 },
      { onPill: true, focusAway: true, scrollY: 29 },
    ];
    expect(steps.map(backAction)).toEqual(['to-region', 'to-top', 'warn-exit']);
  });
});

describe('pushRow (arrow pointer over a sideways row)', () => {
  // jsdom has no layout: fake a 300px-wide row holding 900px of chips, from x=100 to x=400.
  const makeRow = ({ scrollLeft = 0, overflowX = 'auto' } = {}) => {
    const row = document.createElement('div');
    row.style.overflowX = overflowX;
    const chip = row.appendChild(document.createElement('button'));
    document.body.appendChild(row);
    Object.defineProperties(row, {
      scrollWidth: { value: 900 }, clientWidth: { value: 300 }, scrollLeft: { value: scrollLeft },
    });
    row.getBoundingClientRect = () => ({ left: 100, right: 400, top: 0, bottom: 40 });
    row.scrollBy = vi.fn();
    return { row, chip };
  };

  it('scrolls the row when the pointer nears the edge it is pushing towards', () => {
    const { row, chip } = makeRow();
    expect(pushRow(chip, 380, 'right')).toBe(true);
    expect(row.scrollBy).toHaveBeenCalledWith({ left: 120, behavior: 'smooth' });
    const scrolled = makeRow({ scrollLeft: 200 });
    expect(pushRow(scrolled.chip, 120, 'left')).toBe(true);
    expect(scrolled.row.scrollBy).toHaveBeenCalledWith({ left: -120, behavior: 'smooth' });
  });

  it('lets the pointer move when away from the edge, at the end of the row, or not on a row', () => {
    expect(pushRow(makeRow().chip, 200, 'right')).toBe(false);
    expect(pushRow(makeRow().chip, 120, 'left')).toBe(false);                    // already at the start
    expect(pushRow(makeRow({ scrollLeft: 600 }).chip, 380, 'right')).toBe(false); // already at the end
    expect(pushRow(makeRow({ overflowX: 'hidden' }).chip, 380, 'right')).toBe(false);
    expect(pushRow(null, 380, 'right')).toBe(false);
  });
});
