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
// Header date in IST, refreshed on every view so it never shows the build day.
export const headerDate = (d = new Date()) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(d);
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

// ---------- Google AdSense (off until the owner sets it up) ----------
// Turned on only by Worker variables copied exactly from the owner's approved AdSense account:
//   ADSENSE_CLIENT = "ca-pub-" + 16 digits            (Account → Account information → Publisher ID)
//   ADSENSE_SELLER = the ads.txt line AdSense shows   (Sites → your site → ads.txt snippet)
// Nothing here invents an ID: with no or malformed values, no ad code, no ads.txt and the strict CSP stay in place.
export const ADSENSE_ID = /^ca-pub-\d{16}$/;
export const ADS_TXT = /^google\.com, pub-(\d{16}), DIRECT, f08c47fec0942fa0$/;
export function adsConfig(env) {
  const client = String(env?.ADSENSE_CLIENT || '').trim();
  if (!ADSENSE_ID.test(client)) return null;
  const m = String(env?.ADSENSE_SELLER || '').trim().match(ADS_TXT);
  return { client, seller: m && m[1] === client.slice(7) ? m[0] : '' };
}
const G = 'https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.google.com https://*.gstatic.com https://*.doubleclick.net https://*.googleadservices.com https://fundingchoicesmessages.google.com';
// Google's ad code needs its own script, frame and connect sources; they are added only while ads are on.
export function adsCsp(csp) {
  const add = (p, dir, v) => new RegExp(`(^|; )${dir} `).test(p) ? p.replace(new RegExp(`((?:^|; )${dir} [^;]*)`), `$1 ${v}`) : `${p}; ${dir} ${v}`;
  let p = add(csp, 'script-src', G); p = add(p, 'connect-src', G); p = add(p, 'frame-src', G);
  return p.replace("script-src 'none' ", 'script-src ');
}
export const adsHead = client => `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}" crossorigin="anonymous"></script>`;


// ---------- on-time automation ----------
// GitHub's own cron schedule is often hours late or skipped, so Cloudflare's cron trigger (wrangler.toml, every hour
// at :05 UTC) starts the news workflows through the GitHub API. Needs the GH_DISPATCH_TOKEN Worker secret
// (set from the NEWS_DISPATCH_TOKEN GitHub secret by news-deploy.yml). Without it, GitHub's schedules still run.
export const REPO = 'amrish369/amrish-portfolio';
export function dueWorkflows(date = new Date()) {
  // Runs at :35 UTC = :05 IST (wrangler.toml).
  const h = date.getUTCHours(), due = [];
  if (h === 2) due.push('news-optimize.yml');                    // 08:05 IST
  if ([2, 7, 13].includes(h)) due.push('news-today.yml');         // 08:05, 13:05, 19:05 IST
  if ([0, 4, 9, 13].includes(h)) due.push('news-daily.yml');      // publishing slots 06:05, 10:05, 15:05, 19:05 IST
  if ([2, 6, 11, 15].includes(h)) due.push('news-daily.yml');     // retry of each slot ~2 hours later
  if (h % 3 === 1) due.push('news-health.yml');                   // every 3 hours: checks everything and restarts what is late
  return due;
}
export async function dispatch(env, workflows, f = fetch) {
  if (!env.GH_DISPATCH_TOKEN) return [];
  return Promise.all(workflows.map(async wf => {
    const r = await f(`https://api.github.com/repos/${REPO}/actions/workflows/${wf}/dispatches`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.GH_DISPATCH_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'amrish-news-scheduler', 'x-github-api-version': '2022-11-28', 'content-type': 'application/json' },
      body: JSON.stringify({ ref: 'main' })
    }).catch(e => ({ status: 0, text: async () => e.message }));
    if (r.status !== 204) console.log(`dispatch ${wf} failed: ${r.status} ${(await r.text()).slice(0, 200)}`);
    return { wf, status: r.status };
  }));
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(dispatch(env, dueWorkflows(new Date(event.scheduledTime))));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol === 'http:') return Response.redirect(url.href.replace('http:', 'https:'), 301);
    const ads = adsConfig(env);
    if (url.pathname === '/ads.txt') return ads?.seller ? new Response(ads.seller + '\n', { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } }) : new Response('Not found', { status: 404 });
    let res = await env.ASSETS.fetch(request);
    if (ads && res.ok && (res.headers.get('content-type') || '').includes('text/html'))
      res = new Response((await res.text()).replace('</head>', `${adsHead(ads.client)}\n</head>`), res);
    let out = new Response(res.body, res);
    for (const [k, v] of Object.entries(HEADERS)) out.headers.set(k, v);
    if (ads) out.headers.set('content-security-policy', adsCsp(HEADERS['content-security-policy']));
    const type = out.headers.get('content-type') || '';
    const html = type.includes('text/html');
    out.headers.set('cache-control', html ? 'private, no-cache' : type.includes('xml') || type.includes('json') ? 'public, max-age=300' : 'public, max-age=86400');
    if (html && res.status === 200 && request.method === 'GET') {
      out = new HTMLRewriter().on('#hd-date', { element: e => { e.setInnerContent(headerDate()); } }).transform(out);
      const v = await count(request, env);
      if (v) {
        if (v.setCookie) out.headers.append('set-cookie', v.setCookie);
        out = new HTMLRewriter().on('#visits', { element: e => { e.setInnerContent(visitsText(v.counts)); } }).transform(out);
      }
    }
    return out;
  }
};
