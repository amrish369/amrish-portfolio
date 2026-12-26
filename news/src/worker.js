// news.amrishyadav.com — serves the static site in dist/ with security and cache headers,
// and counts real visitors (no bots) in a Durable Object. The numbers appear in every page footer.
const HEADERS = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'self'; style-src 'self'; img-src 'self' data: https:; script-src 'none'; base-uri 'self'; frame-ancestors 'none'"
};
const BOT = /bot|crawl|spider|slurp|mediapartners|preview|facebookexternalhit|whatsapp|telegram|embedly|headless|lighthouse|pagespeed|curl|wget|python|node-fetch|axios|go-http|java\/|httpclient|monitor|uptime|scan/i;
const COOKIE = 'ad_seen';
export const istDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export const isHuman = req => {
  const ua = req.headers.get('user-agent') || '';
  const purpose = req.headers.get('sec-purpose') || req.headers.get('purpose') || '';
  return req.method === 'GET' && ua.length > 20 && !BOT.test(ua) && !/prefetch|prerender/i.test(purpose);
};
const lastSeen = req => (req.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d{4}-\\d{2}-\\d{2})`))?.[1] || '';
const fmt = n => Number(n || 0).toLocaleString('en-IN');
export const visitsText = c => `👀 कुल विज़िटर / Total visitors: ${fmt(c.visitors)} · आज / Today: ${fmt(c.today)} · पेज व्यू / Page views: ${fmt(c.views)}`;

// One counter for the whole site. Durable Objects run one request at a time, so counts never race.
export class VisitCounter {
  constructor(state) { this.storage = state.storage; }
  async fetch(request) {
    const u = new URL(request.url), day = u.searchParams.get('day') || istDay();
    const keys = ['visitors', 'views', `today:${day}`];
    const cur = await this.storage.get(keys);
    const c = { visitors: cur.get('visitors') || 0, views: cur.get('views') || 0, today: cur.get(`today:${day}`) || 0 };
    if (u.pathname === '/hit') {
      c.views++;
      if (u.searchParams.get('new') === '1') c.visitors++;
      if (u.searchParams.get('newToday') === '1') c.today++;
      await this.storage.put({ visitors: c.visitors, views: c.views, [`today:${day}`]: c.today });
    }
    return Response.json(c);
  }
}

async function count(request, env) {
  if (!env.VISITS) return null;
  const day = istDay(), seen = lastSeen(request), human = isHuman(request);
  const q = new URLSearchParams({ day });
  if (human) { if (!seen) q.set('new', '1'); if (seen !== day) q.set('newToday', '1'); }
  try {
    const stub = env.VISITS.get(env.VISITS.idFromName('site'));
    const r = await stub.fetch(`https://visits/${human ? 'hit' : 'get'}?${q}`, { signal: AbortSignal.timeout(1500) });
    return { counts: await r.json(), setCookie: human && seen !== day ? `${COOKIE}=${day}; Max-Age=31536000; Path=/; Secure; HttpOnly; SameSite=Lax` : '' };
  } catch { return null; } // the page still loads without numbers
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol === 'http:') return Response.redirect(url.href.replace('http:', 'https:'), 301);
    const res = await env.ASSETS.fetch(request);
    let out = new Response(res.body, res);
    for (const [k, v] of Object.entries(HEADERS)) out.headers.set(k, v);
    const type = out.headers.get('content-type') || '';
    const html = type.includes('text/html');
    out.headers.set('cache-control', html ? 'private, no-cache' : type.includes('xml') || type.includes('json') ? 'public, max-age=300' : 'public, max-age=86400');
    if (html && res.status === 200 && request.method === 'GET') {
      const v = await count(request, env);
      if (v) {
        if (v.setCookie) out.headers.append('set-cookie', v.setCookie);
        out = new HTMLRewriter().on('#visits', { element: e => { e.setInnerContent(visitsText(v.counts)); } }).transform(out);
      }
    }
    return out;
  }
};
