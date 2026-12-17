// Optional Cloudflare Worker: pass-through to ESPN with a short cache. Only needed if ESPN starts blocking browsers.
const ALLOWED_HOSTS = ['site.api.espn.com', 'sports.core.api.espn.com', 'site.web.api.espn.com'];
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: CORS });
    let target;
    try { target = new URL(new URL(request.url).searchParams.get('url')); }
    catch { return new Response('Missing or bad url', { status: 400, headers: CORS }); }
    if (target.protocol !== 'https:' || !ALLOWED_HOSTS.includes(target.hostname)) {
      return new Response('Host not allowed', { status: 403, headers: CORS });
    }
    const upstream = await fetch(target, { redirect: 'manual', cf: { cacheTtl: 15, cacheEverything: true } });
    const headers = new Headers(CORS);
    headers.set('Content-Type', upstream.headers.get('Content-Type') || 'application/json');
    headers.set('Cache-Control', 'public, max-age=15');
    return new Response(upstream.body, { status: upstream.status, headers });
  },
};
