// Checks every draft before it goes live. A non-empty result is sent back to the AI as feedback.
export const wordCount = p => [p.title, ...(p.intro || []), ...(p.sections || []).flatMap(s => [s.heading, ...s.paragraphs]), ...(p.takeaways || [])].join(' ').split(/\s+/).filter(Boolean).length;
export const slugify = s => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '') || 'post';

export const CLICKBAIT = /you won'?t believe|shocking truth|doctors hate|will blow your mind|what happened next|\bmust see\b|यकीन नहीं (होगा|करेंगे)|होश उड़|हड़कंप|तहलका|सनसनी|दंग रह जाएंगे/i;
const ADVICE = /\b(you|investors|readers) should (buy|sell|hold|invest)\b|\bwe recommend (buying|selling)\b|\btarget price (of|at)\b|\bstop[- ]?loss\b|\bmultibagger\b|\bguaranteed (returns?|profits?)\b|\bstrong buy\b|(जरूर|ज़रूर|अभी) (खरीदें|बेचें)|टारगेट प्राइस|स्टॉप ?लॉस|मल्टीबैगर/i;
const AI_TELL = /\bas an ai\b|\blanguage model\b|\bi cannot browse\b|\[insert|lorem ipsum/i;

// Lottery, satta-matka, betting and gambling stories are never written or shown: Google AdSense restricts
// gambling content, and "lottery result" pages are thin, risky traffic. Checked on feed headlines, Google
// Trends searches, drafts and already-published articles.
export const BLOCKED_TOPIC = /\b(lotter(y|ies)|lottery sambad|dear lottery|bumper draw|teer result|shillong teer|satta|matka|kalyan chart|betting|bet365|1xbet|parimatch|stake\.com|sportsbet|bookies?|casino(?! royale)|rummy|teen ?patti|aviator game|fantasy (team|tips|prediction)|dream11 (team|prediction|tips)|gambl(e|ing|er))\b|लॉटरी|लाटरी|सट्टा|सट्टेबाज|मटका|जुआ|जुए|कैसीनो|बेटिंग|तीर रिजल्ट|ड्रीम ?11 टीम/i;
export const blockedTopic = p => { const t = typeof p === 'string' ? p : [p.topic, p.title, p.seoTitle, p.slug && p.slug.replace(/-/g, ' '), p.focusKeyword, ...(p.tags || [])].filter(Boolean).join(' '); return BLOCKED_TOPIC.test(t); };

// A search title that only states the answer ("King screen count: 5,500 screens, 18,000+ shows") gets
// shown but not clicked: Google already gave the reader everything. After the search phrase the title must
// also say what the article adds (a comparison, the reason, what it means, how to check).
export function answerOnlyTitle(title, focusKeyword = '') {
  let t = String(title || '').normalize('NFKC').toLowerCase();
  for (const w of String(focusKeyword).toLowerCase().split(/\s+/).filter(Boolean)) t = t.replace(new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\p{L}\\p{N}])`, 'gu'), ' ');
  // Years ("2027") name the topic, they are not the answer.
  const parts = (t.includes(':') ? t.slice(t.indexOf(':') + 1) : t).replace(/(^|[^\d])(19|20)\d\d(?!\d)/g, '$1 ');
  // Drop numbers and the one word after each number (units: screens, shows, crore, रुपये, स्क्रीन…).
  const rest = parts.replace(/[\d०-९][\d०-९,.]*\+?\s*%?\s*[\p{L}\p{M}]*/gu, ' ').split(/[^\p{L}\p{M}]+/u).filter(w => w.length > 1);
  return /\d|[०-९]/.test(parts) && rest.length < 2;
}

export const IMPACT_REQUIRED = ['govt-jobs', 'stock-market', 'uttar-pradesh'];
export function validatePost(p, cfg) {
  const out = [];
  const body = [...(p.intro || []), ...(p.sections || []).flatMap(s => s.paragraphs)].join('\n');
  const words = wordCount(p);
  if (/hi/i.test(p.lang || '') && !/[\u0900-\u097F]/.test(p.title + p.intro.join(' '))) out.push('Write the whole article, including the title, in Hindi (Devanagari).');
  if (p.title.length < 30 || p.title.length > 110) out.push(`Title must be 45–95 characters (it is ${p.title.length}).`);
  if (p.description.length < 90 || p.description.length > 175) out.push(`Description must be 120–160 characters (it is ${p.description.length}).`);
  if ((p.intro || []).length < 1) out.push('Add the intro paragraphs.');
  if ((p.sections || []).length < 3) out.push(`Write at least 3 sections (there are ${(p.sections || []).length}).`);
  if ((p.sections || []).some(s => !s.heading || s.paragraphs.join(' ').split(/\s+/).length < 40)) out.push('Every section needs a heading and at least 40 words.');
  // A floor, not a target: never pad. A short article with verified facts beats a long one with filler.
  if (words < cfg.minWords) out.push(`Too thin: ${words} words. Add verified context or analysis from the sources (not filler) to reach ${cfg.minWords}, or drop the topic.`);
  if ((p.takeaways || []).length < 3) out.push('Give 3–5 takeaways.');
  if (CLICKBAIT.test(p.title + ' ' + p.description)) out.push('Title or description uses clickbait phrases; keep it gripping but factual.');
  if (blockedTopic(p)) out.push('Lottery, satta, betting and gambling stories are not published.');
  if (p.seoTitle && answerOnlyTitle(p.seoTitle, p.focusKeyword)) out.push('"seoTitle" only states the answer (numbers), so people read it in Google and do not click. Keep the search phrase and the main fact, and add what the article explains beyond it (comparison, reason, what it means, how to check).');
  if (AI_TELL.test(body + p.title)) out.push('Remove placeholder or AI self-references.');
  if (p.category === 'stock-market' && ADVICE.test(body + ' ' + p.title)) out.push('Remove buy/sell/hold advice, target prices and stop-losses; only explain what happened.');
  if ((p.sources || []).length < 1) out.push('No sources.');
  // "आप पर क्या असर" box: required where news changes something for readers (jobs, money, UP), optional elsewhere.
  const impact = p.readerImpact || [];
  if (IMPACT_REQUIRED.includes(p.category) && impact.length < 2) out.push('Add "readerImpact": 2–4 short points on what this means for the reader (who is affected, what changes, what to do or check next), using only facts from the sources.');
  if (impact.length > 4 || impact.some(x => { const n = String(x).split(/\s+/).length; return n < 6 || n > 45; })) out.push('"readerImpact" needs 2–4 points of 6–45 words each.');
  if (p.category === 'stock-market' && ADVICE.test(impact.join(' '))) out.push('Remove buy/sell/hold advice from "readerImpact"; say what changes, not what to trade.');
  // "कब आएगा / कैसे चेक करें" box: only its own fields are checked here; generate.mjs keeps only source-backed parts.
  if (p.quickCheck && !p.quickCheck.status) out.push('"quickCheck" needs a status backed by a word-for-word source quote, or leave it out.');
  const paras = body.split('\n').map(s => s.trim().toLowerCase()).filter(s => s.length > 40);
  if (new Set(paras).size < paras.length) out.push('Some paragraphs repeat; every paragraph must be different.');
  return out;
}
