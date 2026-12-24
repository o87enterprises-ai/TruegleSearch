// THE POST-APOCALYPTIC / PIONEER GUIDE (components/Encyclopedia.jsx) is free to every
// visitor: no sign-in, no game, no gate (owner, 2026-12-24).

export const GUIDE_NAME = 'The Survivor’s Encyclopedia';
/** Any address no page owns lands on the 404 page, which is where Trail lives. */
export const TRAIL_PATH = '/this-does-not-exist';
export const PLAY_URL = `${TRAIL_PATH}?play=1`;
/** The guide's own address — a real page, shareable, and readable offline once unlocked. */
export const GUIDE_PATH = '/guide';
export const GUIDE_URL = GUIDE_PATH;
/** Same key the install popup used, so every script that silences it silences this. */
export const OFFER_DISMISS_KEY = 'truegle_install_dismissed_at';
export const OFFER_REMIND_AFTER_MS = 21 * 24 * 60 * 60 * 1000;

/** What the 404 page was asked to open: ?play=1 starts Trail, ?guide=1 opens the guide. */
export function trailIntent(search) {
  const p = new URLSearchParams(String(search || ''));
  return { play: p.get('play') === '1', guide: p.get('guide') === '1' };
}
