// Human review for Amrish Daily drafts.
//   node scripts/review.mjs list                                   — drafts waiting for review
//   node scripts/review.mjs approve <draft-id> --reviewer <github-login> --hash <hash> [--verified] [--ref <url>]
//   node scripts/review.mjs reject  <draft-id> --reviewer <github-login> --reason "<why>"
//   node scripts/review.mjs publish-pending                        — auto mode: publish drafts that pass every check
//   node scripts/review.mjs open-issues                            — one GitHub issue per new draft (needs GITHUB_TOKEN)
//   node scripts/review.mjs from-event                             — handle /approve or /reject on a review issue (GitHub Actions)
// Only reviewers listed in config.json "editorial.reviewers" can approve. The approval names the exact content hash;
// any later edit changes the hash and the article stops being published until it is approved again.
import fs from 'node:fs';
import path from 'node:path';
import { editorialChecks, contentHash, publishState, autoMode } from './editorial.mjs';
import { validatePost, wordCount } from './validate.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const cfgOf = (root = ROOT) => JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
const readJSON = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const writeJSON = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2) + '\n'); };
const dirs = root => ({ drafts: path.join(root, 'content/drafts'), posts: path.join(root, 'content/posts'), rejected: path.join(root, 'content/drafts/rejected') });
const list = d => fs.existsSync(d) ? fs.readdirSync(d).filter(f => f.endsWith('.json')).map(f => ({ file: path.join(d, f), id: f.replace(/\.json$/, ''), post: readJSON(path.join(d, f)) })) : [];
export const drafts = (root = ROOT) => list(dirs(root).drafts);
const published = (root = ROOT) => list(dirs(root).posts).map(x => x.post);

export function reviewerOf(login, cfg) { return (cfg.editorial?.reviewers || []).find(r => r.login.toLowerCase() === String(login || '').toLowerCase()) || null; }

// Re-runs every automated check against the draft as it is now.
export function recheck(post, cfg, root = ROOT) {
  const others = [...published(root), ...drafts(root).map(d => d.post).filter(p => p !== post && p.slug !== post.slug)];
  const v = validatePost(post, cfg);
  const e = editorialChecks(post, post.sources || [], others, cfg);
  return { ...e, problems: [...v, ...e.problems] };
}

export function approve(id, { reviewer, hash, verified = false, ref = '', now = new Date(), root = ROOT } = {}) {
  const cfg = cfgOf(root), who = reviewerOf(reviewer, cfg);
  if (!who) throw new Error(`"${reviewer}" is not an editorial reviewer in config.json`);
  if (/\[bot\]$|^github-actions$|amrish-news-bot/i.test(reviewer)) throw new Error('automated accounts cannot approve articles');
  const d = drafts(root).find(x => x.id === id); if (!d) throw new Error(`no draft "${id}"`);
  const p = d.post, cur = contentHash(p);
  if (!hash || hash !== cur) throw new Error(`the draft changed since it was sent for review (approved ${hash || 'nothing'}, current ${cur}); review the new version`);
  const chk = recheck(p, cfg, root);
  if (chk.blockers.length || chk.problems.length) throw new Error(`automated checks fail, cannot publish: ${[...chk.blockers, ...chk.problems].join(' | ').slice(0, 600)}`);
  if (chk.level === 'enhanced' && !verified) throw new Error(`this is an enhanced-review article (${chk.levelWhy.join(', ')}): confirm you checked every claim against its sources with "/approve verified"`);
  const at = now.toISOString();
  p.publishedAt = at; p.updatedAt = at; p.wordCount = wordCount(p);
  // Keep the short evidence quotes; drop the long source excerpts once the article is approved.
  p.sources = (p.sources || []).map(({ excerpt, summary, ...s }) => s);
  p.review = { status: 'approved', reviewer: who.login, reviewerName: who.name, reviewedAt: at, hash: contentHash(p), level: chk.level, levelWhy: chk.levelWhy, verifiedClaims: !!verified, ref };
  const out = path.join(dirs(root).posts, `${id}.json`);
  if (fs.existsSync(out)) throw new Error(`${out} already exists`);
  writeJSON(out, p); fs.rmSync(d.file);
  if (publishState(p, cfg) !== 'reviewed') throw new Error('internal: approved article is not publishable');
  return { id, path: `/${p.category}/${p.slug}/`, title: p.title };
}

// Auto mode: publish a draft that passes every automated check, without a human approval.
export function autoPublish(id, { now = new Date(), root = ROOT } = {}) {
  const cfg = cfgOf(root);
  const d = drafts(root).find(x => x.id === id); if (!d) throw new Error(`no draft "${id}"`);
  const p = d.post, chk = recheck(p, cfg, root);
  if (chk.blockers.length || chk.problems.length) throw new Error(`automated checks fail, not published: ${[...chk.blockers, ...chk.problems].join(' | ').slice(0, 600)}`);
  const at = now.toISOString();
  p.publishedAt = at; p.updatedAt = at; p.wordCount = wordCount(p);
  p.sources = (p.sources || []).map(({ excerpt, summary, ...s }) => s);
  p.review = { status: 'auto', checkedAt: at, hash: contentHash(p), level: chk.level, levelWhy: chk.levelWhy, publishers: chk.publishers, ...(d.post.review?.issue ? { issue: d.post.review.issue } : {}) };
  const out = path.join(dirs(root).posts, `${id}.json`);
  if (fs.existsSync(out)) throw new Error(`${out} already exists`);
  writeJSON(out, p); fs.rmSync(d.file);
  if (publishState(p, cfg) !== 'auto') throw new Error('internal: auto-published article is not publishable');
  return { id, path: `/${p.category}/${p.slug}/`, title: p.title };
}

// Auto mode: publish every waiting draft that passes the checks; failing ones stay as drafts.
export function publishPendingDrafts({ now = new Date(), root = ROOT, log = console.log } = {}) {
  const out = [];
  for (const d of drafts(root)) {
    try { out.push(autoPublish(d.id, { now, root })); log(`published ${d.id}`); } catch (e) { log(`! ${d.id} not published: ${e.message.slice(0, 200)}`); }
  }
  return out;
}

export function reject(id, { reviewer, reason = '', now = new Date(), root = ROOT } = {}) {
  const cfg = cfgOf(root), who = reviewerOf(reviewer, cfg);
  if (!who) throw new Error(`"${reviewer}" is not an editorial reviewer in config.json`);
  const d = drafts(root).find(x => x.id === id); if (!d) throw new Error(`no draft "${id}"`);
  d.post.review = { ...(d.post.review || {}), status: 'rejected', reviewer: who.login, reviewedAt: now.toISOString(), reason: String(reason).slice(0, 500) };
  writeJSON(path.join(dirs(root).rejected, `${id}.json`), d.post); fs.rmSync(d.file);
  return { id };
}

// The issue a reviewer reads on their phone: the whole article, every claim with its evidence, and how to approve.
export function issueBody(id, p, chk) {
  const claimRows = (p.claims || []).map((c, i) => {
    const r = chk.claims[i] || {};
    return `| ${i + 1} | ${c.type} | ${String(c.text).replace(/\|/g, '/')} | ${(c.evidence || []).map(e => `[S${e.source}] “${String(e.quote).replace(/\|/g, '/').slice(0, 160)}”`).join('<br>')} | ${r.ok ? '✅' : '❌'} ${r.publishers?.length || 0} publisher(s) |`;
  }).join('\n');
  const srcRows = (p.sources || []).map((s, i) => `| S${i + 1} | [${(s.title || s.url).replace(/\|/g, '/')}](${s.url}) | ${s.publisher || s.source || ''} | ${s.author || '—'} | ${(s.published || '').slice(0, 10) || '—'} |`).join('\n');
  return `<!-- draft:${id} hash:${chk.hash} -->
**Draft:** \`${id}\` · **Category:** ${p.categoryName} · **Review level:** ${chk.level}${chk.levelWhy.length ? ` (${chk.levelWhy.join(', ')})` : ''} · **Content hash:** \`${chk.hash}\`
**Independent publishers:** ${chk.publishers.join(', ')}

> AI drafted this from the sources below. Nothing is published until you approve it here.

## ${p.title}
_${p.description}_

${(p.intro || []).join('\n\n')}

${(p.sections || []).map(s => `### ${s.heading}${s.analysis ? ' _(analysis)_' : ''}\n${s.paragraphs.join('\n\n')}`).join('\n\n')}

**Why it matters:** ${p.whyItMatters || ''}

**Key points:**
${(p.takeaways || []).map(t => `- ${t}`).join('\n')}
${p.disclaimer ? `\n> ${p.disclaimer}\n` : ''}
## Claims and evidence
| # | Type | Claim | Evidence | Check |
|---|---|---|---|---|
${claimRows}

## Sources
| | Report | Publisher | Author | Date |
|---|---|---|---|---|
${srcRows}

## Reviewer checklist
- [ ] Every claim matches its source, names and figures included
- [ ] Nothing is copied; the analysis adds context of our own
- [ ] Headline is accurate and not misleading
${chk.level === 'enhanced' ? '- [ ] Enhanced review: allegations are attributed, financial figures re-checked, nothing reads as investment advice or as taking a side\n' : ''}
**To publish**, comment \`${chk.level === 'enhanced' ? '/approve verified' : '/approve'}\`. **To drop it**, comment \`/reject <reason>\`. If the draft is edited, a new review is needed.`;
}

async function gh(pathname, { method = 'GET', body } = {}) {
  const r = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}${pathname}`, { method, headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`GitHub ${method} ${pathname}: ${r.status} ${await r.text()}`);
  return r.json();
}

export async function openIssues(root = ROOT) {
  const cfg = cfgOf(root), opened = [];
  if (autoMode(cfg)) {
    // Auto mode publishes directly and opens no issues; close review issues left from drafts that are now live.
    for (const x of list(dirs(root).posts)) {
      const r = x.post.review;
      if (r?.status !== 'auto' || !r.issue || r.issueClosed) continue;
      try {
        await gh(`/issues/${r.issue}/comments`, { method: 'POST', body: { body: `✅ Published automatically after passing every check: ${cfg.siteUrl.replace(/\/$/, '')}/${x.post.category}/${x.post.slug}/` } });
        await gh(`/issues/${r.issue}`, { method: 'PATCH', body: { state: 'closed' } });
        r.issueClosed = true; writeJSON(x.file, x.post); opened.push(r.issue);
      } catch (e) { console.log(`! could not close issue #${r.issue}: ${e.message.slice(0, 200)}`); }
    }
    return opened;
  }
  // Make sure the label exists (422 = already there).
  try { await gh('/labels', { method: 'POST', body: { name: 'news-review', color: 'c77700', description: 'Amrish Daily draft waiting for human review' } }); } catch (e) { if (!/ 422 /.test(e.message)) throw e; }
  for (const d of drafts(root)) {
    if (d.post.review?.issue) continue;
    const chk = recheck(d.post, cfg, root);
    const issue = await gh('/issues', { method: 'POST', body: { title: `Review: ${d.post.title}`.slice(0, 250), body: issueBody(d.id, d.post, chk).slice(0, 65000), labels: ['news-review'], assignees: (cfg.editorial?.reviewers || []).map(r => r.login) } });
    d.post.review = { ...(d.post.review || {}), issue: issue.number };
    writeJSON(d.file, d.post); opened.push(issue.number);
  }
  return opened;
}

// Parses a review command from an issue comment. Only exact commands are accepted.
export function parseCommand(text) {
  const t = String(text || '').trim();
  let m = t.match(/^\/approve(\s+verified)?\s*$/i); if (m) return { action: 'approve', verified: !!m[1] };
  m = t.match(/^\/reject\b\s*([\s\S]{0,500})$/i); if (m) return { action: 'reject', reason: m[1].trim() };
  return null;
}
export const issueMeta = body => { const m = String(body || '').match(/<!-- draft:([\w.-]+) hash:([0-9a-f]{16}) -->/); return m ? { id: m[1], hash: m[2] } : null; };

export async function fromEvent(ev, root = ROOT) {
  const cfg = cfgOf(root);
  const login = ev.comment?.user?.login, assoc = ev.comment?.author_association;
  const cmd = parseCommand(ev.comment?.body), meta = issueMeta(ev.issue?.body);
  if (!cmd || !meta) return { skipped: 'not a review command' };
  if (!reviewerOf(login, cfg) || !['OWNER', 'MEMBER', 'COLLABORATOR'].includes(assoc)) return { refused: `@${login} is not an editorial reviewer` };
  try {
    if (cmd.action === 'approve') return { approved: approve(meta.id, { reviewer: login, hash: meta.hash, verified: cmd.verified, ref: ev.comment.html_url || '', root }) };
    return { rejected: reject(meta.id, { reviewer: login, reason: cmd.reason, root }) };
  } catch (e) { return { refused: e.message }; }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, id, ...rest] = process.argv.slice(2);
  const opt = k => { const i = rest.indexOf(`--${k}`); return i < 0 ? undefined : rest[i + 1]; };
  const out = process.env.GITHUB_OUTPUT ? (k, v) => fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`) : () => {};
  try {
    if (cmd === 'list') for (const d of drafts()) { const c = recheck(d.post, cfgOf()); console.log(`${d.id}\n  ${d.post.title}\n  hash ${c.hash} · ${c.level} · ${c.blockers.length + c.problems.length ? 'checks FAIL' : 'checks pass'}`); }
    else if (cmd === 'approve') { const r = approve(id, { reviewer: opt('reviewer'), hash: opt('hash'), verified: rest.includes('--verified'), ref: opt('ref') || '' }); console.log(`approved ${r.path}`); out('published', 1); }
    else if (cmd === 'reject') { reject(id, { reviewer: opt('reviewer'), reason: opt('reason') }); console.log(`rejected ${id}`); }
    else if (cmd === 'publish-pending') { const r = publishPendingDrafts(); console.log(`auto-published ${r.length} draft(s)`); out('published', r.length); }
    else if (cmd === 'open-issues') { const n = await openIssues(); console.log(`opened ${n.length} review issue(s)`); }
    else if (cmd === 'from-event') {
      const r = await fromEvent(JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')));
      console.log(JSON.stringify(r));
      out('published', r.approved ? 1 : 0); out('changed', r.approved || r.rejected ? 1 : 0);
      const msg = r.approved ? `✅ Approved and queued for publishing: https://news.amrishyadav.com${r.approved.path}` : r.rejected ? '🗑️ Draft rejected; it will not be published.' : r.refused ? `⛔ Not published: ${r.refused}` : '';
      if (msg) fs.writeFileSync(path.join(process.env.RUNNER_TEMP || '/tmp', 'review-reply.md'), msg);
      out('reply', msg ? 1 : 0); out('close', r.approved || r.rejected ? 1 : 0);
    } else { console.error('usage: list | approve | reject | open-issues | from-event'); process.exit(2); }
  } catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
}
