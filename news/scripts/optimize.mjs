// Daily search optimizer (runs every morning, before the afternoon posts).
// 1. Reads the last 28 days of Google Search Console data for news.amrishyadav.com.
// 2. Posts that Google shows but people rarely click get a new search title and description written
//    from the searches people actually typed, using only facts already in the article.
// 3. Checks whether earlier rewrites helped (clicks per 100 views before vs after).
// 4. Saves what people searched for, so the afternoon writer prefers topics with proven demand.
// 5. Writes a short report to data/search/.
// Without the GSC_SERVICE_ACCOUNT_JSON secret it does nothing and the workflow still passes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { hasSearchConsole, resolveProperty, query, AccessError } from './gsc.mjs';
import { askJSON, hasAI } from './ai.mjs';
import { CLICKBAIT, answerOnlyTitle, blockedTopic } from './validate.mjs';
import { postPath } from './render.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const POSTS = path.join(ROOT, 'content/posts');
const OUT = path.join(ROOT, 'data/search');
const O = { maxRewrites: 5, minImpressions: 15, maxCtr: 0.03, maxPosition: 20, cooldownDays: 7, ...(cfg.optimize || {}) };
const log = (...a) => console.log(...a);
const day = (d, n = 0) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const todayIST = () => new Intl.DateTimeFormat('en-CA', { timeZone: cfg.timezone }).format(new Date());
const pct = (c, i) => i ? Math.round(1000 * c / i) / 10 : 0;

// ---------- pure helpers (tested offline) ----------
const nums = s => (String(s).match(/\d[\d,.]*\d|\d/g) || []).map(n => n.replace(/[,.]/g, ''));
export function checkRewrite(post, r) {
  const out = [];
  const hi = /^hi/i.test(post.lang || '');
  const t = String(r.seoTitle || '').trim(), d = String(r.description || '').trim();
  if (t.length < 30 || t.length > 65) out.push(`seoTitle must be 40–60 characters (it is ${t.length})`);
  if (d.length < 100 || d.length > 165) out.push(`description must be 120–160 characters (it is ${d.length})`);
  if (CLICKBAIT.test(t + ' ' + d)) out.push('no clickbait words');
  if (answerOnlyTitle(t, post.focusKeyword)) out.push('seoTitle only gives the answer (numbers), so searchers read it and do not click: add what the article explains beyond it (comparison, reason, what it means, how to check)');
  if (hi && !/[\u0900-\u097F]/.test(d)) out.push('description must be in Hindi (Devanagari)');
  const facts = new Set(nums([post.title, post.description, ...(post.intro || []), ...(post.takeaways || []), ...(post.sections || []).flatMap(s => [s.heading, ...s.paragraphs])].join(' ')));
  const invented = nums(t + ' ' + d).filter(n => !facts.has(n));
  if (invented.length) out.push(`numbers not in the article: ${invented.join(', ')}`);
  if (t === (post.seoTitle || '') && d === (post.metaDescription || post.description)) out.push('nothing changed');
  return out;
}

// Pages worth a new search title: many views, few clicks, already on page 1–2; plus posts that never had a search title.
export function pickRewrites(posts, stats, today, o = O) {
  const due = p => { const h = (p.seoHistory || []).at(-1); return !h || Date.parse(today) - Date.parse(h.date) >= o.cooldownDays * 864e5; };
  posts = posts.filter(p => !blockedTopic(p));
  const weak = posts.map(p => ({ p, s: stats.get(postPath(p)) }))
    .filter(({ p, s }) => s && s.impressions >= o.minImpressions && s.ctr < o.maxCtr && s.position <= o.maxPosition && due(p))
    .sort((a, b) => b.s.impressions - a.s.impressions).map(x => ({ ...x, why: 'low-ctr' }));
  const missing = posts.filter(p => !p.seoTitle && !(p.seoHistory || []).length && !weak.some(w => w.p === p)).map(p => ({ p, s: stats.get(postPath(p)), why: 'no-search-title' }));
  return [...weak, ...missing].slice(0, o.maxRewrites);
}

function prompt(post, queries, problems) {
  const hi = /^hi/i.test(post.lang || '');
  return `You improve how a news article appears in Google search results so that more of the people who see it click it.
Article language: ${hi ? 'Hindi (Devanagari; keep the English names and terms Hindi readers search with, like "King", "T20I", "IPO")' : 'English'}.
Headline on the page: ${post.title}
Current search title: ${post.seoTitle || '(none)'}
Current description: ${post.metaDescription || post.description}
Main keyword: ${post.focusKeyword || ''}
What Google users typed before seeing this article (last 28 days):
${queries.length ? queries.map(q => `- "${q.query}" (shown ${q.impressions}×, position ${q.position.toFixed(1)})`).join('\n') : '- no search data yet; use the main keyword'}
Facts in the article (use ONLY these):
${[...(post.intro || []), ...(post.takeaways || [])].join('\n').slice(0, 2500)}

Write:
- seoTitle: 40–60 characters. Start with the words people search most (from the list above, written the way they type it, Hinglish included), then the key fact AND what the article gives beyond it: a comparison, the reason, what it means for the reader, or how to check. This page is shown a lot but rarely clicked because the search result already gives the whole answer; a title that is only numbers is rejected. No site name.
- description: 120–160 characters. Confirm the main fact in a few words, then say clearly what extra the reader gets by opening the article (from the facts below). Do not simply repeat the title.
Rules: every number and name must appear in the facts above; nothing invented; no clickbait, fear or outrage words; no ALL CAPS.
${problems ? `Your previous answer was rejected: ${problems}. Fix that.\n` : ''}Reply with JSON only: {"seoTitle":"","description":""}`;
}

function aggregate(rows) {
  const m = new Map();
  for (const r of rows) { const k = r.keys[0]; const e = m.get(k) || { clicks: 0, impressions: 0, posSum: 0 }; e.clicks += r.clicks; e.impressions += r.impressions; e.posSum += r.position * r.impressions; m.set(k, e); }
  for (const e of m.values()) { e.ctr = e.impressions ? e.clicks / e.impressions : 0; e.position = e.impressions ? e.posSum / e.impressions : 0; delete e.posSum; }
  return m;
}

function commit(msg) {
  if (process.env.GIT_COMMIT !== '1') return;
  try {
    execSync('git add content data', { cwd: ROOT });
    execSync(`git -c user.name="amrish-news-bot" -c user.email="actions@users.noreply.github.com" commit -q -m ${JSON.stringify(msg)}`, { cwd: ROOT });
    for (let i = 0; i < 3; i++) { try { execSync('git pull -q --rebase -X theirs && git push -q', { cwd: ROOT, env: { ...process.env, GIT_COMMITTER_NAME: 'amrish-news-bot', GIT_COMMITTER_EMAIL: 'actions@users.noreply.github.com', GIT_AUTHOR_NAME: 'amrish-news-bot', GIT_AUTHOR_EMAIL: 'actions@users.noreply.github.com' } }); return; } catch { try { execSync('git rebase --abort', { cwd: ROOT, stdio: 'ignore' }); } catch {} execSync('sleep 5'); } }
    log('! could not push the optimizer commit yet; the "Save to GitHub" step retries');
  } catch { /* nothing to commit */ }
}

export async function main() {
  if (!hasSearchConsole()) { console.log('::warning::GSC_SERVICE_ACCOUNT_JSON secret not set; skipping the search optimizer.'); return; }
  // Runs several times a day so a delayed or dropped GitHub schedule is caught up; only the first run of a day works.
  if (fs.existsSync(path.join(OUT, `report-${todayIST()}.md`)) && process.env.FORCE !== '1') { log(`Already ran today (${todayIST()}); nothing to do.`); if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'changed=0\n'); return; }
  const host = new URL(cfg.siteUrl).host;
  const property = await resolveProperty(cfg.siteUrl + '/', cfg.searchConsoleProperty);
  const end = day(todayIST(), -2), start = day(end, -27), week = day(end, -6);
  log(`Search Console ${property}: ${start} → ${end}`);
  const onNews = [{ filters: [{ dimension: 'page', operator: 'contains', expression: host }] }];
  const pq = await query(property, { startDate: start, endDate: end, dimensions: ['page', 'query'], dimensionFilterGroups: onNews });
  const pageRows = await query(property, { startDate: start, endDate: end, dimensions: ['page'] });
  const daily = await query(property, { startDate: start, endDate: end, dimensions: ['date'] });
  const recentQ = await query(property, { startDate: week, endDate: end, dimensions: ['query', 'page'], dimensionFilterGroups: onNews });

  const files = fs.readdirSync(POSTS).filter(f => f.endsWith('.json'));
  const posts = files.map(f => Object.assign(JSON.parse(fs.readFileSync(path.join(POSTS, f), 'utf8')), { __file: f }));
  const rel = u => { try { const x = new URL(u); return x.host === host ? x.pathname : null; } catch { return null; } };
  const stats = new Map([...aggregate(pageRows)].map(([u, s]) => [rel(u), s]).filter(([k]) => k));
  const queriesOf = new Map();
  for (const r of pq) { const k = rel(r.keys[0]); if (!k) continue; (queriesOf.get(k) || queriesOf.set(k, []).get(k)).push({ query: r.keys[1], impressions: r.impressions, clicks: r.clicks, position: r.position }); }
  for (const l of queriesOf.values()) l.sort((a, b) => b.impressions - a.impressions);
  const today = todayIST();

  // 1. Did earlier rewrites help? Compare the same page's clicks per 100 views before and after.
  const results = [];
  for (const p of posts) {
    const h = (p.seoHistory || []).at(-1);
    if (!h || h.result || Date.parse(today) - Date.parse(h.date) < O.cooldownDays * 864e5) continue;
    const rows = await query(property, { startDate: h.date, endDate: end, dimensions: ['page'], dimensionFilterGroups: [{ filters: [{ dimension: 'page', operator: 'equals', expression: cfg.siteUrl + postPath(p) }] }] });
    const a = aggregate(rows).values().next().value || { clicks: 0, impressions: 0, ctr: 0, position: 0 };
    h.result = { checked: today, clicks: a.clicks, impressions: a.impressions, ctrBefore: pct(h.stats?.clicks, h.stats?.impressions), ctrAfter: pct(a.clicks, a.impressions) };
    results.push({ post: p, ...h.result });
    p.__dirty = true;
  }

  // 2. Rewrite weak search titles.
  const changes = [];
  if (hasAI()) {
    for (const { p, s, why } of pickRewrites(posts, stats, today)) {
      const qs = (queriesOf.get(postPath(p)) || []).slice(0, 12);
      let problems = '';
      for (let i = 0; i < 3; i++) {
        try {
          const { data, model } = await askJSON(prompt(p, qs, problems), { temperature: 0.4, log });
          for (const k of ['seoTitle', 'description']) data[k] = String(data[k] || '').replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim(); // search snippets show plain text
          const bad = checkRewrite(p, data);
          if (bad.length) { problems = bad.join('; '); log(`  rejected for ${p.slug}: ${problems}`); continue; }
          // Only search metadata changes (seoTitle, metaDescription). The reviewed article text, including the
          // visible summary in "description", is never touched, so the reviewer's approval stays valid.
          const before = { seoTitle: p.seoTitle || '', description: p.metaDescription || p.description };
          p.seoTitle = String(data.seoTitle).trim(); p.metaDescription = String(data.description).trim();
          (p.seoHistory ||= []).push({ date: today, why, model, before, after: { seoTitle: p.seoTitle, description: p.metaDescription }, stats: s ? { clicks: s.clicks, impressions: s.impressions, position: Math.round(s.position * 10) / 10 } : null, queries: qs.slice(0, 5).map(q => q.query) });
          p.__dirty = true; changes.push({ p, before, why, s });
          log(`  ✓ ${p.slug}: "${p.seoTitle}"`);
          break;
        } catch (e) { log(`  ! ${p.slug}: ${e.message.split('\n')[0]}`); break; }
      }
    }
  } else log('::warning::No AI key; reporting only.');

  for (const p of posts.filter(x => x.__dirty)) { const { __file, __dirty, ...clean } = p; fs.writeFileSync(path.join(POSTS, __file), JSON.stringify(clean, null, 2) + '\n'); }

  // 3. Searches with proven demand, for the afternoon topic picker.
  const demand = aggregate(recentQ.map(r => ({ ...r, keys: [r.keys[0]] })));
  const demandList = [...demand].map(([q, s]) => ({ query: q, impressions: s.impressions, clicks: s.clicks, position: Math.round(s.position * 10) / 10 })).sort((a, b) => b.impressions - a.impressions).slice(0, 40);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'demand.json'), JSON.stringify({ updated: today, from: week, to: end, queries: demandList }, null, 2) + '\n');

  // 4. Report.
  const tot = daily.reduce((a, r) => ({ clicks: a.clicks + r.clicks, impressions: a.impressions + r.impressions }), { clicks: 0, impressions: 0 });
  const topPages = [...aggregate(pageRows)].sort((a, b) => b[1].impressions - a[1].impressions).slice(0, 15);
  const md = `# Search report ${today}\n\nGoogle Search Console, ${property}, ${start} to ${end} (Google's data is about 2 days behind).\n\n` +
    `**Both sites: ${tot.clicks} clicks from ${tot.impressions} times shown (${pct(tot.clicks, tot.impressions)} clicks per 100 views).**\n\n` +
    `## Pages Google showed most\n\n| Page | Shown | Clicks | Per 100 | Position |\n| --- | --- | --- | --- | --- |\n${topPages.map(([u, s]) => `| ${u.replace(/^https?:\/\//, '')} | ${s.impressions} | ${s.clicks} | ${pct(s.clicks, s.impressions)} | ${s.position.toFixed(1)} |`).join('\n')}\n\n` +
    `## Searches people used this week (news site)\n\n${demandList.slice(0, 15).map(q => `- "${q.query}": shown ${q.impressions}×, ${q.clicks} clicks, position ${q.position}`).join('\n') || '- none yet'}\n\n` +
    `## Search titles changed today\n\n${changes.map(c => `- ${c.p.slug} (${c.why === 'low-ctr' ? `shown ${c.s.impressions}×, ${c.s.clicks} clicks` : 'had no search title'})\n  - before: ${c.before.seoTitle || c.p.title}\n  - after: ${c.p.seoTitle}`).join('\n') || '- none'}\n\n` +
    `## Did earlier changes help?\n\n${results.map(r => `- ${r.post.slug}: ${r.ctrBefore} → ${r.ctrAfter} clicks per 100 views (${r.impressions} views since the change)`).join('\n') || '- nothing to measure yet (checked 7 days after a change)'}\n`;
  fs.writeFileSync(path.join(OUT, `report-${today}.md`), md);
  fs.writeFileSync(path.join(OUT, 'latest.md'), md);
  for (const f of fs.readdirSync(OUT).filter(f => /^report-\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort().slice(0, -30)) fs.rmSync(path.join(OUT, f));
  console.log(md);

  const changed = changes.map(c => cfg.siteUrl + postPath(c.p));
  fs.writeFileSync(path.join(os.tmpdir(), 'changed-urls.json'), JSON.stringify(changed));
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed.length}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  commit(`Search optimizer ${today}: ${changes.length} title(s) improved`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => {
  console.error(e instanceof AccessError ? `::error::${e.message}` : e);
  process.exit(e instanceof AccessError ? 0 : 1); // an access problem is reported but does not break the daily run
});
