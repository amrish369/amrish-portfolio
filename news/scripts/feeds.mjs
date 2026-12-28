// Reads public RSS feeds (topic signals and source articles). Every request retries and never throws:
// a broken feed is skipped, the others still count.
const UA = 'Mozilla/5.0 (compatible; AmrishDailyBot/1.0; +https://news.amrishyadav.com/about/)';
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function fetchText(url, { tries = 3, timeout = 20000 } = {}) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*' }, redirect: 'follow', signal: AbortSignal.timeout(timeout) });
      if (r.ok) return await r.text();
      if (r.status === 404 || r.status === 403) return '';
    } catch { /* network error: retry */ }
    await sleep(2000 * 2 ** i);
  }
  return '';
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
export const decode = s => String(s ?? '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#'
    ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
    : ENT[e.toLowerCase()] ?? m);
export const stripTags = s => decode(s).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const tag = (block, name) => {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? decode(m[1]).trim() : '';
};

export function parseRss(xml, meta = {}) {
  return [...String(xml).matchAll(/<item[\s>]([\s\S]*?)<\/item>/gi)].map(([, b]) => {
    const news = [...b.matchAll(/<ht:news_item>([\s\S]*?)<\/ht:news_item>/g)].map(([, n]) => ({
      title: stripTags(tag(n, 'ht:news_item_title')), url: tag(n, 'ht:news_item_url'), source: tag(n, 'ht:news_item_source')
    }));
    const pub = Date.parse(tag(b, 'pubDate') || tag(b, 'dc:date'));
    return {
      title: stripTags(tag(b, 'title')),
      url: news[0]?.url || tag(b, 'link'),
      summary: stripTags(tag(b, 'description')).slice(0, 400),
      published: Number.isFinite(pub) ? new Date(pub).toISOString() : null,
      traffic: tag(b, 'ht:approx_traffic'),
      related: news,
      ...meta
    };
  }).filter(i => i.title && /^https?:\/\//.test(i.url));
}

const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

// Fresh headlines for one category: its feeds plus, where configured, Google Trends.
export async function collectCandidates(category, { maxAgeHours = 36 } = {}) {
  const jobs = category.feeds.map(f => fetchText(f.url).then(x => parseRss(x, { region: f.region, source: host(f.url) })));
  for (const geo of category.useGoogleTrends || [])
    jobs.push(fetchText(`https://trends.google.com/trending/rss?geo=${geo}`).then(x => parseRss(x, { region: geo === 'IN' ? 'India' : 'Global', source: `Google Trends ${geo}`, trend: true })));
  const all = (await Promise.all(jobs)).flat();
  const cutoff = Date.now() - maxAgeHours * 3600e3;
  const seen = new Set();
  return all.filter(i => {
    if (i.published && Date.parse(i.published) < cutoff) return false;
    const k = i.title.toLowerCase().replace(/\W+/g, ' ').trim();
    if (seen.has(k)) return false; seen.add(k); return true;
  });
}

// Readable text of a source article: description + paragraphs, capped. Empty when the site blocks bots.
export async function readArticle(url, max = 2500) { return (await readSource(url, max)).text; }

const meta = (html, re) => decode((html.match(re) || [])[1] || '').trim();
// A source with what an editor needs to check it: text, publisher, author and publication date.
export function parseSource(html, url, max = 3500) {
  if (!html) return { text: '', publisher: '', author: '', published: '' };
  const desc = meta(html, /<meta[^>]+(?:name|property)=["'](?:og:)?description["'][^>]*content=["']([^"']+)/i);
  const paras = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map(m => stripTags(m[1])).filter(p => p.length > 60);
  const ldAuthor = (html.match(/"author"\s*:\s*(?:\[\s*)?\{[^}]*?"name"\s*:\s*"([^"]{2,80})"/) || [])[1] || '';
  return {
    text: [desc, ...paras].join('\n').slice(0, max),
    publisher: meta(html, /<meta[^>]+property=["']og:site_name["'][^>]*content=["']([^"']+)/i) || host(url),
    author: meta(html, /<meta[^>]+name=["'](?:author|byl|parsely-author)["'][^>]*content=["']([^"']+)/i) || decode(ldAuthor),
    published: meta(html, /<meta[^>]+(?:property|name|itemprop)=["'](?:article:published_time|datePublished|pubdate|publish-date)["'][^>]*content=["']([^"']+)/i)
      || (html.match(/"datePublished"\s*:\s*"([^"]+)"/) || [])[1] || ''
  };
}
export async function readSource(url, max = 3500) { return parseSource(await fetchText(url, { tries: 2, timeout: 15000 }), url, max); }

const STOP = new Set('the a an and or of to in on for with at by from is are was were be as it its this that after over into new says said vs live updates day news will has have his her their who what how why'.split(' '));
export const keywords = s => String(s).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w));
export function similarity(a, b) {
  const A = new Set(keywords(a)), B = new Set(keywords(b));
  if (!A.size || !B.size) return 0;
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
}

// The Google Trends search (if any) that a headline is about: the whole search phrase appears in it,
// or it closely matches one of the news stories Google links to that search.
export const trendMatch = (title, trends) => trends.find(t => keywords(t.title).length && similarity(t.title, title) >= 0.99
  || (t.related || []).some(n => similarity(n.title, title) >= 0.6));
