/**
 * Cloudflare's CF-* headers are only believable when the connection came from
 * Cloudflare. The origin is also reachable directly, so before this the headers were
 * a way to dodge rate limits and the scraper block:
 *   - a fresh `CF-Connecting-IP` per request = a fresh rate-limit bucket every time
 *     (search 30/min, suspicious 5/min, and the sign-in email cap of 10/hour)
 *   - `CF-Verified-Bot: true` = skipped blockBadBots and the suspicious throttle
 *
 * These pin both halves: forged headers from outside Cloudflare are ignored, and real
 * Cloudflare traffic still resolves to the visitor — if that half broke, every visitor
 * behind one edge would share a single rate-limit bucket.
 */
const { isCloudflareIp, viaCloudflare } = require('../middleware/cloudflare');
const { classify, blockBadBots, getClientIp } = require('../middleware/botDetection');

const CF_EDGE = '162.158.10.20'; // inside 162.158.0.0/15
const ATTACKER = '198.51.100.9';

const reqFrom = (ip, headers = {}) => ({
  ip,
  headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])),
});

const runBlock = (req) => {
  let status = null; let passed = false;
  const res = { status(c) { status = c; return this; }, json() { return this; } };
  blockBadBots(req, res, () => { passed = true; });
  return { passed, status };
};

describe('isCloudflareIp', () => {
  it('recognises edge addresses, v4 and v6, and v4-mapped v6', () => {
    expect(isCloudflareIp('104.16.0.1')).toBe(true);
    expect(isCloudflareIp('173.245.48.5')).toBe(true);
    expect(isCloudflareIp('2606:4700:4700::1111')).toBe(true);
    expect(isCloudflareIp('::ffff:162.158.10.20')).toBe(true);
  });

  it('rejects everything else, including junk', () => {
    expect(isCloudflareIp('198.51.100.9')).toBe(false);
    expect(isCloudflareIp('127.0.0.1')).toBe(false);
    expect(isCloudflareIp('2001:db8::1')).toBe(false);
    expect(isCloudflareIp('104.15.255.255')).toBe(false); // just below 104.16.0.0/13
    expect(isCloudflareIp('')).toBe(false);
    expect(isCloudflareIp(undefined)).toBe(false);
    expect(isCloudflareIp('not-an-ip')).toBe(false);
    expect(viaCloudflare(undefined)).toBe(false);
  });
});

describe('getClientIp', () => {
  it('ignores a forged CF-Connecting-IP / True-Client-IP from a direct caller', () => {
    const req = reqFrom(ATTACKER, { 'CF-Connecting-IP': '203.0.113.1', 'True-Client-IP': '203.0.113.2' });
    expect(getClientIp(req)).toBe(ATTACKER);
  });

  it('gives each rotated forged value the SAME bucket key (no fresh bucket per request)', () => {
    const keys = new Set();
    for (let i = 1; i <= 25; i++) keys.add(getClientIp(reqFrom(ATTACKER, { 'cf-connecting-ip': `203.0.113.${i}` })));
    expect([...keys]).toEqual([ATTACKER]);
  });

  it('still resolves the real visitor when the request came through Cloudflare', () => {
    const req = reqFrom(CF_EDGE, { 'cf-connecting-ip': '203.0.113.50' });
    expect(getClientIp(req)).toBe('203.0.113.50');
  });

  it('falls back to the Cloudflare edge address when the header is junk', () => {
    expect(getClientIp(reqFrom(CF_EDGE, { 'cf-connecting-ip': 'x'.repeat(40) }))).toBe(CF_EDGE);
    expect(getClientIp(reqFrom(CF_EDGE, { 'cf-connecting-ip': '1.2.3.4, 5.6.7.8' }))).toBe(CF_EDGE);
  });

  it('prefers CF-Connecting-IP over True-Client-IP, as before, behind Cloudflare', () => {
    const req = reqFrom(CF_EDGE, { 'cf-connecting-ip': '203.0.113.50', 'true-client-ip': '203.0.113.60' });
    expect(getClientIp(req)).toBe('203.0.113.50');
  });
});

describe('CF-Verified-Bot', () => {
  const curl = { 'User-Agent': 'curl/8.7.1', 'cf-verified-bot': 'true' };

  it('does NOT let a direct caller skip the scraper block', () => {
    const req = reqFrom(ATTACKER, curl);
    req.botInfo = classify(req);
    expect(req.botInfo.isGoodBot).toBe(false);
    expect(req.botInfo.isBadBot).toBe(true);
    expect(runBlock(req).status).toBe(403);
  });

  it('does NOT let a direct caller dodge the suspicious-client throttle', () => {
    const req = reqFrom(ATTACKER, { 'User-Agent': '', 'cf-verified-bot': 'true' });
    expect(classify(req).suspicious).toBe(true);
  });

  it('is still honoured when the request genuinely came through Cloudflare', () => {
    const req = reqFrom(CF_EDGE, curl);
    req.botInfo = classify(req);
    expect(req.botInfo.isGoodBot).toBe(true);
    expect(runBlock(req).passed).toBe(true);
  });
});

describe('CF-Threat-Score', () => {
  it('is read only from real Cloudflare traffic', () => {
    const headers = { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en', 'cf-threat-score': '90' };
    expect(classify(reqFrom(ATTACKER, headers)).score).toBe(0);
    expect(classify(reqFrom(CF_EDGE, headers)).score).toBe(90);
  });
});
