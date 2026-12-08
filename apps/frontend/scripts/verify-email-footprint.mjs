// Unit test for the email footprint. No network: `request` and `post` are stubs.
import assert from 'node:assert/strict';
import { normalizeEmail, checkGravatar, scanAccounts, sha256Hex } from '../src/utils/emailFootprint.js';

const fake = (map) => async (req) => {
  for (const [needle, res] of Object.entries(map)) if (req.url.includes(needle)) return res;
  throw new Error('no stub for ' + req.url);
};
const ok = (data, status = 200) => ({ status, data });

// ── normalizeEmail ──
assert.equal(normalizeEmail('  Me@Example.COM '), 'me@example.com');
for (const bad of ['', 'nope', 'a@b', 'a b@c.com', null, undefined, 'x'.repeat(300) + '@a.com']) assert.equal(normalizeEmail(bad), null, String(bad));
assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');

// ── gravatar: only a hash leaves the device ──
const called = [];
assert.equal(await checkGravatar('me@example.com', { request: async (r) => { called.push(r.url); return ok(''); } }), 'found');
assert.match(called[0], /^https:\/\/gravatar\.com\/avatar\/[0-9a-f]{64}\?d=404$/);
assert.equal(await checkGravatar('me@example.com', { request: async () => ok('', 404) }), 'notfound');
assert.equal(await checkGravatar('me@example.com', { request: async () => { throw new Error('net'); } }), 'unknown');

// ── account scan ──
const scan = (res) => scanAccounts('me@example.com', { post: async () => res });
const s = await scan(ok({ data: { holehe: { ok: true, checked: 113, blocked: 70, found: [{ site: 'zed' }, { site: 'okcupid' }, { site: 'zed' }] } } }));
assert.equal(s.state, 'ok');
assert.deepEqual(s.found, [{ name: 'okcupid', dating: true }, { name: 'zed', dating: false }]);
assert.equal(s.answered, 43); assert.equal(s.blocked, 70);
assert.equal((await scan(ok({ data: { holehe: null } }))).state, 'offline');
assert.equal((await scan(ok(null, 429))).state, 'busy');
assert.equal((await scan(ok(null, 502))).state, 'unknown');
assert.equal((await scanAccounts('me@example.com', { timeoutMs: 30, post: () => new Promise(() => {}) })).state, 'unknown');
await assert.rejects(() => scanAccounts('nope', { post: async () => { throw new Error('should not run'); } }), /valid email/);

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

