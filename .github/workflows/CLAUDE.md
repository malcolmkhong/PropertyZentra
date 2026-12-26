# .github/workflows/

> L2 | Parent: ../../.claude/CLAUDE.md

Release automation lives here. All workflows use GitHub Actions and the built-in `GITHUB_TOKEN`, except the production release job which uses the Vercel REST API token and database migration secret.

- `verify.yml`: runs mandatory checks on pull requests and pushes to `main` — frozen Bun install, typecheck, lint, build-only standalone validation, dependency audit gate, deployment compatibility gate. Job name `Mandatory checks` is required by the release workflow.
- `auto-promote.yml`: on `fix/**`, `feat/**`, or `auto/**` pushes, runs the same gates, creates or reopens the PR to `main`, then merges the exact head SHA and dispatches `release-production.yml` with the merged main SHA and verified branch SHA. Dispatch is required because pushes performed by `GITHUB_TOKEN` do not trigger `push` workflows.
- `release-production.yml`: accepts a successful `Verify` workflow run on `main` or a `workflow_dispatch` from auto-promote. Confirms current main SHA, verifies the merged tree equals the tested SHA, and checks the required successful check run. Stages a production-target container deployment through the Vercel REST API, records image digest and build metadata, runs controlled Prisma migration with advisory lock, verifies migration state, promotes the exact staged deployment without rebuilding, runs post-deploy verification, and marks status/alert on failure.
- `deploy-cron-worker.yml`: on pushes to `main` that change `workers/cron-tick/**` or this workflow, or manual dispatch, runs `bunx wrangler@4.173.1 deploy` in `workers/cron-tick` with GitHub secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. It deploys only the Cloudflare Cron caller; Worker runtime secret `CRON_SECRET` is managed on Cloudflare and not overwritten by deploy. `JOB_TICK_URL` points to the Vercel production host and `SCHEDULER_TICK_ENABLED=true` activates the every-minute scheduler tick.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
