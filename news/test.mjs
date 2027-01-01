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
for (const cat of cfg.categories.map(c => c.id)) assert.ok(fs.existsSync(`assets/img/${cat}.jpg`), `fallback image for ${cat}`);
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
  ASSETS: { fetch: async () => new Response('<header><span id="hd-date">1 Jan 2020</span></header><footer><p class="visits" id="visits"></p></footer>', { headers: { 'content-type': 'text/html' } }) } };
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36';
const hit = (headers = {}) => worker.fetch(new Request('https://news.amrishyadav.com/', { headers: { 'user-agent': UA, ...headers } }), env);
// Minimal stand-in for Cloudflare's HTMLRewriter: fills an empty element with an id selector.
if (typeof HTMLRewriter === 'undefined') globalThis.HTMLRewriter = class { on(sel, h) { this.id = sel.slice(1); this.h = h; return this; } transform(r) { const { h, id } = this; return new Response(r.body.pipeThrough(new TextDecoderStream()).pipeThrough(new TransformStream({ transform(chunk, c) { let inner = ''; h.element({ setInnerContent: t => { inner = t; } }); c.enqueue(chunk.replace(new RegExp(`id="${id}">[^<]*<`), `id="${id}">${inner}<`)); } })).pipeThrough(new TextEncoderStream()), r); } };
const r1 = await hit(); const cookie = r1.headers.get('set-cookie').split(';')[0];
assert.ok((await r1.text()).includes('Total visitors: 1'));
const r2 = await hit({ cookie }); assert.equal(r2.headers.get('set-cookie'), null); assert.ok((await r2.text()).includes('Total visitors: 1 · आज / Today: 1 · पेज व्यू / Page views: 2'));
await hit({ 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' });
assert.equal(store.get('views'), 2, 'bots are not counted');
assert.ok(!isHuman(new Request('https://x/', { headers: { 'user-agent': UA, 'sec-purpose': 'prefetch' } })));
{ const { headerDate } = await import('./src/worker.js'); const h = await (await hit()).text(); assert.ok(h.includes(`id="hd-date">${headerDate()}<`) && !h.includes('1 Jan 2020'), 'header date is refreshed to today (IST)'); assert.equal(headerDate(new Date('2026-12-28T20:00:00Z')), '29 Dec 2026', 'header date uses IST'); }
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
  assert.ok(checkRewrite(post, { seoTitle: "King screen count: 5,500 स्क्रीन, 18,000 शो", description: 'x'.repeat(130) }).some(e => e.includes('only gives the answer')), 'a title that is only the answer is rejected');
  assert.deepEqual(checkRewrite(post, { seoTitle: "King screen count: 5,500 स्क्रीन, ओवरसीज़ और ओपनिंग कैसी?", description: "शाहरुख खान की फिल्म 'King' भारत में 5,500 स्क्रीन पर 18,000 शो के साथ रिलीज हुई। जानिए ओवरसीज़ स्क्रीन और ओपनिंग से जुड़ी पूरी जानकारी इस लेख में।" }), []);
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
}
console.log('today tests passed');

// Editorial gate: sources, claims, originality, duplicates, sensitivity and human approval
{
  const ed = await import('./scripts/editorial.mjs');
  const rv = await import('./scripts/review.mjs');
  const { publisherPages } = await import('./scripts/pages.mjs');
  const { parseSource } = await import('./scripts/feeds.mjs');
  const os = await import('node:os'); const path = await import('node:path');
  const cfg = JSON.parse(fs.readFileSync('config.json', 'utf8'));

  assert.equal(ed.domainOf('https://www.bbc.co.uk/news/x'), 'bbc.co.uk');
  assert.equal(ed.ownerOf('https://www.livemint.com/a'), ed.ownerOf('https://www.hindustantimes.com/b'), 'same owner counts once');
  const long = t => `${t} `.repeat(3) + 'The report adds further background on the decision and the reaction from residents and officials in the region this week.'.repeat(2);
  const S = [
    { title: 'Mint report', url: 'https://www.livemint.com/a', excerpt: long('The ministry said 1,250 families were moved from the coast on Monday.') },
    { title: 'HT report', url: 'https://www.hindustantimes.com/b', excerpt: long('Officials said 1,250 families were moved from the coast on Monday.') },
    { title: 'BBC report', url: 'https://www.bbc.co.uk/c', excerpt: long('Authorities said 1,250 families were moved from the coastal villages.') },
    { title: 'Google News', url: 'https://news.google.com/x', excerpt: long('aggregated') }
  ];
  assert.deepEqual(ed.independentPublishers(S), ['HT Media', 'BBC'], 'same-owner outlets and aggregators are not independent');

  const base = JSON.parse(mock('write'));
  const post = { ...base, date: '2027-01-03', category: 'movies', categoryName: 'Movies', lang: 'en-IN', slug: 'test-topic', sources: S.slice(0, 3),
    whyItMatters: 'For readers in India this matters because coastal relocation decisions affect fishing families, local schools and state budgets, and the way this one is handled will be compared with earlier moves along the same coast.',
    sections: base.sections.map((s, i) => i === 0 ? { ...s, analysis: true, paragraphs: [...s.paragraphs, 'Officials put the number of families moved at 1,250, according to both reports.'] } : s),
    claims: [
      { type: 'statistic', text: '1,250 families were moved from the coast', evidence: [{ source: 1, quote: '1,250 families were moved from the coast on Monday' }, { source: 3, quote: '1,250 families were moved from the coastal villages' }] },
      { type: 'event', text: 'The move happened on Monday', evidence: [{ source: 2, quote: 'moved from the coast on Monday' }] },
      { type: 'event', text: 'Residents and officials reacted', evidence: [{ source: 2, quote: 'the reaction from residents and officials' }] }],
    conflicts: [], unverified: [] };
  const chk = ed.editorialChecks(post, post.sources, [], cfg);
  assert.deepEqual([...chk.blockers, ...chk.problems], [], 'a sourced, original draft passes');
  assert.equal(chk.level, 'standard');

  const one = { ...post, claims: post.claims.map((c, i) => i ? c : { ...c, evidence: [c.evidence[0]] }) };
  assert.ok(!ed.editorialChecks(one, one.sources, [], cfg).problems.some(p => p.includes('2 independent publishers')), 'a statistic quoted word for word from one source is enough');
  const alleg = { ...post, claims: post.claims.map((c, i) => i ? c : { ...c, type: 'allegation', evidence: [c.evidence[0]] }) };
  assert.ok(ed.editorialChecks(alleg, alleg.sources, [], cfg).problems.some(p => p.includes('2 independent publishers')), 'allegations need two publishers');
  const finOne = { ...post, category: 'stock-market', claims: post.claims.map((c, i) => i ? c : { ...c, type: 'financial', evidence: [c.evidence[0]] }) };
  assert.ok(ed.editorialChecks(finOne, finOne.sources, [], cfg).problems.some(p => p.includes('2 independent publishers')), 'stock-market figures need two publishers');
  assert.equal(ed.minSources(cfg), 1); assert.equal(ed.minSources(cfg, 'enhanced'), 2);
  const fake = { ...post, claims: [...post.claims, { type: 'quote', text: 'He said it was fine', evidence: [{ source: 1, quote: 'this sentence is not in the source at all' }] }] };
  assert.ok(ed.editorialChecks(fake, fake.sources, [], cfg).problems.some(p => p.includes('word for word')), 'evidence must be in the source');
  const badNum = structuredClone(post); badNum.intro[0] += ' About 9,999 people attended.';
  assert.ok(ed.editorialChecks(badNum, badNum.sources, [], cfg).problems.some(p => p.includes('9999')), 'numbers must be in a source');
  const madeUpQuote = structuredClone(post); madeUpQuote.intro[0] += ' The minister called it “a historic and wonderful day for everyone here”.';
  assert.ok(ed.editorialChecks(madeUpQuote, madeUpQuote.sources, [], cfg).problems.some(p => p.includes('Quote')), 'quotes must come from a source');
  const copied = structuredClone(post); copied.intro[0] = 'The report adds further background on the decision and the reaction from residents and officials in the region this week.';
  assert.ok(ed.editorialChecks(copied, copied.sources, [], cfg).problems.some(p => p.includes('copied')), 'copied sentences are rejected');
  assert.ok(ed.editorialChecks({ ...post, conflicts: ['Mint says Monday, BBC says Sunday'] }, post.sources, [], cfg).blockers.some(b => b.includes('conflict')), 'conflicting sources stop the story');
  assert.ok(ed.editorialChecks({ ...post, unverified: ['casualty figure'] }, post.sources, [], cfg).blockers.some(b => b.includes('verified')), 'unverifiable claims stop the story');
  assert.ok(!ed.editorialChecks(post, S.slice(0, 2), [], cfg).blockers.some(b => b.includes('independent')), 'one established publisher is enough for a standard story');
  assert.ok(ed.editorialChecks({ ...post, category: 'stock-market' }, S.slice(0, 2), [], cfg).blockers.some(b => b.includes('independent')), 'one owner is not enough for a stock-market story');
  assert.ok(ed.editorialChecks(post, [], [], cfg).blockers.some(b => b.includes('independent')), 'no readable source stops the story');
  assert.ok(ed.editorialChecks(post, post.sources, [{ ...post, slug: 'older', date: '2027-01-01' }], cfg).blockers.some(b => b.includes('near-duplicate')), 'near-duplicate articles are rejected');
  const pad = { ...post, whyItMatters: '', sections: post.sections.map(s => ({ ...s, analysis: false })) };
  assert.ok(ed.editorialChecks(pad, pad.sources, [], cfg).problems.some(p => p.includes('analysis')), 'original analysis is required');
  assert.equal(ed.reviewLevel({ ...post, category: 'stock-market' }, cfg).level, 'enhanced');
  const crime = structuredClone(post); crime.intro[0] += ' Police said two men were arrested.';
  assert.equal(ed.reviewLevel(crime, cfg).level, 'enhanced', 'sensitive subjects get enhanced review');

  // Approval: a temporary site root with a draft in content/drafts
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'news-'));
  fs.writeFileSync(path.join(root, 'config.json'), JSON.stringify(cfg));
  fs.mkdirSync(path.join(root, 'content/drafts'), { recursive: true }); fs.mkdirSync(path.join(root, 'content/posts'), { recursive: true });
  const id = '2027-01-03-movies-test-topic';
  const draft = { ...post, review: { status: 'pending', hash: ed.contentHash(post) } };
  fs.writeFileSync(path.join(root, `content/drafts/${id}.json`), JSON.stringify(draft));
  assert.equal(ed.publishState(draft, cfg), null, 'a draft is never publishable');
  const hash = ed.contentHash(post);
  assert.throws(() => rv.approve(id, { reviewer: 'someone-else', hash, root }), /not an editorial reviewer/);
  assert.throws(() => rv.approve(id, { reviewer: 'amrish369', hash: '0000000000000000', root }), /changed since/);
  assert.throws(() => rv.approve(id, { reviewer: 'github-actions', hash, root }), /not an editorial reviewer|automated/);
  const r = rv.approve(id, { reviewer: 'amrish369', hash, root, now: new Date('2027-01-03T10:00:00Z') });
  assert.equal(r.path, '/movies/test-topic/');
  const pub = JSON.parse(fs.readFileSync(path.join(root, `content/posts/${id}.json`), 'utf8'));
  assert.equal(ed.publishState(pub, cfg), 'reviewed');
  assert.equal(pub.review.reviewerName, 'Amrish Yadav'); assert.equal(pub.publishedAt, '2027-01-03T10:00:00.000Z');
  assert.ok(!pub.sources.some(s => s.excerpt), 'long source excerpts are dropped after approval');
  assert.ok(!fs.existsSync(path.join(root, `content/drafts/${id}.json`)));
  const edited = structuredClone(pub); edited.intro[0] += ' Edited.';
  assert.equal(ed.publishState(edited, cfg), null, 'editing an approved article unpublishes it until re-approved');
  assert.equal(ed.publishState({ ...pub, seoTitle: 'New search title', metaDescription: 'New snippet' }, cfg), 'reviewed', 'search metadata changes keep the approval');
  assert.equal(ed.publishState({ ...pub, review: { ...pub.review, reviewer: 'intruder' } }, cfg), null);
  assert.equal(ed.publishState({ title: 'old', date: '2026-12-24', publishedAt: '2026-12-24T09:00:00Z' }, cfg), 'legacy');
  assert.equal(ed.publishState({ title: 'new', date: '2027-01-02', publishedAt: '2027-01-02T09:00:00Z' }, cfg), null, 'unreviewed new articles are never published');

  // Enhanced stories need "/approve verified"
  const fin = { ...post, category: 'stock-market', categoryName: 'Stock Market', slug: 'fin-topic', disclaimer: cfg.categories.find(c => c.id === 'stock-market').disclaimer || '' };
  fs.writeFileSync(path.join(root, 'content/drafts/2027-01-03-stock-market-fin-topic.json'), JSON.stringify(fin));
  const finChk = rv.recheck(fin, cfg, root);
  if (!finChk.blockers.length && !finChk.problems.length) {
    assert.throws(() => rv.approve('2027-01-03-stock-market-fin-topic', { reviewer: 'amrish369', hash: ed.contentHash(fin), root }), /enhanced-review/);
  } else assert.ok(finChk.blockers.some(b => b.includes('near-duplicate')), 'financial copy is caught as a duplicate of the approved story');

  // Issue comments: exact commands only, from a listed reviewer who is a repo collaborator
  assert.deepEqual(rv.parseCommand('/approve'), { action: 'approve', verified: false });
  assert.deepEqual(rv.parseCommand('/approve verified'), { action: 'approve', verified: true });
  assert.equal(rv.parseCommand('looks good, /approve'), null);
  assert.equal(rv.parseCommand('/reject wrong date').reason, 'wrong date');
  fs.writeFileSync(path.join(root, 'content/drafts/2027-01-04-movies-other.json'), JSON.stringify({ ...post, slug: 'other' }));
  const issue = { body: rv.issueBody('2027-01-04-movies-other', post, chk) };
  assert.deepEqual(rv.issueMeta(issue.body), { id: '2027-01-04-movies-other', hash });
  assert.ok(issue.body.includes('1,250 families') && issue.body.includes('Mint report'), 'issue shows claims and sources');
  assert.ok((await rv.fromEvent({ issue, comment: { body: '/approve', user: { login: 'random' }, author_association: 'NONE' } }, root)).refused);
  assert.ok((await rv.fromEvent({ issue, comment: { body: '/approve', user: { login: 'amrish369' }, author_association: 'NONE' } }, root)).refused, 'reviewer must also be a repo collaborator');
  assert.ok((await rv.fromEvent({ issue, comment: { body: 'nice', user: { login: 'amrish369' }, author_association: 'OWNER' } }, root)).skipped);
  const rj = await rv.fromEvent({ issue, comment: { body: '/reject not needed', user: { login: 'amrish369' }, author_association: 'OWNER' } }, root);
  assert.equal(rj.rejected.id, '2027-01-04-movies-other');
  assert.ok(fs.existsSync(path.join(root, 'content/drafts/rejected/2027-01-04-movies-other.json')));
  // Auto mode: a draft that passes every check is published without a reviewer; a failing one stays a draft
  {
    const aroot = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-'));
    for (const d of ['content/drafts', 'content/posts']) fs.mkdirSync(path.join(aroot, d), { recursive: true });
    const acfg = { ...cfg, editorial: { ...cfg.editorial, mode: 'auto' } };
    fs.writeFileSync(path.join(aroot, 'config.json'), JSON.stringify(acfg));
    const aid = '2027-01-05-movies-auto-topic';
    fs.writeFileSync(path.join(aroot, `content/drafts/${aid}.json`), JSON.stringify({ ...post, slug: 'auto-topic', review: { status: 'pending', hash: ed.contentHash(post), issue: 7 } }));
    fs.writeFileSync(path.join(aroot, 'content/drafts/2027-01-05-movies-bad.json'), JSON.stringify({ ...post, slug: 'bad', title: 'Bad', description: 'Bad', intro: ['Nothing.'], sections: [], takeaways: [], readerImpact: [], whyItMatters: '', claims: [] }));
    const done = rv.publishPendingDrafts({ root: aroot, log: () => {}, now: new Date('2027-01-05T09:00:00Z') });
    assert.deepEqual(done.map(d => d.id), [aid], 'only the passing draft is published');
    const ap = JSON.parse(fs.readFileSync(path.join(aroot, `content/posts/${aid}.json`), 'utf8'));
    assert.equal(ed.publishState(ap, acfg), 'auto'); assert.equal(ap.review.issue, 7); assert.equal(ap.publishedAt, '2027-01-05T09:00:00.000Z');
    assert.ok(fs.existsSync(path.join(aroot, 'content/drafts/2027-01-05-movies-bad.json')), 'failing draft stays unpublished');
    assert.equal(ed.publishState({ ...ap, title: 'Edited after publishing' }, acfg), null, 'text changed after the checks is not shown');
    assert.equal(ed.publishState({ ...ap, seoTitle: 'New search title' }, acfg), 'auto', 'search metadata changes keep it live');
    const apages = publisherPages(acfg).map(p => p.body).join(' ');
    assert.ok(/published automatically/i.test(apages) && !/never published automatically/i.test(apages), 'policy pages describe auto publishing honestly');
    fs.rmSync(aroot, { recursive: true, force: true });
  }
  fs.rmSync(root, { recursive: true, force: true });

  // Source metadata
  const sm = parseSource('<meta property="og:site_name" content="Mint"><meta name="author" content="Asha Rao"><meta property="article:published_time" content="2027-01-03T08:00:00Z"><p>' + 'x'.repeat(80) + '</p>', 'https://www.livemint.com/a');
  assert.deepEqual([sm.publisher, sm.author, sm.published], ['Mint', 'Asha Rao', '2027-01-03T08:00:00Z']);

  // Publisher pages: present, honest about the cookie and Google's ad cookies, linked from the sitemap
  const pages = publisherPages(cfg);
  assert.deepEqual(pages.map(p => p.path), ['/about/', '/editorial-policy/', '/corrections/', '/privacy-policy/', '/terms/', '/contact/']);
  const privacy = pages.find(p => p.path === '/privacy-policy/').body;
  const workerSrc = fs.readFileSync('src/worker.js', 'utf8');
  const cookieName = (workerSrc.match(/const COOKIE = '([^']+)'/) || workerSrc.match(/['"`]([a-z_]+)=\$\{/) || [])[1];
  assert.ok(cookieName && privacy.includes(cookieName), `privacy policy names the visitor cookie (${cookieName})`);
  assert.ok(privacy.includes('https://policies.google.com/technologies/partner-sites') && /web beacons, IP addresses/.test(privacy));
  assert.ok(!/no personal data is (stored|collected)/i.test(pages.map(p => p.body).join(' ')), 'no blanket "no data" claims');
  for (const p of pages) { assert.ok(p.title.length <= 60, `${p.path} title ≤ 60 chars`); assert.ok(p.desc.length <= 160, `${p.path} description ≤ 160`); assert.equal((p.body.match(/<h1/g) || []).length, 1); }
  assert.equal(cfg.adsense.client, '', 'no invented AdSense publisher ID');
}
console.log('editorial tests passed');

// Scheduler and watchdog
{
  const w = await import('./src/worker.js');
  const at = h => w.dueWorkflows(new Date(Date.UTC(2026, 11, 28, h, 35)));
  assert.deepEqual(at(2), ['news-optimize.yml', 'news-today.yml', 'news-daily.yml']);
  for (const hh of [0, 4, 9, 13]) assert.ok(at(hh).includes('news-daily.yml'), `slot at ${hh}:35 UTC`);
  assert.ok(!at(8).includes('news-daily.yml') && !at(17).includes('news-daily.yml'));
  assert.ok(at(1).includes('news-health.yml'));
  assert.deepEqual(await w.dispatch({}, ['news-daily.yml']), [], 'no token: nothing is dispatched');
  let called; const res = await w.dispatch({ GH_DISPATCH_TOKEN: 't' }, ['news-daily.yml'], async (u, o) => { called = { u, o }; return new Response(null, { status: 204 }); });
  assert.equal(res[0].status, 204); assert.ok(called.u.endsWith('/actions/workflows/news-daily.yml/dispatches')); assert.equal(JSON.parse(called.o.body).ref, 'main');

  const h = await import('./scripts/health.mjs');
  const ist = (hh, mm = 0) => new Date(Date.UTC(2026, 11, 28, hh - 5, mm - 30));
  const sch = await import('./scripts/schedule.mjs');
  const keys = sch.jobs(cfg).map(j => j.key);
  assert.ok(keys.includes('india-world') && keys.includes('india-world@19') && keys.includes('govt-jobs'), 'repeat slots get their own key');
  assert.deepEqual(sch.dueJobs(cfg, 5).length, 0); assert.deepEqual(sch.dueJobs(cfg, 6).map(j => j.key).sort(), ['govt-jobs', 'india-world']);
  assert.equal(sch.dueJobs(cfg, 23).length, keys.length);
  const done = { categories: Object.fromEntries(keys.map(k => [k, { status: 'done' }])) };
  const morningOnly = { categories: Object.fromEntries(sch.dueJobs(cfg, 6).map(j => [j.key, { status: 'done' }])) };
  assert.deepEqual(h.assess({ now: ist(10, 30), state: morningOnly, todayPage: { updatedAt: ist(10).toISOString() }, reportToday: true, latest: { posts: [{ publishedAt: ist(7).toISOString() }] }, siteOk: true }).restart, [], 'the 10:00 slot is not late at 10:30');
  assert.deepEqual(h.assess({ now: ist(11, 30), state: morningOnly, todayPage: { updatedAt: ist(10).toISOString() }, reportToday: true, latest: { posts: [{ publishedAt: ist(7).toISOString() }] }, siteOk: true }).restart, ['news-daily.yml'], 'a late slot is restarted');
  const fresh = { updatedAt: ist(14).toISOString() };
  const latest = { posts: [{ publishedAt: ist(14).toISOString() }] };
  const ok = h.assess({ now: ist(15), state: done, todayPage: fresh, reportToday: true, latest, siteOk: true });
  assert.deepEqual(ok, { restart: [], problems: [] }, 'healthy day: nothing to do');
  const late = h.assess({ now: ist(15), state: null, todayPage: null, reportToday: false, latest, siteOk: true });
  assert.deepEqual(late.restart.sort(), ['news-daily.yml', 'news-optimize.yml', 'news-today.yml'], 'late jobs are restarted');
  assert.ok(!h.assess({ now: ist(15), state: null, todayPage: fresh, reportToday: true, latest, siteOk: true, running: ['news-daily.yml'] }).restart.length, 'a running job is not started twice');
  const bad = h.assess({ now: ist(20), state: null, todayPage: null, reportToday: false, latest: { posts: [{ publishedAt: ist(1).toISOString() }] }, siteOk: false, failedRuns: [{ name: 'News deploy', url: 'u' }] });
  assert.ok(bad.problems.some(p => p.includes('No post')) && bad.problems.some(p => p.includes('HTTP 200')) && bad.problems.some(p => p.includes('News deploy')));
  console.log('scheduler and watchdog tests passed');
}

// UP section, "आप पर क्या असर", deadline tracker and gold calculator
{
  const ed = await import('./scripts/editorial.mjs');
  const r = await import('./scripts/render.mjs');
  assert.ok(cfg.categories.some(c => c.id === 'uttar-pradesh' && c.feeds.length >= 4), 'UP section has its own feeds');
  assert.ok(cfg.schedule.some(s => s.categories.includes('uttar-pradesh')), 'UP is scheduled');
  const base = JSON.parse(mock('write'));
  const upPost = { ...base, category: 'uttar-pradesh', sources: [{ url: 'https://x' }] };
  assert.deepEqual(validatePost(upPost, cfg), [], 'UP draft with an impact box passes');
  assert.ok(validatePost({ ...upPost, readerImpact: [] }, cfg).some(e => e.includes('readerImpact')), 'UP, jobs and markets need the impact box');
  assert.deepEqual(validatePost({ ...upPost, category: 'movies', readerImpact: [] }, cfg).filter(e => e.includes('readerImpact')), [], 'optional elsewhere');
  assert.ok(validatePost({ ...good, readerImpact: ['Investors should buy this stock before the results come out next week.', 'Another short point about what changes for readers today.'] }, cfg).some(e => e.includes('advice')));
  assert.ok(ed.dateInQuote('2027-01-15', 'आवेदन की आखिरी तारीख 15 जनवरी 2027 है') && ed.dateInQuote('2027-01-15', 'last date 15/01/2027'));
  assert.ok(!ed.dateInQuote('2027-01-16', '15 जनवरी 2027') && !ed.dateInQuote('2027-03-15', 'the market opens on 15th') && !ed.dateInQuote('2027-05-15', 'forms may close on 15'));
  const src = [{ url: 'https://up.example/a', excerpt: 'UPSSSC ने बताया कि ऑनलाइन आवेदन की आखिरी तारीख 15 जनवरी 2027 है और परीक्षा मार्च में होगी।' }];
  const kd = ed.verifiedKeyDates({ keyDates: [
    { type: 'last-date', label: 'आवेदन की आखिरी तारीख', date: '2027-01-15', source: 1, quote: 'आवेदन की आखिरी तारीख 15 जनवरी 2027 है' },
    { type: 'exam', label: 'परीक्षा', date: '2027-03-10', source: 1, quote: 'परीक्षा मार्च में होगी' },
    { type: 'result', label: 'रिजल्ट', date: '2027-04-01', source: 1, quote: 'रिजल्ट 1 अप्रैल 2027 को आएगा' }] }, src);
  assert.deepEqual(kd.map(k => k.date), ['2027-01-15'], 'only a date the source states word for word is kept');
  const { readerImpact: _ri, ...older } = base;
  assert.notEqual(ed.contentHash({ ...older, readerImpact: ['a'] }), ed.contentHash(older), 'impact box is covered by the review hash');
  assert.equal(ed.contentHash(older), ed.contentHash({ ...older, readerImpact: undefined }), 'older articles keep their hash');
  const posts = [{ category: 'govt-jobs', slug: 'a', title: 'UPSSSC भर्ती', keyDates: [{ type: 'last-date', label: 'आखिरी तारीख', date: '2027-01-15' }, { type: 'start', label: 'शुरू', date: '2026-12-01' }] }];
  const up = r.upcomingDates(posts, '2027-01-13');
  assert.deepEqual(up.map(k => k.date), ['2027-01-15'], 'past dates leave the tracker');
  const html = r.trackerBody(up, '2027-01-13');
  assert.ok(html.includes('2 दिन बाकी') && html.includes('class="soon"') && html.includes('/govt-jobs/a/'));
  assert.ok(r.trackerBody([], '2027-01-13').includes('कोई आने वाली तारीख नहीं'), 'empty tracker says so instead of inventing dates');
  assert.equal(Math.round(r.jewelPrice(12000, 10, 8)), Math.round(12000 * 10 * 1.08 * 1.03), 'rate × weight + making + 3% GST');
  const m = { gold24: { price: 130000 }, gold22: { price: 119000 }, silver: { price: 150000 }, history: [] };
  assert.ok(r.goldCalc(m).includes('data-g22="11900"') && r.goldCalc(m).includes('1 तोला'));
  assert.equal(r.goldChart(m), '', 'no chart without history');
  console.log('UP, impact box, tracker and calculator tests passed');
  // Lottery/gambling block, answer-only titles and the "कब आएगा, कैसे चेक करें" box
  const v = await import('./scripts/validate.mjs');
  for (const t of ['Lottery Sambad Result today', 'Kerala Lottery result', 'सट्टा मटका रिजल्ट', 'Dream11 team prediction', 'Shillong Teer result']) assert.ok(v.blockedTopic(t), `blocked: ${t}`);
  for (const t of ['Tata Motors share price', 'Casino Royale re-release', 'Bettiah news', 'UP Police result 2027']) assert.ok(!v.blockedTopic(t), `allowed: ${t}`);
  assert.ok(validatePost({ ...upPost, title: 'Lottery Sambad Result: आज के विनिंग नंबर और पूरी जानकारी यहां' }, cfg).some(e => e.includes('gambling')));
  assert.ok(v.answerOnlyTitle('King screen count: 5,500 screens, 18,000+ shows', 'king screen count'));
  assert.ok(!v.answerOnlyTitle('King screen count: 5,500 स्क्रीन, Pathaan से कितनी ज़्यादा?', 'king screen count'));
  assert.ok(!v.answerOnlyTitle('Kriti Sanon horror movie 2027 update', 'kriti sanon horror movie'), 'a year is not an answer');
  assert.ok(validatePost({ ...upPost, seoTitle: 'King screen count: 5,500 screens, 18,000+ shows', focusKeyword: 'king screen count' }, cfg).some(e => e.includes('only states the answer')));
  const qsrc = [{ url: 'https://nta.example/jee', publisher: 'NTA News', excerpt: 'NTA ने JEE Main 2027 सेशन 1 की सिटी इंटिमेशन स्लिप 28 दिसंबर को जारी कर दी है। उम्मीदवार jeemain.nta.ac.in पर जाकर स्लिप डाउनलोड कर सकते हैं। स्टेप 1: वेबसाइट खोलें, स्टेप 2: एप्लीकेशन नंबर और जन्मतिथि डालें, स्टेप 3: स्लिप डाउनलोड करें।' }];
  const qc = ed.verifiedQuickCheck({ quickCheck: { status: 'released', text: 'सिटी स्लिप 28 दिसंबर को जारी हो गई है।', source: 1, quote: 'सिटी इंटिमेशन स्लिप 28 दिसंबर को जारी कर दी है', officialUrl: 'https://jeemain.nta.ac.in/', steps: ['jeemain.nta.ac.in खोलें', 'एप्लीकेशन नंबर और जन्मतिथि डालें', 'स्लिप डाउनलोड करें'], stepsSource: 1, stepsQuote: 'स्टेप 2: एप्लीकेशन नंबर और जन्मतिथि डालें' } }, qsrc);
  assert.equal(qc.status, 'released'); assert.equal(qc.officialUrl, 'https://jeemain.nta.ac.in/'); assert.equal(qc.steps.length, 3);
  assert.equal(ed.verifiedQuickCheck({ quickCheck: { status: 'released', text: 'स्लिप 30 दिसंबर को जारी हुई।', source: 1, quote: 'सिटी इंटिमेशन स्लिप 28 दिसंबर को जारी कर दी है' } }, qsrc), null, 'a date the quote does not contain drops the box');
  assert.equal(ed.verifiedQuickCheck({ quickCheck: { status: 'released', text: 'जारी हो गई है।', source: 1, quote: 'स्लिप कल रात जारी हुई' } }, qsrc), null, 'a quote not in the source drops the box');
  const qc2 = ed.verifiedQuickCheck({ quickCheck: { status: 'released', text: 'जारी हो गई है।', source: 1, quote: 'सिटी इंटिमेशन स्लिप 28 दिसंबर को जारी कर दी है', officialUrl: 'https://jee-results-fast.com/', steps: ['a', 'b'], stepsSource: 1, stepsQuote: 'made up steps not in source' } }, qsrc);
  assert.ok(qc2 && !qc2.officialUrl && !qc2.steps, 'unofficial website and unsourced steps are dropped');
  const qhtml = r.quickBox({ quickCheck: qc, sources: qsrc }, true);
  assert.ok(qhtml.includes('कब आएगा, कैसे चेक करें') && qhtml.includes('✅ जारी हो गया') && qhtml.includes('jeemain.nta.ac.in') && qhtml.includes('<ol>'));
  assert.equal(r.quickBox({}, true), '', 'no box without a verified status');
  assert.notEqual(ed.contentHash({ ...older, quickCheck: qc }), ed.contentHash(older), 'quick-check box is covered by the review hash');
  console.log('Gambling block, answer-only title and quick-check box tests passed');
}
