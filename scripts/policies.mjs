// Privacy, terms and contact pages for amrishyadav.com. Written from what the code actually does
// (checked in src/worker.js, public/assets/main.js and public/index.html). Update this file whenever
// that behaviour changes, for example when advertising is turned on.
export const POLICY_UPDATED = '28 December 2026';
const GOOGLE_PARTNER = 'https://policies.google.com/technologies/partner-sites';
const ext = (u, t) => `<a href="${u}" target="_blank" rel="noreferrer">${t} ↗</a>`;
const SOCIAL = [['LinkedIn', 'https://www.linkedin.com/in/amrish-yadav-673b963b5/'], ['X', 'https://x.com/amrishy369'], ['Instagram', 'https://www.instagram.com/amrish.369/'], ['GitHub', 'https://github.com/amrish369']];

export const POLICIES = [
  { path: '/privacy-policy/', name: 'Privacy Policy', title: 'Privacy Policy | Amrish Yadav',
    desc: 'What amrishyadav.com collects, why, how long it is kept, which services handle it and how to ask for your data to be deleted.',
    body: `<h1>Privacy Policy</h1><p class="lead">What this website collects, why, and what you can ask me to do with it.</p>
<p><small>Last updated: ${POLICY_UPDATED}</small></p>
<h2>Who runs this site</h2><p>amrishyadav.com is the personal portfolio of Amrish Yadav, an independent developer based in India. For any privacy question or request, use the options on the <a href="/contact/">contact page</a>.</p>
<h2>Project enquiries</h2><p>When you send the project enquiry form, I receive your name, email address, where you are based (India or international), the service and budget you picked and your project details. The form is delivered to my inbox as an email through <a href="https://resend.com/legal/privacy-policy" target="_blank" rel="noreferrer">Resend</a>, an email delivery service. The website does not save enquiries in a database.</p>
<p>I use this information only to reply to you and to prepare a quote. I keep enquiry emails in my mailbox for as long as they are useful for our conversation and my business records, and I delete them earlier if you ask. I do not sell enquiry details or add you to a mailing list.</p>
<h2>Spam and abuse protection</h2><p>The enquiry form has a hidden field that catches automated spam and only accepts requests sent from this website. To stop the same sender flooding the form, the server uses your IP address briefly to count recent submissions. That count is held in memory by the hosting provider for a short time and is not saved by me.</p>
<h2>Server logs and hosting</h2><p>The site is hosted on <a href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noreferrer">Cloudflare</a>. Like any web host, Cloudflare processes technical details of each request, such as IP address, browser type, the page requested and the time, to deliver the page and protect the site from attacks. I do not run separate analytics or tracking on this site.</p>
<h2>Cookies and browser storage</h2><p>This site does not set cookies. If you switch between light and dark mode, your choice is saved in your browser’s local storage under the name <code>theme</code>. It stays on your device, is never sent to me, and you can clear it in your browser settings.</p>
<h2>Content loaded from other services</h2><ul><li>My profile photo and the public repository and follower counts on the homepage are loaded from GitHub (<code>avatars.githubusercontent.com</code> and <code>api.github.com</code>), so GitHub receives your IP address and browser details when you open the homepage. See the ${ext('https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement', 'GitHub Privacy Statement')}.</li>
<li>The “Latest from Amrish Daily” section is fetched on the server from news.amrishyadav.com, so your browser does not contact that site until you open a link.</li>
<li>Links to LinkedIn, X, Instagram, GitHub and project sites open other websites with their own privacy policies.</li></ul>
<h2>Advertising</h2><p>This site does not currently show advertisements. If I add Google AdSense in future, this section will be updated before ads appear. In that case third-party vendors, including Google, may use cookies, web beacons, IP addresses and similar identifiers to serve and measure ads based on your visits to this and other websites. You can read ${ext(GOOGLE_PARTNER, 'how Google uses information from sites or apps that use its services')}, turn off personalised ads in ${ext('https://adssettings.google.com/', 'Google Ads Settings')}, and opt out of some third-party vendors at ${ext('https://www.aboutads.info/choices/', 'aboutads.info')}.</p>
<h2>Children</h2><p>This site is meant for businesses and adults looking for development work. It is not directed at children, and I do not knowingly collect information from children.</p>
<h2>Your choices and rights</h2><p>You can ask me to tell you what enquiry information I hold about you, to correct it, or to delete it. Send the request through the <a href="/contact/">contact page</a>, for example by choosing “Other / Not sure” in the enquiry form and writing “Privacy request”. I will reply within 30 days.</p>
<h2>Changes</h2><p>If what the site collects changes, I will update this page and the date at the top.</p>` },
  { path: '/terms/', name: 'Terms of Use', title: 'Terms of Use | Amrish Yadav',
    desc: 'The terms for using amrishyadav.com, its guides and project information, and what an enquiry does and does not commit you to.',
    body: `<h1>Terms of Use</h1><p class="lead">The plain-language rules for using this website.</p>
<p><small>Last updated: ${POLICY_UPDATED}</small></p>
<h2>Using this site</h2><p>You may read, share and link to the pages on amrishyadav.com. Please do not try to disrupt the site, send automated or bulk enquiries, or use the enquiry form for spam or unlawful content.</p>
<h2>Content and ownership</h2><p>The text, design and screenshots on this site belong to Amrish Yadav unless stated otherwise. Project names, logos and trademarks belong to their owners. You may quote short parts with a link back. Source code published on GitHub is covered by the licence in each repository.</p>
<h2>Guides and information</h2><p>The insights and case studies describe my own work and testing. They are general information, not legal, financial or professional advice for your situation, and results can differ. I try to keep them accurate and correct mistakes when I find them.</p>
<h2>Project enquiries</h2><p>Sending an enquiry does not create a contract or an obligation for either of us. Any paid work starts only after we agree the scope, price and timeline in writing.</p>
<h2>Links to other websites</h2><p>Links to project sites, GitHub, social networks and Amrish Daily lead to websites with their own terms. I am not responsible for content on sites I do not control.</p>
<h2>No warranty</h2><p>This site is provided as it is. I do my best to keep it available and correct, but I cannot promise it will always be error-free or online, and I am not liable for losses that come from relying on it, to the extent the law allows.</p>
<h2>Privacy</h2><p>How information is handled is explained in the <a href="/privacy-policy/">Privacy Policy</a>.</p>
<h2>Governing law</h2><p>These terms are governed by the laws of India.</p>
<h2>Changes</h2><p>I may update these terms. The date at the top shows the latest version.</p>` },
  { path: '/contact/', name: 'Contact', title: 'Contact Amrish Yadav | Web Developer in India',
    desc: 'How to contact Amrish Yadav about a project, a correction or a privacy request: the enquiry form and verified social profiles.',
    body: `<h1>Contact</h1><p class="lead">For projects, collaborations, corrections or privacy requests.</p>
<h2>Project enquiries</h2><p>The fastest way to reach me is the <a href="/#project-enquiry">project enquiry form</a>. It goes straight to my inbox and I reply by email, usually within two working days.</p>
<div class="btns"><a class="btn" href="/#project-enquiry">Open the enquiry form</a></div>
<h2>Profiles</h2><ul>${SOCIAL.map(([t, u]) => `<li>${ext(u, t)}</li>`).join('')}</ul>
<h2>Corrections and privacy requests</h2><p>If something on this site is wrong, or you want me to show, correct or delete information you sent me, use the enquiry form, choose “Other / Not sure” and start your message with “Correction” or “Privacy request”. See the <a href="/privacy-policy/">Privacy Policy</a> for details.</p>
<h2>Amrish Daily</h2><p>For the news site, including corrections to a news story, see the <a href="https://news.amrishyadav.com/contact/">Amrish Daily contact page</a>.</p>` }
];
