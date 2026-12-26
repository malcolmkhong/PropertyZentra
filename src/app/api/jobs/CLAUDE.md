# src/app/api/jobs/

> L2 | Parent: `.claude/CLAUDE.md`

- `tick/route.ts`: protected `POST /api/jobs/tick`. Requires `Authorization: Bearer CRON_SECRET`. For `?run=scheduler`, reads optional `X-Scheduler-Enabled` from the Worker and records `scheduler:worker` state; switch OFF returns `{ ok: true, skipped: true }` without scheduler work, while an enabled tick runs one `runSchedulerTick()` pass with a 240-second workflow runtime cap and records scheduler/background outcomes. Default daily mode never reads the switch header and never overwrites scheduler status; it enqueues approved daily recurring jobs, runs due `AiJobLedger` rows through `@/features/jobs`, and records `jobs:retention`. Unknown run modes return 400; missing or wrong Bearer returns 401.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
