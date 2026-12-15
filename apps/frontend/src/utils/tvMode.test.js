import { describe, it, expect } from 'vitest';
import { detectTv, pickNext } from './tvMode';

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
