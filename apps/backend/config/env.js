const Joi = require('joi');

// Environment variables schema for validation
const envVarsSchema = Joi.object({
  // Server Configuration
  NODE_ENV: Joi.string()
    .default('production'),
  PORT: Joi.number().default(3001),
  FRONTEND_URL: Joi.string().uri().default('http://localhost:5173'),

  // Security
  JWT_SECRET: Joi.string().required().description('JWT secret key'),
  ENCRYPTION_KEY: Joi.string()
    .required()
    .description('Encryption key for sensitive data'),

  // Search API Keys (These should NEVER be exposed to frontend)
  //
  // Google CSE is OPTIONAL. It was required back when it was the primary web
  // provider; SearXNG has been primary since (SEARXNG_PRIMARY=true) and the CSE
  // key currently 403s on its own free-tier quota. Requiring it meant the whole
  // backend refused to boot over a credential it no longer searches with. Every
  // call site in SearchService is already guarded by
  // `this.googleApiKey && this.googleSearchEngineId`, and performGoogleSearch /
  // performGoogleImageSearch early-return when unset, so an absent key simply
  // drops Google from the provider fan-out.
  GOOGLE_API_KEY: Joi.string()
    .optional()
    .description('Google Custom Search API Key (optional — SearXNG is primary)'),
  GOOGLE_SEARCH_ENGINE_ID: Joi.string()
    .optional()
    .description('Google Custom Search Engine ID (optional — SearXNG is primary)'),
  NEWS_API_KEY: Joi.string().optional().description('NewsAPI.org API Key'),
  BING_API_KEY: Joi.string().optional().description('Bing Web Search API Key'),
  YOUTUBE_API_KEY: Joi.string().optional().description('YouTube Data API Key'),

  // Weather API Keys
  OPENWEATHER_API_KEY: Joi.string().optional().description('OpenWeather API Key'),
  OPENWEATHER_API_KEY_2: Joi.string().optional().description('OpenWeather API Key 2'),

  // AI API Keys
  HUGGINGFACE_API_KEY: Joi.string().optional().description('HuggingFace API Key - Deprecated'),
  OPENROUTER_API_KEY: Joi.string().optional().description('OpenRouter API Key'),
  OPENROUTER_API_KEY_UNLIMITED: Joi.string().optional().description('OpenRouter Unlimited API Key'),
  OPENROUTER_API_KEY_2: Joi.string().optional().description('OpenRouter API Key 2'),
  OPENROUTER_API_KEY_3: Joi.string().optional().description('OpenRouter API Key 3'),
  OPENROUTER_API_KEY_4: Joi.string().optional().description('OpenRouter Unlimited API Key 2'),
  OPENROUTER_API_KEY_5: Joi.string().optional().description('OpenRouter API Key 5'),
  OPENROUTER_API_KEY_6: Joi.string().optional().description('OpenRouter API Key 6'),
  GEMINI_API_KEY: Joi.string().optional().description('Google Gemini API Key'),
  // gemini-2.0-flash was retired (404 "no longer available"); Google's own
  // error names gemini-3.8-flash as the replacement.
  GEMINI_MODEL: Joi.string().optional().default('gemini-3.8-flash').description('Gemini model id'),
  OPENAI_API_KEY: Joi.string().optional().description('OpenAI API Key (Backup AI Provider)'),
  ANTHROPIC_API_KEY: Joi.string().optional().description('Anthropic Claude API Key'),
  DEEPSEEK_API_KEY: Joi.string().optional().description('DeepSeek API Key - Deprecated - DO NOT USE'),
  NEPHESH_BASE_URL: Joi.string().optional().description('Nephesh 1.3 API Base URL (self-hosted Ollama-compatible server — Truegle\'s own model, first-priority AI provider)'),
  NEPHESH_MODEL: Joi.string().optional().default('nephesh:1.3').description('Nephesh model tag as served (pinned; upgrades are a HANDOFF.md entry)'),
  NEPHESH_AUTH_TOKEN: Joi.string().optional().description('Shared-secret bearer token for the remote Nephesh instance behind its auth proxy (required for non-localhost URLs)'),
  OLLAMA_BASE_URL: Joi.string().optional().default('http://localhost:11434').description('Ollama API Base URL (local server, or a self-hosted remote box e.g. AWS)'),
  OLLAMA_MODEL: Joi.string().optional().default('qwen3-coder:480b').description('Ollama Model Name (supports cloud models when signed in)'),
  OLLAMA_AUTH_TOKEN: Joi.string().optional().description('Shared-secret bearer token for a remote Ollama instance sitting behind an auth proxy'),
  NVIDIA_API_KEY: Joi.string().optional().description('NVIDIA NIM API Key (integrate.api.nvidia.com)'),
  NVIDIA_MODEL: Joi.string().optional().default('nvidia/nemotron-3-ultra-550b-a55b').description('NVIDIA NIM model id'),
  GROQ_API_KEY: Joi.string().optional().description('Groq API Key (console.groq.com) — free tier, no credit card'),
  GROQ_API_KEY_2: Joi.string().optional().description('Groq API Key 2 — rotated to when key 1 rate-limits'),
  GROQ_API_KEY_3: Joi.string().optional().description('Groq API Key 3 — rotated to when key 2 rate-limits'),
  GROQ_API_KEY_4: Joi.string().optional().description('Groq API Key 4 — rotated to when key 3 rate-limits'),
  GROQ_API_KEY_5: Joi.string().optional().description('Groq API Key 5 — rotated to when key 4 rate-limits'),
  // Groq meters rate limits PER ORGANIZATION, so keys are grouped by org:
  // GROQ_ORG_1_KEYS..GROQ_ORG_20_KEYS each hold one org's comma-separated keys.
  // GROQ_API_KEYS / GROQ_API_KEY_n still work and are treated as one org each.
  GROQ_ORG_1_KEYS: Joi.string().optional().description('Groq org 1 — comma separated keys sharing one rate-limit bucket'),
  GROQ_API_KEYS: Joi.string().optional().description('Ungrouped Groq keys — comma/whitespace separated, each assumed its own org'),
  // Groq retired every Llama chat model — the old llama-3.3-70b-versatile default
  // 404s ("model does not exist"), which took every AI surface down. gpt-oss-120b
  // is the largest general chat model Groq still serves and the closest successor
  // to a 70B. Verify against /v1/models before changing this again.
  GROQ_MODEL: Joi.string().optional().default('openai/gpt-oss-120b').description('Groq model id'),
  // gpt-oss models emit reasoning tokens before visible content, and they are not
  // cheap: an unset effort spent 235 of 251 completion tokens reasoning about a
  // six-word answer. 'low' cuts that to ~50 for the same result. On a free tier
  // metered by TPM/TPD that is the difference between the key pool buying real
  // headroom and the model eating it. Only sent to models that accept it.
  GROQ_REASONING_EFFORT: Joi.string().valid('low', 'medium', 'high').optional().default('low')
    .description('Reasoning budget for gpt-oss models; lower spends fewer tokens per answer'),
  // Vision-capable model, used only for image-attached chat turns.
  GROQ_VISION_MODEL: Joi.string().optional().default('qwen/qwen3.8-27b').description('Groq vision model id'),
  // Tried in order after GROQ_MODEL; a model Groq reports as retired is struck
  // off for the process. Leave unset for the built-in free-tier chain.
  GROQ_FALLBACK_MODELS: Joi.string().optional().description('Comma-separated Groq model ids to fall back through'),

  // Radar API (Maps)
  RADAR_LIVE_SECRET_KEY: Joi.string().optional().description('Radar Live Secret Key'),
  RADAR_LIVE_PUBLISHABLE_KEY: Joi.string().optional().description('Radar Live Publishable Key'),
  RADAR_TEST_SECRET_KEY: Joi.string().optional().description('Radar Test Secret Key'),
  RADAR_TEST_PUBLISHABLE_KEY: Joi.string().optional().description('Radar Test Publishable Key'),

  // Mapbox API (Alternative Maps Provider)
  MAPBOX_ACCESS_TOKEN: Joi.string().optional().description('Mapbox Access Token'),

  // TomTom API (Alternative Maps Provider)
  TOMTOM_API_KEY: Joi.string().optional().description('TomTom API Key'),

  // SERP API (Google Search Scraping Fallback)
  SERP_API_KEY: Joi.string().optional().description('SerpApi API Key'),
  // HOLDING A KEY IS NOT AUTHORISING SPEND. SerpApi was being called
  // automatically whenever the free providers came back thin, with no cap and
  // no counter — which is how "your searches are exhausted" arrived by email
  // before it ever appeared in a log. Under a $0 budget a paid provider stays
  // shut until somebody names a number here, on purpose.
  SERP_DAILY_LIMIT: Joi.number().integer().min(0).default(0)
    .description('Max SerpApi calls per UTC day. 0 = never call it, even with a key configured.'),

  // Deepgram API (Voice Search — legacy)
  DEEPGRAM_API_KEY: Joi.string().optional().description('Deepgram API Key'),

  // Speech-to-text (voice search). Defaults to Groq-hosted open-source Whisper
  // (reuses the GROQ_API_KEY pool, free tier). Point STT_BASE_URL at a
  // self-hosted OpenAI-compatible Whisper server (whisper.cpp / faster-whisper)
  // to drop the external dependency — no code change needed.
  STT_BASE_URL: Joi.string().optional().description('OpenAI-compatible STT base URL (default: Groq)'),
  STT_MODEL: Joi.string().optional().description('STT model id (default: whisper-large-v3-turbo)'),
  STT_API_KEY: Joi.string().optional().description('STT key for a non-Groq/self-hosted endpoint'),

  // Ensemble Social Media API
  ENSEMBLE_SOCIAL_API_KEY: Joi.string().optional().description('Ensemble Social Media API Key'),

  // Apify API (Social Media Scrappers)
  APIFY_API_KEY: Joi.string().optional().description('Apify API Key'),

  // Hunter.io API (OSINT)
  HUNTER_IO_API_KEY: Joi.string().optional().description('Hunter.io API Key'),

  // Extended OSINT microservice & optional native CLI tools (PhoneInfoga, Sherlock, Maigret, Holehe, GHunt, Mosint)
  OSINT_SERVICE_URL: Joi.string().uri().optional().description('URL of the services/osint-python microservice (e.g. Cloudflare Tunnel, HF Space, or http://localhost:7860)'),
  OSINT_SERVICE_TOKEN: Joi.string().optional().description('Bearer token for OSINT_SERVICE_URL'),
  OSINT_SERVICE_TIMEOUT: Joi.number().integer().min(1000).max(120000).default(25000).description('Timeout in ms for extended OSINT service calls'),
  OSINT_CLI_ENABLED: Joi.boolean().default(false).description('Enable local/VM native OSINT CLI execution via execFile (disabled by default for serverless/Render safety)'),
  OSINT_PYTHON_BIN: Joi.string().optional().description('Path to Python binary in OSINT venv (used when OSINT_CLI_ENABLED=true)'),
  PHONEINFOGA_URL: Joi.string().uri().optional().description('Optional PhoneInfoga REST API URL (e.g. http://localhost:5000)'),
  PHONEINFOGA_BIN: Joi.string().optional().description('Optional PhoneInfoga binary path (when OSINT_CLI_ENABLED=true)'),
  MOSINT_BIN: Joi.string().optional().description('Optional Mosint binary path (when OSINT_CLI_ENABLED=true)'),
  SHERLOCK_BIN: Joi.string().optional().description('Optional Sherlock binary path (when OSINT_CLI_ENABLED=true)'),
  MAIGRET_BIN: Joi.string().optional().description('Optional Maigret binary path (when OSINT_CLI_ENABLED=true)'),
  HOLEHE_BIN: Joi.string().optional().description('Optional Holehe binary path (when OSINT_CLI_ENABLED=true)'),
  GHUNT_BIN: Joi.string().optional().description('Optional GHunt binary path (when OSINT_CLI_ENABLED=true)'),
  NUMVERIFY_API_KEY: Joi.string().optional().description('Optional NumVerify API key for PhoneInfoga'),
  GOOGLE_CSE_CX: Joi.string().optional().description('Optional Google Custom Search CX for PhoneInfoga'),

  // Shodan API
  SHODAN_API_KEY: Joi.string().optional().description('Shodan API Key'),

  // PayPal API
  PAYPAL_CLIENT_ID: Joi.string().optional().description('PayPal Client ID'),
  PAYPAL_SECRET: Joi.string().optional().description('PayPal Secret'),

  // Unsplash API
  UNSPLASH_ACCOUNT_ID: Joi.string().optional().description('Unsplash Account ID'),
  UNSPLASH_ACCESS_KEY: Joi.string().optional().description('Unsplash Access Key'),
  UNSPLASH_SECRET_KEY: Joi.string().optional().description('Unsplash Secret Key'),

  // Ad Services
  ADMOB_APP_ID: Joi.string().optional().description('Google AdMob App ID'),
  ADMOB_API_KEY: Joi.string().optional().description('Google AdMob API Key'),
  ADSENSE_PUBLISHER_ID: Joi.string()
    .optional()
    .description('Google AdSense Publisher ID'),

  // Payment Gateway
  STRIPE_SECRET_KEY: Joi.string().optional().description('Stripe Secret Key'),
  STRIPE_PUBLISHABLE_KEY: Joi.string()
    .optional()
    .description('Stripe Publishable Key'),
  STRIPE_WEBHOOK_SECRET: Joi.string()
    .optional()
    .description('Stripe Webhook Secret'),

  // Analytics
  SENTRY_DSN: Joi.string()
    .optional()
    .description('Sentry DSN for error tracking'),

  // Rate Limiting
  RATE_LIMIT_WINDOW_MS: Joi.number().default(900000), // 15 minutes
  RATE_LIMIT_MAX_REQUESTS: Joi.number().default(100),

  // Cache
  REDIS_URL: Joi.string()
    .optional()
    .description('Redis connection URL for caching'),

  // Resend Email API
  RESEND_API_KEY: Joi.string().optional().description('Resend transactional email API key'),
  RESEND_FROM_EMAIL: Joi.string().optional().default('onboarding@resend.dev'),

  // Brave Search API
  BRAVE_API_KEY: Joi.string().optional().description('Brave Search API key'),

  // Free-tier web-search top-ups. Read straight from process.env by
  // services/freeSearchApis.js (walked in order, stop when the page is full);
  // declared here so they are documented. All optional: no key = provider absent.
  SERPER_API_KEY: Joi.string().optional().description('Serper.dev key (free 2,500 queries, one-time)'),
  TAVILY_API_KEY: Joi.string().optional().description('Tavily key (free 1,000 credits/month)'),
  EXA_API_KEY: Joi.string().optional().description('Exa key (free monthly credit)'),
  MARGINALIA_API_KEY: Joi.string().optional().description('Marginalia key (free, non-commercial; "public" is rate-limited)'),

  // Last.fm (free key). Optional: the player's Radio uses it for similar artists
  // when set, and falls back to ListenBrainz when it is not. Read straight from
  // process.env by services/MusicSimilarity.js; declared here so it is documented.
  LASTFM_API_KEY: Joi.string().optional().description('Last.fm API key (similar artists for the player Radio)'),

  // SearXNG self-hosted instance URL (no API key required)
  SEARXNG_URL: Joi.string().optional().description('SearXNG instance URL e.g. https://xyz.ngrok-free.dev'),
  SEARXNG_PRIMARY: Joi.boolean().default(false).description('Query SearXNG first; paid API providers become fallback'),
  SEARXNG_PRIMARY_MIN: Joi.number().integer().min(1).default(5).description('Min SearXNG results for the instance to count as alive'),
  SEARXNG_SUFFICIENT: Joi.number().integer().min(1).default(20).description('SearXNG results that count as a full page; below this the API providers top up'),
  SEARXNG_MIN_ENGINES: Joi.number().integer().min(1).default(2).description('Distinct SearXNG engines that must answer before the API providers are skipped'),
  // Anonymous "proxied page view" (Startpage-style). When the SearXNG host runs a
  // result proxy (Morty / SearXNG `result_proxy`), set these so the backend can
  // attach a signed proxy link to each result. URL points at the proxy root; the
  // key is the base64 of the proxy's HMAC key (the same `!!binary` value used in
  // SearXNG settings.yml → result_proxy.key). Unset → feature off (no behavior change).

  // YouTube blocks datacenter IPs (Vercel/AWS) with a captcha wall, which breaks
  // transcript extraction in production. Set this to an HTTP(S) proxy
  // (ideally residential/rotating) to route transcript fetches through it.
  // Format: http://user:pass@host:port  — unset → direct (works locally only).
  TRANSCRIPT_PROXY_URL: Joi.string().optional().description('HTTP(S) proxy for YouTube transcript fetches (bypasses datacenter-IP captcha)'),
  // Comma-separated Invidious/Piped-compatible instances. Transcripts are pulled
  // from these front-ends FIRST — they fetch YouTube from their own IPs, so
  // YouTube can't rate-limit Truegle's server. The direct watch-page scrape is
  // only a last-resort fallback. Same decentralized pathway SearXNG uses for YT.
  TRANSCRIPT_INVIDIOUS_INSTANCES: Joi.string().optional().description('Comma-separated Invidious instance base URLs for transcript fetching'),

  // Reddit — the only social provider that can serve a real home feed for
  // free. Absent by default: the adapter runs in demo mode until both are set.
  REDDIT_CLIENT_ID: Joi.string().optional().description('Reddit OAuth client id'),
  REDDIT_CLIENT_SECRET: Joi.string().optional().description('Reddit OAuth client secret'),
  // Reddit rejects generic agents outright and 429s them fast. Named here so
  // it is configurable per deployment rather than hardcoded in the fetcher.
  REDDIT_USER_AGENT: Joi.string().optional().description('Reddit API User-Agent, e.g. TruegleSearch/1.0 by u/name'),

  // Google OAuth

  // Bright Data (web scraping proxy)
  BRIGHT_DATA_API_KEY: Joi.string().optional().description('Bright Data API key'),

  // PostgreSQL (Neon)
  DATABASE_URL: Joi.string().optional().description('PostgreSQL connection string'),

  // Email Service (for notifications)
  SMTP_HOST: Joi.string().optional(),
  SMTP_PORT: Joi.number().optional(),
  SMTP_USER: Joi.string().optional(),
  SMTP_PASS: Joi.string().optional(),

  // File Upload
  MAX_FILE_SIZE: Joi.number().default(5242880), // 5MB
  ALLOWED_FILE_TYPES: Joi.string().default('image/jpeg,image/png,image/gif'),
}).unknown();

// A secret pasted into a dashboard often carries a trailing newline or space.
// Sent as a header it makes Node throw "Invalid character in header content"
// on every call: the Radar key did exactly that, so every map lookup failed
// (seen 2026-10-01). No value here is meant to begin or end with whitespace.
const trimmedEnv = Object.fromEntries(
  Object.entries(process.env).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]),
);
const { value: envVars, error } = envVarsSchema.validate(trimmedEnv);

if (error) {
  throw new Error(`Config validation error: ${error.message}`);
}

/**
 * Group every Groq key the environment carries by the ORGANIZATION it belongs
 * to. Groq enforces rate limits per org, not per key, so keys sharing an org
 * share one bucket — the pool has to know which keys are siblings or it will
 * waste requests discovering that a key's org-mates are limited too.
 *
 *   GROQ_ORG_1_KEYS..GROQ_ORG_20_KEYS — one org per variable, keys comma separated
 *   GROQ_API_KEYS                     — ungrouped pool; each key assumed its own org
 *   GROQ_API_KEY, GROQ_API_KEY_2..50  — ungrouped legacy slots, same assumption
 *
 * Treating an ungrouped key as its own org is the safe default: it preserves
 * the old behaviour exactly. It only costs a wasted round-trip if two of them
 * turn out to be org-mates — move those into a GROQ_ORG_n_KEYS var to fix that.
 * Duplicates are dropped so a key listed twice doesn't get double the traffic.
 */
const GROQ_KEY_SLOT_LIMIT = 50;
const GROQ_ORG_SLOT_LIMIT = 20;

function collectGroqOrgs(env) {
  const seen = new Set();
  const orgs = [];
  const split = (raw) => String(raw || '')
    .split(/[\s,;]+/)
    .map(k => k.trim())
    .filter(k => k && !seen.has(k) && seen.add(k));

  for (let n = 1; n <= GROQ_ORG_SLOT_LIMIT; n++) {
    const keys = split(env[`GROQ_ORG_${n}_KEYS`]);
    if (keys.length) orgs.push({ label: `org${n}`, keys });
  }

  const ungrouped = [
    ...split(env.GROQ_API_KEYS),
    ...split(env.GROQ_API_KEY),
  ];
  for (let n = 2; n <= GROQ_KEY_SLOT_LIMIT; n++) ungrouped.push(...split(env[`GROQ_API_KEY_${n}`]));
  ungrouped.forEach((key, i) => orgs.push({ label: `ungrouped${i + 1}`, keys: [key] }));

  return orgs;
}

const groqOrgs = collectGroqOrgs(envVars);
const groqKeys = groqOrgs.flatMap(org => org.keys);

// Environment configuration
const config = {
  env: envVars.NODE_ENV,
  port: envVars.PORT,
  frontendUrl: envVars.FRONTEND_URL,

  // Security
  jwtSecret: envVars.JWT_SECRET,
  encryptionKey: envVars.ENCRYPTION_KEY,

  // Search APIs
  searchApis: {
    google: {
      apiKey: envVars.GOOGLE_API_KEY,
      searchEngineId: envVars.GOOGLE_SEARCH_ENGINE_ID,
    },
    news: {
      apiKey: envVars.NEWS_API_KEY,
    },
    bing: {
      apiKey: envVars.BING_API_KEY,
    },
    youtube: {
      apiKey: envVars.YOUTUBE_API_KEY,
    },
    weather: {
      apiKey: envVars.OPENWEATHER_API_KEY,
      apiKey2: envVars.OPENWEATHER_API_KEY_2,
    },
  },

  // AI Services
  ai: {
    huggingface: {
      apiKey: envVars.HUGGINGFACE_API_KEY,
    },
    openRouter: {
      apiKey: envVars.OPENROUTER_API_KEY,
      apiKeyUnlimited: envVars.OPENROUTER_API_KEY_UNLIMITED,
      keys: [
        envVars.OPENROUTER_API_KEY_2,
        envVars.OPENROUTER_API_KEY_3,
        envVars.OPENROUTER_API_KEY_4,
        envVars.OPENROUTER_API_KEY_5,
        envVars.OPENROUTER_API_KEY_6,
      ].filter(k => k),
    },
    openai: {
      apiKey: envVars.OPENAI_API_KEY,
    },
    anthropic: {
      apiKey: envVars.ANTHROPIC_API_KEY,
    },
    gemini: {
      apiKey: envVars.GEMINI_API_KEY,
      model: envVars.GEMINI_MODEL,
    },
    nephesh: {
      baseUrl: envVars.NEPHESH_BASE_URL,
      model: envVars.NEPHESH_MODEL,
      authToken: envVars.NEPHESH_AUTH_TOKEN,
    },
    ollama: {
      baseUrl: envVars.OLLAMA_BASE_URL,
      model: envVars.OLLAMA_MODEL,
      authToken: envVars.OLLAMA_AUTH_TOKEN,
    },
    nvidia: {
      apiKey: envVars.NVIDIA_API_KEY,
      model: envVars.NVIDIA_MODEL,
    },
    groq: {
      // First pooled key when only GROQ_API_KEYS is set, so callers that read
      // .apiKey directly still work.
      apiKey: envVars.GROQ_API_KEY || groqKeys[0],
      model: envVars.GROQ_MODEL,
      // Vision-capable model for image-attached chat turns (extract/describe
      // an uploaded image). Only used when a request carries an image — the
      // default text model doesn't understand image_url content parts.
      visionModel: envVars.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b',
      fallbackModels: (envVars.GROQ_FALLBACK_MODELS || '').split(',').map(m => m.trim()).filter(Boolean),
      reasoningEffort: envVars.GROQ_REASONING_EFFORT,
      keys: groqKeys,
      orgs: groqOrgs,
    },
    deepseek: {
      apiKey: envVars.DEEPSEEK_API_KEY, // DEPRECATED - DO NOT USE
    },
  },

  // Speech-to-text for voice search (open-source Whisper, Groq-hosted by default).
  // No key list here — on Groq it leases from the shared GroqKeyPool.
  stt: {
    baseUrl: envVars.STT_BASE_URL || 'https://api.groq.com/openai/v1',
    model: envVars.STT_MODEL || 'whisper-large-v3-turbo',
    apiKey: envVars.STT_API_KEY || null,
  },

  // Maps
  maps: {
    radar: {
      live: {
        secretKey: envVars.RADAR_LIVE_SECRET_KEY,
        publishableKey: envVars.RADAR_LIVE_PUBLISHABLE_KEY,
      },
      test: {
        secretKey: envVars.RADAR_TEST_SECRET_KEY,
        publishableKey: envVars.RADAR_TEST_PUBLISHABLE_KEY,
      },
    },
    mapbox: {
      accessToken: envVars.MAPBOX_ACCESS_TOKEN,
    },
    tomtom: {
      apiKey: envVars.TOMTOM_API_KEY,
    },
  },
  serp: {
    apiKey: envVars.SERP_API_KEY,
    dailyLimit: envVars.SERP_DAILY_LIMIT,
  },

  // Email — Resend (transactional, used by EmailService) + legacy SMTP.
  // NOTE: these were previously two separate `email:` keys; the second silently
  // overrode the first, leaving config.email.resend undefined and Resend email
  // dead. Merged into one object so both survive.
  email: {
    resend: {
      apiKey: envVars.RESEND_API_KEY,
      fromEmail: envVars.RESEND_FROM_EMAIL,
    },
    smtp: {
      host: envVars.SMTP_HOST,
      port: envVars.SMTP_PORT,
      auth: {
        user: envVars.SMTP_USER,
        pass: envVars.SMTP_PASS,
      },
    },
  },

  // Brave Search
  brave: {
    apiKey: envVars.BRAVE_API_KEY,
  },

  // SearXNG (self-hosted, no API key needed)
  searxng: {
    url: envVars.SEARXNG_URL,
    primary: envVars.SEARXNG_PRIMARY,
    primaryMin: envVars.SEARXNG_PRIMARY_MIN,
    sufficient: envVars.SEARXNG_SUFFICIENT,
    minEngines: envVars.SEARXNG_MIN_ENGINES,
  },

  // Content extraction (YouTube transcripts)
  transcript: {
    proxyUrl: envVars.TRANSCRIPT_PROXY_URL,
    invidiousInstances: envVars.TRANSCRIPT_INVIDIOUS_INSTANCES
      ? envVars.TRANSCRIPT_INVIDIOUS_INSTANCES.split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean)
      : null,
  },

  // Bright Data
  brightData: {
    apiKey: envVars.BRIGHT_DATA_API_KEY,
  },

  // PostgreSQL
  database: {
    url: envVars.DATABASE_URL,
  },

  // Voice
  deepgram: {
    apiKey: envVars.DEEPGRAM_API_KEY,
  },

  // Social Media
  ensemble: {
    apiKey: envVars.ENSEMBLE_SOCIAL_API_KEY,
  },

  // Apify API
  apify: {
    apiKey: envVars.APIFY_API_KEY,
  },

  // Hunter.io API
  hunterIo: {
    apiKey: envVars.HUNTER_IO_API_KEY,
  },

  // Extended OSINT Microservice & Optional Native CLI
  osintService: {
    url: envVars.OSINT_SERVICE_URL ? envVars.OSINT_SERVICE_URL.replace(/\/+$/, '') : '',
    token: envVars.OSINT_SERVICE_TOKEN || '',
    timeout: envVars.OSINT_SERVICE_TIMEOUT,
    cliEnabled: !!envVars.OSINT_CLI_ENABLED,
    pythonBin: envVars.OSINT_PYTHON_BIN || '',
    phoneinfogaUrl: envVars.PHONEINFOGA_URL ? envVars.PHONEINFOGA_URL.replace(/\/+$/, '') : '',
    phoneinfogaBin: envVars.PHONEINFOGA_BIN || '',
    mosintBin: envVars.MOSINT_BIN || '',
    sherlockBin: envVars.SHERLOCK_BIN || '',
    maigretBin: envVars.MAIGRET_BIN || '',
    holeheBin: envVars.HOLEHE_BIN || '',
    ghuntBin: envVars.GHUNT_BIN || '',
    numverifyApiKey: envVars.NUMVERIFY_API_KEY || '',
    googleCseCx: envVars.GOOGLE_CSE_CX || '',
  },

  // Shodan API
  shodan: {
    apiKey: envVars.SHODAN_API_KEY,
  },

  // PayPal API
  paypal: {
    clientId: envVars.PAYPAL_CLIENT_ID,
    secret: envVars.PAYPAL_SECRET,
  },
  reddit: {
    clientId: envVars.REDDIT_CLIENT_ID,
    clientSecret: envVars.REDDIT_CLIENT_SECRET,
    userAgent: envVars.REDDIT_USER_AGENT || 'TruegleSearch/1.0 (aggregated feed; +https://truegle.info)',
  },

  // Unsplash API
  unsplash: {
    accountId: envVars.UNSPLASH_ACCOUNT_ID,
    accessKey: envVars.UNSPLASH_ACCESS_KEY,
    secretKey: envVars.UNSPLASH_SECRET_KEY,
  },

  // Ad Services
  ads: {
    admob: {
      appId: envVars.ADMOB_APP_ID,
      apiKey: envVars.ADMOB_API_KEY,
    },
    adsense: {
      publisherId: envVars.ADSENSE_PUBLISHER_ID,
    },
  },

  // Payment
  stripe: {
    secretKey: envVars.STRIPE_SECRET_KEY,
    publishableKey: envVars.STRIPE_PUBLISHABLE_KEY,
    webhookSecret: envVars.STRIPE_WEBHOOK_SECRET,
  },

  // Rate Limiting
  rateLimit: {
    windowMs: envVars.RATE_LIMIT_WINDOW_MS,
    max: envVars.RATE_LIMIT_MAX_REQUESTS,
  },

  // File Upload
  upload: {
    maxFileSize: envVars.MAX_FILE_SIZE,
    allowedFileTypes: envVars.ALLOWED_FILE_TYPES.split(','),
  },

  // External Services
  external: {
    sentryDsn: envVars.SENTRY_DSN,
    redisUrl: envVars.REDIS_URL,
  },
};

// Mask sensitive information for logging
config.getSafeConfig = () => {
  const safeConfig = { ...config };

  // Mask API keys and secrets
  if (safeConfig.searchApis) {
    Object.keys(safeConfig.searchApis).forEach((service) => {
      if (safeConfig.searchApis[service].apiKey) {
        safeConfig.searchApis[service].apiKey = '***MASKED***';
      }
    });
  }

  if (safeConfig.ai) {
    Object.keys(safeConfig.ai).forEach((service) => {
      if (safeConfig.ai[service].apiKey) {
        safeConfig.ai[service].apiKey = '***MASKED***';
      }
      if (safeConfig.ai[service].apiKeyUnlimited) {
        safeConfig.ai[service].apiKeyUnlimited = '***MASKED***';
      }
      if (safeConfig.ai[service].keys) {
        safeConfig.ai[service].keys = safeConfig.ai[service].keys.map(() => '***MASKED***');
      }
      if (safeConfig.ai[service].authToken) {
        safeConfig.ai[service].authToken = '***MASKED***';
      }
    });
  }

  if (safeConfig.maps) {
    if (safeConfig.maps.radar) {
      if (safeConfig.maps.radar.live) {
        if (safeConfig.maps.radar.live.secretKey) {
          safeConfig.maps.radar.live.secretKey = '***MASKED***';
        }
      }
      if (safeConfig.maps.radar.test) {
        if (safeConfig.maps.radar.test.secretKey) {
          safeConfig.maps.radar.test.secretKey = '***MASKED***';
        }
      }
    }

    if (safeConfig.maps.mapbox) {
      if (safeConfig.maps.mapbox.accessToken) {
        safeConfig.maps.mapbox.accessToken = '***MASKED***';
      }
    }

    if (safeConfig.maps.tomtom) {
      if (safeConfig.maps.tomtom.apiKey) {
        safeConfig.maps.tomtom.apiKey = '***MASKED***';
      }
    }
  }

  if (safeConfig.serp) {
    if (safeConfig.serp.apiKey) {
      safeConfig.serp.apiKey = '***MASKED***';
    }
  }

  if (safeConfig.deepgram) {
    if (safeConfig.deepgram.apiKey) {
      safeConfig.deepgram.apiKey = '***MASKED***';
    }
  }

  if (safeConfig.ensemble) {
    if (safeConfig.ensemble.apiKey) {
      safeConfig.ensemble.apiKey = '***MASKED***';
    }
  }

  if (safeConfig.apify) {
    if (safeConfig.apify.apiKey) {
      safeConfig.apify.apiKey = '***MASKED***';
    }
  }

  if (safeConfig.hunterIo) {
    if (safeConfig.hunterIo.apiKey) {
      safeConfig.hunterIo.apiKey = '***MASKED***';
    }
  }

  if (safeConfig.osintService) {
    safeConfig.osintService = { ...safeConfig.osintService };
    if (safeConfig.osintService.token) safeConfig.osintService.token = '***MASKED***';
    if (safeConfig.osintService.numverifyApiKey) safeConfig.osintService.numverifyApiKey = '***MASKED***';
  }

  if (safeConfig.shodan) {
    if (safeConfig.shodan.apiKey) {
      safeConfig.shodan.apiKey = '***MASKED***';
    }
  }

  if (safeConfig.paypal) {
    if (safeConfig.paypal.clientId) {
      safeConfig.paypal.clientId = '***MASKED***';
    }
    if (safeConfig.paypal.secret) {
      safeConfig.paypal.secret = '***MASKED***';
    }
  }
  if (safeConfig.reddit) {
    if (safeConfig.reddit.clientId) { safeConfig.reddit.clientId = '***MASKED***'; }
    if (safeConfig.reddit.clientSecret) { safeConfig.reddit.clientSecret = '***MASKED***'; }
  }

  if (safeConfig.unsplash) {
    if (safeConfig.unsplash.accountId) {
      safeConfig.unsplash.accountId = '***MASKED***';
    }
    if (safeConfig.unsplash.accessKey) {
      safeConfig.unsplash.accessKey = '***MASKED***';
    }
    if (safeConfig.unsplash.secretKey) {
      safeConfig.unsplash.secretKey = '***MASKED***';
    }
  }

  if (safeConfig.stripe) {
    safeConfig.stripe.secretKey = '***MASKED***';
    safeConfig.stripe.webhookSecret = '***MASKED***';
  }

  if (safeConfig.ads) {
    if (safeConfig.ads.admob) {
      safeConfig.ads.admob.apiKey = '***MASKED***';
    }
  }

  if (safeConfig.email && safeConfig.email.smtp && safeConfig.email.smtp.auth) {
    safeConfig.email.smtp.auth.pass = '***MASKED***';
  }

  return safeConfig;
};

module.exports = config;
