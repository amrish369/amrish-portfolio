// node test.mjs — checks the enquiry endpoint without sending real email.
import assert from 'node:assert/strict';
import { handleEnquiry } from './src/worker.js';
const req = (body, method = 'POST') => new Request('https://amrishyadav.com/api/enquiry', { method, headers: { 'content-type': 'application/json', origin: 'https://amrishyadav.com' }, body: method === 'POST' ? JSON.stringify(body) : undefined });
const ok = { name: 'Test', email: 'a@b.co', region: 'India', service: 'Website Development', budget: 'Need a custom quote', details: 'I need a business website with a contact form.' };
const env = { RESEND_API_KEY: 'k', ENQUIRY_TO: 'me@x.com', ENQUIRY_FROM: 'P <p@x.com>' };
let sent; globalThis.fetch = async (u, o) => { sent = JSON.parse(o.body); return new Response('{}', { status: 200 }); };
assert.equal((await handleEnquiry(req(null, 'GET'), env)).status, 405);
assert.equal((await handleEnquiry(req({ ...ok, email: 'bad' }), env)).status, 400);
assert.equal((await handleEnquiry(req(ok), {})).status, 503);
const r = await handleEnquiry(req(ok), env); assert.equal(r.status, 200); assert.deepEqual(await r.json(), { ok: true });
assert.equal(sent.reply_to, 'a@b.co'); assert.ok(sent.subject.includes('Website Development'));
sent = null; assert.equal((await handleEnquiry(req({ ...ok, website: 'spam' }), env)).status, 200); assert.equal(sent, null);
// Abuse protection: the origin check and honeypot still work, repeated enquiries get 429, the Cloudflare binding is respected
{
  const { resetLimits, LIMITS } = await import('./src/worker.js');
  const from = (ip, body = ok, o = 'https://amrishyadav.com') => new Request('https://amrishyadav.com/api/enquiry', { method: 'POST', headers: { 'content-type': 'application/json', origin: o, 'cf-connecting-ip': ip }, body: JSON.stringify(body) });
  resetLimits();
  assert.equal((await handleEnquiry(from('1.1.1.1', ok, 'https://evil.com'), env)).status, 403, 'other origins are refused');
  for (let i = 0; i < LIMITS.perHour; i++) assert.equal((await handleEnquiry(from('1.1.1.1'), env)).status, 200);
  const blocked = await handleEnquiry(from('1.1.1.1'), env);
  assert.equal(blocked.status, 429); assert.ok(blocked.headers.get('retry-after'));
  assert.equal((await handleEnquiry(from('2.2.2.2'), env)).status, 200, 'other visitors are not affected');
  resetLimits();
  const denied = { ENQUIRY_LIMIT: { limit: async () => ({ success: false }) } };
  assert.equal((await handleEnquiry(from('3.3.3.3'), { ...env, ...denied })).status, 429, 'Cloudflare rate limit binding is used');
  const broken = { ENQUIRY_LIMIT: { limit: async () => { throw new Error('down'); } } };
  assert.equal((await handleEnquiry(from('3.3.3.3'), { ...env, ...broken })).status, 200, 'a failing binding falls back to the local cap');
  sent = null; assert.equal((await handleEnquiry(from('4.4.4.4', { ...ok, website: 'x' }), env)).status, 200); assert.equal(sent, null, 'honeypot still drops bots');
  resetLimits();
}
console.log('enquiry tests passed');

// http:// and www. redirect permanently to https://amrishyadav.com
const { default: worker } = await import('./src/worker.js');
const assets = { fetch: async () => new Response('ok', { headers: { 'content-type': 'text/html' } }) };
for (const u of ['http://amrishyadav.com/projects/?a=1', 'http://www.amrishyadav.com/projects/?a=1', 'https://www.amrishyadav.com/projects/?a=1']) {
  const res = await worker.fetch(new Request(u), { ASSETS: assets });
  assert.equal(res.status, 301, u); assert.equal(res.headers.get('location'), 'https://amrishyadav.com/projects/?a=1', u);
}
assert.equal((await worker.fetch(new Request('https://amrishyadav.com/'), { ASSETS: assets })).status, 200);
assert.equal((await worker.fetch(new Request('http://localhost:8787/'), { ASSETS: assets })).status, 200);
console.log('redirect tests passed');

// Homepage news section
const { injectNews, newsCards } = await import('./src/worker.js');
const page = '<div><!-- news:start -->old<!-- news:end --></div>';
const withNews = injectNews(page, [{ title: 'A <b>', description: 'd', url: 'https://news.amrishyadav.com/cricket/a/', category: 'Cricket', publishedAt: '2026-12-24T08:00:00Z' }]);
assert.ok(withNews.includes('href="https://news.amrishyadav.com/cricket/a/"') && withNews.includes('A &lt;b&gt;') && !withNews.includes('old'));
assert.ok(newsCards([]).includes('Open Amrish Daily'));
const news = { fetch: async () => new Response(JSON.stringify({ posts: [{ title: 'T', url: 'https://news.amrishyadav.com/x/', category: 'Movies' }, { title: 'bad', url: 'https://evil.com/' }] })) };
const { default: freshWorker } = await import('./src/worker.js?fresh'); // empty news cache
const home = await freshWorker.fetch(new Request('https://amrishyadav.com/'), { ASSETS: { fetch: async () => new Response(page, { headers: { 'content-type': 'text/html' } }) }, NEWS: news });
const homeHtml = await home.text(); assert.ok(homeHtml.includes('news.amrishyadav.com/x/') && !homeHtml.includes('evil.com'));
console.log('news section tests passed');

// AdSense: off by default; turned on only by a real-looking ID and matching ads.txt line from the owner's account
{
  const { default: w, adsConfig, adsCsp } = await import('./src/worker.js');
  const html = { fetch: async () => new Response('<html><head><title>x</title></head><body></body></html>', { headers: { 'content-type': 'text/html' } }) };
  const off = await w.fetch(new Request('https://amrishyadav.com/'), { ASSETS: html, NEWS: { fetch: async () => Response.json({ posts: [] }) } });
  assert.ok(!(await off.text()).includes('adsbygoogle'), 'no ad code without an AdSense ID');
  assert.ok(!off.headers.get('content-security-policy').includes('googlesyndication'));
  assert.equal((await w.fetch(new Request('https://amrishyadav.com/ads.txt'), { ASSETS: html })).status, 404, 'no ads.txt is invented');
  assert.equal(adsConfig({ ADSENSE_CLIENT: 'ca-pub-123' }), null, 'malformed IDs are ignored');
  const id = '1234567890123456', env2 = { ASSETS: html, NEWS: { fetch: async () => Response.json({ posts: [] }) }, ADSENSE_CLIENT: `ca-pub-${id}`, ADSENSE_SELLER: `google.com, pub-${id}, DIRECT, f08c47fec0942fa0` };
  assert.equal(adsConfig({ ...env2, ADSENSE_SELLER: 'google.com, pub-9999999999999999, DIRECT, f08c47fec0942fa0' }).seller, '', 'ads.txt must match the publisher ID');
  const on = await w.fetch(new Request('https://amrishyadav.com/insights/'), env2);
  assert.ok((await on.text()).includes(`adsbygoogle.js?client=ca-pub-${id}`));
  assert.ok(/script-src [^;]*googlesyndication/.test(on.headers.get('content-security-policy')) && /frame-src [^;]*doubleclick/.test(on.headers.get('content-security-policy')));
  assert.equal(await (await w.fetch(new Request('https://amrishyadav.com/ads.txt'), env2)).text(), `google.com, pub-${id}, DIRECT, f08c47fec0942fa0\n`);
  assert.ok(adsCsp("default-src 'self'; script-src 'none'; base-uri 'self'").includes('script-src https://pagead2'), "news CSP drops 'none' when ads are on");
}
console.log('adsense placeholder tests passed');
