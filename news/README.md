# Amrish Daily — news.amrishyadav.com

Every afternoon (from 13:30 IST) a GitHub Action picks the most-covered story in each category
(Cricket, Movies, Stock Market, Trending), reads the public reports, has AI write an explainer,
checks it, and publishes it to **news.amrishyadav.com** (Cloudflare Worker, static HTML).

## Setup (once)

This folder lives in the `amrish-portfolio` repo, so it uses that repo's secrets. Repo **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Needed | Where to get it |
| --- | --- | --- |
| `GEMINI_API_KEY` | yes | https://aistudio.google.com/apikey (free tier) |
| `CLOUDFLARE_API_TOKEN` | yes | Already used by the portfolio (Workers Scripts: Edit, Workers Routes: Edit, DNS: Edit on amrishyadav.com) |
| `GROQ_API_KEY` | optional, recommended | https://console.groq.com/keys (free plan, key starts with `gsk_`) — free backup when Gemini is out of quota |
| `XAI_API_KEY` | optional | https://console.x.ai — Grok (xAI, key starts with `xai-`) has no free tier; only used when Gemini and Groq both fail |

| `GSC_SERVICE_ACCOUNT_JSON` | for the search optimizer | A Google Cloud service-account key (steps below) |

Then **Actions → News daily posts → Run workflow** (tick the box to write every slot of today at once). Posts go out in four slots a day, 06:00, 10:00, 15:00 and 19:00 IST; which categories run in which slot is set in `config.json` → `schedule`.
The first deploy creates `news.amrishyadav.com` in Cloudflare automatically.

## How it never gives up

- AI calls are spaced ~13 s apart; 429/5xx errors wait (15 s → 30 s → 60 s, or Google's own retry time) and retry.
- A model out of daily quota is skipped: `gemini-3.8-flash` → `gemini-3.5-flash-lite` (a retired model is skipped and the replacement Google names is tried) → Groq `openai/gpt-oss-120b` → `qwen/qwen3.8-27b` → `openai/gpt-oss-20b` → Grok (each only if its key is set). Groq requests that exceed its free 8k tokens/minute limit are retried with a smaller answer budget.
- Progress is saved after each step in `data/state/<date>.json` and committed, so the next hourly run
  (until 00:30 IST) continues from the exact step. Unfinished days are retried for two more days.
- A draft that is too short is first sent back to be expanded (up to twice); a too-long search description is trimmed.
- A draft that fails the checks goes back to the AI with the reasons; after 9 rejected drafts a new topic is chosen.
- Publishing mode is `editorial.mode` in `config.json`: `"auto"` (current) publishes and deploys every draft that passes all source, claim and originality checks; `"review"` instead opens a GitHub issue per draft and waits for `/approve` (see `.github/workflows/news-review.yml`).

## Checks before publishing (`scripts/validate.mjs`)
Length (1,000+ words), 5+ sections, takeaways, title/description length, no clickbait phrases,
no repeated paragraphs, no AI placeholders, and for stocks no buy/sell/target-price advice.
Every article lists and links its sources and says it was written with AI assistance.

## Change things
- Categories, feeds, language, minimum length: `config.json`. A category can set its own `"language": "Hindi", "htmlLang": "hi-IN"` (Cricket, Movies and Trending do); others use the site default (English)
- Models: repo variables or env `GEMINI_MODELS`, `GROQ_MODELS`, `XAI_MODEL`
- Design: `assets/style.css`, page templates: `scripts/render.mjs`

Workflows: `.github/workflows/news-daily.yml` and `news-deploy.yml` (repo root); they run inside `news/`.
Run the commands below from the `news/` folder.

`node test.mjs` runs offline tests; `MOCK_AI=1 FORCE=1 node scripts/generate.mjs && node scripts/render.mjs` runs the whole pipeline without an API key.

## आज का अपडेट (`/aaj/`, `scripts/today.mjs`, workflow "News today page")

A page that changes about 08:00, 13:00 and 19:00 IST so readers have a reason to come back every day:
- 🔍 the top Google searches in India right now (Google Trends; Hindi and English searches first), each with the story Google links to it
- 📈 Nifty 50, Sensex and Dollar/Rupee: last price, change and its date (Yahoo Finance public data)
- 🪙 gold (24 and 22 carat, per 10 g) and silver (999, per kg) from IBJA (ibjarates.com), with the change from the day before; IBJA publishes on working days only, so weekends show the last published rate and its date. The full rates, price per gram, the last 10 working days and what GST adds are on its own search page, `/sona-chandi/` (आज का सोना-चांदी भाव)
- 🏏 recent cricket scores (ESPNcricinfo score feed), international matches first
- 📰 our own latest posts, and 🗞️ the day's Hindi headlines (BBC हिंदी, अमर उजाला, आज तक, दैनिक भास्कर; at most 4 per publisher), linked to the original reports
- 🧠 a 5-question news quiz from our latest posts (one AI call a day; a question whose correct answer is not written in its article is dropped; answers open with a tap, no JavaScript)
- a WhatsApp share button (also on every article)

The homepage shows the top 5 searches, the market line and gold/silver, and links to it. Each day is saved in `content/today/<date>.json`
(two weeks kept); earlier days stay readable at `/aaj/<date>/` but are kept out of search, so Google sees one live page.
A source that fails in a run keeps its earlier data; the sources are set under `today` in `config.json`.

## Daily search optimizer (`scripts/optimize.mjs`, workflow "News search optimizer", 07:30 IST)

Reads the last 28 days of Google Search Console data and, by itself:
- gives posts that Google shows but people rarely click (15+ views, under 3 clicks per 100, position 1–20) a new
  search title and description built from the searches people actually typed, using only facts already in the article
  (a number that is not in the article is rejected; clickbait words are rejected). The headline on the page and the URL never change.
- gives older posts without a short search title one (up to 5 posts a day in total; a post is changed at most once every 7 days)
- 7 days after a change, compares clicks per 100 views before and after, and records it in the post (`seoHistory`)
- saves the week's searches to `data/search/demand.json`; the afternoon writer prefers fresh stories that match them
- writes a report to `data/search/latest.md` (also shown on the workflow run page)

After each day's posts, `scripts/ping.mjs` re-submits the news sitemaps to Search Console.

### Setup (once, free)
1. https://console.cloud.google.com → create a project → **APIs & Services → Library** → enable **Google Search Console API**.
2. **IAM & Admin → Service accounts → Create service account** (no roles needed) → open it → **Keys → Add key → JSON**. A file downloads.
3. https://search.google.com/search-console → property **amrishyadav.com** → **Settings → Users and permissions → Add user** →
   the service account's e-mail (ends in `iam.gserviceaccount.com`) → permission **Full**.
4. GitHub repo **Settings → Secrets and variables → Actions → New repository secret** `GSC_SERVICE_ACCOUNT_JSON` → paste the whole JSON file.
5. **Actions → News search optimizer → Run workflow** to try it.

The property used is `searchConsoleProperty` in `config.json`; limits are under `optimize`.

## Reliability: on-time runs, safe saving and the watchdog

- **On-time scheduler.** GitHub's own `schedule:` is often hours late or skips runs. The news Worker has a Cloudflare
  cron trigger (every hour at :05 UTC) that starts `news-optimize`, `news-today`, `news-daily` and `news-health`
  through the GitHub API (`dueWorkflows` in `src/worker.js`). It needs one GitHub secret:
  1. GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.
  2. Repository access: only `amrish369/amrish-portfolio`. Permissions: **Actions: Read and write** (nothing else).
  3. Save it in this repo as the Actions secret `NEWS_DISPATCH_TOKEN`, then run **Actions → News deploy → Run workflow**.
  Without it, GitHub's (off-peak, repeated) schedules and the watchdog still run everything, just less punctually.
- **Nothing is lost.** Every workflow ends with `scripts/save.sh`, which pushes all the bot's work (retrying, the
  bot's new files win a conflict) and turns the run red if it cannot. The site is deployed only after that save,
  so a later deploy can never make a post disappear. Each daily run also uploads its files as a 14-day artifact.
- **Retries inside a run.** A category whose topic has too few sources or whose drafts are rejected gets a new topic
  or another draft in the same run (several passes) instead of waiting for the next schedule.
- **Watchdog** (`news-health.yml`, `scripts/health.mjs`): restarts late daily posts, `/aaj/` refreshes and the
  optimizer, and opens a "News automation needs attention" issue (GitHub emails you) for real problems — no post by
  19:00 IST, a stale `/aaj/`, a missing search report, the site down or a failed news workflow. It closes itself.
