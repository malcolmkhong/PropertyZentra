# src/app/api/health/

> L2 | Parent: ../../../../.claude/CLAUDE.md

- `route.ts`: public `GET /api/health`; calls `getDependencyHealth()` and returns HTTP 200 with `ok`, `commitSha`, `deploymentId`, `environment`, and `checks` (`database`, `ai`, `storage`, `scheduler`); returns HTTP 503 when the database check fails. Used by `scripts/verify-production.ts` for post-deploy health, DB, and version verification.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
