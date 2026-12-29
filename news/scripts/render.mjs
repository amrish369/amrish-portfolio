// Builds the static site in dist/ from content/posts/*.json. Plain HTML: every page is readable
// without JavaScript by search engines, AI assistants and link previews.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { publishState } from './editorial.mjs';
import { publisherPages } from './pages.mjs';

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
// Versioned stylesheet URL: browsers cache /assets/* for a day, so a CSS change must change the URL or visitors keep the old styles.
const CSS_V = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'assets/style.css'))).digest('hex').slice(0, 10);
// Every post gets a large image: its own licensed photo, or its category picture.
export const imageOf = p => p.image?.src ? p.image : { src: `/assets/img/${p.category}.jpg`, width: 1280, height: 720, alt: '', generic: true };
const abs = u => /^https?:/.test(u) ? u : SITE + u;

export function loadPosts(dir = path.join(ROOT, 'content/posts')) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.json'))
    .map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))
    .filter(p => p.slug && p.title)
    // Only articles that are approved, auto-published after passing every check, or legacy (unchanged since) are built.
    .map(p => ({ ...p, state: publishState(p, cfg) })).filter(p => p.state)
    .sort((a, b) => (b.publishedAt || b.date).localeCompare(a.publishedAt || a.date));
}
// Header menu: Hindi labels, most-read sections first. Category pages keep their own names.
// Header section tabs (Hindi labels). Category pages keep their own names.
const NAV_LABEL = { 'india-world': 'देश-दुनिया', cricket: 'क्रिकेट', movies: 'फ़िल्में', 'stock-market': 'बिज़नेस', 'govt-jobs': 'नौकरी', trending: 'ट्रेंडिंग' };
const NAV = () => [['/', 'होम'], ...Object.keys(NAV_LABEL).filter(id => cfg.categories.some(c => c.id === id)).map(id => [`/${id}/`, NAV_LABEL[id]]),
  ...cfg.categories.filter(c => !NAV_LABEL[c.id]).map(c => [`/${c.id}/`, c.name])];
// Main tabs: every section plus gold-silver. The menu button opens the rest: today's update and the publisher pages.
const TABS = () => [...NAV(), ['/sona-chandi/', 'सोना-चांदी']];
const MORE = [['/aaj/', 'आज का अपडेट'], ['/about/', 'About'], ['/editorial-policy/', 'Editorial policy'], ['/corrections/', 'Corrections'], ['/contact/', 'Contact']];
// Header date, e.g. "29 Dec 2026" in IST. The Worker writes the same format on each view (src/worker.js).
export const headerDate = (d = new Date()) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(d);
let LATEST = [];
export const postPath = p => `/${p.category}/${p.slug}/`;

function page({ title, ogTitle = title, description, pathname, body, type = 'website', head = '', noindex = false, lang = cfg.htmlLang, image = null }) {
  const url = SITE + pathname;
  const cur = pathname === '/' ? '/' : '/' + pathname.split('/')[1] + '/';
  const tab = ([href, label]) => `<a href="${href}"${href === cur ? ' aria-current="page"' : ''}>${esc(label)}</a>`;
  const head1 = LATEST[0];
  const today = headerDate();
  const [b1, ...b2] = cfg.siteName.split(' ');
  const icon = d => `<svg viewBox="0 0 24 24" width="23" height="23" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  // No JavaScript: the site's security policy blocks scripts, so search and the menu open with <details>,
  // and the Worker refreshes the date to today's IST date on every page view.
  const header = `<header class="top">
<div class="wrap hd-top"><a class="brand" href="/" aria-label="${esc(cfg.siteName)} होम"><span class="brand-name">${esc(b1)} <b>${esc(b2.join(' '))}</b></span><span class="tagline">${esc(cfg.tagline || 'News that matters')}</span></a>
<div class="tools"><details class="pop search"><summary aria-label="खोजें">${icon('<circle cx="11" cy="11" r="7"/><path d="m16 16 5 5"/>')}</summary><form class="panel" action="https://www.google.com/search" method="get" role="search"><input type="hidden" name="as_sitesearch" value="${SITE.replace(/^https?:\/\//, '')}"><input name="q" type="search" placeholder="ख़बर खोजें…" aria-label="ख़बर खोजें" required><button>खोजें</button></form></details>
<details class="pop menu"><summary aria-label="मेन्यू खोलें">${icon('<path d="M4 6h16M4 12h16M4 18h16"/>')}</summary><nav class="hd-more" aria-label="और सेक्शन">${MORE.map(([h, l]) => `<a href="${h}">${esc(l)}</a>`).join('')}</nav></details></div></div>
<div class="wrap hd-meta"><span id="hd-date">${esc(today)}</span><span>INDIA EDITION</span></div>
<nav class="tabs" aria-label="मुख्य सेक्शन"><div class="wrap tabs-in">${TABS().map(tab).join('')}</div></nav>
</header>`;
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
<link rel="stylesheet" href="/assets/style.css?v=${CSS_V}">
${head}
</head>
<body>
${header}
<main class="wrap">${body}</main>
<footer class="foot"><div class="wrap"><p>${esc(cfg.siteName)} is run by <a href="${cfg.authorUrl}">${esc(cfg.author)}</a>. <a href="/about/">About</a> · <a href="/editorial-policy/">Editorial policy</a> · <a href="/corrections/">Corrections</a> · <a href="/contact/">Contact</a> · <a href="/privacy-policy/">Privacy Policy</a> · <a href="/terms/">Terms</a> · <a href="/rss.xml">RSS</a></p><p class="visits" id="visits"></p></div></footer>
</body>
</html>
`;
}

const card = p => { const im = imageOf(p); return `<article class="card"><a class="thumb" href="${postPath(p)}" tabindex="-1" aria-hidden="true"><img src="${im.src}" width="${im.width}" height="${im.height}" alt="" loading="lazy" decoding="async"></a><div><p class="meta"><a href="/${p.category}/">${esc(p.categoryName)}</a> · <time datetime="${p.date}">${fmtDate(p.date)}</time></p><h2><a href="${postPath(p)}">${esc(p.title)}</a></h2><p>${esc(p.description)}</p></div></article>`; };

function article(p, related) {
  const url = SITE + postPath(p);
  const hi = /^hi/i.test(p.lang || '');
  const im = imageOf(p);
  const T = hi ? { home: 'होम', read: 'मिनट में पढ़ें', key: 'मुख्य बातें', src: 'स्रोत', more: 'और ख़बरें', note: 'यह लेख ऊपर दी गई रिपोर्ट्स के आधार पर AI की मदद से ड्राफ्ट किया गया और प्रकाशन से पहले एक व्यक्ति ने स्रोतों से मिलाकर इसकी समीक्षा की।', auto: 'यह लेख ऊपर दी गई रिपोर्ट्स के आधार पर AI की मदद से लिखा गया। प्रकाशन से पहले इसके हर दावे और आंकड़े को स्रोतों से अपने आप मिलाया गया।', autoflag: 'स्रोतों से अपने आप जांचा गया', legacy: 'यह लेख मानव समीक्षा शुरू होने से पहले प्रकाशित हुआ था: इसे AI की मदद से लिखा गया और केवल अपने आप जांचा गया।', err: 'कोई गलती दिखी?', tell: 'सुधार के लिए लिखें', ai: 'AI की मदद से', by: 'लेखक', rev: 'समीक्षक', pub: 'प्रकाशित', upd: 'अपडेट', policy: 'संपादकीय नीति', notrev: 'मानव समीक्षा से पहले का लेख' }
    : { home: 'Home', read: 'min read', key: 'Key points', src: 'Sources', more: 'More', note: 'Drafted with AI assistance from the reports above and reviewed against those sources by a person before publication.', auto: 'Drafted with AI assistance from the reports above. Every claim and figure was checked automatically against those sources before publication.', autoflag: 'Automatically checked against sources', legacy: 'Published before human review began: drafted with AI assistance and checked only automatically.', err: 'Spotted an error?', tell: 'Request a correction', ai: 'AI-assisted', by: 'By', rev: 'Reviewed by', pub: 'Published', upd: 'Updated', policy: 'Editorial policy', notrev: 'Published before human review' };
  const reviewed = p.state === 'reviewed';
  const updated = p.updatedAt && p.updatedAt.slice(0, 10) !== String(p.publishedAt).slice(0, 10);
  const body = `
<nav class="crumbs"><a href="/">${T.home}</a> › <a href="/${p.category}/">${esc(p.categoryName)}</a></nav>
<article class="post">
<p class="meta">${esc(p.categoryName)} · ${Math.max(1, Math.round(p.wordCount / 220))} ${T.read}</p>
<h1>${esc(p.title)}</h1>
<p class="byline">${T.by} <a href="${cfg.authorUrl}">${esc(p.author || cfg.author)}</a> (${T.ai}) · ${reviewed ? `${T.rev} ${esc(p.review.reviewerName || p.review.reviewer)}` : `<span class="flag">${p.state === 'auto' ? T.autoflag : T.notrev}</span>`}<br>${T.pub} <time datetime="${p.publishedAt}">${fmtDate(p.publishedAt)}</time>${updated ? ` · ${T.upd} <time datetime="${p.updatedAt}">${fmtDate(p.updatedAt)}</time>` : ''}</p>
<p class="lede">${esc(p.description)}</p>
<figure class="hero-img"><img src="${im.src}" width="${im.width}" height="${im.height}" alt="${esc(im.alt || p.title)}" fetchpriority="high" decoding="async">${im.generic ? '' : `<figcaption>${esc(im.alt)} · ${hi ? 'फोटो' : 'Photo'}: ${esc(im.credit)}, <a href="${esc(im.source)}" rel="nofollow noopener" target="_blank">${esc(im.license)}</a> via Wikimedia Commons</figcaption>`}</figure>
${p.intro.map(x => `<p>${rich(x)}</p>`).join('\n')}
<aside class="takeaways"><h2>${T.key}</h2><ul>${p.takeaways.map(t => `<li>${rich(t)}</li>`).join('')}</ul></aside>
${p.sections.map(s => `<h2>${esc(s.heading)}</h2>\n${s.paragraphs.map(x => `<p>${rich(x)}</p>`).join('\n')}`).join('\n')}
${p.whyItMatters ? `<h2>${hi ? 'यह क्यों मायने रखता है' : 'Why it matters'}</h2>\n<p>${rich(p.whyItMatters)}</p>` : ''}
${(p.corrections || []).length ? `<aside class="corrections"><h2>${hi ? 'सुधार' : 'Corrections'}</h2><ul>${p.corrections.map(c => `<li><time datetime="${esc(c.date)}">${fmtDate(c.date)}</time>: ${esc(c.note)}</li>`).join('')}</ul></aside>` : ''}
${p.disclaimer ? `<p class="disclaimer">${esc(p.disclaimer)}</p>` : ''}
<section class="sources"><h2>${T.src}</h2><ul>${p.sources.map(s => `<li><a href="${esc(s.url)}" rel="nofollow noopener" target="_blank">${esc(s.title)}</a> — ${esc(s.publisher || s.source)}${s.author ? `, ${esc(s.author)}` : ''}${s.published && !isNaN(Date.parse(s.published)) ? `, ${fmtDate(s.published)}` : ''}</li>`).join('')}</ul>
<p class="note">${reviewed ? T.note : p.state === 'auto' ? T.auto : T.legacy} <a href="/editorial-policy/">${T.policy}</a> · ${T.err} <a href="/corrections/">${T.tell}</a>.</p></section>
${share(url, p.title, hi ? 'WhatsApp पर शेयर करें' : 'Share on WhatsApp')}
${p.tags.length ? `<p class="tags">${p.tags.map(t => `<span>${esc(t)}</span>`).join('')}</p>` : ''}
</article>
${related.length ? `<section class="related"><h2>${T.more} ${hi ? '' : esc(p.categoryName)}</h2>${related.map(card).join('')}</section>` : ''}`;
  const head = ld({
    '@context': 'https://schema.org', '@type': 'NewsArticle', headline: p.title.slice(0, 110), description: p.description,
    datePublished: p.publishedAt, dateModified: p.updatedAt || p.publishedAt, mainEntityOfPage: url, articleSection: p.categoryName,
    keywords: [p.focusKeyword, ...(p.keywords || []), ...p.tags].filter(Boolean).join(', '), wordCount: p.wordCount, inLanguage: p.lang || cfg.htmlLang,
    image: [{ '@type': 'ImageObject', url: abs(im.src), width: im.width, height: im.height }], thumbnailUrl: abs(im.src),
    author: { '@type': 'Person', name: p.author || cfg.author, url: cfg.authorUrl },
    ...(reviewed ? { editor: { '@type': 'Person', name: p.review.reviewerName || p.review.reviewer } } : {}),
    publisher: { '@type': 'Organization', name: cfg.siteName, url: SITE }
  }) + ld({
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: p.categoryName, item: `${SITE}/${p.category}/` },
      { '@type': 'ListItem', position: 3, name: p.title }]
  }) + `<meta property="article:published_time" content="${p.publishedAt}">\n<meta property="article:section" content="${esc(p.categoryName)}">`;
  return page({ title: seoTitle(p), ogTitle: p.title, description: p.metaDescription || p.description, pathname: postPath(p), body, type: 'article', head, lang: p.lang || cfg.htmlLang, image: im });
}


// WhatsApp is how most Indian readers pass news on: a plain link, no script.
const share = (url, text, label = 'WhatsApp पर शेयर करें') => `<p class="share"><a href="https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}" rel="nofollow noopener" target="_blank">📲 ${label}</a></p>`;

// ---------- आज का अपडेट (/aaj/) ----------
export function loadToday(dir = path.join(ROOT, 'content/today')) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse()
    .map(f => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } }).filter(d => d?.date);
}
const hiDay = d => new Date(`${d}T12:00:00+05:30`).toLocaleDateString('hi-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: cfg.timezone });
const hiTime = t => new Date(t).toLocaleTimeString('hi-IN', { hour: 'numeric', minute: '2-digit', timeZone: cfg.timezone });
const hiShort = t => new Date(t).toLocaleDateString('hi-IN', { day: 'numeric', month: 'short', timeZone: cfg.timezone });
const num = n => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const ext = (url, text) => `<a href="${esc(url)}" rel="nofollow noopener" target="_blank">${esc(text)}</a>`;
const marketRow = m => `<li><span class="mk-name">${esc(m.name)}</span> <b>${num(m.price)}</b> <span class="${m.change < 0 ? 'down' : 'up'}">${m.change < 0 ? '▼' : '▲'} ${num(Math.abs(m.change))} (${m.pct > 0 ? '+' : ''}${m.pct}%)</span> <small>${hiShort(m.asOf)}</small></li>`;

// ---------- सोना-चांदी (IBJA rates) ----------
const rs = n => `₹${num(Math.round(n))}`;
const hiDate = d => new Date(`${d}T12:00:00+05:30`).toLocaleDateString('hi-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: cfg.timezone });
const move = x => `<span class="${x.change < 0 ? 'down' : 'up'}">${x.change < 0 ? '▼' : x.change > 0 ? '▲' : ''} ${rs(Math.abs(x.change))} (${x.pct > 0 ? '+' : ''}${x.pct}%)</span>`;
const METALS = [['gold24', 'सोना 24 कैरेट', '10 ग्राम'], ['gold22', 'सोना 22 कैरेट', '10 ग्राम'], ['silver', 'चांदी (999)', '1 किलो']];
const metalRow = (m, [k, name, unit]) => `<li><span class="mk-name">${name}</span> <b>${rs(m[k].price)}</b> <small class="unit">/${unit}</small> ${move(m[k])}</li>`;
const metalNote = m => `IBJA का ${hiDate(m.date)} का भाव, GST (3%) और मेकिंग चार्ज के बिना। आपके शहर के ज्वेलर का भाव थोड़ा अलग हो सकता है। यह निवेश की सलाह नहीं है।`;

export function metalsBody(m, day) {
  const g = m.gold24.price, g22 = m.gold22.price, sv = m.silver.price;
  const t = `आज का सोना-चांदी भाव (${hiDate(m.date)}): 24 कैरेट ${rs(g)}, 22 कैरेट ${rs(g22)} प्रति 10 ग्राम, चांदी ${rs(sv)} प्रति किलो`;
  return `<nav class="crumbs"><a href="/">होम</a> › सोना-चांदी भाव</nav>
<section class="hero today-hero"><p class="meta">IBJA के भाव, हर कामकाजी दिन अपडेट</p><h1>आज का सोना-चांदी भाव: ${esc(hiDate(m.date))}</h1>
<p>${esc(hiDate(m.date))} को 24 कैरेट सोना <b>${rs(g)}</b> और 22 कैरेट सोना <b>${rs(g22)}</b> प्रति 10 ग्राम रहा। चांदी <b>${rs(sv)}</b> प्रति किलो रही। ${hiDate(m.prevDate)} के मुकाबले 24 कैरेट सोना ${m.gold24.change < 0 ? 'सस्ता' : m.gold24.change > 0 ? 'महंगा' : 'बराबर'} ${m.gold24.change ? `(${rs(Math.abs(m.gold24.change))})` : ''} और चांदी ${m.silver.change < 0 ? 'सस्ती' : m.silver.change > 0 ? 'महंगी' : 'बराबर'} ${m.silver.change ? `(${rs(Math.abs(m.silver.change))})` : ''} हुई।</p></section>
<section class="box" id="rates"><h2>🪙 आज का भाव</h2><div class="table-wrap"><table class="rates"><thead><tr><th>धातु</th><th>भाव</th><th>1 ग्राम</th><th>पिछले दिन से</th></tr></thead><tbody>
${METALS.map(([k, name, unit]) => `<tr><td>${name}<br><small>${unit}</small></td><td><b>${rs(m[k].price)}</b></td><td>${rs(m[k].price / (k === 'silver' ? 1000 : 10))}</td><td class="chg">${move(m[k])}</td></tr>`).join('\n')}
</tbody></table></div><p class="note">${esc(metalNote(m))} स्रोत: ${ext(m.url, 'IBJA (ibjarates.com)')}।</p></section>
${m.history?.length > 1 ? `<section class="box" id="history"><h2>📅 पिछले ${m.history.length} कामकाजी दिनों का भाव</h2><div class="table-wrap"><table class="rates"><thead><tr><th>तारीख</th><th>24 कैरेट<br><small>10 ग्राम</small></th><th>22 कैरेट<br><small>10 ग्राम</small></th><th>चांदी<br><small>1 किलो</small></th></tr></thead><tbody>
${m.history.map(r => `<tr><td>${esc(hiDate(r.date))}</td><td>${rs(r.gold24)}</td><td>${rs(r.gold22)}</td><td>${rs(r.silver)}</td></tr>`).join('\n')}
</tbody></table></div></section>` : ''}
<section class="box"><h2>ज्वेलर के पास कितना देना होगा?</h2>
<p>ऊपर दिया भाव IBJA (इंडिया बुलियन एंड ज्वेलर्स एसोसिएशन) का है, जिसे देश भर के ज्वेलर और बैंक आधार मानते हैं। गहना खरीदते समय इस पर 3% GST और ज्वेलर का मेकिंग चार्ज अलग से जुड़ता है, इसलिए दुकान का बिल इससे ज़्यादा आता है।</p>
<p>उदाहरण: 22 कैरेट सोना ${rs(g22)} प्रति 10 ग्राम है, तो 10 ग्राम पर सिर्फ़ 3% GST ${rs(g22 * 0.03)} होगा, यानी मेकिंग चार्ज से पहले ${rs(g22 * 1.03)}।</p>
<p>IBJA शनिवार, रविवार और सरकारी छुट्टी पर भाव जारी नहीं करता। उन दिनों यहां आख़िरी जारी हुआ भाव दिखता है।</p></section>
${day?.markets?.length ? `<section class="box"><h2>📈 बाज़ार का हाल</h2><ul class="markets">${day.markets.map(marketRow).join('')}</ul><p><a href="/aaj/">आज की टॉप सर्च, क्रिकेट और ख़बरें देखें →</a></p></section>` : ''}
${share(`${SITE}/sona-chandi/`, t)}
<p class="comeback">⏰ भाव हर कामकाजी दिन दोपहर और शाम को अपडेट होते हैं। कल फिर देखिए।</p>`;
}

export function todayBody(day, posts, older = []) {
  const ours = posts.filter(p => p.date === day.date).concat(posts.filter(p => p.date !== day.date)).slice(0, 4);
  return `<nav class="crumbs"><a href="/">होम</a> › आज का अपडेट</nav>
<section class="hero today-hero"><p class="meta">रोज़ सुबह 8 बजे, दोपहर 1 बजे और शाम 7 बजे अपडेट</p><h1>आज का अपडेट: ${esc(hiDay(day.date))}</h1>
<p>आज भारत में Google पर सबसे ज़्यादा क्या सर्च हुआ, शेयर बाज़ार और रुपये का हाल, सोना-चांदी का भाव, क्रिकेट स्कोर और आज की बड़ी ख़बरें, एक ही जगह। आख़िरी अपडेट: <time datetime="${day.updatedAt}">${esc(hiTime(day.updatedAt))}</time></p></section>
${day.searches?.length ? `<section class="box" id="top-searches"><h2>🔍 आज Google पर सबसे ज़्यादा सर्च</h2><ol class="searches">${day.searches.map(s => `<li><b>${esc(s.query)}</b>${s.traffic ? ` <span class="traffic">${esc(s.traffic)} सर्च</span>` : ''}${s.story ? `<br><small>${ext(s.story.url, s.story.title)} — ${esc(s.story.source)}</small>` : ''}</li>`).join('')}</ol><p class="note">स्रोत: Google Trends (भारत)। संख्या अनुमानित है।</p></section>` : ''}
${day.markets?.length ? `<section class="box" id="market"><h2>📈 बाज़ार का हाल</h2><ul class="markets">${day.markets.map(marketRow).join('')}</ul><p class="note">आख़िरी उपलब्ध भाव (तारीख साथ में), स्रोत: Yahoo Finance। यह निवेश की सलाह नहीं है।</p></section>` : ''}
${day.metals ? `<section class="box" id="gold-silver"><h2>🪙 सोना-चांदी का भाव</h2><ul class="markets">${METALS.map(x => metalRow(day.metals, x)).join('')}</ul><p class="note">${esc(metalNote(day.metals))} <a href="/sona-chandi/">पूरा भाव और पिछले दिनों के रेट →</a></p></section>` : ''}
${day.cricket?.length ? `<section class="box" id="cricket"><h2>🏏 क्रिकेट स्कोर</h2><ul class="plain">${day.cricket.map(c => `<li>${ext(c.url, c.match)}</li>`).join('')}</ul><p class="note">${esc(hiTime(day.updatedAt))} तक का स्कोर, स्रोत: ESPNcricinfo। लाइव स्कोर के लिए मैच पर क्लिक करें।</p></section>` : ''}
${ours.length ? `<section class="box" id="our-stories"><h2>📰 आज की हमारी ख़बरें, आसान भाषा में</h2>${ours.map(card).join('')}</section>` : ''}
${day.headlines?.length ? `<section class="box" id="headlines"><h2>🗞️ आज की बड़ी सुर्खियां</h2><ul class="plain">${day.headlines.map(h => `<li>${ext(h.url, h.title)} <small>— ${esc(h.source)}</small></li>`).join('')}</ul></section>` : ''}
${day.quiz?.questions?.length ? `<section class="box" id="quiz"><h2>🧠 आज का न्यूज़ क्विज़</h2><p>${day.quiz.questions.length} सवाल। जवाब देखने के लिए सवाल पर टैप करें।</p>${day.quiz.questions.map((q, i) => `<details class="q"><summary><b>${i + 1}. ${esc(q.question)}</b><ol type="A">${q.options.map(o => `<li>${esc(o)}</li>`).join('')}</ol></summary><p class="ans">✅ सही जवाब: <b>${esc(q.options[q.answer])}</b>${q.explain ? ` — ${esc(q.explain)}` : ''} <a href="${q.url}">पूरी ख़बर पढ़ें</a></p></details>`).join('')}</section>` : ''}
${share(`${SITE}/aaj/`, `आज का अपडेट (${hiDay(day.date)}): टॉप सर्च, बाज़ार, क्रिकेट और बड़ी ख़बरें`)}
<p class="comeback">⏰ यह पेज रोज़ तीन बार बदलता है। कल सुबह फिर आइए, या <a href="/rss.xml">RSS</a> से जुड़िए।</p>
${older.length ? `<section class="box"><h2>पिछले दिनों के अपडेट</h2><ul class="plain">${older.map(d => `<li><a href="/aaj/${d.date}/">${esc(hiDay(d.date))}</a></li>`).join('')}</ul></section>` : ''}`;
}

function todayHome(day) {
  if (!day) return '';
  const top = (day.searches || []).slice(0, 5);
  return `<section class="box home-today"><h2><a href="/aaj/">आज का अपडेट</a> <small>${esc(hiTime(day.updatedAt))}</small></h2>
${top.length ? `<p class="meta">🔍 आज Google पर टॉप सर्च</p><ol class="searches compact">${top.map(s => `<li>${esc(s.query)}${s.traffic ? ` <span class="traffic">${esc(s.traffic)}</span>` : ''}</li>`).join('')}</ol>` : ''}
${day.markets?.length ? `<ul class="markets compact">${day.markets.map(marketRow).join('')}</ul>` : ''}
${day.metals ? `<ul class="markets compact">${[METALS[0], METALS[2]].map(x => metalRow(day.metals, x)).join('')}</ul><p class="meta"><a href="/sona-chandi/">सोना-चांदी का पूरा भाव (${esc(hiDate(day.metals.date))}) →</a></p>` : ''}
<p><a href="/aaj/"><b>बाज़ार, क्रिकेट स्कोर, सुर्खियां${day.quiz ? ' और आज का क्विज़' : ''} देखें →</b></a></p></section>`;
}

// Google shows about 60 characters of a title: use the short search title, and add the site name only when it fits.
export const seoTitle = p => { const t = (p.seoTitle || p.title).trim(), full = `${t} | ${cfg.siteName}`; return full.length <= 60 ? full : t; };
const withSite = t => `${t} | ${cfg.siteName}`.length <= 60 ? `${t} | ${cfg.siteName}` : t;
const crumbLd = items => ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, u], i) => ({ '@type': 'ListItem', position: i + 1, name, ...(u ? { item: SITE + u } : {}) })) });

function emit(rel, html) { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, html); }

export function build() {
  const posts = loadPosts();
  LATEST = posts;
  const days = loadToday();
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.cpSync(path.join(ROOT, 'assets'), path.join(OUT, 'assets'), { recursive: true });
  if (fs.existsSync(path.join(ROOT, 'content/images'))) fs.cpSync(path.join(ROOT, 'content/images'), path.join(OUT, 'img'), { recursive: true });

  const intro = `Today's biggest cricket, movie, stock market and trending stories from India and the world, explained in plain words with links to the original reports.`;
  emit('index.html', page({
    title: `${cfg.siteName}: Cricket, Movies, Markets & Trending News`, description: intro, pathname: '/',
    body: `<section class="hero"><h1>${esc(cfg.siteName)}</h1><p>${esc(intro)}</p></section>${todayHome(days[0])}${posts.length ? posts.slice(0, 40).map(card).join('') : '<p>The first stories are being written. Check back this afternoon.</p>'}`,
    head: ld({ '@context': 'https://schema.org', '@type': 'WebSite', name: cfg.siteName, url: SITE + '/' })
  }));

  for (const c of cfg.categories) {
    const list = posts.filter(p => p.category === c.id);
    // A Hindi category gets a Hindi page (title, description, heading and lang), like its articles.
    emit(`${c.id}/index.html`, page({
      title: withSite(c.pageTitle || `${c.name} News Today, Explained`), description: c.pageDescription || `Latest ${c.name.toLowerCase()} stories from India and abroad, explained daily by ${cfg.siteName} with links to the original reports.`,
      pathname: `/${c.id}/`, lang: c.htmlLang || cfg.htmlLang,
      head: ld({ '@context': 'https://schema.org', '@type': 'CollectionPage', name: `${c.name} News`, url: `${SITE}/${c.id}/`, isPartOf: { '@type': 'WebSite', name: cfg.siteName, url: SITE + '/' },
        mainEntity: { '@type': 'ItemList', itemListElement: list.slice(0, 20).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + postPath(p), name: p.title })) } }) + crumbLd([['Home', '/'], [c.name]]),
      body: `<section class="hero"><h1>${esc(c.heading || c.name)}</h1>${c.pageDescription ? `<p>${esc(c.pageDescription)}</p>` : ''}</section>${list.length ? list.map(card).join('') : '<p>No stories here yet.</p>'}`
    }));
    list.forEach((p, i) => emit(`${p.category}/${p.slug}/index.html`, article(p, list.filter((_, j) => j !== i).slice(0, 4))));
  }

  if (days.length) {
    const d = days[0];
    const desc = `${hiDay(d.date)}: आज Google पर टॉप सर्च${d.searches?.[0] ? ` (${d.searches.slice(0, 3).map(x => x.query).join(', ')})` : ''}, Nifty-Sensex, सोना-चांदी, क्रिकेट स्कोर और ख़बरें।`.slice(0, 158);
    const head = ld({ '@context': 'https://schema.org', '@type': 'WebPage', name: 'आज का अपडेट', url: `${SITE}/aaj/`, inLanguage: 'hi-IN', dateModified: d.updatedAt,
      isPartOf: { '@type': 'WebSite', name: cfg.siteName, url: SITE + '/' } }) + crumbLd([['Home', '/'], ['आज का अपडेट']]);
    const md = days.find(x => x.metals);
    if (md) {
      const m = md.metals;
      emit('sona-chandi/index.html', page({ title: withSite(`सोना-चांदी भाव आज (${hiDate(m.date)}): गोल्ड, सिल्वर रेट`),
        description: `${hiDate(m.date)}: 24 कैरेट सोना ${rs(m.gold24.price)}, 22 कैरेट ${rs(m.gold22.price)} प्रति 10 ग्राम, चांदी ${rs(m.silver.price)} प्रति किलो। IBJA भाव, कल से बदलाव और पिछले दिनों के रेट।`.slice(0, 158),
        pathname: '/sona-chandi/', lang: 'hi-IN', body: metalsBody(m, d),
        head: ld({ '@context': 'https://schema.org', '@type': 'WebPage', name: 'आज का सोना-चांदी भाव', url: `${SITE}/sona-chandi/`, inLanguage: 'hi-IN', dateModified: md.updatedAt,
          isPartOf: { '@type': 'WebSite', name: cfg.siteName, url: SITE + '/' } }) + crumbLd([['Home', '/'], ['सोना-चांदी भाव']]) }));
    }
    emit('aaj/index.html', page({ title: `आज का अपडेट: टॉप सर्च, बाज़ार और ख़बरें | ${cfg.siteName}`, description: desc, pathname: '/aaj/', lang: 'hi-IN', head, body: todayBody(d, posts, days.slice(1)) }));
    // Earlier days stay readable for visitors but are kept out of search: the live page is /aaj/.
    for (const o of days.slice(1)) emit(`aaj/${o.date}/index.html`, page({ title: `अपडेट: ${hiDay(o.date)} | ${cfg.siteName}`, description: `${hiDay(o.date)} के टॉप सर्च, बाज़ार और ख़बरें।`, pathname: `/aaj/${o.date}/`, noindex: true, lang: 'hi-IN',
      body: todayBody(o, posts.filter(p => p.date <= o.date)).replace('<h1>आज का अपडेट:', '<p><a href="/aaj/"><b>← आज का ताज़ा अपडेट देखें</b></a></p><h1>अपडेट:') }));
  }
  // About, editorial policy, corrections, privacy, terms and contact (scripts/pages.mjs).
  const pubPages = publisherPages(cfg);
  for (const x of pubPages) emit(`${x.path.slice(1)}index.html`, page({ title: x.title, description: x.desc, pathname: x.path,
    head: ld({ '@context': 'https://schema.org', '@type': x.type, url: SITE + x.path, name: x.name, isPartOf: { '@type': 'WebSite', name: cfg.siteName, url: SITE + '/' },
      ...(x.type === 'AboutPage' ? { mainEntity: { '@type': 'NewsMediaOrganization', name: cfg.siteName, url: SITE + '/', founder: { '@type': 'Person', name: cfg.author, url: cfg.authorUrl }, publishingPrinciples: SITE + '/editorial-policy/', correctionsPolicy: SITE + '/corrections/' } } : {}) }) + crumbLd([['Home', '/'], [x.name]]),
    body: `<article class="post page">${x.body}</article>` }));
  emit('404.html', page({ title: `Page not found | ${cfg.siteName}`, description: 'This page does not exist.', pathname: '/404', noindex: true, body: `<section class="hero"><h1>Page not found</h1><p><a href="/">Go to the latest stories</a></p></section>` }));

  const urls = [['/', posts[0]?.publishedAt], ...(days.length ? [['/aaj/', days[0].updatedAt]] : []), ...(days.some(x => x.metals) ? [['/sona-chandi/', days.find(x => x.metals).updatedAt]] : []), ...cfg.categories.map(c => [`/${c.id}/`, posts.find(p => p.category === c.id)?.publishedAt]), ...pubPages.map(x => [x.path]), ...posts.map(p => [postPath(p), p.updatedAt || p.publishedAt])];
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
