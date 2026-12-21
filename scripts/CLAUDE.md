# scripts/

> L2 | Parent: ../.claude/CLAUDE.md

Build and release-infrastructure entry points. These files run outside Next.js request handling.

- `build-production.ts`: builds standalone Next.js output and copies static/public assets; strips `DATABASE_URL`/`DIRECT_URL` from the build environment, sets `NEXT_DEPLOYMENT_ID` for non-Vercel builds, never runs migrations.
- `migrate-production.ts`: `deploy` acquires the Postgres advisory lock, runs `prisma migrate deploy` once with `DIRECT_URL`, verifies `_prisma_migrations`; `verify` repeats status and integrity checks; writes migration metadata JSON.
- `deployment-compat.ts`: validates Dockerfile build-only boundary, `.dockerignore` env exclusions, `vercel.json` main deployment disable, package scripts, Next standalone/deploymentId config, and destructive-SQL migration policy.
- `security-audit.ts`: runs `bun audit --production --json`, compares high/critical advisories against `security-audit-baseline.json`, and fails on new findings; `--write-baseline` is an owner-approved baseline refresh.
- `release-vercel.ts`: `stage` enforces Container/staging mode and creates or reuses a production-target Vercel deployment, resolves VCR image digest, writes `predeploy.json`; `promote` promotes the staged deployment without rebuild; `summary` writes `release.json` and job summary.
- `verify-production.ts`: post-promotion checks for `/api/health`, DB connectivity, auth endpoints, public APIs, static assets, deployment version, and runtime error log stream; writes `postdeploy.json`.
- `security-audit-baseline.json`: accepted high/critical production advisory baseline (43 entries after removing `next-auth`).
- `neon-readiness.ts`: prints Neon connection readiness as JSON.
- `sync-demo-accounts.ts`: non-destructively upserts the ADMIN, AGENT and USER demo users plus their Better Auth credential `Account` rows from `DEMO_ACCOUNTS`; never erases data and never prints passwords.
- `env-contract.ts`: validates `.env.example`/`.env`/`.env.local` key parity, duplicates, canonical URL origins, secret-template hygiene, and rejects obsolete `AUTH_MODE`/`NEXTAUTH_*` keys; `--vercel` checks required Production key metadata without reading values.
- `memory-evals.ts`: explicit `bun run eval:memory` golden memory eval runner. Runs isolated real-DB scenarios through `runMemoryGoldenEvals({ writeReport: true })`, cleans all eval rows, stores only aggregate results in Setting `memoryEvalReport`, and exits non-zero on any failure; never scheduled automatically.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
