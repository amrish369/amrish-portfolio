// Offline checks: feed parsing, AI JSON parsing, draft validation and the site build.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseRss, similarity, decode, trendMatch } from './scripts/feeds.mjs';
import worker, { VisitCounter, isHuman, visitsText } from './src/worker.js';
import { parseJSON, stripThinking } from './scripts/ai.mjs';
import { validatePost, slugify } from './scripts/validate.mjs';
import { mock } from './scripts/mock-ai.mjs';
import { score } from './scripts/images.mjs';
import { imageOf, rich } from './scripts/render.mjs';

const rss = `<rss><channel><item><title><![CDATA[India win the Test &amp; series]]></title><link>https://example.com/a</link><pubDate>Wed, 23 Dec 2026 10:00:00 GMT</pubDate><description>&lt;p&gt;Big win&lt;/p&gt;</description></item>
<item><title>trend</title><ht:approx_traffic>2000+</ht:approx_traffic><link>https://trends.google.com</link><ht:news_item><ht:news_item_title>Real story</ht:news_item_title><ht:news_item_url>https://news.example/x</ht:news_item_url><ht:news_item_source>Ex</ht:news_item_source></ht:news_item></item></channel></rss>`;
const items = parseRss(rss, { region: 'India' });
assert.equal(items.length, 2);
assert.equal(items[0].title, 'India win the Test & series');
assert.equal(items[0].summary, 'Big win');
assert.equal(items[1].url, 'https://news.example/x');
assert.equal(decode('&#8217;&#x27;'), '\u2019\'');
assert.ok(similarity('India beat Australia in Perth Test', 'Perth Test: India beat Australia') > 0.6);
assert.deepEqual(parseJSON('Sure!\n```json\n{"a":1}\n```'), { a: 1 });
assert.equal(stripThinking('<think>hmm</think>\n{"a":1}'), '{"a":1}');
assert.equal(slugify('Sensex Crashes 1,000 Points: What Went Wrong?'), 'sensex-crashes-1-000-points-what-went-wrong');

const cfg = JSON.parse(fs.readFileSync('config.json', 'utf8'));
const good = { ...JSON.parse(mock('write')), category: 'stock-market', sources: [{ url: 'https://x' }] };
assert.deepEqual(validatePost(good, cfg), []);
const advice = structuredClone(good); advice.sections[0].paragraphs[0] += ' Investors should buy this stock with a stop-loss at 100.';
assert.ok(validatePost(advice, cfg).some(e => e.includes('advice')));
const short = { ...good, sections: good.sections.slice(0, 2) };
assert.ok(validatePost(short, cfg).length > 0);
const bait = { ...good, title: "You won't believe what happened to the Sensex today, really" };
assert.ok(validatePost(bait, cfg).some(e => e.includes('clickbait')));
// Discover: titles without fear/outrage words, real images, no stray Markdown
assert.ok(validatePost({ ...good, title: 'Sensex Update: बाजार में हड़कंप, जानिए आज क्या हुआ और आगे क्या' }, cfg).some(e => e.includes('clickbait')));
const c = (title, w = 2000, h = 1300, extra = {}) => ({ title, width: w, height: h, rank: 0, subject: 'Shah Rukh Khan', ...extra });
assert.ok(score(c('File:Shah Rukh Khan at TIFF.jpg')) > score(c('File:Shah Rukh Khan and Kajol at an event.jpg')), 'solo portrait beats group photo');
assert.ok(score(c('File:Shah Rukh Khan.jpg')) > score(c('File:Shah Rukh Khan signature.svg')), 'signature never wins');
assert.ok(score(c('File:Shah Rukh Khan.jpg')) > score(c('File:Mumbai skyline.jpg')), 'named photo beats unrelated one');
assert.equal(imageOf({ category: 'cricket' }).src, '/assets/img/cricket.jpg');
assert.equal(imageOf({ category: 'cricket', image: { src: '/img/cricket/x.jpg' } }).src, '/img/cricket/x.jpg');
assert.equal(rich('*King* is **big** <b>'), '<em>King</em> is <strong>big</strong> &lt;b&gt;');
for (const cat of ['cricket', 'movies', 'stock-market', 'trending']) assert.ok(fs.existsSync(`assets/img/${cat}.jpg`), `fallback image for ${cat}`);
// Google Trends boost
const trends = [{ title: 'ishan kishan', traffic: '50000+', related: [] }, { title: 'xyz', related: [{ title: 'King box office collection day 3 crosses 200 crore' }] }];
assert.equal(trendMatch('Ishan Kishan smashes 82 as India win in Cuttack', trends)?.title, 'ishan kishan');
assert.equal(trendMatch('King box office collection day 3: film crosses 200 crore', trends)?.title, 'xyz');
assert.equal(trendMatch('Sensex falls 500 points', trends), undefined);

// Visitor counter: humans counted once per day, bots never; numbers go into the footer
const store = new Map();
const state = { storage: { get: async keys => new Map(keys.map(k => [k, store.get(k)])), put: async o => { for (const [k, v] of Object.entries(o)) store.set(k, v); } } };
const counter = new VisitCounter(state);
const env = { VISITS: { idFromName: () => 'id', get: () => ({ fetch: (u, o) => counter.fetch(new Request(u, o)) }) },
  ASSETS: { fetch: async () => new Response('<footer><p class="visits" id="visits"></p></footer>', { headers: { 'content-type': 'text/html' } }) } };
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36';
const hit = (headers = {}) => worker.fetch(new Request('https://news.amrishyadav.com/', { headers: { 'user-agent': UA, ...headers } }), env);
if (typeof HTMLRewriter === 'undefined') globalThis.HTMLRewriter = class { on(sel, h) { this.h = h; return this; } transform(r) { const h = this.h; return new Response(r.body.pipeThrough(new TextDecoderStream()).pipeThrough(new TransformStream({ transform(chunk, c) { let inner = ''; h.element({ setInnerContent: t => { inner = t; } }); c.enqueue(chunk.replace('id="visits"></p>', `id="visits">${inner}</p>`)); } })).pipeThrough(new TextEncoderStream()), r); } };
const r1 = await hit(); const cookie = r1.headers.get('set-cookie').split(';')[0];
assert.ok((await r1.text()).includes('Total visitors: 1'));
const r2 = await hit({ cookie }); assert.equal(r2.headers.get('set-cookie'), null); assert.ok((await r2.text()).includes('Total visitors: 1 · आज / Today: 1 · पेज व्यू / Page views: 2'));
await hit({ 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' });
assert.equal(store.get('views'), 2, 'bots are not counted');
assert.ok(!isHuman(new Request('https://x/', { headers: { 'user-agent': UA, 'sec-purpose': 'prefetch' } })));
assert.ok(visitsText({ visitors: 123456, today: 7, views: 999999 }).includes('1,23,456'));
console.log('All tests passed');

// Search optimizer: property coverage, which posts get a new search title, and the rewrite checks
{
  const { covers } = await import('./scripts/gsc.mjs');
  const { checkRewrite, pickRewrites } = await import('./scripts/optimize.mjs');
  const { demandMatch } = await import('./scripts/generate.mjs');
  assert.ok(covers('sc-domain:amrishyadav.com', 'https://news.amrishyadav.com/'));
  assert.ok(!covers('sc-domain:amrishyadav.com', 'https://notamrishyadav.com/'));
  assert.ok(!covers('https://amrishyadav.com/', 'https://news.amrishyadav.com/'));
  const post = { lang: 'hi-IN', category: 'movies', slug: 'king', title: "शाहरुख की 'King' 5,500 स्क्रीन पर रिलीज", description: 'पुराना विवरण',
    intro: ["फिल्म 'King' भारत में 5,500 स्क्रीन और 18,000 शो के साथ रिलीज हुई।"], takeaways: [], sections: [] };
  assert.deepEqual(checkRewrite(post, { seoTitle: "King screen count: 5,500 स्क्रीन, 18,000 शो", description: "शाहरुख खान की फिल्म 'King' भारत में 5,500 स्क्रीन पर 18,000 शो के साथ रिलीज हुई। जानिए ओवरसीज़ स्क्रीन और ओपनिंग से जुड़ी पूरी जानकारी इस लेख में।" }), []);
  assert.ok(checkRewrite(post, { seoTitle: "King screen count: 7,000 स्क्रीन पर रिलीज, जानिए", description: "शाहरुख खान की फिल्म 'King' भारत में 7,000 स्क्रीन पर रिलीज हुई। जानिए ओवरसीज़ स्क्रीन और ओपनिंग से जुड़ी पूरी जानकारी इस लेख में, आसान हिंदी में।" }).some(e => e.includes('7000')), 'invented number rejected');
  assert.ok(checkRewrite(post, { seoTitle: 'King screen count: हड़कंप मचा, 5,500 स्क्रीन', description: 'x'.repeat(130) }).some(e => e.includes('clickbait')));
  const p1 = { category: 'movies', slug: 'a', seoTitle: 'x' }, p2 = { category: 'movies', slug: 'b', seoTitle: 'y', seoHistory: [{ date: '2026-12-24' }] }, p3 = { category: 'cricket', slug: 'c' };
  const st = new Map([['/movies/a/', { impressions: 119, clicks: 0, ctr: 0, position: 7.8 }], ['/movies/b/', { impressions: 50, clicks: 0, ctr: 0, position: 5 }]]);
  assert.deepEqual(pickRewrites([p1, p2, p3], st, '2026-12-27').map(x => `${x.p.slug}:${x.why}`), ['a:low-ctr', 'c:no-search-title'], 'weak page first, recently changed page waits, missing title backfilled');
  assert.equal(demandMatch('King box office collection day 2 crosses 150 crore', [{ query: 'king box office collection' }])?.query, 'king box office collection');
  assert.equal(demandMatch('Sensex falls 500 points', [{ query: 'king screen count' }]), undefined);
}
console.log('optimizer tests passed');

// आज का अपडेट: top searches by size, market change, a mix of publishers, quiz answers must be in the post
{
  const { topSearches, quote, headlines, checkQuiz, trafficNum, scores } = await import('./scripts/today.mjs');
  assert.equal(trafficNum('2,000+'), 2000); assert.equal(trafficNum('50K+'), 50000);
  const ts = topSearches([{ title: 'a', traffic: '200+', related: [] }, { title: 'b', traffic: '5000+', related: [{ title: 'B story', url: 'https://x.in/b', source: 'X' }] }]);
  assert.deepEqual(ts.map(t => t.query), ['b', 'a']); assert.equal(ts[0].story.url, 'https://x.in/b');
  const q = quote({ chart: { result: [{ meta: { regularMarketPrice: 110, regularMarketTime: 1798107068 }, indicators: { quote: [{ close: [90, 100, null, 110] }] } }] } }, 'Nifty');
  assert.equal(q.change, 10); assert.equal(q.pct, 10);
  assert.equal(quote({}, 'x'), null);
  const now = new Date().toISOString();
  const W = ['Rain floods Mumbai streets', 'Budget session begins Monday', 'Gold price hits record', 'Metro line opens Pune', 'Exam results declared Bihar', 'Train timings changed winter'];
  const hs = headlines(W.map((t, i) => ({ title: t, url: `https://a.in/${i}?utm_source=rss`, sourceName: 'A', published: now })).concat([{ title: 'Other paper story', url: 'https://b.in/1', sourceName: 'B', published: now }]));
  assert.equal(hs.filter(h => h.source === 'A').length, 4, 'at most 4 headlines per publisher'); assert.ok(hs.some(h => h.source === 'B'));
  assert.ok(!hs[0].url.includes('utm_'));
  const posts = [{ category: 'movies', slug: 'king', title: 'King', intro: ['फिल्म 5,500 स्क्रीन पर रिलीज हुई।'], sections: [] }];
  const qz = checkQuiz({ questions: [
    { post: 0, question: 'कितनी स्क्रीन?', options: ['5,500 स्क्रीन', '3,000', '7,000', '1,000'], answer: 0 },
    { post: 0, question: 'गलत?', options: ['8,000 स्क्रीन', '3,000', '7,000', '1,000'], answer: 0 },
    { post: 0, question: 'दोहराव?', options: ['5,500 स्क्रीन', '5,500 स्क्रीन', '7,000', '1,000'], answer: 0 }] }, posts);
  assert.equal(qz.length, 1, 'only questions whose answer is in the article survive'); assert.equal(qz[0].url, '/movies/king/');
  assert.ok(scores([{ title: 'Hyderabad v Goa', url: 'http://c/1' }, { title: 'India 245/6 * v Australia', url: 'http://c/2' }])[0].match.startsWith('India'));
  assert.deepEqual(topSearches([{ title: 'ഹണി റോസ്', traffic: '500+' }, { title: 'मौसम', traffic: '200+' }]).map(t => t.query), ['मौसम', 'ഹണി റോസ്'], 'Hindi/English searches first');
}
// Gold and silver: IBJA's chart data, change from the previous day, broken numbers dropped
{
  const { metals } = await import('./scripts/today.mjs');
  const enc = o => JSON.stringify(o).replace(/"/g, '&quot;');
  const html = `<input type="hidden" name="x" id="HdnGold" value="${enc({ labels: ['22/12/2026', '23/12/2026', '24/12/2026'], purity999: [123641, 124076, 125452], purity916: [113255, 113654, 114914] })}" />
<input type="hidden" id="HdnSilver" value="${enc({ labels: ['22/12/2026', '23/12/2026', '24/12/2026'], silverRate: [143680, 144900, 147800] })}" />`;
  const m = metals(html);
  assert.equal(m.date, '2026-12-24'); assert.equal(m.prevDate, '2026-12-23');
  assert.equal(m.gold24.price, 125452); assert.equal(m.gold24.change, 1376); assert.equal(m.silver.change, 2900);
  assert.equal(m.history[0].date, '2026-12-24'); assert.equal(m.history.length, 3);
  assert.equal(metals(''), null); assert.equal(metals('<p>down</p>'), null);
  const bad = html.replace('125452', '0');
  assert.equal(metals(bad).date, '2026-12-23', 'a day with an impossible rate is skipped');
  // Today's opening (AM) rate is used before the chart has today's closing rate, only when IBJA's PDF is from today
  const table = (am, pm = '') => `<table id="TodayRatesTableDataYes"><tr><td><span id="lblGold999_AM">${am[0]}</span></td><td><span id="lblGold999_PM">${pm && pm[0]}</span></td></tr>
<tr><td><span id="lblGold916_AM">${am[1]}</span></td><td><span id="lblGold916_PM">${pm && pm[1]}</span></td></tr>
<tr><td><span id="lblSilver999_AM">${am[2]}</span></td><td><span id="lblSilver999_PM">${pm && pm[2]}</span></td></tr>
<a href="../UploadedFiles/30DaysPdf/Pdf_1634_20261228123754335_Daily Opening and Closing Market Rate.pdf">x</a></table>`;
  const live = html + table([126000, 115400, 149000]);
  const a = metals(live, 10, '2026-12-28');
  assert.equal(a.date, '2026-12-28'); assert.equal(a.session, 'AM'); assert.equal(a.prevDate, '2026-12-24');
  assert.equal(a.gold24.price, 126000); assert.equal(a.gold24.change, 126000 - 125452); assert.equal(a.history[0].session, 'AM');
  assert.equal(metals(live, 10, '2026-12-29').date, '2026-12-24', 'a table without today\'s PDF date is not trusted');
  assert.equal(metals(live).date, '2026-12-24', 'no date given, chart only');
  const pm = metals(html + table([126000, 115400, 149000], [126500, 115900, 150000]), 10, '2026-12-28');
  assert.equal(pm.session, 'PM'); assert.equal(pm.gold24.price, 126500);
  assert.equal(metals(html + table([0, 0, 0]), 10, '2026-12-28').date, '2026-12-24', 'empty today table falls back to the chart');
  const { metalsBody } = await import('./scripts/render.mjs');
  assert.match(metalsBody(m, { date: '2026-12-28' }), /अभी नया भाव जारी नहीं किया/, 'an older IBJA date is explained');
  assert.match(metalsBody(a, { date: '2026-12-28' }), /सुबह \(AM\)/);
}
console.log('today tests passed');
