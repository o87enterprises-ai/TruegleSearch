/**
 * Email footprint: which accounts exist for THIS address, so its owner can delete them.
 *
 * Gravatar and breach history are asked straight from the user's device. The account scan
 * goes through our backend to the lookup service (POST, so the address is never in a URL
 * or access log) and only works while that service is online.
 * Anything unexpected is 'unknown', never a guess.
 *
 * Pure functions + injectable `request` / `post` so tests need no network.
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

const withTimeout = (promise, ms) => Promise.race([
  promise,
  new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)),
]);

/** Public avatar profile. Only a SHA-256 hash of the address leaves the device. */
export async function checkGravatar(rawEmail, { request, sha256 = sha256Hex, timeoutMs = 10000 } = {}) {
  const email = normalizeEmail(rawEmail);
  if (!email) throw new Error('Enter a valid email address.');
  try {
    const res = await withTimeout(request({ url: `https://gravatar.com/avatar/${await sha256(email)}?d=404`, method: 'GET' }), timeoutMs);
    return res.status === 200 ? 'found' : res.status === 404 ? 'notfound' : 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Account scan through the backend. state: 'ok' | 'offline' | 'busy' | 'unknown'.
 * `answered` sites gave a real answer; `blocked` ones refused or throttled.
 */
export async function scanAccounts(rawEmail, { post, timeoutMs = 45000 } = {}) {
  const email = normalizeEmail(rawEmail);
  if (!email) throw new Error('Enter a valid email address.');
  const empty = { found: [], answered: 0, blocked: 0, partial: false };
  try {
    const res = await withTimeout(post({ email }), timeoutMs);
    if (res.status === 429) return { ...empty, state: 'busy' };
    const data = res.data?.data;
    if (res.status !== 200 || !data) return { ...empty, state: 'unknown' };
    const h = data.holehe;
    if (!h?.ok) return { ...empty, state: 'offline' };
    const blocked = h.blocked || 0;
    const found = [...new Set((h.found || []).map((f) => f.site).filter(Boolean))]
      .map((name) => ({ name, dating: DATING_RE.test(name) }))
      .sort((a, b) => (b.dating - a.dating) || a.name.localeCompare(b.name));
    const blockedSites = (h.blockedSites || []).map((n) => String(n)).filter(Boolean);
    return { state: 'ok', found, answered: Math.max(0, (h.checked || 0) - blocked), blocked, blockedSites, partial: !!h.partial };
  } catch {
    return { ...empty, state: 'unknown' };
  }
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

// Big sites no email probe can check (they don't reveal accounts by email), so the card lists them for a manual look.
export const BIG_SITES = ['Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'X (Twitter)', 'Snapchat', 'Reddit', 'Pinterest', 'WhatsApp', 'Telegram', 'Amazon', 'PayPal'];

export const DATING_APPS = ['Tinder', 'Bumble', 'Hinge', 'Match', 'OkCupid', 'Plenty of Fish', 'Badoo', 'Grindr', 'Zoosk', 'eHarmony', 'Coffee Meets Bagel', 'Happn', 'Feeld', 'MeetMe', 'Ashley Madison', 'AdultFriendFinder', 'Facebook Dating', 'Raya', 'The League', 'Her'];

export async function lookupBreaches(rawEmail, { request, timeoutMs = 15000 } = {}) {
  const email = normalizeEmail(rawEmail);
  if (!email) throw new Error('Enter a valid email address.');
  try {
    const res = await withTimeout(request({ url: `https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(email)}`, method: 'GET', headers: { Accept: 'application/json' } }), timeoutMs);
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
