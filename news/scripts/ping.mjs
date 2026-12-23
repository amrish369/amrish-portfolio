// After a deploy, tells IndexNow (Bing, Yandex and others) about today's new pages. Google reads the sitemap.
import fs from 'node:fs';
import path from 'node:path';
import { loadPosts, postPath } from './render.mjs';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const since = Date.now() - 36 * 3600e3;
const urls = loadPosts().filter(p => Date.parse(p.publishedAt) > since).map(p => cfg.siteUrl + postPath(p));
if (!urls.length || !cfg.indexNowKey) process.exit(0);
urls.push(cfg.siteUrl + '/');
const host = new URL(cfg.siteUrl).host;
const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host, key: cfg.indexNowKey, keyLocation: `${cfg.siteUrl}/${cfg.indexNowKey}.txt`, urlList: urls }) }).catch(e => ({ status: e.message }));
console.log(`IndexNow: ${r.status} for ${urls.length} URL(s)`);
