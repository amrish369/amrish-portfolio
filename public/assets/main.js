/* Amrish Yadav portfolio — vanilla JS, no build step. */
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------- Projects (data in projects-data.js) ---------- */
  const { P, mocks, win, tileHTML, hasPage } = window.SITE_PROJECTS;

  const bento = $('#bento');
  // Tiles are already in the HTML (written by scripts/build.mjs); render them only if they are missing.
  if (!bento.querySelector('.tile')) bento.innerHTML = P.map(tileHTML).join('');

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
      <div class="sheet-links">${p.links.map(([t, u], i) => `<a class="pill ${i ? 'ghost' : ''}" href="${u}" target="_blank" rel="noreferrer">${esc(t)} ↗</a>`).join('')}${hasPage(p) ? `<a class="pill ghost" href="/projects/${p.id}/">Full case study →</a>` : ''}</div></div>`;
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
  const roles = ['Full-Stack Developer', 'Web App Builder', 'AI Enthusiast', 'Product Builder'];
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
