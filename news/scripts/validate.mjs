// Checks every draft before it goes live. A non-empty result is sent back to the AI as feedback.
export const wordCount = p => [p.title, ...(p.intro || []), ...(p.sections || []).flatMap(s => [s.heading, ...s.paragraphs]), ...(p.takeaways || [])].join(' ').split(/\s+/).filter(Boolean).length;
export const slugify = s => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '') || 'post';

export const CLICKBAIT = /you won'?t believe|shocking truth|doctors hate|will blow your mind|what happened next|\bmust see\b|यकीन नहीं (होगा|करेंगे)|होश उड़|हड़कंप|तहलका|सनसनी|दंग रह जाएंगे/i;
const ADVICE = /\b(you|investors|readers) should (buy|sell|hold|invest)\b|\bwe recommend (buying|selling)\b|\btarget price (of|at)\b|\bstop[- ]?loss\b|\bmultibagger\b|\bguaranteed (returns?|profits?)\b|\bstrong buy\b|(जरूर|ज़रूर|अभी) (खरीदें|बेचें)|टारगेट प्राइस|स्टॉप ?लॉस|मल्टीबैगर/i;
const AI_TELL = /\bas an ai\b|\blanguage model\b|\bi cannot browse\b|\[insert|lorem ipsum/i;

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
  if (AI_TELL.test(body + p.title)) out.push('Remove placeholder or AI self-references.');
  if (p.category === 'stock-market' && ADVICE.test(body + ' ' + p.title)) out.push('Remove buy/sell/hold advice, target prices and stop-losses; only explain what happened.');
  if ((p.sources || []).length < 1) out.push('No sources.');
  // "आप पर क्या असर" box: required where news changes something for readers (jobs, money, UP), optional elsewhere.
  const impact = p.readerImpact || [];
  if (IMPACT_REQUIRED.includes(p.category) && impact.length < 2) out.push('Add "readerImpact": 2–4 short points on what this means for the reader (who is affected, what changes, what to do or check next), using only facts from the sources.');
  if (impact.length > 4 || impact.some(x => { const n = String(x).split(/\s+/).length; return n < 6 || n > 45; })) out.push('"readerImpact" needs 2–4 points of 6–45 words each.');
  if (p.category === 'stock-market' && ADVICE.test(impact.join(' '))) out.push('Remove buy/sell/hold advice from "readerImpact"; say what changes, not what to trade.');
  const paras = body.split('\n').map(s => s.trim().toLowerCase()).filter(s => s.length > 40);
  if (new Set(paras).size < paras.length) out.push('Some paragraphs repeat; every paragraph must be different.');
  return out;
}
