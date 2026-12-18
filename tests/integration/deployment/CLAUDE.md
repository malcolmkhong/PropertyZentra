# tests/integration/deployment/

> L2 | Parent: ../CLAUDE.md

- `release-pipeline.integration.test.ts`: real local app checks for `/api/health` (DB connectivity + version fields) and the auth endpoints used by `scripts/verify-production.ts`.

Requires the shared local app runner (`LOCAL_APP_URL`) and database connection.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
