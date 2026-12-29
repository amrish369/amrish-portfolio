// node scripts/health.mjs — the news site's watchdog (news-health.yml, every few hours).
// Checks that today's posts, the /aaj/ page and the search optimizer actually ran and that the live site answers.
// Anything late is restarted (GitHub's schedule can be hours late or skip a run). Real problems open a GitHub
// issue labelled "news-health" (GitHub emails the repo owner) and the issue closes itself once all is well.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { jobs, dueJobs } from './schedule.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
export const istDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: cfg.timezone }).format(d);
export const istHour = (d = new Date()) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: cfg.timezone, hour: '2-digit', hour12: false }).format(d));

// Pure decision logic (tested in test.mjs): what to restart and what to report.
export function assess({ now = new Date(), state, todayPage, reportToday, latest, siteOk, failedRuns = [], running = [] }) {
  const hour = istHour(now), restart = [], problems = [];
  // A slot still open one hour after it started is restarted.
  const done = j => state?.categories?.[j.key]?.status === 'done';
  const open = dueJobs(cfg, hour).filter(j => !done(j)).map(j => j.key);
  const late = dueJobs(cfg, hour - 1).filter(j => !done(j));
  const postsToday = jobs(cfg).filter(done).length;
  if (late.length && !running.includes('news-daily.yml')) restart.push('news-daily.yml');
  if (hour >= 19 && postsToday === 0) problems.push(`No post published today yet (${istDate(now)}). Open slots: ${open.join(', ')}. ${state?.categories ? 'Last notes: ' + open.map(id => `${id}: ${(state.categories[id].log || []).at(-1) || '-'}`).join(' | ').slice(0, 600) : ''}`);
  const pageAge = todayPage?.updatedAt ? (now - Date.parse(todayPage.updatedAt)) / 36e5 : Infinity;
  if (hour >= 8 && pageAge > 7 && !running.includes('news-today.yml')) restart.push('news-today.yml');
  if (pageAge > 14) problems.push(`The /aaj/ page was last refreshed ${Number.isFinite(pageAge) ? Math.round(pageAge) + ' hours ago' : 'never today'}.`);
  if (hour >= 8 && !reportToday && cfg.searchConsoleProperty && !running.includes('news-optimize.yml')) restart.push('news-optimize.yml');
  if (hour >= 14 && !reportToday) problems.push('The search optimizer has not written today\'s report (data/search). Check the "News search optimizer" run.');
  const newest = Math.max(0, ...((latest?.posts) || []).map(p => Date.parse(p.publishedAt) || 0));
  if (latest && (now - newest) / 36e5 > 36) problems.push(`The newest live post on ${cfg.siteUrl} is ${Math.round((now - newest) / 36e5)} hours old.`);
  if (!siteOk) problems.push(`${cfg.siteUrl} did not answer with HTTP 200.`);
  for (const r of failedRuns) problems.push(`Workflow "${r.name}" failed: ${r.url}`);
  return { restart: [...new Set(restart)], problems };
}

const API = 'https://api.github.com';
async function gh(p, opts = {}) {
  const r = await fetch(API + p, { ...opts, headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'amrish-news-health', 'content-type': 'application/json', ...(opts.headers || {}) } });
  if (!r.ok && r.status !== 204) throw new Error(`GitHub ${opts.method || 'GET'} ${p}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.status === 204 ? null : r.json();
}
const getJSON = async u => { try { const r = await fetch(u, { headers: { 'user-agent': 'amrish-news-health' } }); return r.ok ? await r.json() : null; } catch { return null; } };

export async function main() {
  const repo = process.env.GITHUB_REPOSITORY, now = new Date(), today = istDate(now);
  const state = readJSON(path.join(ROOT, 'data/state', `${today}.json`), null);
  const todayPage = readJSON(path.join(ROOT, 'content/today', `${today}.json`), null);
  const reportToday = fs.existsSync(path.join(ROOT, 'data/search', `report-${today}.md`));
  const latest = await getJSON(`${cfg.siteUrl}/latest.json?health=${now.getTime()}`);
  let siteOk = false; try { siteOk = (await fetch(cfg.siteUrl + '/', { headers: { 'user-agent': 'amrish-news-health' } })).status === 200; } catch {}
  let failedRuns = [], running = [];
  if (repo && process.env.GITHUB_TOKEN) {
    const runs = (await gh(`/repos/${repo}/actions/runs?branch=main&per_page=60`)).workflow_runs.filter(r => /^News/.test(r.name));
    running = runs.filter(r => ['queued', 'in_progress', 'waiting', 'pending'].includes(r.status)).map(r => r.path.split('/').pop());
    // Only the latest run of each workflow counts: a failure that a later run fixed is not a problem any more.
    const seen = new Set();
    for (const r of runs) { if (r.status !== 'completed' || seen.has(r.name)) continue; seen.add(r.name); if (r.conclusion === 'failure' && now - Date.parse(r.created_at) < 36 * 36e5) failedRuns.push({ name: r.name, url: r.html_url }); }
  }
  const { restart, problems } = assess({ now, state, todayPage, reportToday, latest, siteOk, failedRuns, running });
  console.log(`IST ${today} ${istHour(now)}:00 — restart: ${restart.join(', ') || 'nothing'}; problems: ${problems.length}`);
  problems.forEach(p => console.log(`::warning::${p}`));
  if (!repo || !process.env.GITHUB_TOKEN) return;
  for (const wf of restart) {
    try { await gh(`/repos/${repo}/actions/workflows/${wf}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main' }) }); console.log(`restarted ${wf}`); }
    catch (e) { problems.push(`Could not restart ${wf}: ${e.message}`); }
  }
  await gh(`/repos/${repo}/labels`, { method: 'POST', body: JSON.stringify({ name: 'news-health', color: 'd73a4a', description: 'News watchdog' }) }).catch(() => {});
  const issues = await gh(`/repos/${repo}/issues?state=open&labels=news-health&per_page=5`);
  const body = `The news watchdog found ${problems.length} problem(s) at ${now.toISOString()} (IST ${today}):\n\n${problems.map(p => `- ${p}`).join('\n')}\n\n${restart.length ? `Restarted automatically: ${restart.join(', ')}.\n\n` : ''}This issue closes itself when everything is working again.`;
  if (problems.length && !issues.length) await gh(`/repos/${repo}/issues`, { method: 'POST', body: JSON.stringify({ title: 'News automation needs attention', body, labels: ['news-health'] }) });
  else if (problems.length) await gh(`/repos/${repo}/issues/${issues[0].number}`, { method: 'PATCH', body: JSON.stringify({ body }) });
  else for (const i of issues) {
    await gh(`/repos/${repo}/issues/${i.number}/comments`, { method: 'POST', body: JSON.stringify({ body: `All checks pass again (${now.toISOString()}). Closing.` }) });
    await gh(`/repos/${repo}/issues/${i.number}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed' }) });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e); process.exit(1); });
