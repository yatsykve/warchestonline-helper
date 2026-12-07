# Notes for AI assistants working in this repo

Chrome extension (MV3) that adds optional helpers to https://warchestonline.com/. First feature: bag size per player, later unknown-coin icons. Read `docs/` before coding:

- `docs/product-goals.md`: principles, feature list, non-goals.
- `docs/game-rules.md`: War Chest rules that matter for coin tracking.
- `docs/bag-size.md`: the bag-size plan, calculation and test plan (step 1, then step 2).
- `docs/site-api.md`: the site's REST API as observed (endpoints, coin states, what is hidden).
- `docs/architecture.md`: data capture options, extension layout, milestones.

Rules:

- Workflow (this repo only, owner decision 2026-12-07): hobby project, no pull requests and no bot reviews. Commit and push everything, code included, straight to `main`. Still no code before the owner agrees on the approach.
- No code before the owner agrees on the approach for it. The agreed order is in `docs/architecture.md` (Milestone 1 is a plain extension that detects the site and a game and shows an overlay).
- **Never write session tokens, bearer tokens or other credentials into the repo, docs, commits or logs.** The extension must not store or transmit the page's token.
- Use only read-only `GET` calls against the site's API. Never call action endpoints (`/game/command`, `/game/:id/timeout`, ...) or make game moves.
- Fairness: show only what a player could know at a physical table. Never use or display the opponent's hidden coin identities.
- Everything must be toggleable, and the extension must activate only on `warchestonline.com`.
- Test material: finished games' `/snapshots/:page` are unredacted replays and can be used as fixtures (strip usernames and ids). A game id the owner shares may be used for read-only checks only.
- Unofficial fan project, not affiliated with the game or its publishers.
- GitHub CLI: on Windows `gh` is at `C:\Program Files\GitHub CLI\gh.exe` and must run as the personal account `yatsykve`, which owns this repo (SSH for git push/pull is configured separately per folder). If `gh` fails with permission or not-found errors, run `gh auth status` and `gh auth switch --user yatsykve`. Pass `-R yatsykve/warchestonline-helper` when unsure.
- PR review: this repo uses the SHA-256 git object format, so the Claude GitHub review action fails ("Unexpected head SHA"). `.github/workflows/claude.yml` is kept but will not work; review diffs locally with `/code-review` instead. Do not recreate the repo.
