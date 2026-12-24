// Offline checks: feed parsing, AI JSON parsing, draft validation and the site build.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseRss, similarity, decode } from './scripts/feeds.mjs';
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
console.log('All tests passed');
