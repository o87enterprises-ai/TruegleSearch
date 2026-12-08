import { describe, it, expect } from 'vitest';
import { magneticHeading, trueHeading, cardinal } from './heading';

describe('compass heading', () => {
  it('reads iOS and absolute Android events, with screen rotation', () => {
    expect(magneticHeading({ webkitCompassHeading: 90 })).toBe(90);
    expect(magneticHeading({ absolute: true, alpha: 90 })).toBe(270);
    expect(magneticHeading({ absolute: true, alpha: 0 }, 90)).toBe(90);
  });

  it('rejects a relative alpha, which is not a compass', () => {
    expect(magneticHeading({ absolute: false, alpha: 90 })).toBeNull();
    expect(magneticHeading({ absolute: true, alpha: null })).toBeNull();
  });

  it('adds east declination and wraps past north', () => {
    expect(trueHeading(355, 10)).toBe(5);
    expect(trueHeading(5, -10)).toBe(355);
    expect(cardinal(359)).toBe('N');
    expect(cardinal(225)).toBe('SW');
  });
});
