// amrishyadav.com — Cloudflare Worker.
// Static files in /public are served by Workers Static Assets; this script only handles /api/enquiry.
// Email delivery uses Resend (https://resend.com). Secrets/vars (set in Cloudflare, never in code):
//   RESEND_API_KEY  – secret
//   ENQUIRY_TO      – inbox that receives enquiries
//   ENQUIRY_FROM    – verified sender, e.g. "Portfolio <hello@amrishyadav.com>"
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export async function handleEnquiry(request, env) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) return json({ ok: false, error: 'Forbidden' }, 403);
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/enquiry') return handleEnquiry(request, env);
    return env.ASSETS.fetch(request);
  }
};
