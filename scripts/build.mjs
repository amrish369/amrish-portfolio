// node scripts/build.mjs          — writes the project tiles into index.html, the /projects/ and /services/ pages and sitemap.xml
// node scripts/build.mjs --check  — fails if any of those files is out of date (used in CI)
// Search engines and AI assistants read the HTML before JavaScript runs, so everything important must be in these files.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import vm from 'node:vm';
import { POLICIES } from './policies.mjs';

const SITE = 'https://amrishyadav.com';
const CHECK = process.argv.includes('--check');
const today = new Date().toISOString().slice(0, 10);
const ctx = { URL }; vm.runInNewContext(readFileSync('public/assets/projects-data.js', 'utf8'), ctx);
const { P, tileHTML, hasPage, esc } = ctx.SITE_PROJECTS;
const byId = Object.fromEntries(P.map(p => [p.id, p]));

/* ---------- Services (wording from the home page; add only facts you can stand behind) ---------- */
const SERVICES = [
  { slug: 'website-development', name: 'Website Development', title: 'Website Development Services in India',
    hi: 'बिज़नेस वेबसाइट, पोर्टफोलियो और लैंडिंग पेज।',
    lead: 'Business websites, portfolios, landing pages and responsive redesigns for businesses and individuals in India and worldwide.',
    desc: 'Business websites, portfolios, landing pages and responsive redesigns by Amrish Yadav, a freelance web developer in India.',
    items: ['Business websites', 'Portfolios', 'Landing pages', 'Responsive redesigns of existing websites'],
    projects: ['spendone', 'moviel', 'resume'], insight: ['small-business-website-checklist-2027', 'Small-business website checklist for 2027'] },
  { slug: 'pdf-document-solutions', name: 'PDF & Document Solutions', title: 'PDF & Document Solutions',
    hi: 'PDF कंप्रेशन, कन्वर्ज़न और डॉक्यूमेंट टूल्स।',
    lead: 'PDF compression, conversion, document utilities and custom document workflows.',
    items: ['PDF compression', 'PDF and image conversion', 'Document utilities such as merging, splitting and OCR', 'Custom document workflows'],
    projects: ['compress', 'fixpdf'], insight: ['pdf-compression-without-quality-loss', 'How to reduce PDF size while keeping documents readable'] },
  { slug: 'ai-workflow-automation', name: 'AI & Workflow Automation', title: 'AI & Workflow Automation, Telegram Bots and Integrations', seo: 'AI Automation & Telegram Bot Development',
    hi: 'Telegram बॉट, AI इंटीग्रेशन और ऑटोमेशन।',
    lead: 'Telegram bots, AI integrations, APIs and automation of repetitive tasks.',
    items: ['Telegram bots', 'AI integrations', 'API integrations', 'Automation of repetitive tasks'],
    projects: ['cineradar', 'jarvis', 'voicelink'], insight: ['workflow-automation-for-small-business', 'Where small businesses should start with workflow automation'] },
  { slug: 'custom-web-applications', name: 'Custom Web Applications', title: 'Custom Web Application Development',
    hi: 'कस्टम वेब ऐप, डैशबोर्ड और बिज़नेस टूल्स।',
    lead: 'Dashboards, database-connected tools and focused SaaS prototypes.',
    items: ['Dashboards', 'Database-connected tools', 'Focused SaaS prototypes'],
    projects: ['spendone', 'cineradar', 'bca'], insight: null }
];
const STEPS = [['Product interfaces', 'Responsive web experiences with clear user flows.'], ['Backend & data', 'Database-backed features, APIs and search workflows.'],
  ['Automation systems', 'Telegram bots, integrations and AI-assisted workflows.'], ['Deploy & improve', 'Cloud hosting, iteration, usability and product polish.']];
const BUDGETS = ['Under ₹5,000 / Under $75', '₹5,000–₹10,000 / $75–$120', '₹10,000–₹25,000 / $120–$300', 'Above ₹25,000 / Above $300', 'Custom quote'];
// Search titles for case-study pages: what someone would type to find the project
const PAGE_TITLES = { compress: 'CompressDocument: PDF & Image Compression', cineradar: 'CineRadar: Telegram Movie Bot & Search Index',
  jarvis: 'Jarvis AI: Hindi & English Android Assistant', spendone: 'SpendOne: Personal Finance & Expense Tracker',
  moviel: 'Movie Search App: Trending Movies & Details', fixpdf: 'Fix PDF: Online PDF Utility' };
// Longer case-study sections, written only from the live sites and project READMEs (checked 24 Dec 2026)
const DETAILS = {
  compress: [
    ['What the site offers', 'CompressDocument lists more than 21 free tools for PDFs, images and documents. They run in the browser, so files are processed on the visitor’s device instead of being uploaded, and the free tools need no registration.'],
    ['Main tools', ['Compress PDF to 200 KB for online government and SSC application portals', 'Image compression with adjustable levels', 'OCR converter that turns images, scans and PDFs into editable, searchable text', 'HEIC to JPG for iPhone photos', 'Aadhaar and PAN card cropping, passport photos and signature resizing', 'Merge, split, rotate, protect and unlock PDF', 'JPG to PDF, Word to PDF, PDF to image, and image to Word or Excel', 'QR code generator and a resume / bio-data maker']],
    ['Who it helps', 'Students and job applicants who must upload documents within strict size limits, and anyone who needs a smaller PDF for an email attachment. Tool pages include step-by-step instructions and fixes for common problems, and the site has an AI assistant for questions about the tools.']
  ],
  cineradar: [
    ['What it is', 'CineRadar is a TypeScript Telegram movie bot and media search engine, public on Telegram as @Cinedbot. It indexes movie and web-series files posted to a Telegram storage channel, matches them with TMDB metadata and lets users search the catalog from Telegram.'],
    ['Features', ['Search by title with alias and fuzzy matching, plus filter buttons for year, language and quality', 'Automatic indexing of new channel posts, verified against TMDB, with duplicate detection', 'Web-series support: season and episode tags, grouped results and missing-episode detection', 'Lists of new and upcoming Indian releases, mood search and a random pick', 'Title requests that are answered automatically when a matching file is indexed', 'A Telegram Mini App and a public web library']],
    ['How it is built', 'One Cloudflare Worker runs the Telegram webhooks (built on grammY), the public pages and an admin dashboard built with TanStack Start and React. Data lives in Supabase (PostgreSQL), and searches use an indexed database query instead of loading the whole catalog. The bot also powers the Play buttons in my Movie Search App.']
  ],
  jarvis: [
    ['What it does', 'Jarvis AI is a native Kotlin Android app that takes a spoken request in Hindi or English, plans the steps with an AI model on a server and carries them out on the phone through Android’s Accessibility service. It answers back with Android text-to-speech.'],
    ['Actions it can take', ['Open an installed app by name', 'Open a website over HTTPS', 'Tap a visible button by its text, or tap a point on the screen', 'Type into the selected text field', 'Go Home or Back, open Recents, notifications or quick settings', 'Open the phone dialer without placing a call']],
    ['Safety boundaries', 'The user must turn on the Accessibility service themselves and grant microphone access. The AI’s answer is checked against a fixed list of allowed actions, the AI key stays on the server instead of in the app, and the app does not bypass the lock screen, run shell commands or open a conservative list of banking and payment apps.']
  ],
  spendone: [
    ['Who it is for', 'SpendOne is an all-in-one expense manager for shop owners and field teams. It works on phone and desktop, and each account’s data stays private to that account.'],
    ['Features', ['Expense and income tracking with custom categories', 'Staff attendance: Present, Traveling or Absent, with daily allowance (DA) added automatically', 'Work calendar for working days and holidays, with automatic salary calculation', 'Khatabook customer ledgers with balances and WhatsApp reminders', 'Daily notes with work-session start and close times', 'Excel export by month, date range or category']],
    ['How it works', 'The owner creates an account, adds staff with their DA and salary and marks attendance each day. The app then calculates payable salary and creates the matching expense records.']
  ],
  moviel: [
    ['What visitors see', 'Moviel opens on a “For You” feed that is refreshed daily. Each card shows the poster, release year, language, rating and a short synopsis, with many Hindi and South Indian titles. Its Play buttons open the matching title in my CineRadar Telegram bot.'],
    ['Features', ['Movie search, browsing and detail pages', 'Actor spotlight pages with cast information', 'Trailers, movie songs and reviews', 'Today’s releases, a monthly release calendar and OTT releases this week', 'Infinite feed with filters and recommendation sections', 'Sign-in, a user dashboard and watchlist']],
    ['How it is built', 'React 18, TypeScript and Vite, styled with Tailwind CSS and shadcn/ui, with TanStack React Query for data and Supabase as the backend. It is hosted on Vercel.']
  ],
  fixpdf: [
    ['What it does', 'Fix PDF is a browser-based editor for the text already inside a PDF or a JPG/PNG image. You open the file, tap a piece of text, change it and download the result. The file stays on your device and is not uploaded.'],
    ['Editor features', ['Click or tap existing text to edit it in place', 'Keeps the original position, size, colour and weight where the PDF allows', 'Page thumbnails and zoom', 'Add new text and change text properties', 'Undo and redo', 'Find and replace', 'OCR for scanned pages that have no text layer']],
    ['How it is built', 'React and TypeScript with Tailwind CSS. PDF.js renders the pages and reads the text, and pdf-lib writes the edited PDF. Because PDF text does not reflow like a word processor, an edit covers the original words and redraws the new text at the same place; if a PDF embeds only part of a font, a close fallback font is used.']
  ]
};
const block = ([h, b]) => `<h2>${esc(h)}</h2>${Array.isArray(b) ? `<ul>${b.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : `<p>${esc(b)}</p>`}`;
const serviceFor = id => SERVICES.find(s => s.projects.includes(id));

/* ---------- Page shell (same look as /insights/) ---------- */
const PERSON = { '@type': 'Person', name: 'Amrish Yadav', url: SITE + '/' };
const crumbs = list => ({ '@type': 'BreadcrumbList', itemListElement: list.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + path })) });
const CSS = 'body{margin:0;background:#f5f5f7;color:#1d1d1f;font:17px/1.7 system-ui,sans-serif}.wrap{max-width:850px;margin:auto;padding:48px 22px}a{color:#06c}h1{font-size:clamp(36px,7vw,58px);line-height:1.08;letter-spacing:-.05em;margin:.2em 0}.lead{font-size:21px;color:#60636b}.grid{display:grid;gap:16px;margin-top:30px}article{background:white;border:1px solid #e5e5eb;border-radius:20px;padding:24px}article h2{margin-top:0;font-size:24px}h2{letter-spacing:-.02em}small,.tag{color:#70737b;font-size:13px}.shot{width:100%;height:auto;border-radius:16px;border:1px solid #e5e5eb;margin:18px 0}.btns{display:flex;flex-wrap:wrap;gap:10px;margin:22px 0}.btn{display:inline-block;padding:10px 18px;border-radius:999px;background:#0071e3;color:#fff;text-decoration:none}.btn.ghost{background:#fff;color:#06c;border:1px solid #d2d2d7}nav.crumbs{font-size:14px;color:#70737b}footer{margin-top:50px;color:#777;font-size:13px}footer a{color:inherit}';
const page = ({ path, title, desc, image, ld, body }) => {
  const img = image ? SITE + image.src : SITE + '/og-image.jpg', w = image ? image.w : 1200, h = image ? image.h : 630;
  return `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}"><link rel="canonical" href="${SITE}${path}"><meta name="robots" content="index,follow,max-image-preview:large"><link rel="icon" href="/favicon.png">
<meta property="og:type" content="website"><meta property="og:site_name" content="Amrish Yadav"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${SITE}${path}">
<meta property="og:image" content="${img}"><meta property="og:image:width" content="${w}"><meta property="og:image:height" content="${h}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${img}">
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': ld }).replace(/</g, '\\u003c')}</script>
<style>${CSS}</style></head><body><main class="wrap">${body}
<footer><a href="/">Home</a> · <a href="/services/">Services</a> · <a href="/projects/">Projects</a> · <a href="/insights/">Insights</a> · <a href="/#project-enquiry">Start a project</a><br><a href="/contact/">Contact</a> · <a href="/privacy-policy/">Privacy Policy</a> · <a href="/terms/">Terms</a> · <a href="https://news.amrishyadav.com/">Amrish Daily</a><br>© ${today.slice(0, 4)} Amrish Yadav</footer></main></body></html>
`;
};
const ext = ([t, u], i) => `<a class="btn${i ? ' ghost' : ''}" href="${esc(u)}" target="_blank" rel="noreferrer">${esc(t)} ↗</a>`;
const shotOf = p => p.shot ? { src: p.shot, w: 1000, h: 625 } : null;
const card = p => `<article><span class="tag">${esc(p.tag)}</span><h2>${hasPage(p) ? `<a href="/projects/${p.id}/">${esc(p.title)}</a>` : esc(p.title)}</h2><p>${esc(p.text)}</p>${hasPage(p) ? `<a href="/projects/${p.id}/">Read the case study →</a>` : p.links.map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noreferrer">${esc(t)} ↗</a>`).join(' · ')}</article>`;

const files = {};

/* /projects/<id>/ */
for (const p of P.filter(hasPage)) {
  const path = `/projects/${p.id}/`, s = serviceFor(p.id);
  const live = p.links.find(([, u]) => !u.includes('github.com'));
  files[`public${path}index.html`] = page({ path, title: `${PAGE_TITLES[p.id] || p.title} | Amrish Yadav`, desc: `${p.text} Built by Amrish Yadav.`, image: shotOf(p),
    ld: [{ '@type': 'CreativeWork', name: p.title, description: p.text, url: SITE + path, author: PERSON, creator: PERSON, ...(p.shot ? { image: SITE + p.shot } : {}), sameAs: p.links.map(l => l[1]) },
      crumbs([['Home', '/'], ['Projects', '/projects/'], [p.title, path]])],
    body: `<nav class="crumbs"><a href="/">Amrish Yadav</a> › <a href="/projects/">Projects</a> › ${esc(p.title)}</nav>
<span class="tag">${esc(p.tag)}</span><h1>${esc(p.title)}</h1><p class="lead">${esc(p.text)}</p>
${p.shot ? `<img class="shot" src="${p.shot}" alt="${esc(p.title)} — screenshot${live ? ' of ' + esc(new URL(live[1]).host.replace(/^www\./, '')) : ''}" width="1000" height="625">` : ''}
<div class="grid">${p.facts.map(([k, v]) => `<article><h2>${esc(k)}</h2><p>${esc(v)}</p></article>`).join('')}</div>
${(DETAILS[p.id] || []).map(block).join('\n')}
<div class="btns">${p.links.map(ext).join('')}</div>
${s ? `<p>This project is part of my <a href="/services/${s.slug}/">${esc(s.name)}</a> work. Need something similar? <a href="/#project-enquiry">Tell me about your project</a>.</p>` : `<p>Need something similar? <a href="/#project-enquiry">Tell me about your project</a>.</p>`}
<p><a href="/projects/">← All projects</a></p>` });
}

/* /privacy-policy/, /terms/, /contact/ */
for (const x of POLICIES) files[`public${x.path}index.html`] = page({ path: x.path, title: x.title, desc: x.desc,
  ld: [{ '@type': x.path === '/contact/' ? 'ContactPage' : 'WebPage', name: x.name, url: SITE + x.path, author: PERSON }, crumbs([['Home', '/'], [x.name, x.path]])],
  body: `<nav class="crumbs"><a href="/">Amrish Yadav</a> › ${esc(x.name)}</nav>\n${x.body}` });

/* /projects/ */
files['public/projects/index.html'] = page({ path: '/projects/', title: 'Projects: Web Apps, PDF Tools & AI Automation | Amrish Yadav',
  desc: 'Web apps, PDF and document tools, Telegram automation and AI projects built by Amrish Yadav, with live links and source code.',
  ld: [{ '@type': 'CollectionPage', name: 'Projects by Amrish Yadav', url: SITE + '/projects/', author: PERSON,
    hasPart: P.map(p => ({ '@type': 'CreativeWork', name: p.title, url: hasPage(p) ? `${SITE}/projects/${p.id}/` : p.links[0][1] })) }, crumbs([['Home', '/'], ['Projects', '/projects/']])],
  body: `<nav class="crumbs"><a href="/">Amrish Yadav</a> › Projects</nav><h1>Projects</h1>
<p class="lead">Products, experiments and learning projects — each designed to solve a real problem.</p>
<p>Web apps, PDF and document tools, Telegram automation and AI experiments. Open a case study for the problem, the approach and live links, or browse the source on <a href="https://github.com/amrish369" target="_blank" rel="noreferrer">GitHub</a>.</p>
<div class="grid">${P.map(card).join('')}</div>` });

/* /services/<slug>/ */
for (const s of SERVICES) {
  const path = `/services/${s.slug}/`, rel = s.projects.map(id => byId[id]).filter(Boolean);
  files[`public${path}index.html`] = page({ path, title: `${s.seo || s.title} | Amrish Yadav`, desc: s.desc || `${s.lead} Freelance work by Amrish Yadav, India-based web developer.`,
    ld: [{ '@type': 'Service', name: s.name, serviceType: s.name, description: s.lead, url: SITE + path, provider: PERSON, areaServed: 'India and worldwide' },
      crumbs([['Home', '/'], ['Services', '/services/'], [s.name, path]])],
    body: `<nav class="crumbs"><a href="/">Amrish Yadav</a> › <a href="/services/">Services</a> › ${esc(s.name)}</nav>
<h1>${esc(s.title)}</h1><p class="lead">${esc(s.lead)}</p><p>${esc(s.hi)}</p>
<div class="btns"><a class="btn" href="/#project-enquiry">Start a project</a><a class="btn ghost" href="/projects/">See my projects</a></div>
<h2>What I can build for you</h2><ul>${s.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>
<h2>Related projects</h2><div class="grid">${rel.map(card).join('')}</div>
<h2>How I work</h2><ol>${STEPS.map(([t, d]) => `<li><b>${esc(t)}</b> — ${esc(d)}</li>`).join('')}</ol>
<h2>Budget</h2><p>Share your requirements through the <a href="/#project-enquiry">enquiry form</a> and I’ll prepare a suitable quote. The form offers these ranges:</p><ul>${BUDGETS.map(b => `<li>${esc(b)}</li>`).join('')}</ul>
${s.insight ? `<h2>Related guide</h2><p><a href="/insights/${s.insight[0]}/">${esc(s.insight[1])}</a></p>` : ''}
<p>Other services: ${SERVICES.filter(o => o !== s).map(o => `<a href="/services/${o.slug}/">${esc(o.name)}</a>`).join(' · ')}</p>` });
}

/* /services/ */
files['public/services/index.html'] = page({ path: '/services/', title: 'Web Development & Automation Services | Amrish Yadav',
  desc: 'Website development, PDF and document solutions, AI and workflow automation and custom web applications for clients in India and worldwide.',
  ld: [{ '@type': 'CollectionPage', name: 'Services by Amrish Yadav', url: SITE + '/services/', provider: PERSON }, crumbs([['Home', '/'], ['Services', '/services/']])],
  body: `<nav class="crumbs"><a href="/">Amrish Yadav</a> › Services</nav><h1>What I can build for you</h1>
<p class="lead">Practical digital solutions for businesses and individuals in India and worldwide.</p><p>भारत और दुनिया भर के क्लाइंट्स के लिए डिजिटल समाधान।</p>
<p>I’m Amrish Yadav, an India-based developer. I build websites, document tools, Telegram bots and custom web apps, and every service below links to real projects you can open.</p>
<div class="grid">${SERVICES.map(s => `<article><h2><a href="/services/${s.slug}/">${esc(s.name)}</a></h2><p>${esc(s.lead)}</p><p>${esc(s.hi)}</p><ul>${s.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul><p><small>Related work: ${s.projects.map(id => byId[id]).filter(Boolean).map(p => hasPage(p) ? `<a href="/projects/${p.id}/">${esc(p.title)}</a>` : esc(p.title)).join(' · ')}</small></p></article>`).join('')}</div>
<h2>How I work</h2><ol>${STEPS.map(([t, d]) => `<li><b>${esc(t)}</b> — ${esc(d)}</li>`).join('')}</ol>
<h2>Budget</h2><p>Tell me what you need through the <a href="/#project-enquiry">enquiry form</a> and I’ll prepare a quote. The form offers ranges from ${esc(BUDGETS[0])} to ${esc(BUDGETS[3])}, or a custom quote.</p>
<div class="btns"><a class="btn" href="/#project-enquiry">Start a project</a></div>` });

/* home page: tiles and case-study links */
const between = (src, name, inner) => src.replace(new RegExp(`<!-- ${name}:start -->[\\s\\S]*?<!-- ${name}:end -->`), `<!-- ${name}:start -->${inner}<!-- ${name}:end -->`);
let home = readFileSync('public/index.html', 'utf8');
home = between(home, 'tiles', P.map(tileHTML).join('') + '\n    ');
home = between(home, 'casestudies', `<nav class="cases reveal" aria-label="Project case studies"><b>Case studies</b>${P.filter(hasPage).map(p => `<a href="/projects/${p.id}/">${esc(p.title)}</a>`).join('')}<a href="/projects/">All projects →</a></nav>`);
files['public/index.html'] = home;

/* sitemap: lastmod moves only when a page's file changes */
const old = existsSync('public/sitemap.xml') ? readFileSync('public/sitemap.xml', 'utf8') : '';
const oldMod = Object.fromEntries([...old.matchAll(/<loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)].map(m => [m[1], m[2]]));
const urls = ['/', '/services/', ...SERVICES.map(s => `/services/${s.slug}/`), '/projects/', ...P.filter(hasPage).map(p => `/projects/${p.id}/`),
  '/insights/', '/insights/small-business-website-checklist-2027/', '/insights/pdf-compression-without-quality-loss/', '/insights/workflow-automation-for-small-business/', ...POLICIES.map(x => x.path)];
const fileOf = u => `public${u}index.html`;
const changed = f => !existsSync(f) || (files[f] !== undefined && readFileSync(f, 'utf8') !== files[f]);
files['public/sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => {
  const loc = SITE + u, mod = changed(fileOf(u)) || !oldMod[loc] ? today : oldMod[loc];
  return `  <url><loc>${loc}</loc><lastmod>${mod}</lastmod></url>`; }).join('\n')}\n</urlset>\n`;

let stale = [];
for (const [f, body] of Object.entries(files)) {
  const cur = existsSync(f) ? readFileSync(f, 'utf8') : null;
  if (cur === body) continue;
  if (CHECK) { if (f !== 'public/sitemap.xml') stale.push(f); continue; }
  mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, body); console.log('wrote', f);
}
if (CHECK && stale.length) { console.error('Out of date — run `node scripts/build.mjs` and commit:\n  ' + stale.join('\n  ')); process.exit(1); }
if (CHECK) console.log('generated pages are up to date');
