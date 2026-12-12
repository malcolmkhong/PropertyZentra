# Automation

## Architecture

```
instrumentation.ts (Node runtime)
  └── scheduler.ts        every 60s: find ACTIVE SCHEDULE workflows with nextRunAt ≤ now
        └── engine.ts     runWorkflow(id, trigger)
              ├── WorkflowRun row (RUNNING → SUCCESS|PARTIAL|FAILED)
              ├── per-step runAgent(agentKey, params, logs[])
              │     ├── research (provider web search, else source feeds) + LLM via runAiCompletion (server-only)
              │     └── produces PENDING records + Approval rows
              └── Workflow.lastRunAt / nextRunAt advanced by intervalMinutes
```

- **Dedupe:** a `globalThis` in-flight set prevents the same workflow running twice
  concurrently (manual trigger vs scheduler race).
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
