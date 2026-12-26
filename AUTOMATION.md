# Automation

## Architecture

```
Vercel Pro production (Container Runtime)
  Cloudflare Worker cron (* * * * *) -> POST /api/jobs/tick?run=scheduler
  Cloudflare Worker cron (0 19 * * *, 30 19 * * *) -> POST /api/jobs/tick
Self-hosted fallback (optional)
  instrumentation.ts -> scheduler-gate.ts -> scheduler.ts (60s loop)
        └── scheduler.ts   runSchedulerTick(): due SCHEDULE workflows, blog publish,
              │            new-match queue, appointment lifecycle, stale recovery,
              │            heartbeat every 15 min, map cache prune at minute 13 UTC
              └── engine.ts     runWorkflow(id, trigger)
                    ├── WorkflowRun row (RUNNING → SUCCESS|PARTIAL|FAILED|CANCELLED)
                    ├── per-step runAgent(agentKey, params, logs[])
                    │     ├── research (provider web search, else source feeds) + LLM via runAiCompletion (server-only)
                    │     └── produces PENDING records + Approval rows
                    └── Workflow.lastRunAt / nextRunAt advanced by intervalMinutes
```

- **Scheduler gate:** local dev and tests never start the timer. Vercel Container instances never start it either; they use `/api/jobs/tick?run=scheduler`. Vercel Pro production activates the Worker every-minute trigger (`SCHEDULER_TICK_ENABLED=true`) and points `JOB_TICK_URL` at `https://propertyzentra.vercel.app/api/jobs/tick`; scheduled workflows, scheduled blog publishing, new-match notifications and appointment lifecycle ticks run through the protected route. The Worker's two daily triggers still run retention jobs. Self-hosted production (optional Fly fallback) starts the in-process timer and must keep `SCHEDULER_TICK_ENABLED=false` to avoid duplicate ticks.
- **Dedupe:** a `globalThis` in-flight set guards one process; across cron instances a per-workflow Postgres advisory lock guards the active-run check and `WorkflowRun` creation, and the DB `RUNNING` row guards concurrent starts. Scheduled occurrences claim `nextRunAt` atomically before starting.
- **Recovery:** a `RUNNING` row is stale only after its workflow's `timeoutMinutes` plus a 5-minute grace window; live runs in another instance are never closed. Workflow runs enforce a total deadline (capped at 240 seconds on the cron route under its 300-second `maxDuration`) and mark timed-out work complete for the next scheduled occurrence.
- **Cancellation:** each step checks the DB run status before starting, so a cancel request from another instance stops remaining steps.
- **Journalling:** every step logs `{ts, agentKey, level, message}` into `WorkflowRun.logs`;
  summary + duration + itemsCreated are persisted. Failures never crash the process.
- **Manual control:** admin UI "Run now" → `POST /api/admin/workflows/{id}/run`;
  workflows can be paused/resumed (status), edited (steps, interval, sources), and deleted
  (runs cascade).
- **Approval gate:** unless `settings.aiAutoPublish` is explicitly `true`, all AI-generated
  content stops at `PENDING`/`IN_REVIEW` until a human approves it in the Approval Center.

## Seeded workflows (configurable, not guarantees of source freshness)

| Workflow | Trigger | Interval | Steps |
| --- | --- | --- | --- |
| Malaysian Property News Research | SCHEDULE | every 2 h | news_research → fact_checker |
| Banking Rate Monitoring | SCHEDULE | daily | market_research(banking_rates) → fact_checker |
| Property Portal Listing Monitoring | SCHEDULE | every 6 h | property_data (compliance advisory) |
| NAPIC Market Data Update | SCHEDULE | weekly | market_research(napic_release) |
| Property Market Research Weekly | SCHEDULE | weekly | market_research(weekly_digest) → blog_writer |
| Blog Research & Draft | SCHEDULE | daily | blog_writer |
| Blog Article Review & Publish | MANUAL | — | content_editor → seo_optimizer → publisher |
| SEO & Source Health Check | SCHEDULE | weekly | monitoring → seo_optimizer(health) |

These intervals are **starting schedules** configured by the operator — the scheduler does not
assume sources publish on them; agents deduplicate and skip when there is nothing new.

## Extending

1. Add an agent implementation in `engine.ts` (switch on the key) with honest behaviour.
2. Create the `AiAgent` row (admin can also add via seed) and reference it in a workflow's
   `steps` JSON.
3. Trigger manually from Admin → Workflows, or set `trigger=SCHEDULE` + interval and let the
   scheduler pick it up on the next tick.

## Observability

- `Admin → Workflows` — status switches, run history (last 5 runs with duration/items/error).
- `Admin → System Logs` — scheduler ticks (heartbeat every ~15 min), workflow runs, agent
  errors, source checks, AUDIT trail for admin mutations.
