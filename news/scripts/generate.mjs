// Daily pipeline: for every category → pick a trending topic → read sources → write → check → save.
// Progress is saved after every step in data/state/<date>.json, so a run that stops (rate limits,
// time budget, crash) is picked up by the next scheduled run exactly where it stopped.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { collectCandidates, readArticle, similarity, keywords, fetchText, parseRss, trendMatch } from './feeds.mjs';
import { ask, askJSON, hasAI } from './ai.mjs';
import { validatePost, wordCount, slugify } from './validate.mjs';
import { findImage } from './images.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const POSTS = path.join(ROOT, 'content/posts');
const STATE = path.join(ROOT, 'data/state');
const started = Date.now();
const budgetMs = Number(process.env.TIME_BUDGET_MIN || 50) * 60e3;
const outOfTime = () => Date.now() - started > budgetMs;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

export const istDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: cfg.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const istHour = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: cfg.timezone, hour: '2-digit', hour12: false }).format(new Date()));

const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJSON = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2) + '\n'); };
export const allPosts = () => fs.existsSync(POSTS) ? fs.readdirSync(POSTS).filter(f => f.endsWith('.json')).map(f => readJSON(path.join(POSTS, f))).filter(Boolean) : [];

function commit(msg) {
  if (process.env.GIT_COMMIT !== '1') return;
  try {
    execSync('git add content data', { cwd: ROOT });
    execSync(`git -c user.name="amrish-news-bot" -c user.email="actions@users.noreply.github.com" commit -q -m ${JSON.stringify(msg)}`, { cwd: ROOT });
    for (let i = 0; i < 3; i++) {
      try { execSync('git pull -q --rebase && git push -q', { cwd: ROOT }); return; } catch { execSync('sleep 5'); }
    }
    log('! could not push, the next run will push this commit');
  } catch { /* nothing to commit */ }
}

const statePath = date => path.join(STATE, `${date}.json`);
function loadState(date) {
  const s = readJSON(statePath(date), { date, categories: {} });
  for (const c of cfg.categories) s.categories[c.id] ||= { status: 'pending', writeAttempts: 0, log: [] };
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
  if (!cands.length) throw new Error('no fresh headlines from any feed');
  // A story many outlets cover is the one people are searching for.
  // A live Google search in India and a story under 6 hours old also count; older stories slowly lose out.
  const trends = await indiaTrends();
  const demand = searchDemand();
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

Reply with JSON only: {"choice": <number>, "topic": "<short neutral topic name>", "angle": "<what our article explains, one sentence>", "focusKeyword": "<the phrase people type into Google, 2-5 words>", "keywords": ["<3-6 related search phrases>"]}`, { temperature: 0.3, log });
    choice = { ...data, item: cands[Number(data.choice)] };
  } catch (e) { note(st, `AI pick failed (${e.message.split('\n')[0]}), using top-scored headline`); }
  if (!choice?.item) { const item = cands[0]; choice = { item, topic: item.title.slice(0, 80), angle: `What happened and why it matters: ${item.title}`, focusKeyword: keywords(item.title).slice(0, 4).join(' '), keywords: [] }; }
  st.pick = { topic: choice.topic, angle: choice.angle, focusKeyword: choice.focusKeyword, keywords: (choice.keywords || []).slice(0, 6), item: choice.item, pool: cands.map(c => ({ title: c.title, url: c.url, source: c.source, region: c.region, published: c.published, summary: c.summary, related: c.related })) };
  st.status = 'picked';
}

// ---------- step 2: read the sources ----------
async function research(st) {
  const { item, topic, pool } = st.pick;
  const probe = `${topic} ${item.title}`;
  const related = [item, ...(item.related || []).map(r => ({ ...r, region: item.region })), ...pool.filter(p => p.url !== item.url && similarity(p.title, probe) >= 0.35)];
  const seen = new Set(); const sources = [];
  for (const r of related) { if (!r.url || seen.has(r.url)) continue; seen.add(r.url); sources.push(r); if (sources.length >= 6) break; }
  for (const s of sources.slice(0, 4)) s.excerpt = (await readArticle(s.url)).slice(0, 1800);
  const usable = sources.filter(s => (s.excerpt || s.summary || '').length > 80);
  if (!usable.length) throw new Error('could not read any source for this topic');
  st.research = { sources: sources.map(({ title, url, source, region, published, summary, excerpt }) => ({ title, url, source, region, published, summary, excerpt })) };
  st.status = 'researched';
}

// ---------- step 3: write and check ----------
// A category can set its own language (config.json "language"/"htmlLang"); the site default is used otherwise.
const langOf = cat => cat.language || cfg.language;
const isHindi = cat => /hindi/i.test(langOf(cat));
const HINDI_STYLE = `HINDI STYLE — write in simple, lively, conversational Hindi (Devanagari), the way popular Hindi news sites write for readers on their phones. Keep everyday English terms people actually use (ODI, IPL, T20, box office, trailer, Sensex, AI) and write names the way Hindi readers know them. Short sentences, active voice, no heavy Sanskrit words.
`;
const TITLE_RULES = cat => `TITLE — this decides whether people click, so make it irresistible but 100% true:
- Lead with the most surprising, emotional or important real fact, and name the person, team, film or company.
- Use a concrete number or detail from the sources when there is one (runs, crores, screens, days, rank).
- Add a hook: a "why/how" promise, a contrast or twist ("…, but…"), or what it means for the reader.
- Power words only when true${isHindi(cat) ? ' (बड़ा फैसला, पहली बार, रिकॉर्ड, खुलासा, जानिए क्यों)' : ' (first, record, big change, why it matters)'}.
- Google Discover punishes sensational, outrage or fear titles: no words like${isHindi(cat) ? ' हड़कंप, बवाल, तहलका, सनसनी, खौफ' : ' shocking, outrage, chaos, meltdown'}. Curiosity and clear value, not drama.
- Never lie, exaggerate or promise what the article does not deliver; no "you won't believe"${isHindi(cat) ? ' / "होश उड़ जाएंगे"' : ''}.
- 45–95 characters, include the main search phrase or its key words.
${isHindi(cat) ? 'Example style: "श्रेयस अय्यर बने वनडे कप्तान: ईशान किशन को मिली बड़ी जिम्मेदारी, जानिए क्यों"' : 'Example style: "Shreyas Iyer Named ODI Captain, and the Surprise Pick Behind Him"'}
Section headings should also be catchy, specific and question-style where it fits.
`;

function writePrompt(cat, st, date, feedback) {
  const { topic, angle, focusKeyword, keywords: kws } = st.pick;
  const src = st.research.sources.map((s, i) => `SOURCE ${i + 1} — ${s.source} (${s.region}${s.published ? `, ${s.published.slice(0, 10)}` : ''}): ${s.title}\n${(s.excerpt || s.summary || '').slice(0, 1800)}`).join('\n\n');
  return `You write for "${cfg.siteName}", a site that explains today's news for readers in India and abroad. Write in ${langOf(cat)}.
${isHindi(cat) ? HINDI_STYLE : ''}
Category: ${cat.name}. Date: ${date}. Topic: ${topic}. Angle: ${angle}.
Main search phrase: "${focusKeyword}". Related phrases: ${(kws || []).join(', ')}.

FACTS — use ONLY what the sources below say. Never invent scores, quotes, numbers, dates, box-office figures, prices or names. If the sources disagree or a detail is missing, say so plainly. Attribute facts ("according to ESPNcricinfo", "Variety reports"). Write original sentences; never copy a sentence from a source.
${cat.id === 'stock-market' ? 'STOCKS — explain what happened and why. Never tell readers to buy, sell or hold anything, never give target prices or stop-losses, never promise returns.\n' : ''}
${TITLE_RULES(cat)}
STRUCTURE — ${cfg.targetWords} words in total:
- intro: 2 paragraphs that give the news straight away (who, what, when) and why it matters.
- 5 to 7 sections with clear question-style or descriptive headings, 2–4 paragraphs each. Include one section on the India angle and one on the international picture where the sources allow it, and end with what to watch next.
- takeaways: 3–5 one-sentence key points.
- description: a 120–160 character summary for Google results that also makes people want to read on.
- imageSubjects: 1–3 exact English Wikipedia article titles of the main person, team, film, company or place in this story, most important first (used to find a free photo), e.g. ["Shreyas Iyer", "India national cricket team"]. Empty list if none.
- seoTitle: a shorter title for Google search results, 40–60 characters, that starts with the main search phrase ("${focusKeyword}") and stays true.
- slug: 3–8 lowercase English words for the web address (Latin letters and hyphens only), e.g. shreyas-iyer-odi-captain-zimbabwe.

${feedback ? `YOUR PREVIOUS DRAFT WAS REJECTED: ${feedback}\nFix every point.\n\n` : ''}SOURCES:
${src}

Reply with JSON only:
{"title":"","seoTitle":"","slug":"","imageSubjects":["English Wikipedia names of the main people, team, film, company or place"],"description":"","tags":["3-6 short tags"],"intro":["",""],"sections":[{"heading":"","paragraphs":["",""]}],"takeaways":[""]}`;
}

// The search title is optional: a missing or badly sized one falls back to the main title.
export const fitSeoTitle = t => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length >= 25 && t.length <= 70 ? t : ''; };

// A too-long search description is cut at a word boundary instead of rejecting a good article.
function fitDescription(post) {
  let d = post.description.replace(/\s+/g, ' ').trim();
  if (d.length > 160) { d = d.slice(0, 157); d = d.slice(0, d.lastIndexOf(' ')).replace(/[,;:\-–—\s]+$/, '') + '…'; }
  post.description = d;
}

function expandPrompt(cat, st, post) {
  const src = st.research.sources.map((s, i) => `SOURCE ${i + 1} — ${s.source}: ${s.title}\n${(s.excerpt || s.summary || '').slice(0, 1500)}`).join('\n\n');
  const need = cfg.minWords + 300;
  return `You are expanding a news explainer for "${cfg.siteName}" (category: ${cat.name}, topic: ${st.pick.topic}). Write in ${langOf(cat)}.
${isHindi(cat) ? HINDI_STYLE : ''}
The draft below is ${wordCount(post)} words; it must reach at least ${need} words in total.
Keep every existing heading and fact. Give every section 3 to 5 paragraphs of 60–110 words each: add background, context, what it means for readers in India and abroad, and what experts or the reports say.
You may add up to 2 new sections (for example background/history or what happens next).
FACTS — use ONLY what the sources say; never invent numbers, quotes, names or dates. Attribute facts to their source.
${cat.id === 'stock-market' ? 'Never tell readers to buy, sell or hold, and never give target prices.\n' : ''}
DRAFT SECTIONS:
${JSON.stringify(post.sections)}

SOURCES:
${src}

Reply with JSON only: {"sections":[{"heading":"","paragraphs":["","",""]}]}`;
}

async function write(cat, st, date) {
  for (let tries = 0; tries < 3 && !outOfTime(); tries++) {
    st.writeAttempts++;
    const { data, model } = await askJSON(writePrompt(cat, st, date, st.lastFeedback), { temperature: 0.75, log });
    const post = {
      date, category: cat.id, categoryName: cat.name, lang: cat.htmlLang || cfg.htmlLang, slugHint: String(data.slug || ''), imageSubjects: (Array.isArray(data.imageSubjects) ? data.imageSubjects : []).map(String).slice(0, 3), topic: st.pick.topic, focusKeyword: st.pick.focusKeyword,
      keywords: st.pick.keywords, title: String(data.title || '').trim(), seoTitle: fitSeoTitle(data.seoTitle), description: String(data.description || '').trim(),
      tags: (data.tags || []).map(String).slice(0, 6), intro: (data.intro || []).map(String),
      sections: (data.sections || []).map(s => ({ heading: String(s.heading || ''), paragraphs: (s.paragraphs || []).map(String) })),
      takeaways: (data.takeaways || []).map(String).slice(0, 6), disclaimer: cat.disclaimer || '',
      sources: st.research.sources.map(({ title, url, source, region }) => ({ title, url, source, region })),
      model, publishedAt: new Date().toISOString()
    };
    fitDescription(post);
    // Free models often write too short. Ask them to expand the draft they already wrote (cheaper and
    // more reliable than starting over), up to two times, before treating the draft as rejected.
    for (let grow = 0; grow < 2 && wordCount(post) < cfg.minWords && post.sections.length && !outOfTime(); grow++) {
      const before = wordCount(post);
      try {
        const { data: more, model: m2 } = await askJSON(expandPrompt(cat, st, post), { temperature: 0.7, log });
        const sections = (more.sections || []).map(x => ({ heading: String(x.heading || ''), paragraphs: (x.paragraphs || []).map(String).filter(Boolean) })).filter(x => x.heading && x.paragraphs.length);
        const grown = { ...post, sections };
        if (sections.length >= post.sections.length && wordCount(grown) > before) { post.sections = sections; post.model = `${model} + ${m2}`; }
        log(`  expanded draft: ${before} → ${wordCount(post)} words`);
      } catch (e) { log(`  ! could not expand: ${e.message.split('\n')[0]}`); break; }
    }
    const problems = validatePost(post, cfg);
    if (!problems.length) {
      const taken = new Set(allPosts().map(p => `${p.category}/${p.slug}`));
      let slug = slugify(post.slugHint); if (slug.length < 8) slug = slugify(post.topic || post.title); delete post.slugHint; if (taken.has(`${cat.id}/${slug}`)) slug = `${slug}-${date}`;
      post.slug = slug; post.wordCount = wordCount(post);
      try { const img = await findImage(post, post.imageSubjects, { root: ROOT, log }); if (img) post.image = img; } catch (e) { log(`  image: skipped (${e.message})`); }
      writeJSON(path.join(POSTS, `${date}-${cat.id}-${slug}.json`), post);
      st.status = 'done'; st.slug = slug; delete st.lastFeedback;
      note(st, `published ${cat.id}/${slug} (${post.wordCount} words, ${model})`);
      return true;
    }
    st.lastFeedback = problems.join(' ');
    note(st, `draft rejected: ${st.lastFeedback}`);
    if (st.writeAttempts % 3 === 0) save(st.__root);
  }
  return false;
}

async function runCategory(cat, state) {
  const st = state.categories[cat.id];
  Object.defineProperty(st, '__root', { value: state, enumerable: false, configurable: true });
  if (st.status === 'done') return;
  // After many failed drafts for one topic, pick a different topic instead of getting stuck.
  if (st.writeAttempts >= 9) { note(st, 'too many rejected drafts, choosing a new topic'); Object.assign(st, { status: 'pending', writeAttempts: 0 }); delete st.pick; delete st.research; delete st.lastFeedback; }
  try {
    if (st.status === 'pending') { log(`[${cat.id}] picking topic`); await pick(cat, st, state.date); save(state); log(`[${cat.id}] topic: ${st.pick.topic}`); }
    if (st.status === 'picked' && !outOfTime()) { log(`[${cat.id}] reading sources`); await research(st); save(state); }
    if (st.status === 'researched' && !outOfTime()) { log(`[${cat.id}] writing`); await write(cat, st, state.date); save(state); }
  } catch (e) {
    note(st, `[${cat.id}] stopped at "${st.status}": ${e.message.split('\n')[0]}`);
    if (/could not read any source|no fresh headlines/.test(e.message)) { st.status = 'pending'; delete st.pick; delete st.research; }
    save(state);
  }
}

export async function main() {
  if (!hasAI()) { console.error('No AI key found. Add GEMINI_API_KEY (and optionally XAI_API_KEY) as GitHub Actions secrets.'); process.exit(1); }
  const today = istDate();
  const dates = [istDate(new Date(Date.now() - 2 * 864e5)), istDate(new Date(Date.now() - 864e5))].filter(d => fs.existsSync(statePath(d)));
  if (istHour() >= cfg.publishAfterHourIST || process.env.FORCE === '1') dates.push(today);
  else log(`It is before ${cfg.publishAfterHourIST}:00 IST; today's posts start after that.`);
  let published = 0;
  for (const date of dates) {
    const state = loadState(date);
    for (const cat of cfg.categories) {
      if (outOfTime()) break;
      const before = state.categories[cat.id].status;
      await runCategory(cat, state);
      if (state.categories[cat.id].status === 'done' && before !== 'done') { published++; commit(`Post: ${cat.name} ${date}`); }
      else commit(`Progress: ${cat.name} ${date}`);
    }
    const open = cfg.categories.filter(c => state.categories[c.id].status !== 'done').map(c => c.id);
    log(`${date}: ${open.length ? `still open → ${open.join(', ')} (next run continues)` : 'all categories done'}`);
  }
  if (outOfTime()) log('Time budget reached; progress saved for the next run.');
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `published=${published}\n`);
  log(`Published ${published} new post(s) in this run.`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e); process.exit(1); });
