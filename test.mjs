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
console.log('enquiry tests passed');
