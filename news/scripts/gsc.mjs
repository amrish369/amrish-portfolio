// Google Search Console for the daily optimizer. Signs in as a Google Cloud service account
// (secret GSC_SERVICE_ACCOUNT_JSON) that the site owner added as a user of the Search Console property.
// No packages: the sign-in token is made with Node's crypto.
import crypto from 'node:crypto';
import { sleep } from './feeds.mjs';

const API = 'https://www.googleapis.com/webmasters/v3';
let token;

export const hasSearchConsole = () => !!process.env.GSC_SERVICE_ACCOUNT_JSON;

async function accessToken() {
  if (token && token.exp > Date.now() + 60e3) return token.value;
  let sa;
  try { sa = JSON.parse(process.env.GSC_SERVICE_ACCOUNT_JSON); } catch { throw new Error('GSC_SERVICE_ACCOUNT_JSON is not valid JSON: paste the whole key file downloaded from Google Cloud'); }
  const now = Math.floor(Date.now() / 1000);
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/webmasters', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.private_key, 'base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Google sign-in failed: ${body.error_description || body.error || r.status}`);
  token = { value: body.access_token, exp: Date.now() + body.expires_in * 1000 };
  return token.value;
}

export class AccessError extends Error {}

// 429/5xx wait (Retry-After when given) and retry; 403 stops: the service account lacks access.
export async function gsc(pathname, { method = 'GET', body } = {}) {
  for (let i = 0; ; i++) {
    const r = await fetch(API + pathname, { method, headers: { authorization: `Bearer ${await accessToken()}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000) });
    if (r.ok) return r.status === 204 ? {} : r.json().catch(() => ({}));
    const text = await r.text();
    if (r.status === 403) throw new AccessError(`Search Console refused access (${text.slice(0, 200)}). Add the service account e-mail as a Full user or owner of the property, and enable the Search Console API in its Google Cloud project.`);
    if ((r.status === 429 || r.status >= 500) && i < 4) { await sleep(Math.max(Number(r.headers.get('retry-after')) * 1000 || 0, 20000 * 2 ** i)); continue; }
    throw new Error(`Search Console ${method} ${pathname}: ${r.status} ${text.slice(0, 300)}`);
  }
}

export function covers(siteUrl, target) {
  const t = new URL(target);
  if (siteUrl.startsWith('sc-domain:')) { const d = siteUrl.slice(10).toLowerCase(), h = t.hostname.toLowerCase(); return h === d || h.endsWith(`.${d}`); }
  try { return t.href.startsWith(new URL(siteUrl).href); } catch { return false; }
}

// The property to read, chosen from what Google lists as verified for the service account.
// config.json "searchConsoleProperty" holds the owner's choice and must still be in that list.
// A service account made a verified owner (Site Verification API) does not get the property in its own
// Search Console list until it adds it once; that add succeeds only for a verified owner, so it is safe.
async function verifiedMatches(targetUrl) {
  const { siteEntry = [] } = await gsc('/sites');
  return siteEntry.filter(e => e.permissionLevel !== 'siteUnverifiedUser' && !e.platformProperty && covers(e.siteUrl, targetUrl)).map(e => e.siteUrl);
}
export async function resolveProperty(targetUrl, chosen) {
  let matches = await verifiedMatches(targetUrl);
  if (chosen && !matches.includes(chosen)) {
    try { await gsc(`/sites/${encodeURIComponent(chosen)}`, { method: 'PUT' }); console.log(`Added ${chosen} to the service account's Search Console list.`); }
    catch (e) { console.log(`::warning::Could not add ${chosen} for the service account: ${e.message}`); }
    matches = await verifiedMatches(targetUrl);
  }
  if (chosen) { if (matches.includes(chosen)) return chosen; throw new AccessError(`"${chosen}" is not a verified property for this account (it sees: ${matches.join(', ') || 'none'}).`); }
  if (matches.length === 1) return matches[0];
  throw new AccessError(matches.length ? `Several properties cover ${targetUrl}: ${matches.join(', ')}. Set "searchConsoleProperty" in config.json.` : `No verified property covers ${targetUrl}.`);
}

export const enc = encodeURIComponent;
export async function query(property, q) {
  const all = []; const rowLimit = q.rowLimit || 5000;
  for (let startRow = 0; ; startRow += rowLimit) {
    const { rows = [] } = await gsc(`/sites/${enc(property)}/searchAnalytics/query`, { method: 'POST', body: { ...q, rowLimit, startRow } });
    all.push(...rows);
    if (rows.length < rowLimit || all.length >= (q.max || 25000)) return all;
  }
}
export const submitSitemap = (property, url) => gsc(`/sites/${enc(property)}/sitemaps/${enc(url)}`, { method: 'PUT' });
