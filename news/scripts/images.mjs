// Finds a real, freely licensed photo for each article (Google Discover favours large, relevant images
// and avoids generic ones). Source: Wikimedia Commons, only licences that allow reuse with credit.
// The photo is cropped to 16:9, 1280×720 and stored with the post; credit and licence go on the page.
// Anything going wrong here never blocks a post: the category image is used instead.
import fs from 'node:fs';
import path from 'node:path';

const UA = 'AmrishDailyBot/1.0 (https://news.amrishyadav.com; news images)';
const W = 1280, H = 720, MIN_W = 700;
const OK_LICENSE = /^(cc0|cc by(-sa)? [\d.]+( [a-z]+)?|public domain|pd|godl-india|attribution)/i;
const strip = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

async function getJSON(url, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      const j = await r.json();
      if (j.error) throw new Error(j.error.code || 'api error'); // e.g. "search too busy": wait and retry
      return j;
    } catch (e) { if (i >= tries) throw e; await new Promise(r => setTimeout(r, 2500 * i)); }
  }
}

const api = (host, params) => `https://${host}/w/api.php?` + new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params });
const info = { prop: 'imageinfo', iiprop: 'url|size|extmetadata|mime', iiurlwidth: '1600' };

function toCandidate(p, rank, subject) {
  const ii = p.imageinfo?.[0]; if (!ii) return null;
  const m = ii.extmetadata || {};
  const license = strip(m.LicenseShortName?.value);
  if (!/image\/(jpeg|png|webp)/.test(ii.mime || '') || !OK_LICENSE.test(license) || m.NonFree?.value === 'true') return null;
  if (!/upload\.wikimedia\.org\/wikipedia\/commons\//.test(ii.url)) return null;
  return {
    subject, rank, width: ii.width, height: ii.height, url: ii.thumburl || ii.url, title: p.title,
    credit: strip(m.Artist?.value || m.Credit?.value).slice(0, 120) || 'Wikimedia Commons', license,
    licenseUrl: m.LicenseUrl?.value || '', page: ii.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title)}`
  };
}

// Higher is better: big, landscape, the subject named in the file title, early search rank.
export function score(c) {
  const name = c.subject.toLowerCase().split(/\s+/).filter(w => w.length > 2);
  const t = c.title.toLowerCase().replace(/^file:/, '').replace(/\.\w+$/, '');
  const named = name.length && name.every(w => t.includes(w));
  const rest = t.replace(c.subject.toLowerCase(), ' ').replace(/\(.*?\)|\d+|[^\p{L}\s]/gu, ' ').split(/\s+/).filter(w => w.length > 2);
  const ratio = c.width / c.height;
  const event = /\b(with|and|meets?|meeting|greet\w*|ceremony|crowd|event|launch|speech|hands?|visit\w*)\b/.test(rest.join(' ')) || /[,&]/.test(t.replace(c.subject.toLowerCase(), ''));
  return (c.width >= 1200 ? 3 : 0) + (ratio > 2.1 ? -2 : ratio >= 1.2 ? 2 : ratio >= 0.7 ? 1 : 0) + (named ? 4 : 0) + (c.lead ? 6 : 0) - c.rank * 0.2
    + (named && !event && rest.length <= 3 ? 3 : 0)                                         // a portrait of the subject, not an event
    - (event ? 4 : 0)
    - (/logo|map|flag|signature|seal|emblem|coat of arms|chart|diagram|poster/i.test(t) ? 10 : 0);
}

export async function candidatesFor(subject) {
  const out = [];
  // 1) The lead image of the English Wikipedia article (picked by editors, usually the right person).
  try {
    const w = await getJSON(api('en.wikipedia.org', { action: 'query', titles: subject, redirects: '1', prop: 'pageimages', piprop: 'name' }));
    const file = w.query?.pages?.[0]?.pageimage;
    if (file) {
      const c = await getJSON(api('commons.wikimedia.org', { action: 'query', titles: `File:${file}`, ...info }));
      const x = c.query?.pages?.[0] && toCandidate(c.query.pages[0], 0, subject); if (x) { x.lead = true; out.push(x); }
    }
  } catch {}
  // 2) Photos on Commons named after the subject, then any that mention it (busy-search errors are retried).
  for (const q of [`intitle:"${subject}"`, `"${subject}"`]) {
    try {
      const s = await getJSON(api('commons.wikimedia.org', { action: 'query', generator: 'search', gsrnamespace: '6', gsrlimit: '20', gsrsearch: q, ...info }));
      for (const p of s.query?.pages || []) { const x = toCandidate(p, p.index || 9, subject); if (x && !out.some(o => o.url === x.url)) out.push(x); }
      if (out.filter(c => c.width >= MIN_W).length >= 3) break;
    } catch {}
  }
  return out.filter(c => c.width >= MIN_W && c.height >= 400);
}

let sharpMod;
async function loadSharp() {
  if (sharpMod !== undefined) return sharpMod;
  try { sharpMod = (await import('sharp')).default; } catch { sharpMod = null; }
  return sharpMod;
}

async function save(url, file) {
  const sharp = await loadSharp(); if (!sharp) throw new Error('sharp not installed');
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`download ${r.status}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Faces in portraits sit in the upper part of the frame, so a tall photo is cut from near its top;
  // a wide photo is cut from its centre. (Saliency-based cropping picked shoes and clothes instead.)
  const buf = await sharp(Buffer.from(await r.arrayBuffer())).rotate().toBuffer();
  const { width: w, height: h } = await sharp(buf).metadata();
  let cw = w, ch = Math.round(w * H / W);
  if (ch > h) { ch = h; cw = Math.round(h * W / H); }
  const left = Math.round((w - cw) / 2);
  const top = h / w > 0.75 ? Math.min(h - ch, Math.round(h * 0.06)) : Math.round((h - ch) / 2);
  await sharp(buf).extract({ left, top, width: cw, height: ch }).resize(W, H)
    .jpeg({ quality: 78, progressive: true, mozjpeg: true }).toFile(file);
}

// subjects: names of the people, teams, films, companies or places the story is about, most important first.
export async function findImage(post, subjects, { root, log = () => {} } = {}) {
  const seen = new Set();
  for (const subject of (subjects || []).map(s => String(s).trim()).filter(s => s.length > 2).slice(0, 3)) {
    const list = (await candidatesFor(subject)).filter(c => !seen.has(c.url)).sort((a, b) => score(b) - score(a));
    list.forEach(c => seen.add(c.url));
    const best = list.find(c => score(c) > 2);
    if (!best) { log(`  image: nothing suitable for "${subject}"`); continue; }
    const rel = `${post.category}/${post.slug}.jpg`;
    try {
      await save(best.url, path.join(root, 'content/images', rel));
      log(`  image: ${best.title} (${best.license})`);
      return { src: `/img/${rel}`, width: W, height: H, alt: subject, credit: best.credit, license: best.license, licenseUrl: best.licenseUrl, source: best.page };
    } catch (e) { log(`  image: could not save (${e.message})`); return null; }
  }
  return null;
}

// Category picture for posts without their own photo.
export const defaultImage = category => ({ src: `/assets/img/${category}.jpg`, width: W, height: H, alt: '', generic: true });

// Manual use, e.g. to give an older post its photo:
//   node scripts/images.mjs content/posts/<file>.json "Shah Rukh Khan" "King (2026 film)"
if (import.meta.url === `file://${process.argv[1]}`) {
  const [file, ...subjects] = process.argv.slice(2);
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const post = JSON.parse(fs.readFileSync(file, 'utf8'));
  const image = await findImage(post, subjects, { root, log: console.log });
  if (image) { post.image = image; post.imageSubjects = subjects; fs.writeFileSync(file, JSON.stringify(post, null, 2) + '\n'); console.log('saved', image.src); }
  else console.log('no photo found; the category image will be used');
}
