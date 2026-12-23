/* Amrish Yadav portfolio — vanilla JS, no build step. */
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------- Projects ---------- */
  const P = [
    { id: 'compress', shot: '/assets/projects/compress.webp', cat: 'product', size: 'xl', tone: 'blue', tag: 'Product · Web tools', title: 'CompressDocument',
      text: 'PDF and image tools for compressing, converting, merging, splitting, OCR and more.',
      mock: 'doc', facts: [['Problem', 'Everyday document tasks often require several separate tools.'], ['Product', 'A browser-based toolkit for PDF and image compression, conversion, merging, splitting and OCR.'], ['Focus', 'Bringing common document workflows into one accessible experience.']],
      links: [['Visit live product', 'https://www.compressdocument.in/']] },
    { id: 'cineradar', cat: 'ai', size: 'l', tone: 'red', tag: 'Automation · Database', title: 'CineRadar',
      text: 'Movie discovery and indexing with Telegram automation, metadata and searchable records.',
      mock: 'radar',
      facts: [['Problem', 'Organising movie metadata and searchable Telegram records.'], ['Approach', 'Telegram automation, TMDB metadata enrichment, a PostgreSQL-backed data model and search indexing.'], ['Engineering focus', 'Reliable pagination, query performance and recoverable workflows.']],
      links: [['View source on GitHub', 'https://github.com/amrish369/cineradarbot'], ['Open bot on Telegram', 'https://t.me/Cinedbot']] },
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

  const bento = $('#bento');
  bento.innerHTML = P.map(p => `
    <article class="tile ${p.size} tone-${p.tone} reveal" data-cat="${p.cat}" data-id="${p.id}" tabindex="0" role="button" aria-label="${esc(p.title)} — open details">
      <div class="tile-visual${p.shot ? ' has-shot' : ''}">${p.shot ? win(p, true) : (mocks[p.mock] || '')}</div>
      <div class="tile-copy"><span class="tag">${esc(p.tag)}</span><h3>${esc(p.title)}</h3><p>${esc(p.text)}</p><span class="open">Learn more <i>+</i></span></div>
    </article>`).join('');

  /* filters */
  $$('.chip').forEach(btn => btn.addEventListener('click', () => {
    const f = btn.dataset.filter;
    $$('.chip').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
    $$('.tile').forEach(t => {
      const show = f === 'all' || t.dataset.cat === f;
      if (show) { t.hidden = false; requestAnimationFrame(() => t.classList.remove('out')); }
      else { t.classList.add('out'); setTimeout(() => { if (t.classList.contains('out')) t.hidden = true; }, reduce ? 0 : 280); }
    });
  }));

  /* project sheet */
  const sheet = $('#sheet'), sheetBody = $('#sheetBody');
  const openSheet = id => {
    const p = P.find(x => x.id === id); if (!p) return;
    sheetBody.innerHTML = `<div class="sheet-visual tone-${p.tone}${p.shot ? ' has-shot' : ''}">${p.shot ? win(p, false) : (mocks[p.mock] || '')}</div>
      <div class="sheet-copy"><span class="tag">${esc(p.tag)}</span><h3 id="sheetTitle">${esc(p.title)}</h3><p class="sub">${esc(p.text)}</p>
      ${(p.facts || []).map(([k, v]) => `<div class="fact"><b>${esc(k)}</b><p>${esc(v)}</p></div>`).join('')}
      <div class="sheet-links">${p.links.map(([t, u], i) => `<a class="pill ${i ? 'ghost' : ''}" href="${u}" target="_blank" rel="noreferrer">${esc(t)} ↗</a>`).join('')}</div></div>`;
    if (sheet.showModal) sheet.showModal(); else sheet.setAttribute('open', '');
    document.documentElement.classList.add('locked');
  };
  const closeSheet = () => { sheet.close ? sheet.close() : sheet.removeAttribute('open'); };
  sheet.addEventListener('close', () => document.documentElement.classList.remove('locked'));
  $('#sheetClose').addEventListener('click', closeSheet);
  sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });
  bento.addEventListener('click', e => { const t = e.target.closest('.tile'); if (t) openSheet(t.dataset.id); });
  bento.addEventListener('keydown', e => { const t = e.target.closest('.tile'); if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openSheet(t.dataset.id); } });

  /* ---------- Nav, theme, progress ---------- */
  const nav = $('#nav'), bar = $('#progress');
  let ticking = false;
  const onScroll = () => {
    const y = scrollY, max = document.documentElement.scrollHeight - innerHeight;
    nav.classList.toggle('scrolled', y > 10);
    bar.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
    fillText(); heroParallax(y);
    ticking = false;
  };
  addEventListener('scroll', () => { if (!ticking) { requestAnimationFrame(onScroll); ticking = true; } }, { passive: true });

  const menu = $('#menu');
  menu.addEventListener('click', () => { const o = nav.classList.toggle('open'); menu.setAttribute('aria-expanded', String(o)); });
  $$('#links a').forEach(a => a.addEventListener('click', () => { nav.classList.remove('open'); menu.setAttribute('aria-expanded', 'false'); }));

  $('#theme').addEventListener('click', () => {
    const root = document.documentElement;
    const cur = root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = cur === 'dark' ? 'light' : 'dark';
    const apply = () => { root.dataset.theme = next; try { localStorage.setItem('theme', next); } catch (e) {} };
    document.startViewTransition && !reduce ? document.startViewTransition(apply) : apply();
  });

  /* active section highlight */
  const navLinks = $$('#links a[href^="#"]');
  const spy = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) navLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + e.target.id));
  }), { rootMargin: '-45% 0px -50% 0px' });
  ['services', 'work', 'about', 'contact'].forEach(id => { const el = document.getElementById(id); if (el) spy.observe(el); });

  /* ---------- Reveal on scroll ---------- */
  if ('IntersectionObserver' in window && !reduce) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
    $$('.reveal').forEach((el, i) => { el.style.setProperty('--d', (i % 4) * 70 + 'ms'); io.observe(el); });
  } else $$('.reveal').forEach(el => el.classList.add('in'));

  /* count-up */
  const counters = $$('[data-count]');
  const cio = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return; cio.unobserve(e.target);
    const end = +e.target.dataset.count, t0 = performance.now(), dur = reduce ? 0 : 1400;
    const step = t => { const k = dur ? Math.min(1, (t - t0) / dur) : 1; e.target.textContent = Math.round(end * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }));
  counters.forEach(c => cio.observe(c));

  /* rotating role */
  const roles = ['Full-Stack Developer', 'BCA Student', 'AI Enthusiast', 'Product Builder'];
  const role = $('#role'); let ri = 0;
  if (!reduce) setInterval(() => {
    role.classList.add('swap');
    setTimeout(() => { ri = (ri + 1) % roles.length; role.textContent = roles[ri]; role.classList.remove('swap'); }, 350);
  }, 2600);

  /* ---------- Statement: words fill as you scroll ---------- */
  const ft = $('#fillText');
  ft.innerHTML = ft.textContent.split(' ').map(w => `<span>${esc(w)}</span>`).join(' ');
  const words = $$('span', ft);
  function fillText() {
    const r = ft.getBoundingClientRect();
    const k = Math.min(1, Math.max(0, (innerHeight * 0.85 - r.top) / (r.height + innerHeight * 0.35)));
    const n = Math.round(k * words.length);
    words.forEach((w, i) => w.classList.toggle('on', i < n));
  }
  if (reduce) words.forEach(w => w.classList.add('on'));

  /* hero parallax */
  const hv = $('#heroVisual');
  function heroParallax(y) {
    if (reduce || y > innerHeight) return;
    hv.style.setProperty('--py', (y * 0.12).toFixed(1) + 'px');
    hv.style.setProperty('--ps', (1 - Math.min(y / innerHeight, 1) * 0.08).toFixed(3));
  }

  /* ---------- Pointer effects (desktop only) ---------- */
  if (fine && !reduce) {
    // spotlight + tilt on cards
    const tiltables = () => $$('.tilt, .tile');
    document.addEventListener('pointermove', e => {
      const card = e.target.closest('.tilt, .tile');
      tiltables().forEach(c => { if (c !== card && c.style.transform) { c.style.transform = ''; } });
      if (!card) return;
      const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      card.style.setProperty('--mx', x * 100 + '%'); card.style.setProperty('--my', y * 100 + '%');
      card.style.transform = `perspective(900px) rotateX(${(0.5 - y) * 5}deg) rotateY(${(x - 0.5) * 6}deg) translateY(-4px)`;
    }, { passive: true });
    document.addEventListener('pointerleave', () => tiltables().forEach(c => c.style.transform = ''));

    // magnetic buttons
    $$('.magnetic').forEach(b => {
      b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.18}px, ${(e.clientY - r.top - r.height / 2) * 0.25}px)`; });
      b.addEventListener('pointerleave', () => b.style.transform = '');
    });

    // soft cursor glow
    const cur = $('#cursor'); let cx = innerWidth / 2, cy = innerHeight / 2, tx = cx, ty = cy;
    document.addEventListener('pointermove', e => { tx = e.clientX; ty = e.clientY; cur.classList.add('on'); cur.classList.toggle('big', !!e.target.closest('a, button, .tile')); }, { passive: true });
    (function loop() { cx += (tx - cx) * 0.18; cy += (ty - cy) * 0.18; cur.style.transform = `translate(${cx}px, ${cy}px)`; requestAnimationFrame(loop); })();
  }

  /* ---------- GitHub stats ---------- */
  fetch('https://api.github.com/users/amrish369', { headers: { Accept: 'application/vnd.github+json' } })
    .then(r => r.ok ? r.json() : Promise.reject())
    .then(d => { $('#repo-count').textContent = d.public_repos ?? '—'; $('#follower-count').textContent = d.followers ?? '—'; })
    .catch(() => {});

  /* ---------- Enquiry form (same /api/enquiry contract as before) ---------- */
  const form = $('#freelance-enquiry'), status = $('#enquiry-status');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const data = Object.fromEntries(new FormData(form).entries());
    if (data.website) return; // bot honeypot
    delete data.website;
    const btn = $('button[type=submit]', form); btn.disabled = true; form.classList.add('sending');
    status.textContent = 'Sending your enquiry…';
    try {
      const res = await fetch('/api/enquiry', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(data) });
      let out = {}; try { out = await res.json(); } catch (_) {}
      if (!res.ok || !out.ok) throw new Error(out.error || 'Server returned HTTP ' + res.status);
      form.reset(); form.classList.add('sent');
      status.textContent = 'Enquiry sent successfully. I will get back to you soon. / धन्यवाद! मैं जल्द जवाब दूँगा।';
    } catch (err) {
      status.textContent = (err.message || 'Sending failed.') + ' Please try again later.';
    } finally { btn.disabled = false; form.classList.remove('sending'); }
  });

  $('#year').textContent = new Date().getFullYear();
  onScroll();
})();
