const crypto = require('node:crypto');
const net = require('node:net');

/**
 * Did this request really come through Cloudflare?
 *
 * `cf-connecting-ip`, `true-client-ip`, `cf-verified-bot` and `cf-threat-score` are
 * ordinary request headers. Cloudflare sets them, but nothing stops anyone from
 * sending them to the origin directly (truegle-backend.onrender.com answers on the
 * public internet), and the app used them as rate-limit keys and as a "good bot"
 * pass. Sending a different `CF-Connecting-IP` per request got a fresh bucket every
 * time, and `CF-Verified-Bot: true` skipped the scraper block entirely.
 *
 * They are only believable when the connection itself came from Cloudflare. Render
 * records the address that connected to it (it overwrites a forged X-Forwarded-For;
 * checked against the live origin), so `req.ip` with `trust proxy` = 1 is the
 * Cloudflare edge address for real traffic and the caller's own address for anyone
 * who bypasses Cloudflare. We therefore trust the CF-* headers only when `req.ip`
 * is inside Cloudflare's published ranges.
 *
 * FAILS SAFE. If Cloudflare adds a range that is missing here, requests from it are
 * simply treated as direct: keyed by `req.ip` (a shared edge address) instead of by
 * visitor, which over-limits but cannot be exploited. Nothing is ever trusted by
 * mistake because this list is out of date.
 *
 * Source: https://www.cloudflare.com/ips-v4 and /ips-v6 (API etag 38f79d05…, 2026-12-04).
 * Refresh: `curl https://api.cloudflare.com/client/v4/ips` and compare.
 */
const IPV4 = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22',
  '141.101.64.0/18', '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20',
  '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
  '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
];
const IPV6 = [
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32',
  '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
];

const ranges = new net.BlockList();
for (const cidr of IPV4) { const [a, p] = cidr.split('/'); ranges.addSubnet(a, Number(p), 'ipv4'); }
for (const cidr of IPV6) { const [a, p] = cidr.split('/'); ranges.addSubnet(a, Number(p), 'ipv6'); }

/** True if `ip` (a literal address, IPv4-mapped IPv6 allowed) is a Cloudflare edge address. */
function isCloudflareIp(ip) {
  if (typeof ip !== 'string') return false;
  const addr = ip.trim().replace(/^::ffff:/i, '');
  const family = net.isIP(addr);
  if (!family) return false;
  return ranges.check(addr, family === 4 ? 'ipv4' : 'ipv6');
}

/** True when the connection that reached us came from Cloudflare, so its CF-* headers can be believed. */
function viaCloudflare(req) {
  return !!req && isCloudflareIp(req.ip);
}

/**
 * Origin lock: with ORIGIN_KEY set, only requests carrying it are served, so
 * truegle-backend.onrender.com cannot be used to walk round our Cloudflare zone.
 * A Cloudflare Transform Rule adds X-Origin-Key and X-Client-IP (ip.src). Unset
 * (the default) this does nothing. /api/health stays open for Render's check,
 * and the backup Worker's endpoint because it refuses without CRON_SECRET.
 */
const OPEN_PATHS = new Set(['/api/health', '/api/cron/db-backup']);

function originLock(req, res, next) {
  const key = process.env.ORIGIN_KEY;
  const sent = req.headers['x-origin-key'];
  const client = req.headers['x-client-ip'];
  delete req.headers['x-origin-key'];
  delete req.headers['x-client-ip'];
  if (!key) return next();

  const a = Buffer.from(String(sent || ''));
  const b = Buffer.from(key);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return OPEN_PATHS.has(req.path) ? next() : res.status(403).json({ error: 'Forbidden' });
  }
  // Behind two Cloudflare layers CF-Connecting-IP may be our own edge; the rule's
  // header is the visitor, and getClientIp reads CF-Connecting-IP.
  if (net.isIP(String(client || ''))) req.headers['cf-connecting-ip'] = client;
  return next();
}

module.exports = { isCloudflareIp, viaCloudflare, originLock };
