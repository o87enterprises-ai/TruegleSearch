import { describe, test, expect } from 'vitest';
import { detectDevice } from './device';

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
  pixel: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36',
  firestick: 'Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7233) AppleWebKit/537.36 Silk/120.0 like Chrome/120.0 Safari/537.36',
  androidtv: 'Mozilla/5.0 (Linux; Android 11; BRAVIA 4K UR3 Build/RTT) Chrome/110.0 Safari/537.36',
  win: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/126.0 Safari/537.36',
  cros: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) Chrome/126.0 Safari/537.36',
};

describe('detectDevice', () => {
  test('phones, tablets and TVs', () => {
    expect(detectDevice({ ua: UA.iphone })).toBe('ios');
    expect(detectDevice({ ua: UA.pixel })).toBe('android');
    expect(detectDevice({ ua: UA.firestick })).toBe('tv');           // also says Android, but TV wins
    expect(detectDevice({ ua: UA.androidtv })).toBe('tv');
  });
  test('an iPad that calls itself a Mac is iOS; a real Mac is a Mac', () => {
    expect(detectDevice({ ua: UA.mac, platform: 'MacIntel', touchPoints: 5 })).toBe('ios');
    expect(detectDevice({ ua: UA.mac, platform: 'MacIntel', touchPoints: 0 })).toBe('mac');
  });
  test('computers', () => {
    expect(detectDevice({ ua: UA.win, platform: 'Win32' })).toBe('windows');
    expect(detectDevice({ ua: UA.linux })).toBe('linux');
    expect(detectDevice({ ua: UA.cros })).toBe('chromeos');         // CrOS also says Linux/X11
  });
  test('?tv=1 forces TV, and an unknown agent is "other"', () => {
    expect(detectDevice({ ua: UA.win, search: '?tv=1' })).toBe('tv');
    expect(detectDevice({ ua: '' })).toBe('other');
  });
});
