const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../db/connection', () => ({ query: jest.fn().mockResolvedValue({ rows: [] }) }));

const config = require('../config/env');
const { query } = require('../db/connection');
const { rateLimitSearch, authLimiter } = require('../middleware/rateLimit');

// req.ip stands for a Cloudflare edge shared by many visitors.
const EDGE = '172.64.0.1';
const app = (limiter, status) => {
  const a = express();
  a.set('trust proxy', 1);
  a.post('/x', limiter, (req, res) => res.status(status).end());
  a.post('/y', limiter, (req, res) => res.status(status).end());
  return a;
};
const hit = (a, visitor, path = '/x') =>
  request(a).post(path).set('X-Forwarded-For', EDGE).set('CF-Connecting-IP', visitor);

test('one visitor using up the sign-in limit does not block another behind the same edge', async () => {
  const a = app(authLimiter, 401);
  for (let i = 0; i < 5; i += 1) await hit(a, '203.0.113.5');
  expect((await hit(a, '203.0.113.5')).status).toBe(429);
  expect((await hit(a, '203.0.113.6')).status).toBe(401);
});

test('quota routes are capped per visitor and per route', async () => {
  const a = app(rateLimitSearch, 200);
  for (let i = 0; i < 30; i += 1) expect((await hit(a, '198.51.100.7')).status).toBe(200);
  expect((await hit(a, '198.51.100.7')).status).toBe(429);
  expect((await hit(a, '198.51.100.7', '/y')).status).toBe(200);
});

test('sign-out records only tokens this server signed, and survives a restart', async () => {
  const sign = (secret) => jwt.sign({ userId: 1 }, secret, { algorithm: 'HS256', expiresIn: '1d' });
  const real = sign(config.jwtSecret);
  const forged = sign('not-the-secret');
  const list = require('../services/tokenDenylist');
  const inserts = () => query.mock.calls.filter(([sql]) => sql.startsWith('INSERT'));

  await list.add(forged);
  expect(await list.isRevoked(forged)).toBe(false);
  expect(inserts()).toHaveLength(0);

  await list.add(real);
  expect(await list.isRevoked(real)).toBe(true);
  const [, [tokenHash]] = inserts()[0];

  let restarted;
  jest.isolateModules(() => {
    require('../db/connection').query.mockResolvedValue({ rows: [{ token_hash: tokenHash, expires_at: new Date(Date.now() + 1e6) }] });
    restarted = require('../services/tokenDenylist');
  });
  expect(await restarted.isRevoked(real)).toBe(true);
});
