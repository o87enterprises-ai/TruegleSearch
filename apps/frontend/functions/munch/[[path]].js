// Munch (its own Pages project) served at truegle.info/munch. Munch is the one Truegle page that shows ads
// (to its free accounts, in a sandboxed frame of its own); Truegle's pages carry none, see docs/AD-POLICY.md.
const UPSTREAM = 'https://munch-1a7.pages.dev';

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  // Munch's links are relative, so the folder needs its slash.
  if (url.pathname === '/munch') return Response.redirect(`${url.origin}/munch/${url.search}`, 301);

  const target = new URL(UPSTREAM);
  target.pathname = url.pathname.slice('/munch'.length); // set as a path, so it can never change the host
  target.search = url.search;

  const headers = new Headers(request.headers);
  // Only Munch's own session cookie goes upstream; Truegle's stay here.
  const session = headers.get('cookie')?.match(/(?:^|;\s*)(munch=[0-9a-f]+)/)?.[1];
  headers.delete('cookie');
  if (session) headers.set('cookie', session);
  // Munch limits sign-ins per visitor, so it needs his address. The shared key proves it came from here.
  headers.delete('x-munch-key');
  headers.delete('x-munch-ip');
  if (env.MUNCH_PROXY_KEY) {
    headers.set('x-munch-key', env.MUNCH_PROXY_KEY);
    headers.set('x-munch-ip', request.headers.get('cf-connecting-ip') ?? '');
  }

  const upstream = await fetch(target, {
    method: request.method,
    headers,
    body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
    redirect: 'manual',
  });
  const response = new Response(upstream.body, upstream);

  const location = response.headers.get('location');
  if (location) {
    const to = new URL(location, UPSTREAM);
    if (to.origin === UPSTREAM) response.headers.set('location', `/munch${to.pathname}${to.search}${to.hash}`);
  }
  const cookie = response.headers.get('set-cookie');
  if (cookie) response.headers.set('set-cookie', cookie.replace('Path=/;', 'Path=/munch;'));
  return response;
}
