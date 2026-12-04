/**
 * Which browser origins may call this API.
 *
 * The API answers with `Access-Control-Allow-Credentials: true`, so an origin on this
 * list is trusted by the visitor's browser to read responses. Entries therefore have to
 * be sites WE control. Four of them used to be wildcards on free hosting — any
 * `*.vercel.app`, `*.pages.dev`, `*.ngrok-free.app`, `*.ngrok.io` — which means anyone
 * could publish a page there and have it accepted. Auth is a Bearer token (no cookies),
 * so this was not a way to ride a visitor's session, but it let any such page call the
 * API from the visitor's browser and address, and read the replies.
 *
 * What is allowed now, and why:
 *   - truegle.info (+ www), and FRONTEND_URL            the site
 *   - trumpafi.online (+ www)                           owner's alias; 301s to truegle.info
 *   - https://localhost                                 the Android app (Capacitor, androidScheme https)
 *   - *.truegle-search-15k.pages.dev                    THIS project's Cloudflare Pages deploys and
 *                                                       PR previews only — never all of pages.dev
 *   - http://localhost:3000/3001/5173                   local development
 *   - ngrok tunnels                                     NOT in production; dev only
 *
 * No wildcard on a host that anyone else can publish to. Requests with no Origin header
 * (curl, server-to-server, the Android WebView's own fetches) are not CORS requests and
 * are unaffected.
 */
const EXACT_ALWAYS = [
  'https://truegle.info',
  'https://www.truegle.info',
  'https://trumpafi.online',
  'https://www.trumpafi.online',
  'https://localhost',
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:5173',
];

// A label is one DNS label, so this cannot match `evil.com/.truegle-search-15k.pages.dev`
// or `truegle-search-15k.pages.dev.evil.com`, and `evil-truegle-search-15k.pages.dev` is a
// different (attacker-registerable) project name that does not match either.
const PAGES_PROJECT = /^https:\/\/([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)?truegle-search-15k\.pages\.dev$/;

const NGROK = /^https:\/\/[a-z0-9-]+\.(ngrok-free\.app|ngrok\.io)$/;

function isAllowedOrigin(origin, { frontendUrl, isProduction } = {}) {
  if (!origin) return true; // not a CORS request
  if (EXACT_ALWAYS.includes(origin)) return true;
  if (frontendUrl && origin === frontendUrl) return true;
  if (PAGES_PROJECT.test(origin)) return true;
  if (!isProduction && NGROK.test(origin)) return true;
  return false;
}

/** The error the cors() origin callback raises; the global handler answers it with a 403. */
function corsRejection(origin) {
  const err = new Error('Not allowed by CORS');
  err.status = 403;
  err.corsRejected = true;
  err.origin = origin;
  return err;
}

module.exports = { isAllowedOrigin, corsRejection };
