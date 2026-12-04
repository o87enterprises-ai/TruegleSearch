/**
 * The API replies with Access-Control-Allow-Credentials: true, so an origin on the
 * allow-list is trusted to read responses. It used to include four wildcards on free
 * hosting (*.vercel.app, *.pages.dev, *.ngrok-free.app, *.ngrok.io): anyone could
 * publish a page there and have it accepted.
 *
 * These pin both halves — everything the product really needs still works, and the
 * look-alikes an attacker could register do not.
 */
const express = require('express');
const cors = require('cors');
const request = require('supertest');
const { isAllowedOrigin, corsRejection } = require('../middleware/corsOrigins');

const PROD = { frontendUrl: 'https://truegle.info', isProduction: true };
const DEV = { frontendUrl: 'http://localhost:5173', isProduction: false };

describe('origins that must keep working', () => {
  it.each([
    'https://truegle.info',
    'https://www.truegle.info',
    'https://trumpafi.online',
    'https://www.trumpafi.online',
    'https://localhost', // Android app (Capacitor androidScheme https)
    'http://localhost:5173',
    'http://localhost:3000',
    'http://localhost:3001',
    'https://truegle-search-15k.pages.dev', // Pages production alias
    'https://ccr-c3268638-macf0j.truegle-search-15k.pages.dev', // PR preview, branch alias
    'https://1bb90fa6.truegle-search-15k.pages.dev', // PR preview, deployment id
  ])('allows %s in production', (origin) => {
    expect(isAllowedOrigin(origin, PROD)).toBe(true);
  });

  it('allows requests with no Origin header (curl, server-to-server, not CORS)', () => {
    expect(isAllowedOrigin(undefined, PROD)).toBe(true);
    expect(isAllowedOrigin('', PROD)).toBe(true);
  });

  it('allows whatever FRONTEND_URL is set to', () => {
    expect(isAllowedOrigin('https://staging.example.org', { ...PROD, frontendUrl: 'https://staging.example.org' })).toBe(true);
  });
});

describe('origins that must be refused', () => {
  it.each([
    // the four wildcards that used to be accepted
    'https://evil.vercel.app',
    'https://truegle.vercel.app',
    'https://evil.pages.dev',
    'https://truegle-search.pages.dev', // the OLD, wrong project name from HANDOFF
    'https://o87-portfolio.pages.dev',
    'https://evil.ngrok-free.app',
    'https://evil.ngrok.io',
    // look-alikes of what IS allowed
    'https://truegle.info.evil.com',
    'https://eviltruegle.info',
    'https://truegle.info.evil',
    'http://truegle.info', // wrong scheme
    'https://truegle-search-15k.pages.dev.evil.com',
    'https://evil-truegle-search-15k.pages.dev', // a different, registerable project name
    'https://a.b.truegle-search-15k.pages.dev', // two labels is not a deploy of this project
    'https://-.truegle-search-15k.pages.dev',
    'https://evil.com/.truegle-search-15k.pages.dev',
    'https://localhost.evil.com',
    'http://localhost', // no port: not what any of our clients send
    'http://localhost:8080',
    // odd Origin values
    'null', // sandboxed iframes / data: URLs
    'file://',
    'https://truegle.info:8443',
  ])('refuses %s in production', (origin) => {
    expect(isAllowedOrigin(origin, PROD)).toBe(false);
  });

  it('refuses ngrok tunnels in production but allows them in development', () => {
    expect(isAllowedOrigin('https://abc123.ngrok-free.app', PROD)).toBe(false);
    expect(isAllowedOrigin('https://abc123.ngrok-free.app', DEV)).toBe(true);
    expect(isAllowedOrigin('https://abc123.ngrok.io', DEV)).toBe(true);
    // ...and development does not widen anything else
    expect(isAllowedOrigin('https://evil.vercel.app', DEV)).toBe(false);
    expect(isAllowedOrigin('https://evil.pages.dev', DEV)).toBe(false);
  });
});

describe('the cors() wiring the server uses', () => {
  // Mirrors the origin callback and error handler in server.js.
  const makeApp = (opts) => {
    const app = express();
    app.use(cors({
      origin: (origin, cb) => (isAllowedOrigin(origin, opts) ? cb(null, true) : cb(corsRejection(origin))),
      credentials: true,
    }));
    app.get('/ping', (req, res) => res.json({ ok: true }));
    app.post('/act', (req, res) => res.json({ ran: true }));
    app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
      if (err.corsRejected) return res.status(403).json({ error: 'Forbidden', message: 'Origin not allowed' });
      return res.status(500).json({ error: 'Internal Server Error' });
    });
    return app;
  };

  it('answers an allowed origin with its own origin and credentials', async () => {
    const res = await request(makeApp(PROD)).get('/ping').set('Origin', 'https://truegle.info');
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('https://truegle.info');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('answers a refused origin with a 403 and NO CORS headers, not a 500', async () => {
    const res = await request(makeApp(PROD)).get('/ping').set('Origin', 'https://evil.pages.dev');
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'Forbidden', message: 'Origin not allowed' });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('does not run a state-changing request from a refused origin', async () => {
    const res = await request(makeApp(PROD)).post('/act').set('Origin', 'https://evil.vercel.app');
    expect(res.status).toBe(403);
    expect(res.body.ran).toBeUndefined();
  });

  it('refuses the preflight of a refused origin and accepts one from an allowed origin', async () => {
    const bad = await request(makeApp(PROD)).options('/act')
      .set('Origin', 'https://evil.pages.dev').set('Access-Control-Request-Method', 'POST');
    expect(bad.status).toBe(403);
    const good = await request(makeApp(PROD)).options('/act')
      .set('Origin', 'https://localhost').set('Access-Control-Request-Method', 'POST');
    expect(good.status).toBe(204);
    expect(good.headers['access-control-allow-origin']).toBe('https://localhost');
  });

  it('leaves Origin-less callers alone', async () => {
    const res = await request(makeApp(PROD)).get('/ping');
    expect(res.status).toBe(200);
  });
});
