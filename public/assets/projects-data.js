/* Project data and tile markup, shared by the browser (main.js) and the page generator (scripts/build.mjs).
   Edit projects here, then run `node scripts/build.mjs` to refresh the HTML that search engines read. */
(root => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const P = [
    { id: 'compress', shot: '/assets/projects/compress.webp', cat: 'product', size: 'xl', tone: 'blue', tag: 'Product · Web tools', title: 'CompressDocument',
      text: 'PDF and image tools for compressing, converting, merging, splitting, OCR and more.',
      mock: 'doc', facts: [['Problem', 'Everyday document tasks often require several separate tools.'], ['Product', 'A browser-based toolkit for PDF and image compression, conversion, merging, splitting and OCR.'], ['Focus', 'Bringing common document workflows into one accessible experience.']],
      links: [['Visit live product', 'https://www.compressdocument.in/']] },
    { id: 'cineradar', cat: 'ai', size: 'l', tone: 'red', tag: 'Automation · Database', title: 'CineRadar',
      text: 'Movie discovery and indexing with Telegram automation, metadata and searchable records.',
      mock: 'radar',
      facts: [['Problem', 'Organising movie metadata and searchable Telegram records.'], ['Approach', 'Telegram automation, TMDB metadata enrichment, a PostgreSQL-backed data model and search indexing.'], ['Engineering focus', 'Reliable pagination, query performance and recoverable workflows.']],
      links: [['View source on GitHub', 'https://github.com/amrish369/cineradar-media-engine'], ['Open bot on Telegram', 'https://t.me/Cinedbot']] },
    { id: 'jarvis', cat: 'ai', size: 'm', tone: 'purple', tag: 'AI · Android', title: 'Jarvis AI Android',
      text: 'A Hindi/English voice assistant that understands the screen and completes multi-step tasks on the phone.',
      mock: 'voice', facts: [['Product', 'Voice control, an on-device wake word, screen understanding and a multi-step phone agent.'], ['Stack', 'Kotlin, Android Accessibility, a Cloudflare Worker AI gateway.']],
      links: [['View source on GitHub', 'https://github.com/amrish369/jarvis-ai-android']] },
    { id: 'spendone', shot: '/assets/projects/spendone.webp', cat: 'product', size: 'm', tone: 'green', tag: 'Personal finance · Web app', title: 'SpendOne',
      text: 'A personal finance dashboard for tracking income, expenses and everyday spending.',
      mock: 'finance', facts: [['Goal', 'Make everyday money tracking easier to understand.'], ['Focus', 'Income and expense workflows, a clear dashboard and a simple personal-finance experience.']],
      links: [['Open live app', 'https://spendone.vercel.app']] },
    { id: 'moviel', shot: '/assets/projects/moviel.webp', cat: 'product', size: 'm', tone: 'orange', tag: 'Entertainment · Web app', title: 'Movie Search App',
      text: 'A responsive movie discovery experience with search, trending titles and movie details.',
      mock: 'movie', facts: [['Problem', 'Finding a movie should be quick and intuitive.'], ['Focus', 'Search, trending titles and concise movie detail views in a responsive web experience.']],
      links: [['Open live app', 'https://moviel.vercel.app']] },
    { id: 'fixpdf', shot: '/assets/projects/fixpdf.webp', tall: '/assets/projects/fixpdf-tall.webp', cat: 'product', size: 'l', tone: 'pink', tag: 'Productivity · PDF tools', title: 'Fix PDF',
      text: 'A focused PDF utility project built around everyday document workflows.',
      mock: 'fix', facts: [['Project', 'A focused PDF utility experience.'], ['Direction', 'Make everyday document workflows easier to access through a straightforward web interface.']],
      links: [['Visit live website', 'https://fix-pdf.lovable.app/'], ['View source on GitHub', 'https://github.com/amrish369/fix-pdf']] },
    { id: 'voicelink', cat: 'ai', size: 'm', tone: 'indigo', tag: 'AI · Python', title: 'VoiceLink Agent',
      text: 'An AI voice sales agent concept for customer conversations and lead follow-up.', mock: 'wave',
      links: [['View source on GitHub', 'https://github.com/amrish369/voicelink-agent']] },
    { id: 'bca', shot: '/assets/projects/bca.webp', cat: 'exp', size: 'm', tone: 'teal', tag: 'Education', title: 'BCA Study Buddy',
      text: 'A study-support project shaped around the IGNOU BCA learning journey.', mock: 'study',
      links: [['Open live app', 'https://bca-lake.vercel.app'], ['Source on GitHub', 'https://github.com/amrish369/bca-study-buddy']] },
    { id: 'gps', cat: 'exp', size: 'm', tone: 'blue', tag: 'Utility · Web', title: 'GPS Map Camera',
      text: 'A location-aware camera utility concept with coordinates, timestamps and watermarks.', mock: 'gps',
      links: [['View source on GitHub', 'https://github.com/amrish369/gps']] },
    { id: 'resume', shot: '/assets/projects/resume.webp', cat: 'exp', size: 'm', tone: 'gray', tag: 'Web utility', title: 'Resume Builder',
      text: 'A browser-based resume creation project focused on a straightforward workflow.',
      mock: 'resume',
      links: [['Visit live website', 'https://resumemakerr.com/'], ['View source on GitHub', 'https://github.com/amrish369/Resume-builder']] }
  ];

  const mocks = {
    doc: `<div class="m-doc"><div class="m-file"><i></i><i></i><i></i><b>PDF</b></div><div class="m-arrow">→</div><div class="m-file small"><i></i><i></i><b>−72%</b></div><div class="m-tools"><span>Compress</span><span>Merge</span><span>Convert</span><span>Split</span><span>OCR</span></div></div>`,
    voice: `<div class="m-voice"><div class="orb"></div><p>“YouTube kholo aur lo-fi chalao”</p><div class="bars">${'<i></i>'.repeat(14)}</div></div>`,
    finance: `<div class="m-fin"><small>TOTAL BALANCE</small><b>$ 8,420</b><em>+18.6% this month</em><svg viewBox="0 0 200 60" preserveAspectRatio="none"><path d="M0 50 C30 45 40 20 70 30 S120 10 140 22 180 8 200 4"/></svg></div>`,
    movie: `<div class="m-movie">${['#ff6b6b', '#ffa94d', '#845ef7', '#339af0', '#20c997'].map((c, i) => `<i style="--c:${c};--i:${i}"></i>`).join('')}</div>`,
    fix: `<div class="m-fix"><small>YOUR DOCUMENT WORKSPACE</small><div>${['Compress', 'Merge', 'Convert', 'Split', 'OCR', 'Repair'].map(t => `<span>${t}</span>`).join('')}</div></div>`,
    wave: `<div class="m-wave">${'<i></i>'.repeat(24)}</div>`,
    study: `<div class="m-study"><span>Notes</span><span>Quiz</span><span>Progress</span><div class="ring"></div></div>`,
    radar: `<div class="m-radar"><div class="sweep"></div>${['18% 30%','62% 22%','70% 64%','30% 70%'].map(p=>`<i style="inset:${p.split(' ')[1]} auto auto ${p.split(' ')[0]}"></i>`).join('')}</div>`,
    resume: `<div class="m-resume"><div class="av"></div><i></i><i></i><i class="s"></i><i></i><i class="s"></i></div>`,
    gps: `<div class="m-gps"><div class="pin"></div><small>28.6139° N, 77.2090° E</small></div>`
  };

  /* real screenshot inside a macOS-style window */
  const host = p => { const l = p.links.find(([, u]) => !u.includes('github.com')); return l ? new URL(l[1]).host.replace(/^www\./, '') : ''; };
  const win = (p, lazy) => `<div class="win"><div class="win-bar"><i></i><i></i><i></i><span>${esc(host(p))}</span></div>${lazy && p.tall ? `<picture><source media="(min-width: 821px)" srcset="${p.tall}">` : ''}<img src="${p.shot}" alt="${esc(p.title)} — live screenshot" ${lazy ? 'loading="lazy" ' : ''}decoding="async" width="1000" height="625">${lazy && p.tall ? '</picture>' : ''}</div>`;


  /* Project tile in the home page grid */
  const tileHTML = p => `
    <article class="tile ${p.size} tone-${p.tone} reveal" data-cat="${p.cat}" data-id="${p.id}" tabindex="0" role="button" aria-label="${esc(p.title)} — open details">
      <div class="tile-visual${p.shot ? ' has-shot' : ''}">${p.shot ? win(p, true) : (mocks[p.mock] || '')}</div>
      <div class="tile-copy"><span class="tag">${esc(p.tag)}</span><h3>${esc(p.title)}</h3><p>${esc(p.text)}</p><span class="open">Learn more <i>+</i></span></div>
    </article>`;
  /* Projects with enough detail get their own case-study page at /projects/<id>/ */
  const hasPage = p => (p.facts || []).length > 0;

  root.SITE_PROJECTS = { P, mocks, win, tileHTML, hasPage, esc };
})(typeof window !== 'undefined' ? window : globalThis);
