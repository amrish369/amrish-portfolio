// Builds the static site in dist/ from content/posts/*.json. Plain HTML: every page is readable
// without JavaScript by search engines, AI assistants and link previews.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const OUT = path.join(ROOT, 'dist');
const SITE = cfg.siteUrl.replace(/\/$/, '');
// Model text sometimes carries Markdown emphasis (*King*, **record**): show it as emphasis, never as stars.
export const rich = s => esc(s).replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*\n]+)\*/g, '<em>$1</em>').replace(/\*/g, '');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const xml = esc;
const fmtDate = d => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: cfg.timezone });
const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const hasOg = fs.existsSync(path.join(ROOT, 'assets/og.jpg'));
const OG = `${SITE}/assets/og.jpg`;
// Every post gets a large image: its own licensed photo, or its category picture.
export const imageOf = p => p.image?.src ? p.image : { src: `/assets/img/${p.category}.jpg`, width: 1280, height: 720, alt: '', generic: true };
const abs = u => /^https?:/.test(u) ? u : SITE + u;

export function loadPosts(dir = path.join(ROOT, 'content/posts')) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.json'))
    .map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))
    .filter(p => p.slug && p.title)
    .sort((a, b) => (b.publishedAt || b.date).localeCompare(a.publishedAt || a.date));
}
export const postPath = p => `/${p.category}/${p.slug}/`;

function page({ title, ogTitle = title, description, pathname, body, type = 'website', head = '', noindex = false, lang = cfg.htmlLang, image = null }) {
  const url = SITE + pathname;
  const nav = cfg.categories.map(c => `<a href="/${c.id}/">${esc(c.name)}</a>`).join('');
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${url}">\n<meta name="robots" content="max-image-preview:large">`}
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="${esc(cfg.siteName)}">
<meta property="og:title" content="${esc(ogTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
${image ? `<meta property="og:image" content="${abs(image.src)}">\n<meta property="og:image:width" content="${image.width}">\n<meta property="og:image:height" content="${image.height}">${image.alt ? `\n<meta property="og:image:alt" content="${esc(image.alt)}">` : ''}` : hasOg ? `<meta property="og:image" content="${OG}">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">` : ''}
<meta name="twitter:card" content="${image || hasOg ? 'summary_large_image' : 'summary'}">
<link rel="alternate" type="application/rss+xml" title="${esc(cfg.siteName)}" href="/rss.xml">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/style.css">
${head}
</head>
<body>
<header class="top"><div class="wrap"><a class="brand" href="/">${esc(cfg.siteName)}</a><nav>${nav}</nav></div></header>
<main class="wrap">${body}</main>
<footer class="foot"><div class="wrap"><p>${esc(cfg.siteName)} is run by <a href="${cfg.authorUrl}">${esc(cfg.author)}</a>. <a href="/about/">How these articles are made</a> · <a href="/rss.xml">RSS</a></p><p class="visits" id="visits"></p></div></footer>
</body>
</html>
`;
}

const card = p => { const im = imageOf(p); return `<article class="card"><a class="thumb" href="${postPath(p)}" tabindex="-1" aria-hidden="true"><img src="${im.src}" width="${im.width}" height="${im.height}" alt="" loading="lazy" decoding="async"></a><div><p class="meta"><a href="/${p.category}/">${esc(p.categoryName)}</a> · <time datetime="${p.date}">${fmtDate(p.date)}</time></p><h2><a href="${postPath(p)}">${esc(p.title)}</a></h2><p>${esc(p.description)}</p></div></article>`; };

function article(p, related) {
  const url = SITE + postPath(p);
  const hi = /^hi/i.test(p.lang || '');
  const im = imageOf(p);
  const T = hi ? { home: 'होम', read: 'मिनट में पढ़ें', key: 'मुख्य बातें', src: 'स्रोत', more: 'और ख़बरें', note: 'ऊपर दी गई रिपोर्ट्स के आधार पर AI की मदद से लिखा गया और पब्लिश से पहले अपने आप जांचा गया। कोई गलती दिखी?', tell: 'हमें बताएं' }
    : { home: 'Home', read: 'min read', key: 'Key points', src: 'Sources', more: 'More', note: 'Written with AI assistance from the reports above and checked automatically before publishing. Spotted an error?', tell: 'Tell us' };
  const body = `
<nav class="crumbs"><a href="/">${T.home}</a> › <a href="/${p.category}/">${esc(p.categoryName)}</a></nav>
<article class="post">
<p class="meta">${esc(p.categoryName)} · <time datetime="${p.publishedAt}">${fmtDate(p.publishedAt)}</time> · ${Math.max(1, Math.round(p.wordCount / 220))} ${T.read}</p>
<h1>${esc(p.title)}</h1>
<p class="lede">${esc(p.description)}</p>
<figure class="hero-img"><img src="${im.src}" width="${im.width}" height="${im.height}" alt="${esc(im.alt || p.title)}" fetchpriority="high" decoding="async">${im.generic ? '' : `<figcaption>${esc(im.alt)} · ${hi ? 'फोटो' : 'Photo'}: ${esc(im.credit)}, <a href="${esc(im.source)}" rel="nofollow noopener" target="_blank">${esc(im.license)}</a> via Wikimedia Commons</figcaption>`}</figure>
${p.intro.map(x => `<p>${rich(x)}</p>`).join('\n')}
<aside class="takeaways"><h2>${T.key}</h2><ul>${p.takeaways.map(t => `<li>${rich(t)}</li>`).join('')}</ul></aside>
${p.sections.map(s => `<h2>${esc(s.heading)}</h2>\n${s.paragraphs.map(x => `<p>${rich(x)}</p>`).join('\n')}`).join('\n')}
${p.disclaimer ? `<p class="disclaimer">${esc(p.disclaimer)}</p>` : ''}
<section class="sources"><h2>${T.src}</h2><ul>${p.sources.map(s => `<li><a href="${esc(s.url)}" rel="nofollow noopener" target="_blank">${esc(s.title)}</a> — ${esc(s.source)}</li>`).join('')}</ul>
<p class="note">${T.note} <a href="${cfg.authorUrl}/#contact">${T.tell}</a>.</p></section>
${p.tags.length ? `<p class="tags">${p.tags.map(t => `<span>${esc(t)}</span>`).join('')}</p>` : ''}
</article>
${related.length ? `<section class="related"><h2>${T.more} ${hi ? '' : esc(p.categoryName)}</h2>${related.map(card).join('')}</section>` : ''}`;
  const head = ld({
    '@context': 'https://schema.org', '@type': 'NewsArticle', headline: p.title.slice(0, 110), description: p.description,
    datePublished: p.publishedAt, dateModified: p.updatedAt || p.publishedAt, mainEntityOfPage: url, articleSection: p.categoryName,
    keywords: [p.focusKeyword, ...(p.keywords || []), ...p.tags].filter(Boolean).join(', '), wordCount: p.wordCount, inLanguage: p.lang || cfg.htmlLang,
    image: [{ '@type': 'ImageObject', url: abs(im.src), width: im.width, height: im.height }], thumbnailUrl: abs(im.src),
    author: { '@type': 'Person', name: cfg.author, url: cfg.authorUrl },
    publisher: { '@type': 'Organization', name: cfg.siteName, url: SITE }
  }) + ld({
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: p.categoryName, item: `${SITE}/${p.category}/` },
      { '@type': 'ListItem', position: 3, name: p.title }]
  }) + `<meta property="article:published_time" content="${p.publishedAt}">\n<meta property="article:section" content="${esc(p.categoryName)}">`;
  return page({ title: seoTitle(p), ogTitle: p.title, description: p.description, pathname: postPath(p), body, type: 'article', head, lang: p.lang || cfg.htmlLang, image: im });
}

// Google shows about 60 characters of a title: use the short search title, and add the site name only when it fits.
export const seoTitle = p => { const t = (p.seoTitle || p.title).trim(), full = `${t} | ${cfg.siteName}`; return full.length <= 70 ? full : t; };
const crumbLd = items => ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, u], i) => ({ '@type': 'ListItem', position: i + 1, name, ...(u ? { item: SITE + u } : {}) })) });

function emit(rel, html) { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, html); }

export function build() {
  const posts = loadPosts();
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, 'assets'), path.join(OUT, 'assets'), { recursive: true });
  if (fs.existsSync(path.join(ROOT, 'content/images'))) fs.cpSync(path.join(ROOT, 'content/images'), path.join(OUT, 'img'), { recursive: true });

  const intro = `Today's biggest cricket, movie, stock market and trending stories from India and around the world — explained in plain words, with links to the original reports.`;
  emit('index.html', page({
    title: `${cfg.siteName} — Cricket, Movies, Stock Market & Trending News Explained`, description: intro, pathname: '/',
    body: `<section class="hero"><h1>${esc(cfg.siteName)}</h1><p>${esc(intro)}</p></section>${posts.length ? posts.slice(0, 40).map(card).join('') : '<p>The first stories are being written. Check back this afternoon.</p>'}`,
    head: ld({ '@context': 'https://schema.org', '@type': 'WebSite', name: cfg.siteName, url: SITE + '/' })
  }));

  for (const c of cfg.categories) {
    const list = posts.filter(p => p.category === c.id);
    // A Hindi category gets a Hindi page (title, description, heading and lang), like its articles.
    emit(`${c.id}/index.html`, page({
      title: `${c.pageTitle || `${c.name} News Today, Explained`} | ${cfg.siteName}`, description: c.pageDescription || `Latest ${c.name.toLowerCase()} stories from India and abroad, explained daily by ${cfg.siteName} with links to the original reports.`,
      pathname: `/${c.id}/`, lang: c.htmlLang || cfg.htmlLang,
      head: ld({ '@context': 'https://schema.org', '@type': 'CollectionPage', name: `${c.name} News`, url: `${SITE}/${c.id}/`, isPartOf: { '@type': 'WebSite', name: cfg.siteName, url: SITE + '/' },
        mainEntity: { '@type': 'ItemList', itemListElement: list.slice(0, 20).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + postPath(p), name: p.title })) } }) + crumbLd([['Home', '/'], [c.name]]),
      body: `<section class="hero"><h1>${esc(c.heading || c.name)}</h1>${c.pageDescription ? `<p>${esc(c.pageDescription)}</p>` : ''}</section>${list.length ? list.map(card).join('') : '<p>No stories here yet.</p>'}`
    }));
    list.forEach((p, i) => emit(`${p.category}/${p.slug}/index.html`, article(p, list.filter((_, j) => j !== i).slice(0, 4))));
  }

  emit('about/index.html', page({
    title: `About ${cfg.siteName}`, description: `Who runs ${cfg.siteName} and how its daily news explainers are researched, written and checked.`, pathname: '/about/',
    head: ld({ '@context': 'https://schema.org', '@type': 'AboutPage', url: SITE + '/about/', name: `About ${cfg.siteName}`,
      mainEntity: { '@type': 'NewsMediaOrganization', name: cfg.siteName, url: SITE + '/', founder: { '@type': 'Person', name: cfg.author, url: cfg.authorUrl } } }),
    body: `<article class="post"><h1>About ${esc(cfg.siteName)}</h1>
<p>${esc(cfg.siteName)} is run by <a href="${cfg.authorUrl}">${esc(cfg.author)}</a>. Every afternoon (India time) it publishes explainers on the day's most-followed stories in ${cfg.categories.map(c => esc(c.name.toLowerCase())).join(', ')}.</p>
<h2>How the articles are made</h2>
<p>Topics are chosen from what many news outlets are reporting and what people are searching for. The articles are drafted with AI from those public reports, which are linked at the end of every article, and checked automatically for length, sources and banned content before they go live.</p>
<p>Stock market articles explain what happened; they never give investment advice. If you find a mistake, <a href="${cfg.authorUrl}/#contact">get in touch</a> and it will be corrected.</p>
<h2>Visitor count</h2>
<p>The visitor numbers at the bottom of every page are counted on our own server. A small first-party cookie remembers the day of your last visit so you are counted once a day; known bots and link previews are not counted, and no personal data is stored or shared.</p></article>`
  }));
  emit('404.html', page({ title: `Page not found | ${cfg.siteName}`, description: 'This page does not exist.', pathname: '/404', noindex: true, body: `<section class="hero"><h1>Page not found</h1><p><a href="/">Go to the latest stories</a></p></section>` }));

  const urls = [['/', posts[0]?.publishedAt], ...cfg.categories.map(c => [`/${c.id}/`, posts.find(p => p.category === c.id)?.publishedAt]), ['/about/'], ...posts.map(p => [postPath(p), p.updatedAt || p.publishedAt])];
  emit('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, m]) => `  <url><loc>${SITE}${u}</loc>${m ? `<lastmod>${m.slice(0, 10)}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
  emit('rss.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>${xml(cfg.siteName)}</title><link>${SITE}/</link><description>${xml(intro)}</description>\n${posts.slice(0, 50).map(p => `<item><title>${xml(p.title)}</title><link>${SITE}${postPath(p)}</link><guid>${SITE}${postPath(p)}</guid><pubDate>${new Date(p.publishedAt).toUTCString()}</pubDate><category>${xml(p.categoryName)}</category><description>${xml(p.description)}</description><media:content url="${abs(imageOf(p).src)}" medium="image" width="${imageOf(p).width}" height="${imageOf(p).height}"/></item>`).join('\n')}\n</channel></rss>\n`);
  // Read by amrishyadav.com to show the latest stories on the portfolio homepage.
  emit('latest.json', JSON.stringify({ updated: new Date().toISOString(), posts: posts.slice(0, 6).map(p => ({ title: p.title, description: p.description, url: `${SITE}${postPath(p)}`, category: p.categoryName, publishedAt: p.publishedAt || p.date, image: abs(imageOf(p).src) })) }));
  const fresh = posts.filter(p => Date.now() - Date.parse(p.publishedAt || p.date) < 2 * 864e5);
  emit('news-sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${fresh.map(p => `  <url><loc>${SITE}${postPath(p)}</loc><news:news><news:publication><news:name>${xml(cfg.siteName)}</news:name><news:language>${(p.lang || cfg.htmlLang).slice(0, 2)}</news:language></news:publication><news:publication_date>${p.publishedAt}</news:publication_date><news:title>${xml(p.title)}</news:title></news:news><image:image><image:loc>${abs(imageOf(p).src)}</image:loc></image:image></url>`).join('\n')}\n</urlset>\n`);
  emit('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\nSitemap: ${SITE}/news-sitemap.xml\n`);
  emit('llms.txt', `# ${cfg.siteName}\n\n> ${intro}\n\nRun by ${cfg.author} (${cfg.authorUrl}).\n\n${cfg.categories.map(c => `## ${c.name}\n${posts.filter(p => p.category === c.id).slice(0, 20).map(p => `- [${p.title}](${SITE}${postPath(p)}): ${p.description}`).join('\n') || '- No stories yet'}`).join('\n\n')}\n`);
  if (cfg.indexNowKey) emit(`${cfg.indexNowKey}.txt`, cfg.indexNowKey);
  console.log(`Built ${posts.length} post(s) into dist/`);
  return posts;
}

if (import.meta.url === `file://${process.argv[1]}`) build();
