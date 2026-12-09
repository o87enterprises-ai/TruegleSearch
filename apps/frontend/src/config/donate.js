// One stable address everywhere (overlay, share text, llms.txt, headers). The Stripe
// Payment Link itself lives only in public/_redirects, so changing it is a one-line edit.
// Absolute on purpose: the Android app's own origin has no /donate redirect.
export const DONATE_URL = 'https://truegle.info/donate';
export const DONATE_LINE = `Support Truegle (ad-free): ${DONATE_URL}`;
