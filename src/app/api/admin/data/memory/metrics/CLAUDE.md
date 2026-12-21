# src/app/api/admin/data/memory/metrics/
> L2 | Parent: ../CLAUDE.md

Admin memory metrics endpoint. `route.ts` requires `requireAdminFresh()` and returns `getMemoryMetrics({ days })` with aggregate fact counts, extraction acceptance, conflict rate, stale ratio, retrieval/token/feedback stats, shadow-mode comparison and the latest stored eval report. It never returns fact values, queries or secrets; it reads only and writes no audit row.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
