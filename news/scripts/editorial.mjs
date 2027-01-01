// Editorial safeguards for Amrish Daily. AI is a research and drafting assistant.
// config.json editorial.mode "auto": a draft is published as soon as every automated check below passes.
// editorial.mode "review": a human reviewer listed in config.json must approve the exact text (its content hash).
import crypto from 'node:crypto';

// ---------- text helpers ----------
const DEV_DIGITS = /[\u0966-\u096F]/g;
export const norm = s => String(s ?? '').normalize('NFKC').replace(DEV_DIGITS, d => String(d.charCodeAt(0) - 0x966))
  .toLowerCase().replace(/[\u2018\u2019\u201C\u201D"'`]/g, '').replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const words = s => norm(s).split(' ').filter(Boolean);
// Numbers as written ("1,250", "18.5", "2026"); commas dropped so "1,250" and "1250" match.
export const numbersIn = s => [...String(s ?? '').normalize('NFKC').replace(DEV_DIGITS, d => String(d.charCodeAt(0) - 0x966)).matchAll(/\d[\d,]*(?:\.\d+)?/g)]
  .map(m => m[0].replace(/,/g, '').replace(/\.0+$/, '')).filter(n => n.length);
// "आप पर क्या असर" points are article text too: their numbers and quotes are checked like the rest.
export const postText = p => [p.title, p.description, ...(p.intro || []), ...(p.sections || []).flatMap(s => [s.heading, ...(s.paragraphs || [])]), ...(p.takeaways || []), ...(p.readerImpact || [])].join('\n');
const bodyText = p => [...(p.intro || []), ...(p.sections || []).flatMap(s => s.paragraphs || []), ...(p.takeaways || []), ...(p.readerImpact || [])].join('\n');
const sourceText = s => [s.title, s.excerpt, s.summary].filter(Boolean).join('\n');

// ---------- publishers and independence ----------
const SECOND_LEVEL = /^(co|com|org|net|gov|ac|edu|nic|res)$/;
export function domainOf(url) {
  let h; try { h = new URL(url).hostname.toLowerCase(); } catch { return ''; }
  h = h.replace(/^(www|m|amp|mobile)\./, '');
  const parts = h.split('.');
  return parts.length > 2 && SECOND_LEVEL.test(parts[parts.length - 2]) && parts[parts.length - 1].length === 2 ? parts.slice(-3).join('.') : parts.slice(-2).join('.');
}
// Outlets owned by the same company are one source, not two.
export const OWNERS = {
  'indiatimes.com': 'Times Group', 'timesofindia.com': 'Times Group', 'timesnownews.com': 'Times Group',
  'livemint.com': 'HT Media', 'hindustantimes.com': 'HT Media', 'livehindustan.com': 'HT Media',
  'variety.com': 'Penske Media', 'deadline.com': 'Penske Media', 'hollywoodreporter.com': 'Penske Media', 'rollingstone.com': 'Penske Media',
  'dowjones.io': 'Dow Jones', 'marketwatch.com': 'Dow Jones', 'wsj.com': 'Dow Jones', 'barrons.com': 'Dow Jones',
  'cnbc.com': 'NBCUniversal', 'nbcnews.com': 'NBCUniversal', 'bbc.co.uk': 'BBC', 'bbc.com': 'BBC',
  'espncricinfo.com': 'ESPN', 'espn.com': 'ESPN', 'espn.in': 'ESPN', 'indianexpress.com': 'Indian Express Group', 'financialexpress.com': 'Indian Express Group',
  'thehindu.com': 'The Hindu Group', 'thehindubusinessline.com': 'The Hindu Group', 'ndtv.com': 'NDTV', 'ndtvprofit.com': 'NDTV',
  'news18.com': 'Network18', 'moneycontrol.com': 'Network18', 'firstpost.com': 'Network18', 'cnbctv18.com': 'Network18',
  'aajtak.in': 'India Today Group', 'indiatoday.in': 'India Today Group', 'businesstoday.in': 'India Today Group',
  'jagran.com': 'Jagran Prakashan', 'bhaskar.com': 'Dainik Bhaskar Group', 'amarujala.com': 'Amar Ujala', 'abplive.com': 'ABP Group', 'aljazeera.com': 'Al Jazeera'
};
// Aggregators and wire-copy hosts are never counted as an independent publisher.
const AGGREGATOR = /(^|\.)news\.google\.com$|(^|\.)trends\.google\.com$|(^|\.)msn\.com$|(^|\.)yahoo\.com$|(^|\.)dailyhunt\.in$|(^|\.)flipboard\.com$/;
export const ownerOf = url => { const d = domainOf(url); return OWNERS[d] || d; };
export const READABLE_CHARS = 200;
export function independentPublishers(sources) {
  const groups = new Map();
  for (const s of sources || []) {
    let host = ''; try { host = new URL(s.url).hostname; } catch { continue; }
    if (AGGREGATOR.test(host) || (sourceText(s).length < READABLE_CHARS)) continue;
    const g = ownerOf(s.url); if (g && !groups.has(g)) groups.set(g, s);
  }
  return [...groups.keys()];
}

// ---------- claim-to-source verification ----------
export const CLAIM_TYPES = ['name', 'date', 'event', 'allegation', 'statistic', 'quote', 'financial'];
// Allegations always need two independent publishers (legal risk). On enhanced stories (stock market,
// sensitive subjects) financial figures need two as well. Every other claim needs one word-for-word source quote.
const TWO_SOURCES = new Set(['allegation']);
const TWO_SOURCES_ENHANCED = new Set(['allegation', 'financial']);
const quoteFound = (quote, text) => { const q = norm(quote); return q.length >= 15 && norm(text).includes(q); };
// Small counting numbers ("3 points", "5 sections") are not facts that need a source.
const factual = n => Number(n) > 10 || n.includes('.');

export function verifyClaims(post, sources, { enhanced = false } = {}) {
  const problems = [], claims = Array.isArray(post.claims) ? post.claims : [];
  if (claims.length < 3) problems.push('List at least 3 key factual claims in "claims", each with word-for-word evidence quotes from the sources.');
  const results = claims.map((c, i) => {
    const r = { id: i + 1, type: c.type, text: String(c.text || ''), ok: true, why: [], publishers: [] };
    if (!CLAIM_TYPES.includes(c.type)) { r.ok = false; r.why.push(`unknown type "${c.type}"`); }
    const ev = (Array.isArray(c.evidence) ? c.evidence : []).map(e => ({ src: sources[Number(e.source) - 1], quote: String(e.quote || '') }));
    const good = ev.filter(e => e.src && quoteFound(e.quote, sourceText(e.src)));
    if (!good.length) { r.ok = false; r.why.push('no evidence quote matches a source word for word'); }
    const evText = good.map(e => e.quote).join(' ');
    const evNums = new Set(numbersIn(evText));
    const missing = numbersIn(r.text).filter(factual).filter(n => !evNums.has(n));
    if (missing.length) { r.ok = false; r.why.push(`number(s) ${missing.join(', ')} are not in the evidence`); }
    r.publishers = [...new Set(good.map(e => ownerOf(e.src.url)))];
    if ((enhanced ? TWO_SOURCES_ENHANCED : TWO_SOURCES).has(c.type) && r.publishers.length < 2) { r.ok = false; r.why.push('needs evidence from 2 independent publishers'); }
    return r;
  });
  for (const r of results.filter(r => !r.ok)) problems.push(`Claim ${r.id} ("${r.text.slice(0, 80)}"): ${r.why.join('; ')}.`);
  // Every figure in the article must be backed by the sources, not only those the AI chose to list.
  const all = new Set(sources.flatMap(s => numbersIn(sourceText(s))));
  // The story's own date (year and day) may be written even when an excerpt omits it.
  for (const n of numbersIn(String(post.date || '').replace(/-/g, ' '))) all.add(String(Number(n)));
  const unsupported = [...new Set(numbersIn(postText(post)).filter(factual).filter(n => !all.has(n)))];
  if (unsupported.length) problems.push(`These numbers are not in any source: ${unsupported.slice(0, 8).join(', ')}. Use figures exactly as the sources give them, or remove them.`);
  // Direct quotes must come from a source, or be listed as a "quote" claim with evidence (for translated quotes).
  const quoted = [...bodyText(post).matchAll(/[“"‘]([^”"’]{25,})[”"’]/g)].map(m => m[1]);
  const quoteClaims = results.filter(r => r.ok && r.type === 'quote').map(r => norm(r.text));
  for (const q of quoted) if (!sources.some(s => quoteFound(q, sourceText(s))) && !quoteClaims.some(t => t.includes(norm(q)) || norm(q).includes(t)))
    problems.push(`Quote "${q.slice(0, 60)}…" is not in any source; quote only words a source reports, and list it as a "quote" claim.`);
  return { problems, results };
}

// ---------- job and exam dates (/naukri-last-date/) ----------
// A date reaches the tracker only when a source states it: its evidence quote must be in that source word for word
// and must contain the same day, month and (when written) year. Anything else is dropped, never guessed.
export const KEY_DATE_TYPES = ['last-date', 'start', 'exam', 'admit-card', 'result', 'other'];
const MONTHS = [['january', 'jan', 'जनवरी'], ['february', 'feb', 'फरवरी', 'फ़रवरी'], ['march', 'mar', 'मार्च'], ['april', 'apr', 'अप्रैल'], ['may', 'मई'], ['june', 'jun', 'जून'],
  ['july', 'jul', 'जुलाई'], ['august', 'aug', 'अगस्त'], ['september', 'sep', 'sept', 'सितंबर', 'सितम्बर'], ['october', 'oct', 'अक्टूबर'], ['november', 'nov', 'नवंबर', 'नवम्बर'], ['december', 'dec', 'दिसंबर', 'दिसम्बर']];
export function dateInQuote(iso, quote) {
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!m) return false;
  const [y, mo, d] = [m[1], Number(m[2]), Number(m[3])];
  const q = norm(quote), nums = numbersIn(String(quote).replace(/[./-]/g, ' ')).map(n => String(Number(n)));
  if (!nums.includes(String(d))) return false;
  // Whole words only ("mar" is not "market"); English "may" counts only next to the day ("15 May", "May 15").
  const named = mo === 5 ? new RegExp(`(^|\\s)(0?${d}\\s+(may|मई)|(may|मई)\\s+0?${d})(\\s|$)`, 'u').test(q)
    : MONTHS[mo - 1].some(w => new RegExp(`(^|\\s)${w}(\\s|$)`, 'u').test(q));
  // Numeric dates such as 15/01/2027 or 15-01-2027: the month number must follow the day.
  const numeric = new RegExp(`(^|\\D)0?${d}[./-]0?${mo}[./-](\\d{2}|\\d{4})(\\D|$)`).test(String(quote).normalize('NFKC').replace(DEV_DIGITS, x => String(x.charCodeAt(0) - 0x966)));
  if (!named && !numeric) return false;
  const years = numbersIn(quote).filter(n => /^20\d\d$/.test(n));
  return !years.length || years.includes(y) || numeric;
}
export function verifiedKeyDates(post, sources) {
  const out = [];
  for (const k of Array.isArray(post.keyDates) ? post.keyDates : []) {
    const src = sources[Number(k.source) - 1], quote = String(k.quote || ''), date = String(k.date || '');
    const type = KEY_DATE_TYPES.includes(k.type) ? k.type : 'other';
    if (!src || !/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) continue;
    if (!quoteFound(quote, sourceText(src)) || !dateInQuote(date, quote)) continue;
    const label = String(k.label || '').trim().slice(0, 80); if (!label) continue;
    out.push({ type, label, date, source: Number(k.source), quote, url: src.url });
  }
  return out.slice(0, 6);
}

// ---------- "कब आएगा / कैसे चेक करें" box (exam, admit card, result stories) ----------
// Readers search "result kab aayega", "admit card kaise download karein". The box answers that at the top,
// but only with what a source says word for word: the status line needs a quote that contains every number
// in it, the official website must be a government/university address named in a source, and the steps are
// kept only when a source lists them. Anything unproven is dropped, never guessed.
export const QUICK_TOPIC = /\b(admit card|hall ticket|result|results|answer key|scorecard|score card|merit list|cut ?off|city (intimation )?slip|exam city|call letter|counselling|counseling)\b|एडमिट कार्ड|प्रवेश पत्र|रिजल्ट|परिणाम|नतीजे|आंसर की|उत्तर कुंजी|स्कोरकार्ड|मेरिट लिस्ट|कट ?ऑफ|सिटी स्लिप|काउंसलिंग/i;
export const QUICK_STATUS = ['released', 'not-yet', 'expected', 'unknown'];
const OFFICIAL_HOST = /(^|\.)(gov\.in|nic\.in|ac\.in|edu\.in|res\.in|gov|edu)$/i;
export function verifiedQuickCheck(post, sources) {
  const q = post.quickCheck; if (!q || typeof q !== 'object') return null;
  const src = sources[Number(q.source) - 1], quote = String(q.quote || ''), text = String(q.text || '').replace(/\s+/g, ' ').trim();
  if (!QUICK_STATUS.includes(q.status) || !src || !text || text.length > 180 || !quoteFound(quote, sourceText(src))) return null;
  const inQuote = new Set(numbersIn(quote).map(n => n.replace(/,/g, '')));
  if (numbersIn(text).some(n => !inQuote.has(n.replace(/,/g, '')))) return null;
  const out = { status: q.status, text, source: Number(q.source), quote, url: src.url };
  try {
    const u = new URL(String(q.officialUrl || ''));
    const host = u.hostname.replace(/^www\./, '');
    const named = sources.some(s => domainOf(s.url) === host || ` ${norm(sourceText(s) + ' ' + s.url)} `.includes(` ${norm(host)} `));
    if (/^https?:$/.test(u.protocol) && OFFICIAL_HOST.test(host) && named) out.officialUrl = `https://${u.hostname}${u.pathname === '/' ? '/' : u.pathname}`;
  } catch {}
  const steps = (Array.isArray(q.steps) ? q.steps : []).map(s => String(s).replace(/\s+/g, ' ').trim()).filter(Boolean);
  const ssrc = sources[Number(q.stepsSource) - 1];
  if (steps.length >= 2 && steps.length <= 6 && steps.every(s => words(s).length <= 25) && ssrc && quoteFound(String(q.stepsQuote || ''), sourceText(ssrc))) {
    out.steps = steps; out.stepsSource = Number(q.stepsSource); out.stepsQuote = String(q.stepsQuote); out.stepsUrl = ssrc.url;
  }
  return out;
}

// ---------- originality ----------
const grams = (ws, n) => { const out = new Set(); for (let i = 0; i + n <= ws.length; i++) out.add(ws.slice(i, i + n).join(' ')); return out; };
const unquoted = s => String(s).replace(/[“"‘][^”"’]*[”"’]/g, ' ');
export const COPY_RUN = 12;
// Runs of 12+ identical words (outside quotation marks) mean a sentence was copied from a source.
export function copiedRuns(post, sources, n = COPY_RUN) {
  const src = new Set(); for (const s of sources) for (const g of grams(words(sourceText(s)), n)) src.add(g);
  const hits = [];
  for (const para of [post.title, post.description, ...(post.intro || []), ...(post.sections || []).flatMap(s => s.paragraphs || []), ...(post.takeaways || []), ...(post.readerImpact || [])]) {
    for (const g of grams(words(unquoted(para)), n)) if (src.has(g)) { hits.push(g); break; }
  }
  return hits;
}
// Share of this article's 5-word phrases that also appear in another article (0..1).
export function overlap(a, b, n = 5) {
  const A = grams(words(postText(a)), n), B = grams(words(postText(b)), n);
  if (!A.size || !B.size) return 0;
  let k = 0; for (const g of A) if (B.has(g)) k++;
  return k / Math.min(A.size, B.size);
}
const titleSim = (a, b) => { const A = new Set(words(a).filter(w => w.length > 2)), B = new Set(words(b).filter(w => w.length > 2)); if (!A.size || !B.size) return 0; let k = 0; for (const w of A) if (B.has(w)) k++; return k / Math.min(A.size, B.size); };
export function duplicateOf(post, existing, { maxOverlap = 0.2, maxTitle = 0.8 } = {}) {
  for (const e of existing) {
    if (e === post || (e.slug && e.slug === post.slug && e.category === post.category && e.date === post.date)) continue;
    if (overlap(post, e) > maxOverlap) return { slug: e.slug || e.id, why: 'shares too much wording' };
    if (e.category === post.category && titleSim(post.title, e.title) >= maxTitle && Math.abs(Date.parse(post.date) - Date.parse(e.date)) < 30 * 864e5) return { slug: e.slug || e.id, why: 'has nearly the same headline' };
  }
  return null;
}

// ---------- sensitivity ----------
export const SENSITIVE = /\b(election|poll(s|ing)?|minister|parliament|lok sabha|rajya sabha|bjp|congress party|aap|government|supreme court|high court|court|judge|verdict|arrest(ed)?|police|fir|cbi|enforcement directorate|alleg(ed|ation|es)|accused|charge[sd]?|lawsuit|fraud|scam|murder|killed|death|died|dead|suicide|rape|assault|riot|communal|religio(n|us)|caste|terror(ist|ism)?|militant|war|army|strike|protest|blast|explosion|hostage|execution)\b|चुनाव|मंत्री|सरकार|संसद|अदालत|कोर्ट|न्यायालय|फैसला|गिरफ्तार|पुलिस|आरोप|आरोपी|मुकदमा|धोखाधड़ी|घोटाला|हत्या|मौत|मृत्यु|आत्महत्या|बलात्कार|दंगा|सांप्रदायिक|धर्म|जाति|आतंक|युद्ध|सेना|विरोध प्रदर्शन|धमाका|विस्फोट|फांसी/i;
export function reviewLevel(post, cfg) {
  const why = [];
  if ((cfg.editorial?.enhancedCategories || []).includes(post.category)) why.push(`${post.categoryName || post.category} (financial) story`);
  const m = postText(post).match(SENSITIVE); if (m) why.push(`sensitive subject ("${m[0]}")`);
  return { level: why.length ? 'enhanced' : 'standard', why };
}

// ---------- analysis (original value, not padding) ----------
export function analysisProblems(post) {
  const out = [], a = String(post.whyItMatters || '');
  if (words(a).length < 35) out.push('Add "whyItMatters": at least 35 words of original analysis — context, comparison or what it means for readers in India — based only on the sources.');
  const sections = (post.sections || []).filter(s => s.analysis);
  if (!sections.length) out.push('Mark at least one section with "analysis": true that gives context, comparison or the India angle instead of repeating the report.');
  return out;
}

// ---------- the content hash a reviewer approves ----------
export const HASHED = ['category', 'lang', 'title', 'description', 'intro', 'sections', 'takeaways', 'whyItMatters', 'disclaimer', 'claims'];
export const HASHED_OPTIONAL = ['readerImpact', 'keyDates', 'quickCheck'];
export function contentHash(p) {
  const o = Object.fromEntries(HASHED.map(k => [k, p[k] ?? null]));
  // Added later: hashed only when present, so articles published before them keep their hash.
  for (const k of HASHED_OPTIONAL) if (p[k] != null) o[k] = p[k];
  o.sources = (p.sources || []).map(s => s.url);
  return crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex').slice(0, 16);
}

// Readable independent publishers a story needs: editorial.minIndependentSources (default 1), and
// editorial.minIndependentSourcesEnhanced (default 2) for stock-market and sensitive stories.
export const minSources = (cfg, level = 'standard') => { const ed = cfg.editorial || {}; return level === 'enhanced' ? (ed.minIndependentSourcesEnhanced ?? 2) : (ed.minIndependentSources ?? 1); };

// All automated editorial checks for a draft. "blockers" stop the topic (no rewrite can fix them);
// "problems" go back to the AI as feedback for another draft.
export function editorialChecks(post, sources, existing, cfg) {
  const ed = cfg.editorial || {}, blockers = [], problems = [];
  const pubs = independentPublishers(sources);
  const { level, why } = reviewLevel(post, cfg);
  const need = minSources(cfg, level);
  if (pubs.length < need) blockers.push(`only ${pubs.length} independent publisher(s) could be read (need ${need}${level === 'enhanced' ? ' for an enhanced-review story' : ''})`);
  const conflicts = (post.conflicts || []).map(String).filter(s => s.trim());
  if (conflicts.length) blockers.push(`sources conflict: ${conflicts.join('; ').slice(0, 300)}`);
  const unverified = (post.unverified || []).map(String).filter(s => s.trim());
  if (unverified.length) blockers.push(`material claims could not be verified: ${unverified.join('; ').slice(0, 300)}`);
  const v = verifyClaims(post, sources, { enhanced: level === 'enhanced' });
  problems.push(...v.problems);
  const copied = copiedRuns(post, sources);
  if (copied.length) problems.push(`Some sentences are copied from a source (e.g. "${copied[0]}"). Rewrite them in your own words or quote them with attribution.`);
  const dup = duplicateOf(post, existing);
  if (dup) blockers.push(`near-duplicate of an existing article (${dup.slug}: ${dup.why})`);
  problems.push(...analysisProblems(post));
  return { blockers, problems, publishers: pubs, level, levelWhy: why, claims: v.results, hash: contentHash(post) };
}

// What the site may show. Reviewed: approved by a listed reviewer and unchanged since approval.
// Auto: published automatically after passing every check, unchanged since.
// Legacy: published before human review started (shown with a label). Anything else is never rendered.
export const autoMode = cfg => (cfg.editorial?.mode || 'review') === 'auto';
export function publishState(p, cfg) {
  const ed = cfg.editorial || {};
  const r = p.review;
  if (r?.status === 'approved' && r.hash === contentHash(p) && (ed.reviewers || []).some(x => x.login === r.reviewer) && r.reviewedAt) return 'reviewed';
  // Auto-published: passed every automated check and unchanged since (search metadata excepted).
  if (r?.status === 'auto' && r.hash === contentHash(p) && r.checkedAt) return 'auto';
  if (!r && ed.reviewRequiredFrom && String(p.publishedAt || p.date) < ed.reviewRequiredFrom) return 'legacy';
  return null;
}
