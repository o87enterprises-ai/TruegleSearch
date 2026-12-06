// Unit test for the email-footprint probes. No network: `request` is a stub.
import assert from 'node:assert/strict';
import { normalizeEmail, runFootprint, PROBES, sha256Hex } from '../src/utils/emailFootprint.js';

const by = (rows, id) => rows.find((r) => r.id === id);
const fake = (map) => async (req) => {
  for (const [needle, res] of Object.entries(map)) if (req.url.includes(needle)) return typeof res === 'function' ? res(req) : res;
  throw new Error('no stub for ' + req.url);
};

// ── normalizeEmail ──
assert.equal(normalizeEmail('  Me@Example.COM '), 'me@example.com');
for (const bad of ['', 'nope', 'a@b', 'a b@c.com', null, undefined, 'x'.repeat(300) + '@a.com']) assert.equal(normalizeEmail(bad), null, String(bad));

// ── sha256 known vector ──
assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');

const ok = (data, status = 200) => ({ status, data });

// ── found / not found / unknown for each probe ──
let rows = await runFootprint('me@example.com', {
  native: true,
  request: fake({
    'gravatar.com': ok('', 200),
    'GetCredentialType': ok({ IfExistsResult: 0, ThrottleStatus: 0 }),
    'spotify.com': ok({ status: 20, errors: { email: 'already_registered' } }),
  }),
});
assert.deepEqual(rows.map((r) => r.state), ['found', 'found', 'found']);

rows = await runFootprint('me@example.com', {
  native: true,
  request: fake({
    'gravatar.com': ok('', 404),
    'GetCredentialType': ok({ IfExistsResult: 1, ThrottleStatus: 0 }),
    'spotify.com': ok({ status: 1 }),
  }),
});
assert.deepEqual(rows.map((r) => r.state), ['notfound', 'notfound', 'notfound']);

// Throttled Microsoft must NOT be reported as "not found".
rows = await runFootprint('me@example.com', {
  native: true,
  request: fake({ 'gravatar.com': ok('', 404), 'GetCredentialType': ok({ IfExistsResult: 0, ThrottleStatus: 1 }), 'spotify.com': ok({ status: 1 }) }),
});
assert.equal(by(rows, 'microsoft').state, 'unknown');

// JSON that arrives as a string (browser fetch path) parses too.
rows = await runFootprint('me@example.com', {
  native: true,
  request: fake({ 'gravatar.com': ok('', 404), 'GetCredentialType': ok(JSON.stringify({ IfExistsResult: 5 })), 'spotify.com': ok('not json') }),
});
assert.equal(by(rows, 'microsoft').state, 'found');
assert.equal(by(rows, 'spotify').state, 'unknown');

// Errors and timeouts become 'unknown', never a throw, never a wrong answer.
rows = await runFootprint('me@example.com', {
  native: true,
  timeoutMs: 30,
  request: fake({ 'gravatar.com': () => { throw new Error('boom'); }, 'GetCredentialType': () => new Promise(() => {}), 'spotify.com': ok({ status: 500 }, 503) }),
});
assert.deepEqual(rows.map((r) => r.state), ['unknown', 'unknown', 'unknown']);

// In a plain browser, native-only probes are skipped and never called.
const called = [];
rows = await runFootprint('me@example.com', { native: false, request: async (r) => { called.push(r.url); return ok('', 404); } });
assert.equal(called.length, 1);
assert.match(called[0], /^https:\/\/gravatar\.com\/avatar\/[0-9a-f]{64}\?d=404$/);
assert.equal(by(rows, 'microsoft').skipped, 'needs-app');

// Privacy: the Gravatar request carries only a hash, never the address.
assert.ok(!called[0].includes('example.com') && !called[0].includes('me@'));

// Bad input throws before any request.
await assert.rejects(() => runFootprint('nope', { request: async () => { throw new Error('should not run'); } }), /valid email/);

// Every probe has the shape the UI relies on.
for (const p of PROBES) {
  assert.equal(typeof p.id, 'string'); assert.equal(typeof p.label, 'string');
  assert.equal(typeof p.build, 'function'); assert.equal(typeof p.parse, 'function');
}

// ── breach lookup ──
import { lookupBreaches } from '../src/utils/emailFootprint.js';
const bj = (list) => ok({ ExposedBreaches: list ? { breaches_details: list } : null });
let b = await lookupBreaches('me@example.com', { request: fake({ 'xposedornot.com': bj([
  { breach: 'Zed', domain: 'zed.com', xposed_date: '2019', xposed_data: 'Email addresses;Passwords;' },
  { breach: 'OkCupid', domain: 'okcupid.com', xposed_date: '2016', xposed_data: 'Email addresses' },
]) }) });
assert.equal(b.state, 'found');
assert.equal(b.items[0].name, 'OkCupid'); assert.equal(b.items[0].dating, true);
assert.deepEqual(b.items[1].data, ['Email addresses', 'Passwords']);
b = await lookupBreaches('me@example.com', { request: fake({ 'xposedornot.com': bj(null) }) });
assert.equal(b.state, 'none');
b = await lookupBreaches('me@example.com', { request: fake({ 'xposedornot.com': ok('', 500) }) });
assert.equal(b.state, 'unknown');
b = await lookupBreaches('me@example.com', { request: async () => { throw new Error('net'); } });
assert.equal(b.state, 'unknown');
await assert.rejects(() => lookupBreaches('bad', { request: fake({}) }));
console.log('breach lookup: ok');
console.log('email-footprint: all checks passed');

