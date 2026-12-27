const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const logger = require('../utils/logger');
const { query } = require('../db/connection');

// Signed-out tokens, by hash. Kept in memory and in the database, so a restart
// does not bring a signed-out token back. The table is read once per process
// (one Render instance), not per request: each query costs database compute.
const revoked = new Map(); // sha256(token) -> exp (seconds)
const RETRY_MS = 60 * 1000;
let loading = null;
let failedAt = 0;

const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');

setInterval(() => {
  const now = Math.floor(Date.now() / 1000);
  for (const [key, exp] of revoked) if (exp <= now) revoked.delete(key);
}, 60 * 1000).unref();

function load() {
  if (loading) return loading;
  if (Date.now() - failedAt < RETRY_MS) return Promise.resolve();
  loading = (async () => {
    try {
      const { rows } = await query('SELECT token_hash, expires_at FROM revoked_tokens WHERE expires_at > NOW()');
      for (const r of rows || []) revoked.set(r.token_hash, Math.floor(new Date(r.expires_at).getTime() / 1000));
    } catch (error) {
      loading = null;
      failedAt = Date.now();
      logger.warn('Signed-out tokens not loaded', { error: error.message });
    }
  })();
  return loading;
}

/**
 * Revoke a token until it would have expired. Only tokens this server signed are
 * recorded: anyone can call logout, and unverified input would fill the memory.
 */
async function add(token) {
  let decoded;
  try {
    decoded = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    return;
  }
  if (!decoded?.exp) return;
  const key = hash(token);
  revoked.set(key, decoded.exp);
  try {
    await query(
      'INSERT INTO revoked_tokens (token_hash, expires_at) VALUES ($1, to_timestamp($2)) ON CONFLICT DO NOTHING',
      [key, decoded.exp]
    );
    await query('DELETE FROM revoked_tokens WHERE expires_at <= NOW()');
  } catch (error) {
    logger.warn('Sign-out not saved', { error: error.message });
  }
}

async function isRevoked(token) {
  await load();
  return revoked.has(hash(token));
}

module.exports = { add, isRevoked };
