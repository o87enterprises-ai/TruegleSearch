const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const { requestLogger } = require('./middleware/requestLog');
require('dotenv').config();

const config = require('./config/env');
const { generalLimiter, authLimiter, mapsLimiter, suspiciousBotLimiter, apiClientLimiter, searchLimiter } = require('./middleware/rateLimit');
const { botDetection, blockBadBots } = require('./middleware/botDetection');
const { isAllowedOrigin, corsRejection } = require('./middleware/corsOrigins');
const { privacyMiddleware, noTrackMiddleware, searchPrivacyMiddleware } = require('./middleware/privacy');
const { securityHeaders, contentPolicyMiddleware } = require('./middleware/security');
const { attributionMiddleware } = require('./middleware/attribution');
const database = require('./utils/database'); // Use PostgreSQL connection wrapper
const logger = require('./utils/logger');

const app = express();
const PORT = config.port;

// Running behind Vercel's proxy: trust the first proxy hop so express-rate-limit
// (and req.ip / secure cookies) read the real client IP from X-Forwarded-For.
app.set('trust proxy', 1);

// First, so nothing runs for a request that skipped our Cloudflare zone.
app.use(require('./middleware/cloudflare').originLock);

// CORS - must run before all other middleware. The allow-list and the reasoning behind
// it live in middleware/corsOrigins.js (no wildcards on hosts anyone can publish to).
const corsOptions = {
  origin: function (origin, callback) {
    if (isAllowedOrigin(origin, {
      frontendUrl: config.frontendUrl,
      isProduction: process.env.NODE_ENV === 'production',
    })) {
      return callback(null, true);
    }
    logger.warn(`CORS blocked origin: ${String(origin).slice(0, 120)}`);
    callback(corsRejection(origin));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH', 'HEAD'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'Accept',
    'X-Requested-With',
    'Origin',
    'Access-Control-Request-Method',
    'Access-Control-Request-Headers',
    'ngrok-skip-browser-warning',
    'User-Agent',
    'Cache-Control',
    'Pragma'
  ],
  exposedHeaders: [
    'Content-Range',
    'X-Content-Range',
    'X-Total-Count',
    'Access-Control-Allow-Origin',
    'Access-Control-Allow-Credentials'
  ],
  maxAge: 600,
  preflightContinue: false,
  optionsSuccessStatus: 204
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

// Security middleware - Relaxed for development and ngrok
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        // No ad networks (docs/AD-POLICY.md): the old AdSense hosts were removed 2026-11-10.
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          "'unsafe-eval'",
          'https://apis.google.com',
          'https://js.stripe.com',
          'https://api.mapbox.com',
        ],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://api.mapbox.com', 'https://fonts.googleapis.com'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:', 'http:'],
        connectSrc: [
          "'self'",
          'https://api.mapbox.com',
          'https://events.mapbox.com',
          'https://*.tiles.mapbox.com',
          'https://api.tomtom.com',
          'https://api.radar.io',
          'https://js.stripe.com',
          'wss:',
          'ws:',
        ],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        frameSrc: ["'self'", 'https://js.stripe.com', 'https://www.paypal.com'],
        workerSrc: ["'self'", 'blob:'],
        childSrc: ["'self'", 'blob:'],
        mediaSrc: ["'self'", 'blob:', 'data:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }
  })
);

// Rate limiting
app.use(generalLimiter);

// Privacy middleware - anonymize IPs before any logging
app.use(privacyMiddleware);
app.use(noTrackMiddleware);

// Additional security headers
app.use(securityHeaders);
app.use(contentPolicyMiddleware);

// Attribution watermark - stamps every response with a Truegle provenance tag
app.use(attributionMiddleware);

// Bot detection - annotates req.botInfo for downstream enforcement
app.use(botDetection);

// Compression
app.use(compression());

// HTTP request logging -> Winston. Method, path (no query string), status, size
// and time — never the client IP, the search text in a URL, the referrer or the
// user agent. See middleware/requestLog.js.
app.use(requestLogger(logger.stream));

// Ngrok bypass header
app.use((req, res, next) => {
  res.setHeader('ngrok-skip-browser-warning', 'true');
  res.setHeader('Link', '<https://truegle.info/donate>; rel="payment"');
  next();
});

// Stripe webhook needs raw body BEFORE express.json() parses it
app.use('/api/payment/webhook', express.raw({ type: 'application/json' }));

// Body parsing middleware
// 10mb was the old JSON ceiling on every route, unauthenticated, held in memory.
// The biggest legitimate body is a shared thread (256 KB, services/ShareService.js);
// audio uploads go through multer, not this parser.
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb', parameterLimit: 1000 }));

// Serve static files from public directory (for test.html)
app.use(express.static('public'));

// SEO: sitemap.xml (uses SitemapGenerator util)
app.get('/sitemap.xml', (req, res) => {
  try {
    const SitemapGenerator = require('./utils/sitemap');
    const baseURL = (config.frontendUrl || 'https://truegle.info').replace(/\/$/, '');
    const generator = new SitemapGenerator(baseURL);
    // hreflang cluster shared by the home + localized landing pages.
    const alternates = [
      { hreflang: 'en', href: `${baseURL}/` },
      { hreflang: 'de', href: `${baseURL}/de` },
      { hreflang: 'es', href: `${baseURL}/es` },
      { hreflang: 'fr', href: `${baseURL}/fr` },
      { hreflang: 'nl', href: `${baseURL}/nl` },
      { hreflang: 'pt-BR', href: `${baseURL}/pt` },
      { hreflang: 'x-default', href: `${baseURL}/` },
    ];
    generator.addURL('/', null, 'daily', 1.0, alternates);
    generator.addURL('/search', null, 'daily', 0.9);
    generator.addURL('/green', null, 'weekly', 0.6);
    generator.addURL('/privacy-resource-hub', null, 'monthly', 0.9);
    // Localized landing pages for the markets that send us traffic.
    generator.addURL('/de', null, 'weekly', 0.8, alternates);
    generator.addURL('/es', null, 'weekly', 0.8, alternates);
    generator.addURL('/fr', null, 'weekly', 0.8, alternates);
    generator.addURL('/nl', null, 'weekly', 0.8, alternates);
    generator.addURL('/pt', null, 'weekly', 0.8, alternates);
    res.header('Content-Type', 'application/xml');
    res.send(generator.generateSitemap());
  } catch (error) {
    res.status(500).send('Error generating sitemap');
  }
});

// SEO: robots.txt
app.get('/robots.txt', (req, res) => {
  const baseURL = (config.frontendUrl || 'https://truegle.info').replace(/\/$/, '');
  res.type('text/plain').send(
    `User-agent: *\nAllow: /\nDisallow: /auth/\nDisallow: /onboarding\nDisallow: /settings\n\nSitemap: ${baseURL}/sitemap.xml\n`
  );
});

/**
 * The API index — what somebody gets for hitting the host with a browser.
 *
 * A public API needs a front door. Before this, api.truegle.info answered a
 * bare GET with an HTML 404 from the SPA fallback, which tells a reader nothing
 * and tells a reviewer less. Reddit's Devvit platform only allow-lists an
 * outbound domain when the API behind it is "publicly documented and publicly
 * accessible"; a machine-readable index that points at the human page is the
 * cheapest possible proof of both.
 *
 * Deliberately hand-written rather than generated from the routes: this lists
 * what is PROMISED to outside callers, which is a much smaller set than what
 * happens to be mounted. An endpoint appearing here is a commitment to keep it
 * working.
 */
app.get(['/', '/api'], (req, res) => {
  const site = (config.frontendUrl || 'https://truegle.info').replace(/\/$/, '');
  res.json({
    name: 'Truegle Search API',
    description:
      'Public web search. One endpoint, no API key and no account required.',
    documentation: `${site}/developers`,
    terms: `${site}/terms`,
    privacy: `${site}/privacy`,
    contact: 'truegleai@proton.me',
    endpoints: [
      {
        method: 'POST',
        path: '/api/search',
        summary: 'Search the web. Returns JSON results.',
        headers: {
          'Content-Type': 'application/json',
          'X-Truegle-Client':
            'required — a short name for your project. Anonymous automation is refused with 403.',
        },
        body: {
          query: 'string, required, 1-300 characters',
          mode: 'string, optional — blue-pill (default), red-pill, ocean, green',
          filters: 'object, optional',
        },
      },
      {
        method: 'GET',
        path: '/api/health',
        summary: 'Service status.',
      },
    ],
    rateLimit:
      '30 requests per minute per IP for declared clients. Exceeding it returns 429 — '
      + 'back off rather than retrying immediately.',
  });
});

// Health check endpoint
app.get('/api/health', async (req, res) => {
  try {
    const db = await database.healthCheck();
    const healthy = db.status === 'healthy';

    // Always HTTP 200: Render's healthCheckPath is this route, and a non-200 during a
    // brief database blip would fail the deploy / restart the service. The BODY is the
    // signal — uptime monitors should alert on status !== 'OK'. Only the state word is
    // exposed, never the driver's error message.
    res.status(200).json({
      status: healthy ? 'OK' : 'DEGRADED',
      database: db.status,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    res.status(200).json({
      status: 'DEGRADED',
      database: 'unknown',
      timestamp: new Date().toISOString(),
    });
  }
});

/**
 * Which YouTube front-ends are answering right now, and which are sitting out
 * a cooldown. Without this the rotation is invisible: "transcripts are slow"
 * and "nine of twelve instances are cooling down" look identical from outside,
 * and the second one is the answer.
 *
 * Base URLs of public instances only — no credentials, nothing per-user.
 */
app.get('/api/health/youtube', (req, res) => {
  const pool = require('./services/YouTubeGateway').poolStatus();
  res.json({
    ready: pool.filter((p) => p.ready).length,
    total: pool.length,
    pool,
  });
});

// API routes
// `apiClientLimiter` and `suspiciousBotLimiter` are mutually exclusive by
// construction — each skips the case the other handles — so exactly one applies
// to any request, and a browser visitor is untouched by both.
app.use('/api/search', [blockBadBots, apiClientLimiter, suspiciousBotLimiter, searchPrivacyMiddleware, require('./routes/search')]);
app.use('/api/auth', [authLimiter, require('./routes/auth')]);
app.use('/api/analytics', require('./routes/analytics').router);
app.use('/api/tokens', require('./routes/tokens'));
// Rewards reworked 2026-07-28 to OFFER/CONVERSION-based (Adsterra pays on
// conversions, not views/clicks): users earn a revenue-share of real, network-
// confirmed offer conversions attributed via a per-user ref and credited by a
// secret-gated S2S postback (see routes/rewards.js + RewardsService.js).
app.use('/api/rewards', require('./routes/rewards'));
// Admin-only (ADMIN_API_KEY via x-admin-key header): manual reward crediting
// after verifying a user's forwarded conversion-confirmation email.
// authLimiter: the shared key must not be guessable at full speed.
app.use('/api/admin', [authLimiter, require('./routes/admin')]);
// Geo-targeted ad configuration (IP country-of-origin -> highest-CPM zones)
app.use('/api/creators', require('./routes/creators'));
app.use('/api/cron', require('./routes/cron'));
app.use('/api/lang', require('./routes/lang'));
app.use('/api/embed', require('./routes/embed'));
app.use('/api/session', require('./routes/session'));
app.use('/api/ai', require('./routes/ai'));
app.use('/api/prompts', require('./routes/prompts'));
app.use('/api/weather', require('./routes/weather'));
app.use('/api/radar', [mapsLimiter, require('./routes/radar')]);
app.use('/api/maps', [mapsLimiter, require('./routes/maps')]);
// Live intelligence layers for every map surface. Proxied, never fetched from
// the browser — see services/OsirisService.js for why that is a privacy
// requirement rather than a CORS workaround.
app.use('/api/osiris', [mapsLimiter, require('./routes/osiris')]);
app.use('/api/shopping', require('./routes/shopping'));
// An endless feed hammers this, and it was mounted bare — no limiter, no bot
// blocking, unlike /api/search. GitHub's unauthenticated search allows 10
// requests a minute for the whole server, so one scroller could exhaust it for
// everyone. `searchLimiter` keys on user-or-IP at 30/min.
app.use('/api/social', [searchLimiter, require('./routes/social')]);
app.use('/api/social-auth', require('./routes/socialAuth'));
app.use('/api/open-search', [searchLimiter, require('./routes/openSearch')]);
app.use('/api/osint', require('./routes/osint'));
app.use('/api/contact', require('./routes/contact'));
app.use('/api/shodan', require('./routes/shodan'));
app.use('/api/paypal', require('./routes/paypal'));
app.use('/api/voice', require('./routes/voice'));
app.use('/api/unsplash', require('./routes/unsplash'));
app.use('/api/osint-tools', require('./routes/osint-proxy'));
app.use('/api/payment', require('./routes/payment'));
app.use('/api/extract', require('./routes/extract'));
app.use('/api/link', require('./routes/link'));
app.use('/api/share', require('./routes/share'));
app.use('/api/move', require('./routes/moveLists'));
app.use('/api/type', require('./routes/typing'));
app.use('/api/reels', require('./routes/reels'));
app.use('/api/media', require('./routes/media'));
app.use('/api/player', require('./routes/player'));
app.use('/api/stations', [searchLimiter, require('./routes/stations')]);
app.use('/api/music', [searchLimiter, require('./routes/music')]);
app.use('/api/news', require('./routes/news'));

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    error: 'Not Found',
    message: 'The requested resource was not found.',
  });
});

// Global error handler
app.use((err, req, res, next) => {
  // A browser from an origin we don't allow. Already warned about once in the cors()
  // origin check; answering it as a server error (500 + error log) was misleading and
  // let any such page fill the error log.
  if (err.corsRejected) {
    return res.status(403).json({ error: 'Forbidden', message: 'Origin not allowed' });
  }

  logger.logError(err, req);

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: 'Bad Request',
      message: 'Invalid JSON payload',
    });
  }

  res.status(err.status || 500).json({
    error: 'Internal Server Error',
    message:
      config.env === 'development' ? err.message : 'Something went wrong',
  });
});

// Run any outstanding auto-migrations (idempotent — uses IF NOT EXISTS).
// Keeps schema in sync on Vercel deploys without a manual migration step.
//
// Two migration directories exist for historical reasons — both are scanned:
//   apps/backend/migrations/     — the main numbered schema (001-009: users,
//                                  tokens, rewards, shared_threads, ...)
//   apps/backend/db/migrations/  — the AI-prompt-management subsystem
// (`shared_threads`, used by the chat/investigation Share feature, lives in
// the first directory — it was silently never created because this function
// used to only scan the second one.)
const { query: dbQuery } = require('./db/connection');
const fs = require('fs');
const path = require('path');
// APPLIED MIGRATIONS ARE REMEMBERED. This used to replay every .sql file on
// every cold start. On Vercel that is every few minutes, and one file alone
// took 12.7s — on the shared pool, while the visitor who triggered the cold
// start waited behind it. A migration that succeeded (or failed only because
// its object already exists) is recorded in schema_migrations and never
// replayed; anything else is retried next cold start, so a genuinely broken
// file still shows up in the logs.
const ALREADY_EXISTS = new Set(['42701', '42P07', '42710', '42P06', '42723']);
// schema_migrations has two shapes in the wild: this boot path creates `id`,
// but scripts/run-migrations.js (and the production Neon DB) use `filename`.
// Read whichever exists so a boot against either never breaks; the column name
// comes from a fixed whitelist, never from input.
let migrationKeyCol = 'id';
async function runMigrationsIn(migrationsDir, applied, prefix = '') {
  const files = fs.readdirSync(migrationsDir)
    .filter(f => f.endsWith('.sql') && !f.includes('rollback'))
    .sort();
  for (const file of files) {
    const id = prefix + file;
    if (applied.has(id)) continue;
    try {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await dbQuery(sql);
      await dbQuery(`INSERT INTO schema_migrations (${migrationKeyCol}) VALUES ($1) ON CONFLICT DO NOTHING`, [id]);
    } catch (err) {
      if (ALREADY_EXISTS.has(err.code)) {
        await dbQuery(`INSERT INTO schema_migrations (${migrationKeyCol}) VALUES ($1) ON CONFLICT DO NOTHING`, [id]).catch(() => {});
      }
      logger.warn(`Auto-migration ${file} skipped/failed: ${err.message}`);
    }
  }
}
async function autoMigrate() {
  // Never fatal — the server runs on its in-memory fallbacks without a DB.
  let applied;
  try {
    await dbQuery('CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
    const cols = await dbQuery(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'schema_migrations' AND column_name IN ('id', 'filename')"
    );
    const names = cols.rows.map(r => r.column_name);
    migrationKeyCol = names.includes('id') ? 'id' : 'filename';
    const { rows } = await dbQuery(`SELECT ${migrationKeyCol} AS k FROM schema_migrations`);
    applied = new Set(rows.map(r => r.k));
  } catch (err) {
    logger.warn(`Auto-migration skipped, database unavailable: ${err.message}`);
    return;
  }
  await runMigrationsIn(path.join(__dirname, 'migrations'), applied);
  await runMigrationsIn(path.join(__dirname, 'db', 'migrations'), applied, 'db/');
}

// Start server with database connection
const startServer = async () => {
  try {
    // A database outage (e.g. Neon's monthly compute quota) must not take search
    // and the feed down with it: start anyway, DB-backed routes fail on their own.
    await database.connect()
      .catch(err => logger.error('Starting without database', { error: err.message }));
    await autoMigrate();

    app.listen(PORT, () => {
      logger.info('Truegle Backend Server started', {
        port: PORT,
        environment: config.env,
        frontendUrl: config.frontendUrl,
        database: database.isConnected ? 'Connected' : 'Using in-memory store',
      });
    });
  } catch (error) {
    logger.error('Failed to start server', { error: error.message });
    process.exit(1);
  }
};

// Only start server if not in Vercel serverless environment
if (process.env.VERCEL !== '1') {
  startServer();
} else {
  // Initialize database connection for serverless
  database.connect()
    .then(() => autoMigrate())
    .catch(err => {
      logger.error('Database connection failed in serverless', { error: err.message });
    });
}

module.exports = app;
