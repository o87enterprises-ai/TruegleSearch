/** The dump holds every account: it must never be served without CRON_SECRET. */
jest.mock('child_process', () => ({ execFile: jest.fn() }));

const express = require('express');
const request = require('supertest');
const { execFile } = require('child_process');
const app = express().use('/api/cron', require('../routes/cron'));
const get = (auth) => request(app).get('/api/cron/db-backup').set('authorization', auth);

it('refuses when CRON_SECRET is unset or wrong', async () => {
  delete process.env.CRON_SECRET;
  expect((await get('Bearer anything')).status).toBe(401);
  process.env.CRON_SECRET = 's3cret';
  expect((await get('Bearer nope')).status).toBe(401);
  expect(execFile).not.toHaveBeenCalled();
});

it('dumps over a direct connection without search lines or sign-in codes', async () => {
  process.env.CRON_SECRET = 's3cret';
  process.env.DATABASE_URL = 'postgres://u:p@ep-x-pooler.example.com/db';
  execFile.mockImplementation((cmd, args, opts, done) => done(null, Buffer.from('PGDMP')));
  expect((await get('Bearer s3cret')).status).toBe(200);
  const args = execFile.mock.calls[0][1];
  expect(args).toContain('--exclude-table-data=search_queries');
  expect(args).toContain('--exclude-table-data=login_codes');
  expect(args).toContain('--dbname=postgres://u:p@ep-x.example.com/db');
});
