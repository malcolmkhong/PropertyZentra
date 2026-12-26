# workers/cron-tick/

> L2 | Parent: `.claude/CLAUDE.md`

- `index.ts`: Cloudflare Worker scheduled handler. Holds `CRON_SECRET` as a Worker secret and POSTs to the protected `/api/jobs/tick` route with `X-Scheduler-Enabled` carrying the real switch state. Every-minute trigger adds `?run=scheduler` and exits early unless `SCHEDULER_TICK_ENABLED=true`; daily triggers omit the query parameter for approved retention jobs.
- `wrangler.toml`: Worker trigger and var config. `JOB_TICK_URL` points at `https://propertyzentra.vercel.app/api/jobs/tick`. `crons` contains `* * * * *` (scheduler tick, enabled because Vercel Pro Container runs no in-process timer) plus `0 19 * * *` and `30 19 * * *` (Malaysia 03:00/03:30 daily jobs). `SCHEDULER_TICK_ENABLED=true` activates the minute caller; self-hosted production must keep it false to avoid duplicate ticks.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
