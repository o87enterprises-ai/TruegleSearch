/**
 * OsintServiceClient — unified orchestrator for the extended OSINT packages:
 *   PhoneInfoga, Sherlock, Maigret, Holehe, GHunt, and Mosint (plus phonenumbers & dnstwist).
 *
 * Designed for Truegle's "two backends, one codebase" constraint (Render + Vercel)
 * and $0 budget:
 *   1. Recommended ($0, works on Render & Vercel): point `OSINT_SERVICE_URL` at
 *      `services/osint-python` running locally behind a free Cloudflare Tunnel
 *      or on a free container host, authenticated with `OSINT_SERVICE_TOKEN`.
 *   2. Optional standalone PhoneInfoga REST API: set `PHONEINFOGA_URL`.
 *   3. Optional native CLI mode (`OSINT_CLI_ENABLED=true`): runs installed binaries
 *      directly via `child_process.execFile` (no Docker required, never uses a shell).
 *
 * Inert when unconfigured (`isConfigured() === false`) and degrades gracefully per tool.
 * Privacy rule: NEVER log queried emails, phone numbers, usernames, or domains.
 */

const axios = require('axios');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const util = require('util');
const logger = require('../utils/logger');
const { RE, normalizePhone } = require('./OsintLookups');

const execFileAsync = util.promisify(execFile);

const DEFAULT_TIMEOUT_MS = 25000;
const HEALTH_CACHE_MS = 60000;
let cachedHealth = { ts: 0, url: '', data: null };

// The service must stop its tools before our own HTTP timeout, or partial results are lost.
const serviceBudget = (ms) => Math.max(1000, ms - 5000);

function getSettings() {
  const env = process.env;
  return {
    serviceUrl: (env.OSINT_SERVICE_URL || '').trim().replace(/\/+$/, ''),
    serviceToken: (env.OSINT_SERVICE_TOKEN || '').trim(),
    timeoutMs: Math.min(Math.max(Number(env.OSINT_SERVICE_TIMEOUT) || DEFAULT_TIMEOUT_MS, 1000), 120000),
    phoneinfogaUrl: (env.PHONEINFOGA_URL || '').trim().replace(/\/+$/, ''),
    cliEnabled: String(env.OSINT_CLI_ENABLED || '').toLowerCase() === 'true',
    pythonBin: (env.OSINT_PYTHON_BIN || '').trim() || (process.platform === 'win32' ? 'python' : 'python3'),
    phoneinfogaBin: (env.PHONEINFOGA_BIN || '').trim() || 'phoneinfoga',
    mosintBin: (env.MOSINT_BIN || '').trim() || 'mosint',
    sherlockBin: (env.SHERLOCK_BIN || '').trim(),
    maigretBin: (env.MAIGRET_BIN || '').trim(),
    holeheBin: (env.HOLEHE_BIN || '').trim(),
    ghuntBin: (env.GHUNT_BIN || '').trim(),
  };
}

function isConfigured() {
  const s = getSettings();
  return !!(s.serviceUrl || s.phoneinfogaUrl || s.cliEnabled);
}

/** Strict anti-flag-injection + format checks before any HTTP or execFile call. */
function isSafeInput(kind, raw) {
  const val = String(raw || '').trim();
  if (!val || val.startsWith('-') || /[\r\n\0]/.test(val)) return false;
  if (kind === 'email') return RE.email.test(val) && val.length <= 254;
  if (kind === 'username') return RE.username.test(val) && !val.startsWith('-');
  if (kind === 'domain') return RE.domain.test(val);
  if (kind === 'phone') return RE.phone.test(val) && val.length <= 32;
  return false;
}

async function postMicroservice(route, payload, timeoutMs) {
  const s = getSettings();
  if (!s.serviceUrl) return null;
  const headers = { 'Content-Type': 'application/json' };
  if (s.serviceToken) headers.Authorization = `Bearer ${s.serviceToken}`;
  const res = await axios.post(`${s.serviceUrl}${route}`, payload, {
    headers,
    timeout: timeoutMs || s.timeoutMs,
    validateStatus: () => true,
  });
  if (res.status >= 400) {
    return { ok: false, error: res.data?.detail || res.data?.error || `HTTP ${res.status}` };
  }
  return res.data && typeof res.data === 'object' ? res.data : { ok: false, error: 'Invalid service response' };
}

async function runExecFile(bin, args, timeoutMs) {
  const { stdout, stderr } = await execFileAsync(bin, args, {
    timeout: timeoutMs,
    maxBuffer: 4 * 1024 * 1024,
    windowsHide: true,
  });
  return { stdout: String(stdout || ''), stderr: String(stderr || '') };
}

async function callPhoneInfogaRest(e164, timeoutMs) {
  const s = getSettings();
  if (!s.phoneinfogaUrl) return null;
  try {
    const [valRes, localRes] = await Promise.all([
      axios.post(`${s.phoneinfogaUrl}/api/v2/numbers/validate`, { number: e164 }, { timeout: timeoutMs, validateStatus: () => true }),
      axios.post(`${s.phoneinfogaUrl}/api/v2/scanners/local`, { number: e164 }, { timeout: timeoutMs, validateStatus: () => true }),
    ]);

    const scanners = {};
    if (localRes.status === 200 && localRes.data) scanners.local = localRes.data;

    // Try optional scanners; ignore 400/404 when keys aren't configured
    await Promise.all(
      ['numverify', 'googlesearch', 'ovh'].map(async (name) => {
        try {
          const r = await axios.post(`${s.phoneinfogaUrl}/api/v2/scanners/${name}`, { number: e164 }, { timeout: timeoutMs, validateStatus: () => true });
          if (r.status === 200 && r.data) scanners[name] = r.data;
        } catch { /* non-fatal */ }
      })
    );

    const validation = valRes.status === 200 ? valRes.data : null;
    if (!validation && !Object.keys(scanners).length) {
      return { ok: false, source: 'rest', error: `PhoneInfoga returned HTTP ${valRes.status}` };
    }
    return { ok: true, source: 'rest', validation, scanners };
  } catch (err) {
    logger.warn('PhoneInfoga REST lookup failed', { error: err.message });
    return { ok: false, source: 'rest', error: 'PhoneInfoga unavailable' };
  }
}

async function callPhoneInfogaCli(e164, timeoutMs) {
  const s = getSettings();
  try {
    const { stdout } = await runExecFile(s.phoneinfogaBin, ['scan', '-n', e164], timeoutMs);
    const lines = stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 60);
    return { ok: true, source: 'cli', lines, raw: lines.join('\n') };
  } catch (err) {
    return { ok: false, source: 'cli', error: err.code === 'ENOENT' ? 'phoneinfoga binary not found' : 'phoneinfoga scan failed' };
  }
}

/**
 * Extended phone lookup: PhoneInfoga + Python phonenumbers (carrier & geocoding).
 */
async function lookupPhone(phone, { region, budgetMs } = {}) {
  if (!isSafeInput('phone', phone)) return { ok: false, error: 'invalid phone' };
  const s = getSettings();
  if (!isConfigured()) return { ok: false, configured: false };

  const norm = normalizePhone(phone, region);
  const e164 = norm.input;
  const timeoutMs = budgetMs || s.timeoutMs;

  const [msRes, piRestRes, piCliRes] = await Promise.all([
    s.serviceUrl
      ? postMicroservice('/phone', { phone: e164, region: region || norm.assumedRegion, budget_ms: serviceBudget(timeoutMs) }, timeoutMs)
          .catch((e) => ({ ok: false, error: e.message }))
      : Promise.resolve(null),
    s.phoneinfogaUrl ? callPhoneInfogaRest(e164, timeoutMs) : Promise.resolve(null),
    s.cliEnabled && !s.phoneinfogaUrl && !s.serviceUrl
      ? callPhoneInfogaCli(e164, timeoutMs)
      : Promise.resolve(null),
  ]);

  const phoneinfoga = piRestRes || msRes?.phoneinfoga || piCliRes || null;
  return {
    ok: !!(msRes?.ok || phoneinfoga?.ok),
    configured: true,
    carrier: msRes?.carrier || phoneinfoga?.scanners?.numverify?.carrier || null,
    location: msRes?.location || phoneinfoga?.scanners?.numverify?.location || null,
    lineType: msRes?.line_type || phoneinfoga?.scanners?.numverify?.line_type || null,
    country: msRes?.country || phoneinfoga?.scanners?.local?.country || null,
    e164: msRes?.e164 || e164,
    international: msRes?.international || null,
    phoneinfoga,
  };
}

/**
 * Extended username lookup: Sherlock + Maigret.
 */
async function lookupUsername(username, { limit = 80, budgetMs } = {}) {
  if (!isSafeInput('username', username)) return { ok: false, error: 'invalid username' };
  const s = getSettings();
  if (!isConfigured()) return { ok: false, configured: false };

  const clean = String(username).trim();
  // A username sweep takes ~35-45s; the 25s default cut it off and returned nothing.
  const timeoutMs = budgetMs || Math.max(s.timeoutMs, 60000);

  if (s.serviceUrl) {
    try {
      const data = await postMicroservice('/username', { username: clean, limit, budget_ms: serviceBudget(timeoutMs - 20000) }, timeoutMs);
      if (data) {
        return {
          ok: !!data.ok,
          configured: true,
          found: Array.isArray(data.found) ? data.found : [],
          checked: data.checked || 0,
          partial: !!data.partial,
          sherlock: data.sherlock || null,
          maigret: data.maigret || null,
          ...(data.error ? { error: data.error } : {}),
        };
      }
    } catch (err) {
      logger.warn('OSINT microservice username lookup failed', { error: err.message });
      if (!s.cliEnabled) return { ok: false, configured: true, found: [], error: 'OSINT service unavailable' };
    }
  }

  if (!s.cliEnabled) return { ok: false, configured: false, found: [] };

  const [sherlock, maigret] = await Promise.all([
    runSherlockCli(clean, s, timeoutMs),
    runMaigretCli(clean, s, timeoutMs),
  ]);

  const seen = new Set();
  const found = [];
  for (const item of [...(sherlock.found || []), ...(maigret.found || [])]) {
    if (item?.url && !seen.has(item.url)) {
      seen.add(item.url);
      found.push(item);
    }
  }

  return {
    ok: !!(sherlock.ok || maigret.ok),
    configured: true,
    found,
    partial: !!(sherlock.partial || maigret.partial),
    sherlock,
    maigret,
  };
}

async function runSherlockCli(username, s, timeoutMs) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'truegle-sherlock-'));
  try {
    const bin = s.sherlockBin || s.pythonBin;
    const args = s.sherlockBin
      ? [username, '--print-found', '--timeout', '5', '--folderoutput', tmpDir]
      : ['-m', 'sherlock_project', username, '--print-found', '--timeout', '5', '--folderoutput', tmpDir];
    const { stdout } = await runExecFile(bin, args, timeoutMs);
    const found = [];
    for (const line of stdout.split(/\r?\n/)) {
      const m = line.trim().match(/^\[\+\]\s+([^:]+):\s+(https?:\/\/\S+)/);
      if (m) found.push({ site: m[1].trim(), url: m[2].trim(), tool: 'sherlock' });
    }
    return { ok: true, found };
  } catch (err) {
    return { ok: false, found: [], error: err.code === 'ENOENT' ? 'sherlock not installed' : 'sherlock failed' };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function runMaigretCli(username, s, timeoutMs) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'truegle-maigret-'));
  try {
    const bin = s.maigretBin || s.pythonBin;
    const args = s.maigretBin
      ? [username, '--json', 'simple', '--folderoutput', tmpDir, '--timeout', '10', '--top-sites', '80']
      : ['-m', 'maigret', username, '--json', 'simple', '--folderoutput', tmpDir, '--timeout', '10', '--top-sites', '80'];
    await runExecFile(bin, args, timeoutMs);
    const files = await fs.readdir(tmpDir);
    const jsonFile = files.find((f) => f.endsWith('.json'));
    if (!jsonFile) return { ok: true, found: [] };
    const parsed = JSON.parse(await fs.readFile(path.join(tmpDir, jsonFile), 'utf8'));
    const found = [];
    for (const [site, entry] of Object.entries(parsed || {})) {
      const statusStr = String(entry?.status?.status || entry?.status || '');
      if (statusStr.toUpperCase().includes('CLAIMED') && entry?.url_user) {
        found.push({ site, url: entry.url_user, tool: 'maigret' });
      }
    }
    return { ok: true, found };
  } catch (err) {
    return { ok: false, found: [], error: err.code === 'ENOENT' ? 'maigret not installed' : 'maigret failed' };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Extended email lookup: Holehe + GHunt + Mosint.
 */
async function lookupEmail(email, { budgetMs } = {}) {
  if (!isSafeInput('email', email)) return { ok: false, error: 'invalid email' };
  const s = getSettings();
  if (!isConfigured()) return { ok: false, configured: false };

  const clean = String(email).trim().toLowerCase();
  const timeoutMs = budgetMs || s.timeoutMs;

  if (s.serviceUrl) {
    try {
      const data = await postMicroservice('/email', { email: clean, budget_ms: serviceBudget(timeoutMs) }, timeoutMs);
      if (data) {
        return {
          ok: !!data.ok,
          configured: true,
          holehe: data.holehe || {
            ok: !!data.ok,
            checked: data.checked || 0,
            found: Array.isArray(data.found) ? data.found : [],
            partial: !!data.partial,
          },
          ghunt: data.ghunt || null,
          mosint: data.mosint || null,
          ...(data.error ? { error: data.error } : {}),
        };
      }
    } catch (err) {
      logger.warn('OSINT microservice email lookup failed', { error: err.message });
      if (!s.cliEnabled) return { ok: false, configured: true, error: 'OSINT service unavailable' };
    }
  }

  if (!s.cliEnabled) return { ok: false, configured: false };

  const [holehe, ghunt, mosint] = await Promise.all([
    runHoleheCli(clean, s, timeoutMs),
    runGhuntCli(clean, s, timeoutMs),
    runMosintCli(clean, s, timeoutMs),
  ]);

  return {
    ok: !!(holehe.ok || ghunt.ok || mosint.ok),
    configured: true,
    holehe,
    ghunt,
    mosint,
  };
}

async function runHoleheCli(email, s, timeoutMs) {
  try {
    const bin = s.holeheBin || s.pythonBin;
    const args = s.holeheBin
      ? [email, '--only-used', '--no-clear']
      : ['-m', 'holehe', email, '--only-used', '--no-clear'];
    const { stdout } = await runExecFile(bin, args, timeoutMs);
    const found = [];
    for (const line of stdout.split(/\r?\n/)) {
      const m = line.trim().match(/^\[\+\]\s+([^\s/]+)/);
      if (m && !m[1].includes('Email')) {
        found.push({ site: m[1].trim(), exists: true });
      }
    }
    return { ok: true, found, checked: found.length };
  } catch (err) {
    return { ok: false, found: [], error: err.code === 'ENOENT' ? 'holehe not installed' : 'holehe failed' };
  }
}

async function runGhuntCli(email, s, timeoutMs) {
  const tmpFile = path.join(os.tmpdir(), `truegle-ghunt-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
  try {
    const bin = s.ghuntBin || s.pythonBin;
    const args = s.ghuntBin
      ? ['email', email, '--json', tmpFile]
      : ['-m', 'ghunt', 'email', email, '--json', tmpFile];
    const { stdout } = await runExecFile(bin, args, timeoutMs);
    try {
      const raw = await fs.readFile(tmpFile, 'utf8');
      if (raw.trim()) return { ok: true, data: JSON.parse(raw) };
    } catch { /* fall back to stdout */ }
    return { ok: true, raw: stdout.trim().slice(0, 2000) };
  } catch (err) {
    return { ok: false, error: err.code === 'ENOENT' ? 'ghunt not installed' : 'ghunt lookup failed' };
  } finally {
    await fs.rm(tmpFile, { force: true }).catch(() => {});
  }
}

async function runMosintCli(email, s, timeoutMs) {
  try {
    const { stdout } = await runExecFile(s.mosintBin, [email], timeoutMs);
    return { ok: true, raw: stdout.trim().slice(0, 4000) };
  } catch (err) {
    return { ok: false, error: err.code === 'ENOENT' ? 'mosint not installed' : 'mosint failed' };
  }
}

/**
 * Extended domain lookup: dnstwist lookalikes via microservice.
 */
async function lookupDomain(domain, { limit = 40, budgetMs } = {}) {
  if (!isSafeInput('domain', domain)) return { ok: false, error: 'invalid domain' };
  const s = getSettings();
  if (!s.serviceUrl) return { ok: false, configured: false };
  try {
    const data = await postMicroservice('/domain', { domain: domain.toLowerCase(), limit, budget_ms: serviceBudget(budgetMs || s.timeoutMs) }, budgetMs || s.timeoutMs);
    return data ? { ...data, configured: true } : { ok: false, configured: true };
  } catch (err) {
    logger.warn('OSINT microservice domain lookup failed', { error: err.message });
    return { ok: false, configured: true, error: 'OSINT service unavailable' };
  }
}

/**
 * Report active capabilities without exposing URLs, tokens, or filesystem paths.
 */
async function getCapabilities() {
  const s = getSettings();
  const base = {
    configured: isConfigured(),
    microserviceConfigured: !!s.serviceUrl,
    phoneinfogaConfigured: !!s.phoneinfogaUrl,
    cliEnabled: s.cliEnabled,
    tools: {
      phoneinfoga: !!s.phoneinfogaUrl || s.cliEnabled,
      sherlock: s.cliEnabled,
      maigret: s.cliEnabled,
      holehe: s.cliEnabled,
      ghunt: s.cliEnabled,
      mosint: s.cliEnabled,
      phonenumbers: false,
      dnstwist: false,
    },
  };

  if (!s.serviceUrl) return base;

  const now = Date.now();
  if (cachedHealth.data && cachedHealth.url === s.serviceUrl && now - cachedHealth.ts < HEALTH_CACHE_MS) {
    return {
      ...base,
      microserviceReachable: true,
      tools: {
        ...base.tools,
        ...cachedHealth.data.tools,
        phoneinfoga: !!(cachedHealth.data.tools?.phoneinfoga || s.phoneinfogaUrl || s.cliEnabled),
      },
    };
  }

  try {
    const headers = s.serviceToken ? { Authorization: `Bearer ${s.serviceToken}` } : {};
    const res = await axios.get(`${s.serviceUrl}/health`, { headers, timeout: 4000, validateStatus: () => true });
    if (res.status === 200 && res.data?.tools) {
      cachedHealth = { ts: now, url: s.serviceUrl, data: res.data };
      return {
        ...base,
        microserviceReachable: true,
        tools: {
          ...base.tools,
          ...res.data.tools,
          phoneinfoga: !!(res.data.tools?.phoneinfoga || s.phoneinfogaUrl || s.cliEnabled),
        },
      };
    }
    return { ...base, microserviceReachable: false };
  } catch {
    return { ...base, microserviceReachable: false };
  }
}

function clearCapabilitiesCache() {
  cachedHealth = { ts: 0, url: '', data: null };
}

module.exports = {
  isConfigured,
  isSafeInput,
  lookupPhone,
  lookupUsername,
  lookupEmail,
  lookupDomain,
  getCapabilities,
  clearCapabilitiesCache,
};
