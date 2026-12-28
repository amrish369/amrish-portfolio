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
