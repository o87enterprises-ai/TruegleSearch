/**
 * Unit & route tests for OsintServiceClient and /api/osint/* extended endpoints
 * (PhoneInfoga, Sherlock, Maigret, Holehe, GHunt, Mosint).
 * Runs fully offline with mocked HTTP and execFile transports.
 */
const request = require('supertest');
const express = require('express');
const childProcess = require('child_process');

jest.mock('axios');

const ENV_KEYS = [
  'OSINT_SERVICE_URL',
  'OSINT_SERVICE_TOKEN',
  'OSINT_CLI_ENABLED',
  'PHONEINFOGA_URL',
  'PHONEINFOGA_BIN',
  'MOSINT_BIN',
  'OSINT_PYTHON_BIN',
];

function clearOsintEnv() {
  for (const k of ENV_KEYS) delete process.env[k];
}

describe('OsintServiceClient', () => {
  let OsintServiceClient;
  let axios;

  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    clearOsintEnv();
    axios = require('axios');
    OsintServiceClient = require('../services/OsintServiceClient');
    OsintServiceClient.clearCapabilitiesCache();
  });

  afterAll(() => {
    clearOsintEnv();
  });

  it('stays inert when unconfigured', async () => {
    expect(OsintServiceClient.isConfigured()).toBe(false);
    expect(await OsintServiceClient.lookupPhone('+14155552671')).toEqual({ ok: false, configured: false });
    expect(await OsintServiceClient.lookupUsername('octocat')).toEqual({ ok: false, configured: false });
    expect(await OsintServiceClient.lookupEmail('user@example.com')).toEqual({ ok: false, configured: false });
    expect(await OsintServiceClient.lookupDomain('example.com')).toEqual({ ok: false, configured: false });
  });

  it('rejects flag-injection and malformed inputs before any network or process call', () => {
    expect(OsintServiceClient.isSafeInput('username', '-help')).toBe(false);
    expect(OsintServiceClient.isSafeInput('username', 'bad;rm')).toBe(false);
    expect(OsintServiceClient.isSafeInput('email', '-flag@example.com')).toBe(false);
    expect(OsintServiceClient.isSafeInput('phone', '--version')).toBe(false);
    expect(OsintServiceClient.isSafeInput('domain', 'not a domain')).toBe(false);
    expect(OsintServiceClient.isSafeInput('username', 'ada.lovelace')).toBe(true);
    expect(OsintServiceClient.isSafeInput('email', 'ada@example.com')).toBe(true);
    expect(OsintServiceClient.isSafeInput('phone', '+14155552671')).toBe(true);
  });

  it('calls OSINT_SERVICE_URL with Bearer token for username, email, phone, and health', async () => {
    process.env.OSINT_SERVICE_URL = 'https://osint-space.example';
    process.env.OSINT_SERVICE_TOKEN = 'secret-token-123';

    axios.get.mockResolvedValueOnce({
      status: 200,
      data: { ok: true, tools: { phoneinfoga: true, sherlock: true, maigret: true, holehe: true, ghunt: false, mosint: true } },
    });
    const caps = await OsintServiceClient.getCapabilities();
    expect(caps.configured).toBe(true);
    expect(caps.microserviceReachable).toBe(true);
    expect(caps.tools.sherlock).toBe(true);
    expect(caps.tools.maigret).toBe(true);
    expect(axios.get).toHaveBeenCalledWith(
      'https://osint-space.example/health',
      expect.objectContaining({ headers: { Authorization: 'Bearer secret-token-123' } })
    );

    axios.post.mockResolvedValueOnce({
      status: 200,
      data: {
        ok: true,
        found: [{ site: 'GitHub', url: 'https://github.com/octocat', tool: 'sherlock' }],
        sherlock: { ok: true, found: [{ site: 'GitHub', url: 'https://github.com/octocat', tool: 'sherlock' }] },
        maigret: { ok: true, found: [] },
      },
    });
    const userRes = await OsintServiceClient.lookupUsername('octocat');
    expect(userRes.ok).toBe(true);
    expect(userRes.found).toHaveLength(1);
    expect(userRes.found[0].tool).toBe('sherlock');

    axios.post.mockResolvedValueOnce({
      status: 200,
      data: {
        ok: true,
        holehe: { ok: true, checked: 120, found: [{ site: 'github', exists: true }] },
        ghunt: { ok: false, configured: false, error: 'ghunt session not configured' },
        mosint: { ok: true, raw: 'Verified domain' },
      },
    });
    const emailRes = await OsintServiceClient.lookupEmail('octocat@example.com');
    expect(emailRes.ok).toBe(true);
    expect(emailRes.holehe.found[0].site).toBe('github');
    expect(emailRes.mosint.raw).toBe('Verified domain');
  });

  it('supports standalone PHONEINFOGA_URL REST API', async () => {
    process.env.PHONEINFOGA_URL = 'http://localhost:5000';
    axios.post.mockImplementation(async (url) => {
      if (url.endsWith('/numbers/validate')) return { status: 200, data: { valid: true } };
      if (url.endsWith('/scanners/local')) return { status: 200, data: { country: 'US' } };
      if (url.endsWith('/scanners/numverify')) return { status: 200, data: { carrier: 'TestCarrier', location: 'San Francisco' } };
      return { status: 404, data: {} };
    });

    const phoneRes = await OsintServiceClient.lookupPhone('+14155552671');
    expect(phoneRes.ok).toBe(true);
    expect(phoneRes.carrier).toBe('TestCarrier');
    expect(phoneRes.location).toBe('San Francisco');
    expect(phoneRes.phoneinfoga.source).toBe('rest');
  });

  it('supports native CLI execution via execFile when OSINT_CLI_ENABLED=true', async () => {
    jest.resetModules();
    const cp = require('child_process');
    jest.spyOn(cp, 'execFile').mockImplementation((bin, args, opts, cb) => {
      const callback = typeof opts === 'function' ? opts : cb;
      if (bin === 'phoneinfoga') return callback(null, { stdout: 'Country: US\nLocal format: 4155552671', stderr: '' });
      if (bin === 'mosint') return callback(null, { stdout: 'Google: true', stderr: '' });
      if (args.includes('sherlock_project')) return callback(null, { stdout: '[+] GitHub: https://github.com/octocat\n', stderr: '' });
      if (args.includes('holehe')) return callback(null, { stdout: '[+] github.com\n', stderr: '' });
      return callback(null, { stdout: '', stderr: '' });
    });

    process.env.OSINT_CLI_ENABLED = 'true';
    process.env.OSINT_PYTHON_BIN = 'python3';
    const CliClient = require('../services/OsintServiceClient');

    const p = await CliClient.lookupPhone('+14155552671');
    expect(p.ok).toBe(true);
    expect(p.phoneinfoga.source).toBe('cli');

    const u = await CliClient.lookupUsername('octocat');
    expect(u.ok).toBe(true);
    expect(u.found).toEqual(expect.arrayContaining([expect.objectContaining({ site: 'GitHub', tool: 'sherlock' })]));

    const e = await CliClient.lookupEmail('octocat@example.com');
    expect(e.ok).toBe(true);
    expect(e.holehe.found).toEqual(expect.arrayContaining([expect.objectContaining({ site: 'github.com' })]));
    expect(e.mosint.raw).toBe('Google: true');
  });
});

describe('Extended /api/osint routes', () => {
  let routeAxios;
  function makeApp() {
    jest.resetModules();
    clearOsintEnv();
    process.env.OSINT_SERVICE_URL = 'https://osint-space.example';
    process.env.OSINT_SERVICE_TOKEN = 'tok';
    routeAxios = require('axios');
    const router = require('../routes/osint');
    const app = express();
    app.use(express.json());
    app.use('/api/osint', router);
    return app;
  }

  afterEach(() => {
    jest.restoreAllMocks();
    clearOsintEnv();
  });

  it('GET /api/osint/capabilities reports tool availability without leaking secrets', async () => {
    const app = makeApp();
    routeAxios.get.mockResolvedValueOnce({
      status: 200,
      data: { ok: true, tools: { phoneinfoga: true, sherlock: true, maigret: true, holehe: true, ghunt: false, mosint: false } },
    });
    const res = await request(app).get('/api/osint/capabilities');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.tools.sherlock).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain('tok');
    expect(JSON.stringify(res.body)).not.toContain('osint-space.example');
  });

  it('POST /api/osint/phone validates input and returns merged data', async () => {
    const app = makeApp();
    const bad = await request(app).post('/api/osint/phone').send({ number: '--help' });
    expect(bad.status).toBe(400);

    routeAxios.post.mockResolvedValueOnce({
      status: 200,
      data: { ok: true, carrier: 'AT&T', location: 'California', line_type: 'mobile' },
    });
    const good = await request(app).post('/api/osint/phone').send({ number: '+14155552671' });
    expect(good.status).toBe(200);
    expect(good.body.success).toBe(true);
    expect(good.body.data.valid).toBe(true);
    expect(good.body.data.carrier).toBe('AT&T');
  });

  it('POST /api/osint/username validates input and rejects flag injection', async () => {
    const app = makeApp();
    const bad = await request(app).post('/api/osint/username').send({ username: '-baduser' });
    expect(bad.status).toBe(400);
  });

  it('POST /api/osint/email validates input', async () => {
    const app = makeApp();
    const bad = await request(app).post('/api/osint/email').send({ email: 'not-an-email' });
    expect(bad.status).toBe(400);
  });
});
