/**
 * Email footprint — "which services is THIS address registered on?"
 *
 * Runs ON THE USER'S DEVICE, never on our servers: the address goes from the phone
 * straight to each service, so Truegle never sees it, logs it, or stores it. That is
 * also why it works at all — services block datacenter IPs but answer a home or
 * mobile connection (tested 2026-12-06: holehe got usable answers from 38 of 117
 * sites at home; the rest rate-limit or block).
 *
 * Browsers can't do this (the services send no CORS headers), so every probe except
 * Gravatar needs the Android app's native HTTP. In a plain browser only Gravatar runs.
 *
 * A probe is DATA: { id, label, needsNative, build(email, ctx) -> request, parse(res) -> state }.
 * state is 'found' | 'notfound' | 'unknown'. Anything unexpected is 'unknown' — never a
 * guess, because "not found" on a throttled answer would be a lie.
 *
 * Pure functions + an injectable `request` so tests need no network.
 * NOTE: reimplemented from public endpoint behaviour. Do not paste holehe code here
 * (it is GPL-3.0; this repo is MIT).
 */

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;

/** Lower-cased, trimmed address, or null when it isn't one. */
export function normalizeEmail(raw) {
  const e = String(raw ?? '').trim().toLowerCase();
  return e.length <= 254 && EMAIL_RE.test(e) ? e : null;
}

/** SHA-256 hex via WebCrypto (browser, Android WebView and Node 18+). */
export async function sha256Hex(text) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const asJson = (res) => {
  if (res && typeof res.data === 'object' && res.data) return res.data;
  try { return JSON.parse(res?.data); } catch { return null; }
};

export const PROBES = [
  {
    // Public avatar service. Only a SHA-256 hash of the address leaves the device.
    id: 'gravatar',
    label: 'Gravatar',
    needsNative: false,
    verified: true, // 200 for known accounts, 404 for unknown (2026-12-06)
    build: async (email, ctx) => ({
      url: `https://gravatar.com/avatar/${await ctx.sha256(email)}?d=404`,
      method: 'GET',
    }),
    parse: (res) => (res.status === 200 ? 'found' : res.status === 404 ? 'notfound' : 'unknown'),
  },
  {
    // Microsoft sign-in "does this account exist?" step. 0/5/6 = exists, 1 = doesn't.
    id: 'microsoft',
    label: 'Microsoft (Outlook / 365)',
    needsNative: true,
    verified: false, // not-found confirmed; found still to be confirmed on a real account
    build: (email) => ({
      url: 'https://login.microsoftonline.com/common/GetCredentialType',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      data: { Username: email },
    }),
    parse: (res) => {
      const j = asJson(res);
      if (res.status !== 200 || !j) return 'unknown';
      if (j.ThrottleStatus === 1) return 'unknown'; // throttled: result can't be trusted
      if ([0, 5, 6].includes(j.IfExistsResult)) return 'found';
      if (j.IfExistsResult === 1) return 'notfound';
      return 'unknown';
    },
  },
  {
    // Spotify's sign-up form validates the email as you type. 20 = already registered, 1 = free.
    id: 'spotify',
    label: 'Spotify',
    needsNative: true,
    verified: false, // not-found confirmed; found still to be confirmed on a real account
    build: (email) => ({
      url: `https://spclient.wg.spotify.com/signup/public/v1/account?validate=1&email=${encodeURIComponent(email)}`,
      method: 'GET',
    }),
    parse: (res) => {
      const j = asJson(res);
      if (res.status !== 200 || !j) return 'unknown';
      if (j.status === 20 || j.errors?.email === 'already_registered') return 'found';
      if (j.status === 1) return 'notfound';
      return 'unknown';
    },
  },
];

/**
 * Run every applicable probe. Never throws; a failed probe is 'unknown'.
 * @returns {Promise<Array<{id,label,state,verified,skipped?}>>}
 */
export async function runFootprint(rawEmail, { request, native = false, sha256 = sha256Hex, probes = PROBES, timeoutMs = 10000 } = {}) {
  const email = normalizeEmail(rawEmail);
  if (!email) throw new Error('Enter a valid email address.');
  const ctx = { sha256 };

  return Promise.all(probes.map(async (p) => {
    const base = { id: p.id, label: p.label, verified: !!p.verified };
    if (p.needsNative && !native) return { ...base, state: 'unknown', skipped: 'needs-app' };
    try {
      const req = await p.build(email, ctx);
      const res = await Promise.race([
        request(req),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeoutMs)),
      ]);
      return { ...base, state: p.parse(res || {}) };
    } catch {
      return { ...base, state: 'unknown' };
    }
  }));
}

/** True inside the Android app, where native HTTP bypasses CORS. */
export function isNativeApp() {
  try { return !!globalThis.Capacitor?.isNativePlatform?.(); } catch { return false; }
}

/** Transport for the current environment. Native HTTP in the app, plain fetch in a browser. */
export function defaultRequest() {
  const http = globalThis.Capacitor?.Plugins?.CapacitorHttp;
  if (isNativeApp() && http?.request) {
    return (req) => http.request({ ...req, connectTimeout: 8000, readTimeout: 8000 });
  }
  return async (req) => {
    const r = await fetch(req.url, {
      method: req.method || 'GET',
      headers: req.headers,
      body: req.data ? JSON.stringify(req.data) : undefined,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    return { status: r.status, data: await r.text() };
  };
}

// ── Breach history (XposedOrNot, free, no key). Shows which sites leaked this address, which
// is the best free signal for accounts made years ago. The address is sent to XposedOrNot only.
// "Dating" flags are matched on name/domain; deletion help is a Truegle search, never an invented URL.
export const DATING_RE = /match\.com|okcupid|plentyoffish|\bpof\b|tinder|bumble|hinge|badoo|grindr|zoosk|eharmony|ashley|adultfriend|friendfinder|fling|meetme|skout|happn|lovoo|coffeemeetsbagel|christianmingle|jdate|elitesingles|tagged|hornet|scruff|feeld|mingle2|datehookup|fetlife|seeking|silversingles|ourtime|chemistry|spark\.?networks|datingdirect|cupid|lovescout|zoosk|hily|badoo|waplog|loveagain/i;

export const DATING_APPS = ['Tinder', 'Bumble', 'Hinge', 'Match', 'OkCupid', 'Plenty of Fish', 'Badoo', 'Grindr', 'Zoosk', 'eHarmony', 'Coffee Meets Bagel', 'Happn', 'Feeld', 'MeetMe', 'Ashley Madison', 'AdultFriendFinder', 'Facebook Dating', 'Raya', 'The League', 'Her'];

export async function lookupBreaches(rawEmail, { request, timeoutMs = 15000 } = {}) {
  const email = normalizeEmail(rawEmail);
  if (!email) throw new Error('Enter a valid email address.');
  try {
    const res = await Promise.race([
      request({ url: `https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(email)}`, method: 'GET', headers: { Accept: 'application/json' } }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeoutMs)),
    ]);
    const j = asJson(res || {});
    if (!res || res.status !== 200 || !j) return { state: 'unknown', items: [] };
    const list = j.ExposedBreaches?.breaches_details;
    if (!list) return { state: 'none', items: [] }; // service returns nulls when the address is in no breach
    const items = list.map((b) => ({
      name: String(b.breach || ''),
      domain: String(b.domain || ''),
      year: String(b.xposed_date || ''),
      data: String(b.xposed_data || '').split(';').map((s) => s.trim()).filter(Boolean),
      dating: DATING_RE.test(`${b.breach} ${b.domain}`),
    })).sort((a, b) => (b.dating - a.dating) || a.name.localeCompare(b.name));
    return { state: 'found', items };
  } catch {
    return { state: 'unknown', items: [] };
  }
}
