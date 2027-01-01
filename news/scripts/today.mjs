// "आज का अपडेट" (/aaj/): a page that changes three times a day (about 08:00, 13:00 and 19:00 IST) so readers
// have a reason to come back daily. Everything comes from free public sources and needs no API key:
// Google Trends India (what India is searching right now), Nifty/Sensex/Dollar, cricket scores, Hindi headlines
// with links to the original reports, and India's gold and silver rates (IBJA). One optional AI call a day makes a 5-question news quiz from our own posts;
// a quiz whose answers are not in those posts is dropped. A source that fails is left out; the page still updates.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fetchText, parseRss, similarity, stripTags } from './feeds.mjs';
import { askJSON, hasAI } from './ai.mjs';
import { blockedTopic } from './validate.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const DIR = path.join(ROOT, 'content/today');
const T = cfg.today;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
export const istDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: cfg.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
export const trafficNum = t => { const m = String(t || '').match(/([\d,.]+)\s*([KkMm])?/); if (!m) return 0; const n = parseFloat(m[1].replace(/,/g, '')); return Math.round(n * ({ k: 1e3, m: 1e6 }[(m[2] || '').toLowerCase()] || 1)); };

const readable = q => /^[\p{Script=Devanagari}\p{Script=Latin}\p{N}\p{P}\p{Zs}]+$/u.test(q) ? 1 : 0;
// Top searches in India right now, biggest first, each with the news story Google links to it.
export function topSearches(items, n = 15) {
  return items.filter(i => i.title && i.title.length < 80 && !blockedTopic(`${i.title} ${i.related?.[0]?.title || ''}`))
    .map(i => ({ query: i.title, traffic: i.traffic || '', n: trafficNum(i.traffic), story: i.related?.[0]?.url ? { title: i.related[0].title, url: i.related[0].url, source: i.related[0].source || host(i.related[0].url) } : null }))
    // Hindi and English searches first (what our readers can read), then the rest, each biggest first.
    .sort((a, b) => readable(b.query) - readable(a.query) || b.n - a.n).slice(0, n).map(({ n: _, ...x }) => x);
}

// Last price and change against the previous close from Yahoo Finance's public chart data.
export function quote(json, name) {
  const r = json?.chart?.result?.[0]; if (!r?.meta?.regularMarketPrice) return null;
  const closes = (r.indicators?.quote?.[0]?.close || []).filter(x => Number.isFinite(x));
  const price = r.meta.regularMarketPrice, prev = closes.length > 1 ? closes[closes.length - 2] : r.meta.chartPreviousClose;
  if (!Number.isFinite(prev) || !prev) return null;
  return { name, price: +price.toFixed(2), change: +(price - prev).toFixed(2), pct: +((price - prev) / prev * 100).toFixed(2), asOf: new Date(r.meta.regularMarketTime * 1000).toISOString() };
}
async function markets() {
  const out = [];
  for (const [sym, name] of T.markets) {
    const txt = await fetchText(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5d&interval=1d`, { tries: 2 });
    try { const q = quote(JSON.parse(txt), name); if (q) out.push(q); } catch { /* skip */ }
  }
  return out;
}

// India's benchmark gold and silver rates from IBJA (ibjarates.com), the rates jewellers and banks quote:
// 24 and 22 carat gold per 10 grams and 999 silver per kilo, before GST and making charges. IBJA publishes
// on working days only, so the page shows the date of the last published rate and the change from the day before.
const unq = s => s.replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const hidden = (html, id) => { const m = html.match(new RegExp(`id="${id}"[^>]*value="([^"]+)"`)) || html.match(new RegExp(`value="([^"]+)"[^>]*id="${id}"`)); try { return m ? JSON.parse(unq(m[1])) : null; } catch { return null; } };
const isoDay = d => { const m = String(d).match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const ok = (n, lo, hi) => Number.isFinite(n) && n > lo && n < hi;
const valid = r => r.date && ok(r.gold24, 1e4, 1e6) && ok(r.gold22, 1e4, r.gold24) && ok(r.silver, 1e4, 3e6);
const lbl = (html, id) => { const m = html.match(new RegExp(`id="${id}"[^>]*>\\s*([\\d,]+(?:\\.\\d+)?)\\s*<`)); return m ? Number(m[1].replace(/,/g, '')) : NaN; };
// IBJA's chart (HdnGold/HdnSilver) holds closing (PM) rates only, so on a working day it still ends at the
// previous day until the evening. Today's opening (AM) rate appears much earlier (about 12:30 IST) in the
// "TodayRatesTableDataYes" table. That table carries no date, so it is used only when the "Previous 30 Days"
// PDF next to it was uploaded today (IST); otherwise the chart's last date is shown, never a guessed date.
export function todayRates(html, today) {
  if (!today || !/id="TodayRatesTableDataYes"/.test(html || '')) return null;
  const pdf = html.match(/30DaysPdf\/Pdf_\d+_(\d{4})(\d{2})(\d{2})\d{6}/);
  if (!pdf || `${pdf[1]}-${pdf[2]}-${pdf[3]}` !== today) return null;
  const at = s => ({ date: today, session: s, gold24: lbl(html, `lblGold999_${s}`), gold22: lbl(html, `lblGold916_${s}`), silver: lbl(html, `lblSilver999_${s}`) });
  const pm = at('PM'); if (valid(pm)) return pm;
  const am = at('AM'); return valid(am) ? am : null;
}
export function metals(html, days = 10, today = null) {
  const g = hidden(html || '', 'HdnGold'), s = hidden(html || '', 'HdnSilver');
  if (!g?.labels?.length || !s?.labels?.length) return null;
  const silver = new Map(s.labels.map((d, i) => [isoDay(d), Number(s.silverRate?.[i])]));
  const rows = g.labels.map((d, i) => ({ date: isoDay(d), session: 'PM', gold24: Number(g.purity999?.[i]), gold22: Number(g.purity916?.[i]), silver: silver.get(isoDay(d)) }))
    // Drop anything that cannot be a real rate (a broken page must not put a wrong price on ours).
    .filter(valid)
    .sort((a, b) => a.date.localeCompare(b.date));
  const t = todayRates(html, today);
  if (t && rows.length && t.date > rows[rows.length - 1].date) rows.push(t);
  if (rows.length < 2) return null;
  const [prev, last] = rows.slice(-2);
  const delta = k => ({ price: last[k], change: last[k] - prev[k], pct: +((last[k] - prev[k]) / prev[k] * 100).toFixed(2) });
  return { date: last.date, session: last.session, prevDate: prev.date, source: 'IBJA', url: 'https://ibjarates.com/',
    gold24: delta('gold24'), gold22: delta('gold22'), silver: delta('silver'), history: rows.slice(-days).reverse() };
}

// Recent matches from ESPNcricinfo's score feed ("India 245/6 * v Australia"). International teams first.
const BIG = /\b(India|Australia|England|Pakistan|South Africa|New Zealand|Sri Lanka|Bangladesh|Afghanistan|West Indies|Zimbabwe|Ireland)\b/;
export function scores(items, n = 6) {
  return items.map(i => ({ match: i.title.replace(/\s+/g, ' ').trim(), url: i.url.trim().replace(/\?.*$/, '') }))
    .sort((a, b) => BIG.test(b.match) - BIG.test(a.match)).slice(0, n);
}

// The day's biggest Hindi headlines: one per story, newest first, each linking to its publisher.
export function headlines(items, n = 12, maxAgeH = 18, perSource = 4) {
  const cutoff = Date.now() - maxAgeH * 36e5, out = [];
  for (const i of items.sort((a, b) => (b.published || '').localeCompare(a.published || ''))) {
    if (i.published && Date.parse(i.published) < cutoff) continue;
    if (/\b(live|लाइव)\b|राशिफल|horoscope|photos?:|तस्वीरें/i.test(i.title)) continue;
    if (out.some(o => similarity(o.title, i.title) >= 0.5)) continue;
    if (out.filter(o => o.source === i.sourceName).length >= perSource) continue; // a mix of publishers, not one feed
    out.push({ title: i.title, url: i.url.replace(/[?&]utm_[^#]*$/, ''), source: i.sourceName, published: i.published });
    if (out.length >= n) break;
  }
  return out;
}

// ---------- the daily quiz (optional, one AI call a day) ----------
const norm = s => String(s).toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const postText = p => norm([p.title, p.description, ...(p.intro || []), ...(p.takeaways || []), ...(p.sections || []).flatMap(s => [s.heading, ...s.paragraphs])].join(' '));
// A question is kept only when it has 4 different options, one answer, and that answer is written in the post it cites.
export function checkQuiz(q, posts) {
  const out = [];
  for (const x of q?.questions || []) {
    const post = posts[x.post];
    const opts = (x.options || []).map(o => String(o).trim()).filter(Boolean);
    if (!post || !x.question || opts.length !== 4 || new Set(opts.map(norm)).size !== 4) continue;
    if (!Number.isInteger(x.answer) || x.answer < 0 || x.answer > 3) continue;
    const ans = norm(opts[x.answer]);
    if (!ans || !postText(post).includes(ans)) continue;
    out.push({ question: String(x.question).trim(), options: opts, answer: x.answer, explain: String(x.explain || '').trim().slice(0, 240), url: `/${post.category}/${post.slug}/` });
  }
  return out.slice(0, 5);
}
async function makeQuiz(date) {
  const POSTS = path.join(ROOT, 'content/posts');
  const posts = fs.readdirSync(POSTS).filter(f => f.endsWith('.json')).map(f => readJSON(path.join(POSTS, f))).filter(p => p?.slug)
    .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || '')).slice(0, 6);
  if (posts.length < 3) return null;
  const facts = posts.map((p, i) => `[${i}] ${p.title}\n${[p.description, ...(p.takeaways || []), ...(p.intro || [])].join(' ').slice(0, 1200)}`).join('\n\n');
  const prompt = `Make a 5-question multiple-choice news quiz in simple conversational Hindi (Devanagari) from these articles. Date: ${date}.
Rules: every question tests one fact written in the article it cites; exactly 4 short options; the correct option must be copied word-for-word from that article's text (a name, number or place as written there); no trick questions, no opinions, no investment questions. Use at least 3 different articles.

Articles:
${facts}

Reply with JSON only: {"questions":[{"post":0,"question":"...","options":["...","...","...","..."],"answer":0,"explain":"one short Hindi sentence"}]}`;
  try {
    const { data, model } = await askJSON(prompt, { temperature: 0.4, attempts: 2, log });
    const qs = checkQuiz(data, posts);
    log(`quiz: ${qs.length} question(s) passed the checks (${model})`);
    return qs.length >= 3 ? { date, questions: qs } : null;
  } catch (e) { log(`quiz skipped: ${e.message.split('\n')[0]}`); return null; }
}

export async function run() {
  const date = istDate();
  const prev = readJSON(path.join(DIR, `${date}.json`), {});
  const [trendsX, cricX, metalX, ...hindiX] = await Promise.all([
    fetchText('https://trends.google.com/trending/rss?geo=IN'),
    fetchText(T.cricketFeed),
    fetchText(T.metalsUrl, { tries: 2 }),
    ...T.hindiFeeds.map(f => fetchText(f.url))
  ]);
  const hindi = hindiX.flatMap((x, i) => parseRss(x, { sourceName: T.hindiFeeds[i].name }));
  const day = {
    date, updatedAt: new Date().toISOString(),
    searches: topSearches(parseRss(trendsX)),
    markets: await markets(),
    metals: metals(metalX, 10, date) || prev.metals || null,
    cricket: scores(parseRss(cricX)),
    headlines: headlines(hindi),
    quiz: prev.quiz || null
  };
  // Keep the last good section when a source is down for this run.
  for (const k of ['searches', 'markets', 'cricket', 'headlines']) if (!day[k].length && prev[k]?.length) { day[k] = prev[k]; log(`${k}: source failed, kept the earlier ${k}`); }
  if (!day.quiz && hasAI()) day.quiz = await makeQuiz(date);
  log(`searches ${day.searches.length}, markets ${day.markets.length}, gold/silver ${day.metals?.date || 'none'}, cricket ${day.cricket.length}, headlines ${day.headlines.length}, quiz ${day.quiz?.questions.length || 0}`);
  if (!day.searches.length && !day.headlines.length) { log('::warning::no sources answered; page not changed'); return false; }
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, `${date}.json`), JSON.stringify(day, null, 2) + '\n');
  // Keep two weeks of daily pages.
  for (const f of fs.readdirSync(DIR).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(0, -14)) fs.rmSync(path.join(DIR, f));
  fs.writeFileSync(path.join(os.tmpdir(), 'changed-urls.json'), JSON.stringify([`${cfg.siteUrl}/aaj/`, ...(day.metals ? [`${cfg.siteUrl}/sona-chandi/`] : [])]));
  return true;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ok = await run();
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `changed=${ok ? 1 : 0}\n`);
}
