// Publisher pages for news.amrishyadav.com: about, editorial policy, corrections, privacy, terms and contact.
// Written from what the code does (src/worker.js, scripts/generate.mjs, scripts/review.mjs, scripts/editorial.mjs).
// Update this file whenever that behaviour changes, for example when advertising is switched on.
export const PAGES_UPDATED = '28 December 2026';
const GOOGLE_PARTNER = 'https://policies.google.com/technologies/partner-sites';
const ext = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;

export function publisherPages(cfg) {
  const site = cfg.siteName, owner = `<a href="${cfg.authorUrl}">${cfg.author}</a>`;
  const reviewers = (cfg.editorial?.reviewers || []).map(r => r.name).join(', ') || cfg.author;
  const contact = `${cfg.authorUrl}/contact/`;
  const updated = `<p class="meta">Last updated: ${PAGES_UPDATED}</p>`;
  const ads = !!cfg.adsense?.client;
  const auto = (cfg.editorial?.mode || 'review') === 'auto';
  return [
    { path: '/about/', name: `About ${site}`, type: 'AboutPage', title: `About ${site}: Who Runs It and How It Works`,
      desc: auto ? `Who runs ${site}, how its daily explainers are researched with AI, checked against sources and corrected.` : `Who runs ${site}, how its daily explainers are researched with AI assistance, reviewed by a person and corrected.`,
      body: `<h1>About ${site}</h1>${updated}
<p>${site} is an independent news-explainer site run by ${owner}, a web developer based in India. It explains the day's most-followed stories in ${cfg.categories.map(c => c.name.toLowerCase()).join(', ')} in plain language, with links to the original reports. It is not a news agency and does not do on-the-ground reporting.</p>
${auto ? `<h2>How the articles are written and checked</h2>
<p>Articles are drafted with the help of AI from public reports by established news organisations and published automatically, without a person reading each one first. Publishing software only lets an article go live when every claim, number and quote matches a linked source and the story is reported by at least ${cfg.editorial?.minIndependentSources ?? 1} established publisher(s) (${cfg.editorial?.minIndependentSourcesEnhanced ?? 2} independent publishers for stock-market and sensitive stories, and for any allegation). ${cfg.author} oversees the site and handles corrections. Every article is labelled as AI-assisted and shows when it was published and last updated.</p>` : `<h2>Who writes and reviews the articles</h2>
<p>Articles are drafted with the help of AI from public reports by established news organisations. A draft is never published automatically: ${reviewers} reads it, checks its claims against the linked sources and approves or rejects it. Every article shows its author, its reviewer, when it was published and when it was last updated.</p>
<p>Articles published before human review began (December 2026) are labelled as such.</p>`}
<h2>How a story is chosen</h2>
<p>Topics come from what many outlets are reporting and what people in India are searching for. A topic is dropped when we cannot read enough reports: at least ${cfg.editorial?.minIndependentSources ?? 1} established publisher(s), or ${cfg.editorial?.minIndependentSourcesEnhanced ?? 2} publishers independent of each other for stock-market and sensitive stories.</p>
<p>Read the full <a href="/editorial-policy/">editorial policy</a>, how to <a href="/corrections/">request a correction</a>, the <a href="/privacy-policy/">privacy policy</a> and the <a href="/terms/">terms of use</a>. To reach us, use the <a href="/contact/">contact page</a>.</p>` },

    { path: '/editorial-policy/', name: 'Editorial policy', type: 'WebPage', title: `Editorial Policy and Use of AI | ${site}`,
      desc: `How ${site} uses AI, checks facts against independent sources, reviews sensitive stories and keeps articles original.`,
      body: `<h1>Editorial policy</h1>${updated}
${auto ? `<h2>How AI is used</h2>
<p>We use AI language models to research and draft articles. Articles are published automatically, without a person reviewing each one beforehand, but only after the publishing software checks them against the rules below. A draft that fails any check is rewritten or dropped. ${cfg.author} oversees the site, reviews correction requests and removes articles that turn out to be wrong.</p>` : `<h2>AI is an assistant, a person decides</h2>
<p>We use AI language models to help research and draft articles. They do not decide what is published. Each draft goes to a human reviewer, ${reviewers}, who approves the exact text. If the text changes after approval, it is not published until it is approved again. This is enforced by the publishing software, not only by habit.</p>`}
<h2>Sources</h2>
<ul><li>Every article links the reports it is based on; stock-market and sensitive stories need at least ${cfg.editorial?.minIndependentSourcesEnhanced ?? 2} independent publishers. Outlets owned by the same company count as one.</li>
<li>For each source we record its URL, publisher, author (where given), publication date and the passages we relied on. Sources are linked at the end of every article.</li>
<li>Aggregators and search pages are never counted as sources.</li></ul>
<h2>Checking claims</h2>
<ul><li>Names, dates, events, statistics, quotes, financial figures and allegations are each matched to a passage in a source before ${auto ? 'publication' : 'review'}.</li>
<li>Statistics, financial figures and allegations need support from two independent publishers.</li>
<li>Every number in an article must appear in a source. Quotes must be words a source reports.</li>
<li>When sources contradict each other, or an important claim cannot be confirmed, the story is not published.</li>
<li>Allegations are attributed to the person or authority making them and are never presented as fact.</li></ul>
<h2>${auto ? 'Stricter checks for sensitive stories' : 'Enhanced review'}</h2>
<p>Stock-market and other financial stories, and stories about politics, elections, courts, crime, deaths, religion, conflict and other sensitive subjects, get ${auto ? 'stricter checks: every claim needs two independent publishers.' : 'enhanced review: every claim needs two independent publishers, and the reviewer must confirm they checked each claim against its source before approving.'}</p>
<p>Stock-market articles explain what happened. They are not investment advice and never recommend buying or selling.</p>
<h2>Originality</h2>
<p>We write in our own words. Drafts that copy sentences from a source, or largely repeat an article we already published, are rejected automatically. Each article must add something of its own: context, a comparison or what the news means for readers in India. We do not add filler to reach a word count.</p>
<h2>Headlines and images</h2>
<p>Headlines must be accurate and not exaggerate. Photos come from Wikimedia Commons with their licence and credit shown, or are generic category images.</p>
<h2>Corrections and updates</h2>
<p>We correct errors promptly. See the <a href="/corrections/">corrections policy</a>. An article's "last updated" date changes when its content changes.</p>
${ads ? '<h2>Advertising</h2><p>Ads are placed by Google automatically. Advertisers have no say in what we write.</p>' : '<h2>Independence</h2><p>No advertiser, company or political group pays for or influences our coverage.</p>'}` },

    { path: '/corrections/', name: 'Corrections', type: 'WebPage', title: `Corrections Policy and How to Report an Error | ${site}`,
      desc: `How to report a mistake in a ${site} article and how corrections are reviewed, made and shown.`,
      body: `<h1>Corrections</h1>${updated}
<p>If you think an article on ${site} is wrong, please tell us. We read every request.</p>
<h2>How to request a correction</h2>
<ol><li>Open the <a href="${cfg.authorUrl}/#project-enquiry">contact form</a> and choose “Other / Not sure”.</li>
<li>Start your message with <strong>Correction:</strong>, then give the article's link, what is wrong and, if you can, a source that shows the correct information.</li></ol>
<h2>What happens next</h2>
<p>${auto ? cfg.author : 'The reviewer'} checks the request against the sources, usually within two working days. If we got something wrong, we fix the article, update its "last updated" date and add a note at the end saying what changed. If a serious error cannot be fixed, we remove the article. If we believe the article is correct, we reply to explain why.</p>
<p>We do not change articles because someone dislikes accurate reporting, and we do not accept payment to change or remove articles.</p>` },

    { path: '/privacy-policy/', name: 'Privacy Policy', type: 'WebPage', title: `Privacy Policy | ${site}`,
      desc: `What ${site} collects when you visit, the visitor-count cookie, server logs, third parties, retention and your choices.`,
      body: `<h1>Privacy Policy</h1>${updated}
<p>This policy covers ${site} at news.amrishyadav.com, run by ${owner}. Contact us through the <a href="/contact/">contact page</a>.</p>
<h2>Visitor-count cookie</h2>
<p>We set one first-party cookie named <code>ad_seen</code>. It stores only the date of your last visit (India time), so that you are counted once per day in the visitor numbers shown at the bottom of each page. It lasts one year, is sent only to news.amrishyadav.com over HTTPS and cannot be read by scripts on the page. The name is short for “already seen”; it is not an advertising cookie. Known bots and link previews are not counted and get no cookie.</p>
<p>The count itself is two totals (visitors and page views) and a daily count, stored on Cloudflare. It does not contain IP addresses, names or the pages you read.</p>
<h2>Server logs and hosting</h2>
<p>The site is hosted on ${ext('https://www.cloudflare.com/privacypolicy/', 'Cloudflare')}. Like any web host, Cloudflare processes technical details of each request — IP address, browser type, the page requested and the time — to deliver the page and protect the site from abuse. Our code uses your IP address and browser details only at the moment of the request, to tell people from bots; we do not store them. Cloudflare's own retention is set out in its privacy policy.</p>
<h2>Analytics</h2>
<p>We do not use Google Analytics or any other analytics script. We use Google Search Console, which tells us how often our pages appear and are clicked in Google Search; it gives us totals, not data about individual visitors.</p>
<h2>Messages you send us</h2>
<p>Correction requests and other messages go through the contact form at amrishyadav.com and are covered by the ${ext(`${cfg.authorUrl}/privacy-policy/`, 'amrishyadav.com privacy policy')}. We use them only to reply and to fix articles.</p>
<h2>Links and images</h2>
<p>Articles link to other news sites and to WhatsApp for sharing. Those sites have their own privacy policies and apply them when you visit them. Photos are served from our own domain, so viewing them does not contact Wikimedia.</p>
<h2>Advertising</h2>
${ads ? `<p>We show ads served by Google AdSense.</p>` : `<p>The site does not show ads at the moment. If we start, we plan to use Google AdSense and will update this section first.</p>`}
<p>When ads are shown, third-party vendors, including Google, use cookies to serve ads based on a user's prior visits to this website or other websites. Google's use of advertising cookies enables it and its partners to serve ads to you based on your visit to this site and/or other sites on the internet. Google and its partners may use cookies, web beacons, IP addresses and similar identifiers for this. Learn ${ext(GOOGLE_PARTNER, 'how Google uses information from sites or apps that use its services')}. You can opt out of personalised advertising in ${ext('https://adssettings.google.com/', 'Google Ads Settings')} or at ${ext('https://www.aboutads.info/choices/', 'aboutads.info')}. Visitors in the European Economic Area, the UK and Switzerland will be asked for consent through a Google-certified consent message before personalised ads are shown.</p>
<h2>Retention</h2>
<p>The visitor cookie expires after one year; you can delete it any time in your browser. The visitor totals are kept for as long as the site runs. Messages are kept as described in the amrishyadav.com privacy policy.</p>
<h2>Your choices and rights</h2>
<p>You can block or delete cookies in your browser; the site works without them, and you may simply be counted again. You can ask what information we hold about you, or ask us to correct or delete it, through the <a href="/contact/">contact page</a>. These rights include those under India's Digital Personal Data Protection Act, 2023, and, where it applies, the GDPR.</p>
<h2>Children</h2><p>The site is meant for a general adult audience and does not knowingly collect information from children.</p>
<h2>Changes</h2><p>We update this page when the site's behaviour changes and show the date at the top.</p>` },

    { path: '/terms/', name: 'Terms of use', type: 'WebPage', title: `Terms of Use | ${site}`,
      desc: `The terms for using ${site}: what the articles are for, no investment advice, copyright, external links and liability.`,
      body: `<h1>Terms of use</h1>${updated}
<p>By using ${site} you agree to these terms. If you do not agree, please do not use the site.</p>
<h2>What the articles are</h2>
<p>Articles explain news reported by other publishers, with links to those reports. We check them carefully, but news changes quickly and mistakes can happen. Check the original sources before relying on an article for an important decision, and <a href="/corrections/">tell us</a> if you find an error.</p>
<h2>Not financial or professional advice</h2>
<p>Stock-market and other financial articles are for information only. They are not investment, legal, tax or other professional advice, and nothing on the site recommends buying or selling any security. Gold and silver rates are taken from IBJA and may differ from the price at your jeweller.</p>
<h2>Copyright</h2>
<p>The text of our articles is ours. You may share links and short quotations with a link back. Do not republish whole articles. Photos belong to their creators and are used under the licences shown in their captions. Content quoted from other publishers belongs to them.</p>
<h2>External links</h2>
<p>We link to other websites for sources and sharing. We are not responsible for their content or their privacy practices.</p>
<h2>Liability</h2>
<p>The site is provided as it is. To the extent the law allows, ${cfg.author} is not liable for losses arising from use of the site or reliance on its content.</p>
<h2>Governing law</h2><p>These terms are governed by the laws of India.</p>
<h2>Changes</h2><p>We may update these terms; the date at the top shows the latest version.</p>` },

    { path: '/contact/', name: 'Contact', type: 'ContactPage', title: `Contact ${site}`,
      desc: `How to contact ${site} for corrections, privacy requests and other questions.`,
      body: `<h1>Contact</h1>
<p>${site} is run by ${owner}. Messages are read by ${auto ? cfg.author : 'the person who reviews the articles'}.</p>
<ul><li><strong>Corrections:</strong> use the <a href="${cfg.authorUrl}/#project-enquiry">contact form</a>, choose “Other / Not sure” and start with <strong>Correction:</strong> and the article's link. See the <a href="/corrections/">corrections policy</a>.</li>
<li><strong>Privacy requests:</strong> use the same form and start with <strong>Privacy:</strong>. See the <a href="/privacy-policy/">privacy policy</a>.</li>
<li><strong>Anything else:</strong> see the ${ext(contact, 'contact page on amrishyadav.com')}.</li></ul>` }
  ];
}
