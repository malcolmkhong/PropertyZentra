# .github/workflows/

> L2 | Parent: ../../.claude/CLAUDE.md

Release automation lives here. All workflows use GitHub Actions and the built-in `GITHUB_TOKEN`, except the production release job which uses the Vercel REST API token and database migration secret.

- `verify.yml`: runs mandatory checks on pull requests and pushes to `main` — frozen Bun install, typecheck, lint, build-only standalone validation, dependency audit gate, deployment compatibility gate. Job name `Mandatory checks` is required by the release workflow.
- `auto-promote.yml`: on `fix/**`, `feat/**`, or `auto/**` pushes, runs the same gates, creates or reopens the PR to `main`, waits for Vercel Preview status `success`, then merges the exact head SHA.
- `release-production.yml`: triggered by a successful `Verify` workflow run on `main`. Confirms current main SHA and mandatory check run, stages a production-target container deployment through the Vercel REST API, records image digest and build metadata, runs controlled Prisma migration with advisory lock, verifies migration state, promotes the exact staged deployment without rebuilding, runs post-deploy verification, and marks status/alert on failure.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
