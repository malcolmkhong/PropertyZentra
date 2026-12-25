# src/lib/automation/

> L2 | Parent: `.claude/CLAUDE.md`

- `scheduler-gate.ts`: React-free scheduling gate. `shouldStartInProcessScheduler()` allows only self-hosted production Node processes; Vercel, local dev and tests return false. Also exports UTC heartbeat and hourly map-prune timing helpers.
- `scheduler.ts`: single automation tick contract. `runSchedulerTick()` runs due SCHEDULE workflows, blog publishing, new-match notifications, appointment lifecycle, stale workflow recovery, heartbeat and map pruning; returns workflow promises in `background` for route `after()`. `startScheduler()` starts the self-hosted 60-second loop only when the gate allows.
- `engine.ts`: workflow lifecycle core. Owns `WorkflowRun` RUNNING state, claim-first scheduled occurrences, cross-instance DB active-run check, journal, step retry/timeout, cancellation checks between steps, and stale-run recovery after 60 minutes.
- `agent-params.ts`: client-safe copilot run-parameter option lists shared by admin UI and engine defaults.
- `appointment-lifecycle.ts`: compatibility re-export of `src/lib/services/appointment-lifecycle.ts`.
- `cloud-retention.ts`: R2 archive key and envelope contract shared with `src/features/archive`.
- `llm.ts`: structured copilot AI calls through the central provider runtime.
- `research.ts`: registered source lookup, RSS/feed/web search and source health checks for copilots.
- `copilots/index.ts`: copilot registry, `runAgent()` lifecycle, cost tracking and `RUNNING`/`IDLE` updates.
- `copilots/content.ts`: content-generation copilots.
- `copilots/monitoring.ts`: source/SEO/monitoring copilots.
- `copilots/research.ts`: news, market, banking and property-research copilots.
- `copilots/types.ts`: copilot handler and run-context contracts.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
