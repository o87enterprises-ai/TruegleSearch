// LIVE check of the email-footprint probes, from this computer's connection.
// Reads the address from the FOOTPRINT_EMAIL environment variable so it never
// appears in a command line, a URL in a script, or shell history:
//   $env:FOOTPRINT_EMAIL = 'you@example.com'; node scripts/live-email-footprint.mjs
// Sends the address to Microsoft and Spotify (a hash only to Gravatar). Use your own.
import { runFootprint } from '../src/utils/emailFootprint.js';

const email = process.env.FOOTPRINT_EMAIL;
if (!email) { console.error('Set FOOTPRINT_EMAIL first.'); process.exit(1); }

const request = async (req) => {
  const r = await fetch(req.url, {
    method: req.method || 'GET',
    headers: req.headers,
    body: req.data ? JSON.stringify(req.data) : undefined,
  });
  return { status: r.status, data: await r.text() };
};

const rows = await runFootprint(email, { request, native: true });
for (const r of rows) console.log(`${r.label.padEnd(28)} ${r.state}`);
