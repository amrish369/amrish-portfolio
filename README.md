# amrishyadav.com — portfolio

Apple-inspired personal portfolio of **Amrish Yadav**: plain HTML, CSS and JavaScript, with no framework and no build step. It runs on Cloudflare Workers with Static Assets.

## What’s inside
- `public/index.html`: one-page site with a hero, a statement that fills in as you scroll, services, a bento project grid with filters and detail sheets, approach, about with a tech marquee, the enquiry form and contact
- `public/assets/styles.css`: design system with the system font (SF Pro on Apple devices), light and dark themes, glass nav, gradients, hover spotlight and tilt, and responsive layout
- `public/assets/main.js`: project data, scroll reveals, count-up stats, rotating role, parallax, magnetic buttons, cursor glow, theme switch (View Transitions), live GitHub stats and the enquiry form
- `public/insights/`, `llms.txt`, `robots.txt`, `sitemap.xml` and `.well-known/ard.json`, carried over from the previous site
- `src/worker.js`: `/api/enquiry`, which validates the form and emails it through Resend. Everything else is a static file.

All animation respects `prefers-reduced-motion`. Pointer effects only run on mouse or trackpad devices.

## Edit projects
Edit the `P` array at the top of `public/assets/main.js`. Each project has a title, text, category (`product` / `ai` / `exp`), tile size (`xl` / `l` / `m`), colour tone, mock visual and links.

## Run locally
```bash
npx wrangler@4 dev        # http://localhost:8787
node test.mjs             # enquiry endpoint tests
```

## Deploy
1. Repo → Settings → Secrets and variables → Actions: add `CLOUDFLARE_API_TOKEN` (template "Edit Cloudflare Workers") and `CLOUDFLARE_ACCOUNT_ID`.
2. Actions → **Deploy to Cloudflare** → Run workflow.
3. In Cloudflare → Workers → `amrish-portfolio` → Settings, add the secret `RESEND_API_KEY` and the variables `ENQUIRY_TO` and `ENQUIRY_FROM`. Then attach the `amrishyadav.com` custom domain once you are happy with the preview on `*.workers.dev`.
