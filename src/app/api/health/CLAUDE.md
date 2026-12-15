# src/app/api/health/

> L2 | Parent: ../../../../.claude/CLAUDE.md

- `route.ts`: public `GET /api/health`; runs `SELECT 1` through the shared lazy Prisma client, returns HTTP 200 with `ok`, `commitSha`, `deploymentId`, `environment`, and `checks.database`; returns HTTP 503 on database failure. Used by `scripts/verify-production.ts` for post-deploy health, DB, and version verification.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
