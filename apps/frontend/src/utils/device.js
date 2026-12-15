// Which kind of device is this? Used by the /get page to put the right install first.
// Pure (everything is passed in) so it can be tested without a browser.
import { detectTv } from './tvMode';

/**
 * @returns {'tv'|'android'|'ios'|'windows'|'mac'|'linux'|'chromeos'|'other'}
 * TV beats phone: a Fire Stick's browser also says "Android". iPadOS says "Mac", so touch points tell them apart.
 */
export function detectDevice({ ua = '', platform = '', touchPoints = 0, search = '', stored = null, anyPointerNone = false } = {}) {
  if (/iPhone|iPad|iPod/.test(ua) || (platform === 'MacIntel' && touchPoints > 1)) return 'ios';
  if (detectTv({ ua, search, stored, anyPointerNone })) return 'tv';
  if (/Android/i.test(ua)) return 'android';
  if (/CrOS/.test(ua)) return 'chromeos';
  if (/Windows/i.test(ua) || /^Win/i.test(platform)) return 'windows';
  if (/Macintosh|Mac OS X/i.test(ua) || /^Mac/i.test(platform)) return 'mac';
  if (/Linux|X11/i.test(ua)) return 'linux';
  return 'other';
}

/** Read the live browser. */
export function currentDevice() {
  if (typeof navigator === 'undefined') return 'other';
  let stored = null;
  try { stored = localStorage.getItem('truegle_tv'); } catch { /* storage blocked */ }
  return detectDevice({
    ua: navigator.userAgent || '',
    platform: navigator.platform || '',
    touchPoints: navigator.maxTouchPoints || 0,
    search: window.location.search,
    stored,
    anyPointerNone: !!window.matchMedia?.('(any-pointer: none)').matches,
  });
}
