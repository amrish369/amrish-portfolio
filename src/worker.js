// amrishyadav.com — Cloudflare Worker.
// Static files in /public are served by Workers Static Assets; this script only handles /api/enquiry.
// Email delivery uses Resend (https://resend.com). Secrets/vars (set in Cloudflare, never in code):
//   RESEND_API_KEY  – secret
//   ENQUIRY_TO      – inbox that receives enquiries
//   ENQUIRY_FROM    – verified sender, e.g. "Portfolio <hello@amrishyadav.com>"
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Abuse protection for the enquiry form, on top of the origin check and the honeypot:
// 1. Cloudflare's Rate Limiting binding (ENQUIRY_LIMIT in wrangler.toml), counted per Cloudflare location;
// 2. a small in-memory hourly cap per client IP inside this Worker instance, so a missing binding never means no limit.
// IP addresses are only held in memory for the counting window and are never written to storage or email.
export const LIMITS = { perHour: 6, windowMs: 60 * 60 * 1000, maxTracked: 5000 };
const recent = new Map();
export const clientKey = request => request.headers.get('cf-connecting-ip') || request.headers.get('x-real-ip') || 'unknown';
export function localLimited(key, now = Date.now()) {
  const list = (recent.get(key) || []).filter(t => now - t < LIMITS.windowMs);
  if (list.length >= LIMITS.perHour) { recent.set(key, list); return true; }
  list.push(now); recent.set(key, list);
  if (recent.size > LIMITS.maxTracked) for (const [k, v] of recent) { if (!v.some(t => now - t < LIMITS.windowMs)) recent.delete(k); if (recent.size <= LIMITS.maxTracked / 2) break; }
  return false;
}
export const resetLimits = () => recent.clear();
async function limited(request, env) {
  const key = clientKey(request);
  if (env.ENQUIRY_LIMIT?.limit) { try { const { success } = await env.ENQUIRY_LIMIT.limit({ key }); if (!success) return true; } catch { /* fall back to the local cap */ } }
  return localLimited(key);
}

export async function handleEnquiry(request, env) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) return json({ ok: false, error: 'Forbidden' }, 403);
  if (await limited(request, env)) return new Response(JSON.stringify({ ok: false, error: 'Too many enquiries from this connection. Please try again in a little while.' }), { status: 429, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '600' } });
  let b; try { b = await request.json(); } catch { return json({ ok: false, error: 'Invalid request' }, 400); }
  if (b.website) return json({ ok: true }); // honeypot: pretend success for bots
  const d = {
    name: clean(b.name, 80), email: clean(b.email, 160), region: clean(b.region, 40),
    service: clean(b.service, 80), budget: clean(b.budget, 80), details: String(b.details ?? '').trim().slice(0, 2500)
  };
  if (!d.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email) || d.details.length < 15) return json({ ok: false, error: 'Please fill in your name, a valid email and at least 15 characters of project details.' }, 400);
  if (!env.RESEND_API_KEY || !env.ENQUIRY_TO || !env.ENQUIRY_FROM) return json({ ok: false, error: 'Enquiry email is not configured yet.' }, 503);
  const rows = [['Name', d.name], ['Email', d.email], ['Based in', d.region], ['Service', d.service], ['Budget', d.budget]];
  const html = `<h2>New project enquiry</h2><table>${rows.map(([k, v]) => `<tr><td><b>${k}</b></td><td>${esc(v)}</td></tr>`).join('')}</table><p><b>Details</b></p><p style="white-space:pre-wrap">${esc(d.details)}</p>`;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.ENQUIRY_FROM, to: [env.ENQUIRY_TO], reply_to: d.email, subject: `Enquiry: ${d.service} — ${d.name}`, html, text: rows.map(r => r.join(': ')).join('\n') + '\n\n' + d.details })
  });
  if (!r.ok) return json({ ok: false, error: 'Email could not be sent right now.' }, 502);
  return json({ ok: true });
}

// Same headers and redirects the live site uses.
export const SECURITY_HEADERS = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'content-security-policy': "default-src 'self'; connect-src 'self' https://api.github.com; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data: https:; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
};

// Homepage "Latest from Amrish Daily": the latest posts from news.amrishyadav.com are put into the HTML
// on the server, so visitors and search engines see real links without JavaScript.
const NEWS_HOME = 'https://news.amrishyadav.com/';
let newsCache = { at: 0, posts: null };
const escAttr = s => esc(String(s ?? ''));
async function latestNews(env) {
  if (newsCache.posts && Date.now() - newsCache.at < 5 * 60 * 1000) return newsCache.posts;
  try {
    const req = new Request(NEWS_HOME + 'latest.json');
    const r = env.NEWS ? await env.NEWS.fetch(req) : await fetch(req, { signal: AbortSignal.timeout(2500) });
    if (!r.ok) throw new Error(String(r.status));
    const data = await r.json();
    const posts = (data.posts || []).filter(p => p && p.title && String(p.url).startsWith(NEWS_HOME)).slice(0, 6);
    newsCache = { at: Date.now(), posts };
  } catch { newsCache = { at: Date.now() - 4 * 60 * 1000, posts: newsCache.posts || [] }; } // retry in a minute
  return newsCache.posts;
}
export function newsCards(posts) {
  if (!posts?.length) return `<p class="news-empty">Today's stories are on the way. <a href="${NEWS_HOME}">Open Amrish Daily →</a></p>`;
  const date = d => { const t = new Date(d); return isNaN(t) ? '' : t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }); };
  return posts.map(p => `<a class="news-card" href="${escAttr(p.url)}"><span class="tag">${escAttr(p.category)}</span><h3>${escAttr(p.title)}</h3><p>${escAttr(String(p.description || '').slice(0, 170))}</p><time datetime="${escAttr(p.publishedAt)}">${date(p.publishedAt)}</time></a>`).join('');
}
export const injectNews = (html, posts) => html.replace(/<!-- news:start -->[\s\S]*?<!-- news:end -->/, `<!-- news:start -->${newsCards(posts)}<!-- news:end -->`);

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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/enquiry') return handleEnquiry(request, env);
    const ads = adsConfig(env);
    if (url.pathname === '/ads.txt') return ads?.seller ? new Response(ads.seller + '\n', { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } }) : new Response('Not found', { status: 404 });
    // One address for search engines: http:// and www. both move permanently to https://amrishyadav.com
    if ((url.hostname === 'amrishyadav.com' || url.hostname === 'www.amrishyadav.com') && (url.protocol === 'http:' || url.hostname.startsWith('www.')))
      return Response.redirect('https://amrishyadav.com' + url.pathname + url.search, 301);
    let res = await env.ASSETS.fetch(request);
    if ((url.pathname === '/' || url.pathname === '/index.html') && res.ok && (res.headers.get('content-type') || '').includes('text/html'))
      res = new Response(injectNews(await res.text(), await latestNews(env)), res);
    if (ads && res.ok && (res.headers.get('content-type') || '').includes('text/html'))
      res = new Response((await res.text()).replace('</head>', `${adsHead(ads.client)}\n</head>`), res);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
    if (ads) out.headers.set('content-security-policy', adsCsp(SECURITY_HEADERS['content-security-policy']));
    const type = out.headers.get('content-type') || '';
    out.headers.set('cache-control', type.includes('text/html') ? 'public, max-age=60' : type.startsWith('image/') ? 'public, max-age=86400' : 'public, max-age=3600');
    return out;
  }
};
