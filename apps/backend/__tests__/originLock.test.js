const express = require('express');
const request = require('supertest');
const { originLock } = require('../middleware/cloudflare');

const app = express();
app.use(originLock);
app.get('*', (req, res) => res.json({ ip: req.headers['cf-connecting-ip'] || null, key: req.headers['x-origin-key'] || null }));

describe('originLock', () => {
  afterEach(() => { delete process.env.ORIGIN_KEY; });

  it('does nothing until ORIGIN_KEY is set', async () => {
    const res = await request(app).get('/api/search').set('X-Client-IP', '203.0.113.9');
    expect(res.status).toBe(200);
    expect(res.body.ip).toBeNull();
  });

  it('refuses a missing or wrong key, but not the health check', async () => {
    process.env.ORIGIN_KEY = 'right-key';
    expect((await request(app).get('/api/search')).status).toBe(403);
    expect((await request(app).get('/api/search').set('X-Origin-Key', 'wrong-key')).status).toBe(403);
    expect((await request(app).get('/api/health')).status).toBe(200);
    expect((await request(app).get('/api/cron/db-backup')).status).toBe(200);
    expect((await request(app).get('/api/cron/refresh-top-feed')).status).toBe(403);
  });

  it('with the key, takes the visitor address and hides the key', async () => {
    process.env.ORIGIN_KEY = 'right-key';
    const res = await request(app).get('/api/search')
      .set('X-Origin-Key', 'right-key').set('X-Client-IP', '203.0.113.9').set('CF-Connecting-IP', '104.16.0.1');
    expect(res.body).toEqual({ ip: '203.0.113.9', key: null });
  });
});