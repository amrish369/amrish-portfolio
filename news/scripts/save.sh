#!/usr/bin/env bash
# Saves the bot's work to GitHub: commits anything left in news/content and news/data, then pushes
# every local commit to main. A GitHub runner is deleted after the run, so work that is not pushed is lost.
# Retries with a fresh rebase (the bot's new files win a conflict) and fails the run (red, with an email)
# if it still cannot save, so a problem is never hidden behind a green tick.
set -u
cd "$(git rev-parse --show-toplevel)"
git config user.name "amrish-news-bot"; git config user.email "actions@users.noreply.github.com"
for d in news/content news/data; do [ -e "$d" ] && git add -A -- "$d"; done
git diff --cached --quiet || git commit -q -m "${1:-News: save progress}"
for i in 1 2 3 4 5 6; do
  git fetch -q origin main || true
  if [ -z "$(git log --oneline origin/main..HEAD 2>/dev/null)" ]; then echo "Everything is saved on GitHub."; exit 0; fi
  if git pull -q --rebase -X theirs origin main && git push -q origin HEAD:main; then echo "Saved to GitHub."; exit 0; fi
  git rebase --abort 2>/dev/null || true
  echo "Save attempt $i failed; retrying."; sleep $((i * 10))
done
echo "::error::Could not save the news bot's work to GitHub after 6 attempts. The run's backup artifact holds the files."
exit 1
