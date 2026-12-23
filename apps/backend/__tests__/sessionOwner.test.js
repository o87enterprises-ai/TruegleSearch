/**
 * Account ids are per-database. After pointing the backend at another database,
 * an old session's id can belong to someone else, so the email must match too.
 */
jest.mock('../db/connection', () => ({ query: jest.fn() }));

const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { query } = require('../db/connection');
const { authenticate, optionalAuth } = require('../middleware/auth');

const run = async (middleware, payload) => {
  const req = { headers: { authorization: `Bearer ${jwt.sign(payload, config.jwtSecret)}` } };
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  const next = jest.fn();
  await middleware(req, res, next);
  return { req, res, next };
};

beforeEach(() => query.mockResolvedValue({ rows: [{ email: 'owner@example.com' }] }));

it('accepts a session whose email owns the account id', async () => {
  const { req, next } = await run(authenticate, { userId: 1, email: 'owner@example.com' });
  expect(next).toHaveBeenCalled();
  expect(req.user.isAuthenticated).toBe(true);
});

it('rejects a session whose account id belongs to someone else', async () => {
  const { res, next } = await run(authenticate, { userId: 2, email: 'other@example.com' });
  expect(res.status).toHaveBeenCalledWith(401);
  expect(next).not.toHaveBeenCalled();

  const optional = await run(optionalAuth, { userId: 2, email: 'other@example.com' });
  expect(optional.req.user.isAuthenticated).toBe(false);
});

it('does not sign people out when the database is unreachable', async () => {
  query.mockRejectedValue(new Error('quota exceeded'));
  const { next } = await run(authenticate, { userId: 3, email: 'owner@example.com' });
  expect(next).toHaveBeenCalled();
});
