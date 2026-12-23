/**
 * The database being down (Neon's monthly compute quota, 2026-12-22) must not take
 * the site down, and the health check must not keep the database awake.
 */
const { spawn } = require('child_process');
const path = require('path');

jest.mock('../db/connection', () => ({ query: jest.fn() }));

test('health check reports state without querying the database', async () => {
  const { query } = require('../db/connection');
  const database = require('../utils/database');

  database.isConnected = true;
  expect((await database.healthCheck()).status).toBe('healthy');
  database.isConnected = false;
  expect((await database.healthCheck()).status).toBe('disconnected');
  expect(query).not.toHaveBeenCalled();
});

test('server listens even when the database is unreachable', done => {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env,
      VERCEL: '',
      PORT: '0',
      DATABASE_URL: 'postgres://u:p@127.0.0.1:1/none',
      JWT_SECRET: 'test-only-secret-test-only-secret-0123456789',
      ENCRYPTION_KEY: 'test-only-key-test-only-key-0123456789abcd',
    },
  });

  let output = '';
  let finished = false;
  const finish = error => {
    if (finished) return;
    finished = true;
    child.kill();
    done(error);
  };
  const read = chunk => {
    output += chunk;
    if (output.includes('Truegle Backend Server started')) finish();
  };
  child.stdout.on('data', read);
  child.stderr.on('data', read);
  child.on('exit', code => finish(new Error(`server exited with ${code}:\n${output.slice(-1500)}`)));
}, 30000);
