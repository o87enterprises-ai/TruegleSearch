// Truegle on iPhone / iPad.
//
// There is no downloadable iOS app: Apple only allows installs through the App Store (Apple
// Developer Program, $99/yr — outside our $0 budget) and has no APK-style direct download. The
// free route is the web app added to the Home Screen: its own icon, full screen, offline shell.
// So "download" on iOS means "Add to Home Screen" — see components/ui/IosDownload.jsx.
import { isStandalone } from './installPrompt';

export function isIos() {
  try {
    const ua = navigator.userAgent || '';
    // iPadOS 13+ reports itself as a Mac; touch points give it away.
    return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  } catch { return false; }
}

/** Offer the iOS install only to an iPhone/iPad browser that isn't already running the installed app. */
export function showIosLink() {
  try {
    if (!isIos()) return false;
    if (isStandalone()) return false;
    if (window.Capacitor?.isNativePlatform?.()) return false;
    return true;
  } catch { return false; }
}
