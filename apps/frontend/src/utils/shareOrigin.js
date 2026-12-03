// Origin to put in links people SHARE. The Android APK serves the app from
// https://localhost (Capacitor androidScheme=https), which only resolves on the
// sender's own device — a link built from it is dead for everyone else.
export const PUBLIC_ORIGIN = 'https://truegle.info';

export function shareOrigin() {
  if (typeof window === 'undefined') return PUBLIC_ORIGIN;
  const { origin, hostname } = window.location;
  if (window.Capacitor?.isNativePlatform?.()) return PUBLIC_ORIGIN;
  if (hostname === 'localhost' && window.location.protocol === 'https:') return PUBLIC_ORIGIN; // APK webview
  return origin; // website, previews, and http://localhost dev keep their own origin
}
