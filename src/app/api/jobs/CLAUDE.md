# src/app/api/jobs/

> L2 | Parent: `.claude/CLAUDE.md`

- `tick/route.ts`: protected `POST /api/jobs/tick`. Requires `Authorization: Bearer CRON_SECRET`. Default mode enqueues approved daily recurring jobs and runs due `AiJobLedger` rows through `@/features/jobs`; `?run=scheduler` runs one `runSchedulerTick()` pass with a 240-second workflow runtime cap under the route's 300-second `maxDuration`, keeping started workflow promises alive with `after()`. Unknown run modes return 400; missing or wrong Bearer returns 401.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
