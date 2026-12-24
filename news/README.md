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

Then **Actions → News daily posts → Run workflow** (tick "Start today" to run before 13:00 IST).
The first deploy creates `news.amrishyadav.com` in Cloudflare automatically.

## How it never gives up

- AI calls are spaced ~13 s apart; 429/5xx errors wait (15 s → 30 s → 60 s, or Google's own retry time) and retry.
- A model out of daily quota is skipped: `gemini-3.8-flash` → `gemini-3.5-flash-lite` (a retired model is skipped and the replacement Google names is tried) → Groq `openai/gpt-oss-120b` → `qwen/qwen3.8-27b` → `openai/gpt-oss-20b` → Grok (each only if its key is set). Groq requests that exceed its free 8k tokens/minute limit are retried with a smaller answer budget.
- Progress is saved after each step in `data/state/<date>.json` and committed, so the next hourly run
  (until 00:30 IST) continues from the exact step. Unfinished days are retried for two more days.
- A draft that is too short is first sent back to be expanded (up to twice); a too-long search description is trimmed.
- A draft that fails the checks goes back to the AI with the reasons; after 9 rejected drafts a new topic is chosen.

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
