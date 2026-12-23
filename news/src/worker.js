// news.amrishyadav.com — serves the static site in dist/ with security and cache headers.
const HEADERS = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'self'; style-src 'self'; img-src 'self' data: https:; script-src 'none'; base-uri 'self'; frame-ancestors 'none'"
};
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol === 'http:') return Response.redirect(url.href.replace('http:', 'https:'), 301);
    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(HEADERS)) out.headers.set(k, v);
    const type = out.headers.get('content-type') || '';
    out.headers.set('cache-control', type.includes('text/html') || type.includes('xml') || type.includes('json') ? 'public, max-age=300' : 'public, max-age=86400');
    return out;
  }
};
