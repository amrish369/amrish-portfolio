// Pipeline, run at each publishing slot (config.json "schedule"): for every due category → pick a trending topic → read sources → AI drafts → automated checks → DRAFT.
// editorial.mode "auto" (config.json): a draft that passes every check is published straight away.
// editorial.mode "review": the draft waits in content/drafts/ until a human reviewer approves it (scripts/review.mjs).
// Progress is saved after every step in data/state/<date>.json, so a run that stops (rate limits,
// time budget, crash) is picked up by the next scheduled run exactly where it stopped.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { collectCandidates, readSource, similarity, keywords, fetchText, parseRss, trendMatch } from './feeds.mjs';
import { askJSON, hasAI } from './ai.mjs';
import { editorialChecks, independentPublishers, domainOf, autoMode, minSources, verifiedKeyDates, verifiedQuickCheck, QUICK_TOPIC } from './editorial.mjs';
import { IMPACT_REQUIRED, blockedTopic } from './validate.mjs';
import { autoPublish, publishPendingDrafts } from './review.mjs';
import { validatePost, wordCount, slugify } from './validate.mjs';
import { findImage } from './images.mjs';
import { jobs, dueJobs, firstHour } from './schedule.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const POSTS = path.join(ROOT, 'content/posts');
const DRAFTS = path.join(ROOT, 'content/drafts');
const STATE = path.join(ROOT, 'data/state');
const started = Date.now();
const budgetMs = Number(process.env.TIME_BUDGET_MIN || 50) * 60e3;
const outOfTime = () => Date.now() - started > budgetMs;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

export const istDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: cfg.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const istHour = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: cfg.timezone, hour: '2-digit', hour12: false }).format(new Date()));

const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJSON = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2) + '\n'); };
const jsonIn = d => fs.existsSync(d) ? fs.readdirSync(d).filter(f => f.endsWith('.json')).map(f => readJSON(path.join(d, f))).filter(Boolean) : [];
// Published articles plus drafts waiting for review (and rejected ones), so the same story is not drafted twice.
export const allPosts = () => [...jsonIn(POSTS), ...jsonIn(DRAFTS), ...jsonIn(path.join(DRAFTS, 'rejected'))];

// Saves progress to GitHub. A runner is thrown away after the run, so an unpushed commit is lost:
// we retry with a fresh rebase (our new files win a conflict) and the workflow's "Save to GitHub" step
// checks again and turns the run red if anything is still unsaved.
const GIT_ENV = { ...process.env, GIT_AUTHOR_NAME: 'amrish-news-bot', GIT_AUTHOR_EMAIL: 'actions@users.noreply.github.com', GIT_COMMITTER_NAME: 'amrish-news-bot', GIT_COMMITTER_EMAIL: 'actions@users.noreply.github.com' };
export let unsaved = false;
function push() {
  for (let i = 0; i < 4; i++) {
    try { execSync('git pull -q --rebase -X theirs && git push -q', { cwd: ROOT, env: GIT_ENV, stdio: 'pipe' }); unsaved = false; return true; }
    catch (e) { log(`  ! push attempt ${i + 1} failed: ${String(e.stderr || e.message).split('\n').find(Boolean) || ''}`.slice(0, 220)); try { execSync('git rebase --abort', { cwd: ROOT, env: GIT_ENV, stdio: 'ignore' }); } catch {} execSync(`sleep ${5 * (i + 1)}`); }
  }
  unsaved = true; log('! could not push yet; the "Save to GitHub" step retries'); return false;
}
function commit(msg) {
  if (process.env.GIT_COMMIT !== '1') return;
  try { execSync('git add content data', { cwd: ROOT, env: GIT_ENV }); } catch (e) { log(`! git add failed: ${e.message.split('\n')[0]}`); return; }
  let committed = false;
  try { execSync('git diff --cached --quiet', { cwd: ROOT, env: GIT_ENV }); } catch { committed = true; }
  if (committed) { try { execSync(`git commit -q -m ${JSON.stringify(msg)}`, { cwd: ROOT, env: GIT_ENV }); } catch (e) { log(`! git commit failed: ${e.message.split('\n')[0]}`); unsaved = true; return; } }
  if (committed || unsaved) push();
}

const statePath = date => path.join(STATE, `${date}.json`);
function loadState(date) {
  const s = readJSON(statePath(date), { date, categories: {} });
  for (const j of jobs(cfg)) s.categories[j.key] ||= { status: 'pending', writeAttempts: 0, log: [] };
  return s;
}
const save = s => writeJSON(statePath(s.date), s);
const note = (st, msg) => { st.log.push(`${new Date().toISOString()} ${msg}`.slice(0, 300)); st.log = st.log.slice(-30); log(msg); };

// What people in India are searching for right now (Google Trends). Read once per run and used by every
// category, so a cricket or movie story that is also a top search gets picked first.
let trendsCache;
export const indiaTrends = async () => trendsCache ??= fetchText('https://trends.google.com/trending/rss?geo=IN').then(x => parseRss(x)).catch(() => []);
// What people typed into Google before finding this site last week (written each morning by optimize.mjs).
// A fresh story on a topic people already search for here is a safer bet than a guess.
export const searchDemand = () => readJSON(path.join(ROOT, 'data/search/demand.json'), { queries: [] }).queries.filter(q => q.impressions >= 3);
export const demandMatch = (title, demand) => demand.find(q => keywords(q.query).length >= 1 && similarity(q.query, title) >= 0.5);
const ageHours = c => c.published ? (Date.now() - Date.parse(c.published)) / 36e5 : 24;

// ---------- step 1: pick a topic ----------
async function pick(cat, st, date) {
  const recent = allPosts().filter(p => p.category === cat.id && Date.parse(p.date) > Date.parse(date) - 21 * 864e5).map(p => `${p.topic} | ${p.title}`);
  const sameDay = allPosts().filter(p => p.date === date).map(p => p.topic);
  let cands = (await collectCandidates(cat)).filter(c => !recent.some(r => similarity(r, c.title) >= 0.6) && !sameDay.some(t => similarity(t, c.title) >= 0.6));
  // Tip sheets, live blogs and galleries are not news events; skip them.
  const junk = /\b(stocks? to buy|buy or sell|stock picks?|trading guide|target price|live updates?|live score|in pics|photos|quiz|horoscope|watch:)/i;
  cands = cands.filter(c => !junk.test(c.title));
  // Lottery, satta, betting and gambling: never written (AdSense restricts gambling content).
  cands = cands.filter(c => !blockedTopic(`${c.title} ${c.summary || ''}`));
  // A category can require topic words (config "mustMatch"), e.g. Govt Jobs keeps only recruitment/exam/result news.
  if (cat.mustMatch) { const re = new RegExp(cat.mustMatch, 'i'); cands = cands.filter(c => re.test(`${c.title} ${c.summary || ''}`)); }
  // Topics dropped earlier today (too few independent sources, conflicting reports, duplicates) are not tried again.
  cands = cands.filter(c => !(st.skip || []).some(t => similarity(t, c.title) >= 0.6));
  if (!cands.length) throw new Error('no fresh headlines from any feed');
  // A story many outlets cover is the one people are searching for.
  // A live Google search in India and a story under 6 hours old also count; older stories slowly lose out.
  const trends = (await indiaTrends()).filter(t => !blockedTopic(t.title || ''));
  const demand = searchDemand().filter(q => !blockedTopic(q.query));
  for (const c of cands) {
    const t = c.trend ? null : trendMatch(c.title, trends);
    if (t) { c.searchTrend = t.title; c.traffic ||= t.traffic; }
    const dm = demandMatch(c.title, demand); if (dm) c.siteDemand = dm.query;
    c.score = cands.filter(o => o !== c && similarity(o.title, c.title) >= 0.45).length * 2 + (c.trend ? 3 : 0) + (t ? 4 : 0) + (parseInt(String(c.traffic).replace(/\D/g, '')) >= 1000 ? 3 : 0)
      + (c.siteDemand ? 3 : 0) + (c.region === 'India' ? 0.5 : 0) + (ageHours(c) <= 6 ? 1.5 : ageHours(c) <= 12 ? 0.5 : 0);
  }
  cands.sort((a, b) => b.score - a.score);
  cands = cands.slice(0, 25);
  const list = cands.map((c, i) => `${i}. [${c.region}] ${c.title} — ${c.source}${c.traffic ? ` (searches: ${c.traffic})` : ''}${c.searchTrend ? ` [TRENDING ON GOOGLE INDIA: "${c.searchTrend}"]` : ''}${c.siteDemand ? ` [OUR READERS SEARCH: "${c.siteDemand}"]` : ''}${c.summary ? `\n   ${c.summary.slice(0, 160)}` : ''}`).join('\n');
  let choice;
  try {
    const { data } = await askJSON(`You are the editor of "${cfg.siteName}", a news-explainer site for readers in India and around the world. Category: ${cat.name}. Today is ${date}.
Searches that brought Google users to our site this week: ${demand.slice(0, 10).map(q => q.query).join('; ') || 'no data yet'}.
Top Google searches in India right now: ${trends.slice(0, 15).map(t => `${t.title}${t.traffic ? ` (${t.traffic})` : ''}`).join('; ') || 'unavailable'}.
From these fresh headlines pick the ONE story readers are most likely searching for today (prefer stories marked TRENDING ON GOOGLE INDIA or OUR READERS SEARCH), that is a real news event (not an opinion column, stock tip, quiz, gallery or ad), that matters to readers in India or worldwide, and that we have not covered recently.
Headlines:
${list}

Already covered recently (avoid): ${recent.slice(0, 20).join('; ') || 'none'}

Reply with JSON only: {"choice": <number>, "topic": "<short neutral topic name>", "angle": "<what our article explains, one sentence>", "focusKeyword": "<the phrase people type into Google, 2-6 words, written the way Indians actually type it: English words for names and terms, and for Hindi readers often Hinglish in Roman letters, e.g. \"king movie kitni screen par release hogi\", \"jee main city slip kab aayegi\"; reuse a matching search from the lists above>", "keywords": ["<3-6 related search phrases, mixing English, Hinglish (Roman) and Hindi the way people search>"]}`, { temperature: 0.3, log });
    choice = { ...data, item: cands[Number(data.choice)] };
  } catch (e) { note(st, `AI pick failed (${e.message.split('\n')[0]}), using top-scored headline`); }
  if (!choice?.item) { const item = cands[0]; choice = { item, topic: item.title.slice(0, 80), angle: `What happened and why it matters: ${item.title}`, focusKeyword: keywords(item.title).slice(0, 4).join(' '), keywords: [] }; }
  st.pick = { topic: choice.topic, angle: choice.angle, focusKeyword: choice.focusKeyword, keywords: (choice.keywords || []).slice(0, 6), item: choice.item, pool: cands.map(c => ({ title: c.title, url: c.url, source: c.source, region: c.region, published: c.published, summary: c.summary, related: c.related })) };
  st.status = 'picked';
}

// ---------- step 2: read the sources ----------
// An article needs readable reports from enough publishers that do not share an owner (editorial.minIndependentSources,
// or minIndependentSourcesEnhanced for stock-market stories). Sensitive stories are checked again after writing.
// For each source we keep what an editor needs to check it: publisher, author, date, URL and the text we read.
async function research(st, cat) {
  const { item, topic, pool } = st.pick;
  const probe = `${topic} ${item.title}`;
  const related = [item, ...(item.related || []).map(r => ({ ...r, region: item.region })), ...pool.filter(p => p.url !== item.url && similarity(p.title, probe) >= 0.35)];
  const seen = new Set(); const sources = [];
  for (const r of related) { if (!r.url || seen.has(r.url)) continue; seen.add(r.url); sources.push(r); if (sources.length >= 8) break; }
  for (const s of sources.slice(0, 6)) {
    const x = await readSource(s.url);
    Object.assign(s, { excerpt: x.text.slice(0, 3500), publisher: x.publisher || s.source, author: x.author, published: x.published || s.published });
  }
  const need = minSources(cfg, (cfg.editorial?.enhancedCategories || []).includes(cat?.id) ? 'enhanced' : 'standard');
  const pubs = independentPublishers(sources);
  if (pubs.length < need) throw new Error(`not enough independent sources (${pubs.length} of ${need}: ${pubs.join(', ') || 'none readable'})`);
  st.research = { publishers: pubs, sources: sources.filter(s => (s.excerpt || '').length >= 200).slice(0, 6).map(({ title, url, source, publisher, author, region, published, summary, excerpt }) => ({ title, url, source, publisher: publisher || source, domain: domainOf(url), author: author || '', region, published: published || '', summary, excerpt })) };
  st.status = 'researched';
}

// ---------- step 3: write and check ----------
// A category can set its own language (config.json "language"/"htmlLang"); the site default is used otherwise.
const langOf = cat => cat.language || cfg.language;
const isHindi = cat => /hindi/i.test(langOf(cat));
const HINDI_STYLE = `HINDI STYLE — write in simple, lively, conversational Hindi (Devanagari), the way popular Hindi news sites write for readers on their phones. Keep everyday English terms people actually use (ODI, IPL, T20, box office, trailer, Sensex, AI) and write names the way Hindi readers know them. Short sentences, active voice, no heavy Sanskrit words.
HINGLISH SEARCH — many readers search in Hinglish (Roman letters), e.g. "kitni screen par release hogi", "result kab aayega", "admit card kaise download kare". Write the article in Devanagari, but use the main search phrase as people type it in the search title, and answer those exact questions in plain words early in the article and in one question-style section heading (e.g. "King कितनी स्क्रीन पर रिलीज़ हुई?"). Do not stuff keywords: each phrase at most twice.
`;
const TITLE_RULES = cat => `TITLE — this decides whether people click, so make it irresistible but 100% true:
- Lead with the most surprising, emotional or important real fact, and name the person, team, film or company.
- Use a concrete number or detail from the sources when there is one (runs, crores, screens, days, rank).
- Add a hook: a "why/how" promise, a contrast or twist ("…, but…"), or what it means for the reader.
- Power words only when true${isHindi(cat) ? ' (बड़ा फैसला, पहली बार, रिकॉर्ड, खुलासा, जानिए क्यों)' : ' (first, record, big change, why it matters)'}.
- Google Discover punishes sensational, outrage or fear titles: no words like${isHindi(cat) ? ' हड़कंप, बवाल, तहलका, सनसनी, खौफ' : ' shocking, outrage, chaos, meltdown'}. Curiosity and clear value, not drama.
- Never lie, exaggerate or promise what the article does not deliver; no "you won't believe"${isHindi(cat) ? ' / "होश उड़ जाएंगे"' : ''}.
- Give the main fact AND what the article adds beyond it: a comparison, the reason, what it means for the reader, or how to check. A title that is only the answer ("King: 5,500 screens, 18,000 shows") is read in Google and never clicked. Whatever the title promises must be in the article.
- 45–95 characters, include the main search phrase or its key words.
${isHindi(cat) ? 'Example style: "श्रेयस अय्यर बने वनडे कप्तान: ईशान किशन को मिली बड़ी जिम्मेदारी, जानिए क्यों"' : 'Example style: "Shreyas Iyer Named ODI Captain, and the Surprise Pick Behind Him"'}
Section headings should also be catchy, specific and question-style where it fits.
`;

// Job and exam stories also list their dates for the deadline tracker (/naukri-last-date/).
export const KEY_DATE_CATS = ['govt-jobs', 'uttar-pradesh'];
// Exam, admit-card and result stories also get the "कब आएगा / कैसे चेक करें" box.
export const wantsQuick = (cat, st) => KEY_DATE_CATS.includes(cat.id) && QUICK_TOPIC.test(`${st.pick.topic} ${st.pick.item?.title || ''} ${st.pick.focusKeyword || ''}`);
function writePrompt(cat, st, date, feedback) {
  const { topic, angle, focusKeyword, keywords: kws } = st.pick;
  const src = st.research.sources.map((s, i) => `SOURCE ${i + 1} — ${s.publisher || s.source} (${s.region}${s.published ? `, ${s.published.slice(0, 10)}` : ''}${s.author ? `, by ${s.author}` : ''}): ${s.title}\n${(s.excerpt || s.summary || '').slice(0, 3000)}`).join('\n\n');
  return `You write for "${cfg.siteName}", a site that explains today's news for readers in India and abroad. Write in ${langOf(cat)}.
${isHindi(cat) ? HINDI_STYLE : ''}
Category: ${cat.name}. Date: ${date}. Topic: ${topic}. Angle: ${angle}.
Main search phrase: "${focusKeyword}". Related phrases: ${(kws || []).join(', ')}.

FACTS — use ONLY what the sources below say. Never invent scores, quotes, numbers, dates, box-office figures, prices or names. Write every figure exactly as a source gives it. Attribute facts ("according to ESPNcricinfo", "Variety reports"). Write original sentences; never copy a sentence from a source (12 or more identical words in a row is rejected). Put direct quotes in quotation marks only when a source reports those exact words.
VERIFICATION — an editor checks your draft against the sources before anything is published:
- claims: list 4–10 key factual claims (names, dates, events, statistics, quotes, financial figures, allegations). For each give "type" (name|date|event|statistic|quote|financial|allegation), the claim "text", and "evidence": 1–3 objects {"source": <SOURCE number>, "quote": "<15–200 characters copied WORD FOR WORD from that source>"}. Statistics, financial figures and allegations need evidence from two different publishers.
- conflicts: list every point where the sources disagree (empty list if none). Do not choose a side.
- unverified: list any important claim you wanted to make but could not confirm in the sources (empty list if none). Leave such claims out of the article.
- Allegations must be attributed ("X alleged", "police said"); never state them as fact.
${cat.rules ? cat.rules + '\n' : ''}${cat.id === 'stock-market' ? 'STOCKS — explain what happened and why. Never tell readers to buy, sell or hold anything, never give target prices or stop-losses, never promise returns.\n' : ''}
${TITLE_RULES(cat)}
STRUCTURE — ${cfg.targetWords} words. Do NOT pad: no repetition, no generic filler, no background the sources do not support.
- intro: 2 paragraphs that give the news straight away (who, what, when) and why it matters.
- 3 to 6 sections with clear question-style or descriptive headings, 2–4 paragraphs each. At least one section must be original analysis — context, a comparison with earlier events in the sources, or what it means for readers in India — and is marked "analysis": true. End with what to watch next.
- whyItMatters: 40–90 words of our own analysis of why this matters to readers in India, using only facts from the sources.
- takeaways: 3–5 one-sentence key points.
- readerImpact: ${IMPACT_REQUIRED.includes(cat.id) ? '2–4' : '0–4'} short points (6–45 words each) for a box titled "${isHindi(cat) ? 'आप पर क्या असर' : 'What it means for you'}": who is affected, what changes for them (money, dates, rules, travel, prices, exams), and what they should check or do next. Practical and specific, only facts from the sources, no buy/sell advice, no guesses.${IMPACT_REQUIRED.includes(cat.id) ? '' : ' Leave it empty when the story changes nothing for ordinary readers (for example celebrity or sports results).'}
${KEY_DATE_CATS.includes(cat.id) ? `- keyDates: every application, exam, admit-card or result date a source states for this recruitment or exam (empty list if none or if this is not a job/exam story). Each: {"type": "last-date|start|exam|admit-card|result|other", "label": "<short Hindi label, e.g. आवेदन की आखिरी तारीख>", "date": "YYYY-MM-DD", "source": <SOURCE number>, "quote": "<15–200 characters copied WORD FOR WORD from that source that contain this date>"}. Never calculate or guess a date; a date without a word-for-word quote is dropped.
` : ''}
${wantsQuick(cat, st) ? `- quickCheck: a box at the top titled "${isHindi(cat) ? 'कब आएगा, कैसे चेक करें' : 'When and how to check'}" for readers searching "kab aayega / kaise check karein". {"status": "released|not-yet|expected|unknown", "text": "<one short ${isHindi(cat) ? 'Hindi ' : ''}sentence: is it out, and when (only a date or time a source states)>", "source": <SOURCE number>, "quote": "<15–200 characters copied WORD FOR WORD from that source that prove the status and contain every number in text>", "officialUrl": "<the official website a source names, e.g. https://nta.ac.in/, or empty>", "steps": ["<2–6 short steps to check or download, only if a source lists them>"], "stepsSource": <SOURCE number or 0>, "stepsQuote": "<15–200 characters copied WORD FOR WORD from the source that lists the steps, or empty>"}. Never guess a date, website or step; parts that a source does not state are dropped.
` : ''}- description: a 120–160 character summary for Google results that also makes people want to read on; do not just repeat the title's fact.
- imageSubjects: 1–3 exact English Wikipedia article titles of the main person, team, film, company or place in this story, most important first (used to find a free photo), e.g. ["Shreyas Iyer", "India national cricket team"]. Empty list if none.
- seoTitle: a shorter title for Google search results, 40–60 characters, that starts with the main search phrase ("${focusKeyword}"), then the key fact plus what the article adds (comparison, reason, impact or how to check). Not just numbers; stays true.
- slug: 3–8 lowercase English words for the web address (Latin letters and hyphens only), e.g. shreyas-iyer-odi-captain-zimbabwe.

${feedback ? `YOUR PREVIOUS DRAFT WAS REJECTED: ${feedback}\nFix every point.\n\n` : ''}SOURCES:
${src}

Reply with JSON only:
{"title":"","seoTitle":"","slug":"","imageSubjects":["English Wikipedia names of the main people, team, film, company or place"],"description":"","tags":["3-6 short tags"],"intro":["",""],"sections":[{"heading":"","paragraphs":["",""],"analysis":false}],"whyItMatters":"","takeaways":[""],"readerImpact":[""],${KEY_DATE_CATS.includes(cat.id) ? '"keyDates":[],' : ''}${wantsQuick(cat, st) ? '"quickCheck":{},' : ''}"claims":[{"type":"","text":"","evidence":[{"source":1,"quote":""}]}],"conflicts":[],"unverified":[]}`;
}

// The search title is optional: a missing or badly sized one falls back to the main title.
export const fitSeoTitle = t => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length >= 25 && t.length <= 70 ? t : ''; };

// A too-long search description is cut at a word boundary instead of rejecting a good article.
function fitDescription(post) {
  let d = post.description.replace(/\s+/g, ' ').trim();
  if (d.length > 160) { d = d.slice(0, 157); d = d.slice(0, d.lastIndexOf(' ')).replace(/[,;:\-–—\s]+$/, '') + '…'; }
  post.description = d;
}

async function write(cat, st, date) {
  for (let tries = 0; tries < 3 && !outOfTime(); tries++) {
    st.writeAttempts++;
    const { data, model } = await askJSON(writePrompt(cat, st, date, st.lastFeedback), { temperature: 0.75, log });
    const post = {
      date, category: cat.id, categoryName: cat.name, lang: cat.htmlLang || cfg.htmlLang, slugHint: String(data.slug || ''), imageSubjects: (Array.isArray(data.imageSubjects) ? data.imageSubjects : []).map(String).slice(0, 3), topic: st.pick.topic, focusKeyword: st.pick.focusKeyword,
      keywords: st.pick.keywords, title: String(data.title || '').trim(), seoTitle: fitSeoTitle(data.seoTitle), description: String(data.description || '').trim(),
      tags: (data.tags || []).map(String).slice(0, 6), intro: (data.intro || []).map(String),
      sections: (data.sections || []).map(s => ({ heading: String(s.heading || ''), paragraphs: (s.paragraphs || []).map(String), ...(s.analysis ? { analysis: true } : {}) })),
      whyItMatters: String(data.whyItMatters || '').trim(),
      takeaways: (data.takeaways || []).map(String).slice(0, 6), disclaimer: cat.disclaimer || '',
      readerImpact: (Array.isArray(data.readerImpact) ? data.readerImpact : []).map(x => String(x).trim()).filter(Boolean).slice(0, 6),
      keyDates: KEY_DATE_CATS.includes(cat.id) && Array.isArray(data.keyDates) ? data.keyDates.slice(0, 10) : [],
      quickCheck: wantsQuick(cat, st) && data.quickCheck && typeof data.quickCheck === 'object' ? data.quickCheck : null,
      claims: (Array.isArray(data.claims) ? data.claims : []).slice(0, 12).map(c => ({ type: String(c.type || ''), text: String(c.text || ''), evidence: (Array.isArray(c.evidence) ? c.evidence : []).slice(0, 3).map(e => ({ source: Number(e.source), quote: String(e.quote || '') })) })),
      conflicts: (Array.isArray(data.conflicts) ? data.conflicts : []).map(String), unverified: (Array.isArray(data.unverified) ? data.unverified : []).map(String),
      sources: st.research.sources.map(({ title, url, source, publisher, domain, author, region, published, excerpt }) => ({ title, url, source, publisher, domain, author, region, published, excerpt })),
      author: cfg.author, model, draftedAt: new Date().toISOString()
    };
    fitDescription(post);
    const taken = new Set(allPosts().map(p => `${p.category}/${p.slug}`));
    let slug = slugify(post.slugHint); if (slug.length < 8) slug = slugify(post.topic || post.title); delete post.slugHint; if (taken.has(`${cat.id}/${slug}`)) slug = `${slug}-${date}`;
    post.slug = slug; post.wordCount = wordCount(post);
    // Only dates a source states word for word reach the deadline tracker; the rest are dropped.
    const kd = verifiedKeyDates(post, post.sources);
    if (kd.length < post.keyDates.length) log(`  key dates: kept ${kd.length} of ${post.keyDates.length} (the rest were not found word for word in a source)`);
    if (kd.length) post.keyDates = kd; else delete post.keyDates;
    if (!post.readerImpact.length) delete post.readerImpact;
    // Only the source-backed parts of the quick-check box are kept; without a proven status it is left out.
    const qc = verifiedQuickCheck(post, post.sources);
    if (post.quickCheck && !qc) log('  quick-check box: dropped (status not found word for word in a source)');
    if (qc) post.quickCheck = qc; else delete post.quickCheck;
    if (blockedTopic(post)) { note(st, 'topic dropped: lottery/betting/gambling'); throw new Error('blocked: lottery/betting/gambling topic'); }
    const chk = editorialChecks(post, post.sources, allPosts(), cfg);
    // Conflicting sources, unverifiable claims or a duplicate cannot be fixed by rewriting: drop the topic.
    if (chk.blockers.length) { note(st, `topic dropped: ${chk.blockers.join('; ')}`); throw new Error(`blocked: ${chk.blockers[0]}`); }
    const problems = [...validatePost(post, cfg), ...chk.problems];
    if (!problems.length) {
      try { const img = await findImage(post, post.imageSubjects, { root: ROOT, log }); if (img) post.image = img; } catch (e) { log(`  image: skipped (${e.message})`); }
      post.review = { status: 'pending', level: chk.level, levelWhy: chk.levelWhy, hash: chk.hash, publishers: chk.publishers };
      const id = `${date}-${cat.id}-${slug}`;
      writeJSON(path.join(DRAFTS, `${id}.json`), post);
      st.status = 'done'; st.slug = slug; st.draft = id; delete st.lastFeedback;
      if (autoMode(cfg)) {
        try { autoPublish(id, { root: ROOT }); st.published = true; note(st, `published: ${id} (${post.wordCount} words, ${chk.publishers.length} publishers, ${model})`); }
        catch (e) { note(st, `draft kept, not published: ${e.message.slice(0, 200)}`); }
      } else note(st, `draft ready for review: ${id} (${post.wordCount} words, ${chk.level} review, ${chk.publishers.length} publishers, ${model})`);
      return true;
    }
    st.lastFeedback = problems.join(' ');
    note(st, `draft rejected: ${st.lastFeedback}`);
    if (st.writeAttempts % 3 === 0) save(st.__root);
  }
  return false;
}

async function runJob(job, state) {
  const cat = job.cat, st = state.categories[job.key];
  Object.defineProperty(st, '__root', { value: state, enumerable: false, configurable: true });
  if (st.status === 'done') return;
  // After many failed drafts for one topic, pick a different topic instead of getting stuck.
  if (st.writeAttempts >= 6) { note(st, 'too many rejected drafts, choosing a new topic'); if (st.pick?.item?.title) (st.skip ||= []).push(st.pick.item.title); Object.assign(st, { status: 'pending', writeAttempts: 0 }); delete st.pick; delete st.research; delete st.lastFeedback; }
  try {
    if (st.status === 'pending') { log(`[${cat.id}] picking topic`); await pick(cat, st, state.date); save(state); log(`[${cat.id}] topic: ${st.pick.topic}`); }
    if (st.status === 'picked' && !outOfTime()) { log(`[${cat.id}] reading sources`); await research(st, cat); save(state); }
    if (st.status === 'researched' && !outOfTime()) { log(`[${cat.id}] writing`); await write(cat, st, state.date); save(state); }
  } catch (e) {
    note(st, `[${cat.id}] stopped at "${st.status}": ${e.message.split('\n')[0]}`);
    if (/could not read any source|not enough independent sources|blocked:|no fresh headlines/.test(e.message)) {
      if (st.pick?.item?.title && !/no fresh headlines/.test(e.message)) (st.skip ||= []).push(st.pick.item.title);
      st.status = 'pending'; delete st.pick; delete st.research; delete st.lastFeedback; st.writeAttempts = 0;
    }
    save(state);
  }
}

export async function main() {
  if (!hasAI()) { console.error('No AI key found. Add GEMINI_API_KEY (and optionally XAI_API_KEY) as GitHub Actions secrets.'); process.exit(1); }
  const today = istDate(), hour = istHour(), force = process.env.FORCE === '1';
  // Only today's news: a slot missed yesterday is not published a day late.
  if (hour < firstHour(cfg) && !force) log(`It is before ${firstHour(cfg)}:00 IST; today's first slot starts then.`);
  let published = 0;
  // Auto mode: drafts left from earlier runs (for example from review mode) are published if they pass the checks.
  if (autoMode(cfg)) { const n = publishPendingDrafts({ root: ROOT, log }).length; if (n) { published += n; commit(`Publish ${n} waiting draft(s)`); } }
  // Several passes: a slot that failed (too few sources, a rejected draft, an AI quota pause) gets
  // another topic or another draft in the same run instead of waiting for the next scheduled run.
  const state = loadState(today);
  const open = () => dueJobs(cfg, hour, force).filter(j => state.categories[j.key].status !== 'done');
  log(`${today} ${hour}:00 IST — due now: ${open().map(j => j.key).join(', ') || 'nothing'}`);
  for (let pass = 1; pass <= 8 && !outOfTime(); pass++) {
    if (!open().length) break;
    if (pass > 1) { log(`pass ${pass}: retrying ${open().map(j => j.key).join(', ')}`); await new Promise(r => setTimeout(r, 45e3)); }
    for (const job of open()) {
      if (outOfTime()) break;
      await runJob(job, state);
      if (state.categories[job.key].status === 'done') { published++; commit(`${autoMode(cfg) ? 'Publish' : 'Draft for review'}: ${job.cat.name} ${today} ${job.hour}:00`); }
      else commit(`Progress: ${job.cat.name} ${today} ${job.hour}:00`);
    }
  }
  const left = open().map(j => j.key);
  log(`${today}: ${left.length ? `still open → ${left.join(', ')} (next run continues)` : 'every due slot done'}`);
  if (outOfTime()) log('Time budget reached; progress saved for the next run.');
  // Review mode: drafts wait for a human approval (news-review.yml). Auto mode: they are already published.
  const auto = autoMode(cfg);
  if (unsaved) push();
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `published=${auto ? published : 0}\ndrafted=${published}\nsaved=${unsaved ? 0 : 1}\n`);
  log(auto ? `${published} new post(s) published.` : `${published} new draft(s) waiting for human review.`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e); process.exit(1); });
