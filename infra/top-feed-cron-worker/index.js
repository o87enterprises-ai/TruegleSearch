// Pings the backend's daily top-feed refresh. Free on Cloudflare Workers (2 invocations/day).
export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(ping(env));
  },
};

async function ping(env) {
  const res = await fetch('https://api.truegle.info/api/cron/refresh-top-feed', {
    headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
    signal: AbortSignal.timeout(120000),
  });
  const body = await res.text();
  console.log(`refresh-top-feed ${res.status}: ${body.slice(0, 300)}`);
  if (!res.ok) throw new Error(`refresh-top-feed failed: ${res.status}`);
}
