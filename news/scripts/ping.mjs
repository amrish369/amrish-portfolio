// After a deploy: tells IndexNow (Bing, Yandex and others) about new or changed pages, and re-submits the
// news sitemaps to Google Search Console when the GSC_SERVICE_ACCOUNT_JSON secret is set.
// Never fails the workflow: a ping that does not go through only means search engines find the pages a bit later.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadPosts, postPath } from './render.mjs';
import { hasSearchConsole, resolveProperty, submitSitemap } from './gsc.mjs';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const since = Date.now() - 36 * 3600e3;
const newPosts = loadPosts().filter(p => Date.parse(p.publishedAt) > since);
let changed = [];
try { changed = JSON.parse(fs.readFileSync(path.join(os.tmpdir(), 'changed-urls.json'), 'utf8')); } catch {}
const urls = [...new Set([...newPosts.map(p => cfg.siteUrl + postPath(p)), ...changed])];

if (urls.length && cfg.indexNowKey) {
  urls.push(cfg.siteUrl + '/');
  const host = new URL(cfg.siteUrl).host;
  const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host, key: cfg.indexNowKey, keyLocation: `${cfg.siteUrl}/${cfg.indexNowKey}.txt`, urlList: urls }) }).catch(e => ({ status: e.message }));
  console.log(`IndexNow: ${r.status} for ${urls.length} URL(s)`);
}
// The sitemaps change only when posts are published, so they are re-submitted only then.
if (newPosts.length && hasSearchConsole()) {
  try {
    const property = await resolveProperty(cfg.siteUrl + '/', cfg.searchConsoleProperty);
    for (const s of ['sitemap.xml', 'news-sitemap.xml']) { await submitSitemap(property, `${cfg.siteUrl}/${s}`); console.log(`Search Console: submitted ${s}`); }
  } catch (e) { console.log(`::warning::Search Console sitemap submit skipped: ${e.message}`); }
}
