const http = require('http');
const express = require('express');
const request = require('supertest');

const ROOM = 'a'.repeat(22);
let server;

beforeAll((done) => {
  const app = express();
  app.use(require('compression')());
  app.use(express.json());
  app.use('/api/type', require('../routes/typing'));
  server = app.listen(0, done);
  server.app = app;
});
afterAll((done) => { server.closeAllConnections(); server.close(done); });

/** Opens the TV's stream; resolves with a function that waits for matching text. */
const listen = () => new Promise((resolve) => {
  const req = http.get({ port: server.address().port, path: `/api/type/${ROOM}`, headers: { 'Accept-Encoding': 'gzip' } }, (res) => {
    let seen = '';
    let wake = () => {};
    res.on('data', (d) => { seen += d; wake(); });
    resolve({
      res,
      close: () => req.destroy(),
      until: (text) => new Promise((ok) => {
        wake = () => { if (seen.includes(text)) ok(); };
        wake();
      }),
    });
  });
});

test('forwards a blob to the listening TV, uncompressed and unbuffered', async () => {
  const tv = await listen();
  expect(tv.res.headers['content-encoding']).toBeUndefined();
  await tv.until(': ready');
  await request(server).post(`/api/type/${ROOM}`).send({ blob: 'abc123' }).expect(204);
  await tv.until('data: abc123\n\n');
  tv.close();
});

test('404 when no TV is listening, including after it left', async () => {
  await new Promise((r) => setTimeout(r, 50));
  await request(server).post(`/api/type/${ROOM}`).send({ blob: 'abc' }).expect(404);
});

test('rejects oversize and non-base64url payloads', async () => {
  await request(server).post(`/api/type/${ROOM}`).send({ blob: 'x'.repeat(4097) }).expect(400);
  await request(server).post(`/api/type/${ROOM}`).send({ blob: 'a\n\ndata: z' }).expect(400);
});

test('one address cannot hold every room', async () => {
  const held = [];
  const openRoom = (c) => new Promise((ok, fail) => {
    const req = http.get({ port: server.address().port, path: `/api/type/${c.repeat(22)}` }, (res) => ok(res.statusCode));
    req.on('error', fail);
    held.push(req);
  });
  const codes = [];
  try {
    for (const c of 'bcdefg') codes.push(await openRoom(c));
    expect(codes).toEqual([200, 200, 200, 200, 200, 429]);
    expect(await openRoom('b')).toBe(200); // its own room again: a reconnect
  } finally {
    held.forEach((r) => r.destroy());
  }
});

test('taking over another address\'s room counts against the limit', async () => {
  const held = [];
  const as = (ip, c) => new Promise((ok, fail) => {
    const req = http.get({ port: server.address().port, path: `/api/type/${c.repeat(22)}`, headers: { 'X-Forwarded-For': ip } }, (res) => ok(res.statusCode));
    req.on('error', fail);
    held.push(req);
  });
  server.app.set('trust proxy', 1);
  try {
    expect(await as('203.0.113.9', 'z')).toBe(200); // somebody's TV
    for (const c of 'hijkl') expect(await as('203.0.113.7', c)).toBe(200);
    expect(await as('203.0.113.7', 'z')).toBe(429);
  } finally {
    server.app.set('trust proxy', false);
    held.forEach((r) => r.destroy());
  }
});
