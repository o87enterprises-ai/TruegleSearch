// TikTok will not run its player under https://localhost, which is the Android
// app's own origin (Unable to load player, error 2001 — see
// public/embed/tiktok/relay.js). In the app the frame is truegle.info's relay page,
// and the player talks to THAT window instead of to TikTok's directly. On the
// website nothing changes.
import { PUBLIC_ORIGIN } from './shareOrigin';

const TIKTOK_ORIGIN = 'https://www.tiktok.com';

/** True where the page is the Android app (a WebView on https://localhost). */
export function tiktokNeedsRelay() {
  if (typeof window === 'undefined') return false;
  try {
    if (window.Capacitor?.isNativePlatform?.()) return true;
  } catch { /* no Capacitor */ }
  return window.location.hostname === 'localhost' && window.location.protocol === 'https:';
}

/** The origin of the window the player talks to, and hears from, for a TikTok frame. */
export const tiktokFrameOrigin = () => (tiktokNeedsRelay() ? PUBLIC_ORIGIN : TIKTOK_ORIGIN);

/** The frame address for a TikTok clip in the app: the relay, holding the player or the card. */
export function tiktokRelaySrc(src, card) {
  const id = /tiktok\.com\/(?:player\/v1|embed\/v2)\/(\d+)/i.exec(src || '')?.[1];
  return id ? `${PUBLIC_ORIGIN}/embed/tiktok/?id=${id}${card ? '&card=1' : ''}` : src;
}
